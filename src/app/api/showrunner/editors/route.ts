import { NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/simpleRateLimit";
import { PipeBrandError, resolveBrand } from "@/lib/pipe/contacts";
import { checkStatusToken } from "@/lib/showrunner/video-status";
import { createBrandDataContext, withBrandDataTransaction } from "@/lib/tenancy/context";

export const dynamic = "force-dynamic";

/**
 * Run editors from the episode page (Tom, 2026-12-04). Same token as the video status push.
 * GET ?brand=<slug>: videos waiting for the editors.
 * POST { brand, batch, requestedAt }: the editors ran; clears the request unless Tom asked again since.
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
  if (!checkRateLimit("showrunner-editors", 60, 60_000).allowed) {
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
      where: { brandId: found.brand.id, editorsRequestedAt: { not: null } },
      orderBy: { editorsRequestedAt: "asc" },
      take: 10,
      select: { batch: true, project: true, editorsRequestedAt: true, editorsAsk: true },
    }),
  );
  return NextResponse.json({
    requests: rows.map((row) => ({
      batch: row.batch,
      project: row.project,
      requestedAt: row.editorsRequestedAt!.toISOString(),
      ...(row.editorsAsk ? { ask: row.editorsAsk } : {}),
    })),
  });
}

export async function POST(request: Request): Promise<NextResponse> {
  const body = (await request.json().catch(() => null)) as { brand?: unknown; batch?: unknown; requestedAt?: unknown } | null;
  const found = await brandOf(request, typeof body?.brand === "string" ? body.brand.trim() : "");
  if ("error" in found) return found.error;
  const batch = typeof body?.batch === "string" ? body.batch.trim() : "";
  const at = typeof body?.requestedAt === "string" ? new Date(body.requestedAt) : null;
  if (!/^[A-Za-z0-9-]{1,60}$/.test(batch) || !at || Number.isNaN(at.getTime())) {
    return NextResponse.json({ error: "batch and requestedAt are required." }, { status: 400 });
  }
  const cleared = await withBrandDataTransaction(found.context, (tx) =>
    tx.showrunnerVideoStatus.updateMany({
      where: { brandId: found.brand.id, batch, editorsRequestedAt: at },
      data: { editorsRequestedAt: null, editorsAsk: null },
    }),
  );
  return NextResponse.json({ cleared: cleared.count });
}
