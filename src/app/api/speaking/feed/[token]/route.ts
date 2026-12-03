import { BrandRole, MembershipStatus, PlatformRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { checkRateLimit } from "@/lib/simpleRateLimit";
import { buildSpeakingIcs, readFeedToken } from "@/lib/speaking/ics";
import { createBrandDataContext, withBrandDataTransaction } from "@/lib/tenancy/context";

export const dynamic = "force-dynamic";

const STAFF: BrandRole[] = [BrandRole.OWNER, BrandRole.ADMIN, BrandRole.MEMBER];
const notFound = () => new Response("Not found", { status: 404 });

/**
 * The private calendar feed Zoho subscribes to: /api/speaking/feed/<token>.ics. The token
 * is signed (ics.ts) and checked against the brand's current feed version, and the person
 * who made the link must still be active staff or a platform operator.
 */
export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  if (!checkRateLimit("speaking-feed", 60, 60_000).allowed) return new Response("Too many requests", { status: 429 });
  const secret = process.env.AUTH_SECRET?.trim();
  if (!secret) return notFound();
  const { token } = await params;
  const read = readFeedToken(token.replace(/\.ics$/, ""), secret);
  if (!read) return notFound();
  const [brand, user, membership] = await Promise.all([
    prisma.brand.findUnique({ where: { id: read.brandId }, select: { id: true, name: true, status: true } }),
    prisma.user.findUnique({ where: { id: read.userId }, select: { status: true, platformRole: true } }),
    prisma.brandMembership.findFirst({ where: { brandId: read.brandId, userId: read.userId }, select: { role: true, status: true } }),
  ]);
  const operator = user?.platformRole === PlatformRole.OWNER || user?.platformRole === PlatformRole.ADMIN;
  const staff = membership?.status === MembershipStatus.ACTIVE && STAFF.includes(membership.role);
  if (!brand || brand.status !== "ACTIVE" || !user || user.status !== "ACTIVE" || (!operator && !staff)) return notFound();
  const context = createBrandDataContext({ brandId: brand.id, actorUserId: read.userId });
  const data = await withBrandDataTransaction(context, async (tx) => {
    const settings = await tx.speakingSettings.findUnique({ where: { brandId: brand.id } });
    if (!settings || settings.feedVersion !== read.version || settings.feedUserId !== read.userId) return null;
    const rows = await tx.speakingOpportunity.findMany({
      where: { brandId: brand.id, OR: [{ status: { in: ["booked", "done"] }, eventDate: { not: null } }, { status: { in: ["researching", "contacted", "talking", "follow_up"] }, nextFollowUp: { not: null } }] },
      select: { id: true, organization: true, status: true, nextFollowUp: true, eventDate: true, eventMinutes: true, venue: true, virtualLink: true, talkTitle: true, contactName: true },
    });
    return rows;
  });
  if (!data) return notFound();
  const now = new Date();
  // Past talks stay on the calendar for 90 days so last month still shows them.
  const since = now.getTime() - 90 * 86_400_000;
  const body = buildSpeakingIcs({
    brandName: brand.name,
    appUrl: new URL(request.url).origin,
    talks: data.filter((row) => row.eventDate && (row.status === "booked" || row.status === "done") && row.eventDate.getTime() >= since)
      .map((row) => ({ ...row, eventDate: row.eventDate as Date })),
    followUps: data,
    now,
  });
  return new Response(body, {
    headers: {
      "content-type": "text/calendar; charset=utf-8",
      "cache-control": "private, no-store",
      "x-robots-tag": "noindex",
    },
  });
}
