import { NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/simpleRateLimit";
import { PipeBrandError, resolveBrand } from "@/lib/pipe/contacts";
import { checkStatusToken } from "@/lib/showrunner/video-status";
import { createBrandDataContext, withBrandDataTransaction } from "@/lib/tenancy/context";

export const dynamic = "force-dynamic";

/**
 * More coming / Go ahead from SWapp (Tom, 2026-11-30). Same token as the video status push.
 * GET ?brand=<slug>: videos Tom held or released, waiting for ripley to act.
 * POST { brand, batch }: ripley acted; clears the request, keeps held.
 * POST { brand, batch, held: false }: Add clips or Finish released the hold on ripley.
 */
type Found =
  | { error: NextResponse }
  | { brand: Awaited<ReturnType<typeof resolveBrand>>; context: ReturnType<typeof createBrandDataContext> };

async function brandOf(request: Request, slug: string): Promise<Found> {
  const auth = checkStatusToken(request.headers.get("authorization"));
  if (!auth.ok) {
    const message = auth.status === 503 ? "Video status is not configured." : "Unauthorized.";
    return { error: NextResponse.json({ error: message }, { status: auth.status }) };
  }
  if (!checkRateLimit("showrunner-hold", 60, 60_000).allowed) {
    return { error: NextResponse.json({ error: "Too many requests." }, { status: 429 }) };
  }
  if (!slug) return { error: NextResponse.json({ error: "brand is required." }, { status: 400 }) };
  try {
    const brand = await resolveBrand(slug);
    return { brand, context: createBrandDataContext({ brandId: brand.id, actorUserId: auth.actorUserId }) };
  } catch (error) {
    if (error instanceof PipeBrandError) return { error: NextResponse.json({ error: error.message }, { status: 404 }) };
    throw error;
  }
}

export async function GET(request: Request): Promise<NextResponse> {
  const found = await brandOf(request, new URL(request.url).searchParams.get("brand")?.trim() ?? "");
  if ("error" in found) return found.error;
  const rows = await withBrandDataTransaction(found.context, (tx) =>
    tx.showrunnerVideoStatus.findMany({
      where: { brandId: found.brand.id, holdRequestedAt: { not: null } },
      orderBy: { holdRequestedAt: "asc" },
      take: 20,
      select: { batch: true, project: true, held: true, holdRequestedAt: true },
    }),
  );
  return NextResponse.json({
    requests: rows.map((row) => ({
      batch: row.batch,
      project: row.project,
      held: row.held,
      holdRequestedAt: row.holdRequestedAt,
    })),
  });
}

export async function POST(request: Request): Promise<NextResponse> {
  const body = (await request.json().catch(() => null)) as { brand?: unknown; batch?: unknown; held?: unknown } | null;
  const found = await brandOf(request, typeof body?.brand === "string" ? body.brand.trim() : "");
  if ("error" in found) return found.error;
  const batch = typeof body?.batch === "string" ? body.batch.trim() : "";
  if (!/^[A-Za-z0-9-]{1,60}$/.test(batch)) {
    return NextResponse.json({ error: "batch is required." }, { status: 400 });
  }
  if (body?.held !== undefined && typeof body.held !== "boolean") {
    return NextResponse.json({ error: "held must be true or false." }, { status: 400 });
  }
  const saved = await withBrandDataTransaction(found.context, (tx) =>
    tx.showrunnerVideoStatus.updateMany({
      where: { brandId: found.brand.id, batch },
      data: typeof body?.held === "boolean" ? { holdRequestedAt: null, held: body.held } : { holdRequestedAt: null },
    }),
  );
  if (saved.count === 0) return NextResponse.json({ error: "No such video." }, { status: 404 });
  return NextResponse.json({ saved: true });
}
