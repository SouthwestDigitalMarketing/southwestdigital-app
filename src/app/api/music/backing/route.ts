import { NextResponse } from "next/server";
import { PipeBrandError, resolveBrand } from "@/lib/pipe/contacts";
import { authenticateOperationsRequest } from "@/lib/operations/api";
import { createBrandDataContext, withBrandDataTransaction } from "@/lib/tenancy/context";

export const dynamic = "force-dynamic";

/**
 * Backing tracks built in Ardour on ripley (Tom, 2026-12-10). The song page asks for one; the agent reads
 * the queue here, builds and uploads it (Unlisted on YouTube), then reports back. Operations token.
 */
const STATUSES = ["building", "ready", "failed"] as const;

function unauthorized(status: number) {
  return NextResponse.json({ error: status === 503 ? "Operations API is not configured." : "Unauthorized." }, { status });
}

async function contextFor(brandSlug: string) {
  const actorUserId = process.env.PIPE_API_ACTOR_USER_ID ?? "";
  if (!actorUserId) throw new PipeBrandError("PIPE_API_ACTOR_USER_ID is not set.");
  const brand = await resolveBrand(brandSlug);
  return createBrandDataContext({ brandId: brand.id, actorUserId });
}

/** GET ?brand=<slug>: songs waiting for a backing track or being built, with what the build needs. */
export async function GET(request: Request) {
  const auth = authenticateOperationsRequest(request.headers.get("authorization"));
  if (!auth.ok) return unauthorized(auth.status);
  try {
    const context = await contextFor(new URL(request.url).searchParams.get("brand")?.trim() ?? "");
    const songs = await withBrandDataTransaction(context, (tx) => tx.musicSong.findMany({
      where: { brandId: context.brandId, backingStatus: { in: ["requested", "building"] } },
      orderBy: { backingRequestedAt: "asc" },
      select: { id: true, title: true, artist: true, key: true, numbersKey: true, tempo: true, feel: true, chart: true, countIn: true, chartDraft: true, backingStatus: true, backingRequestedAt: true, notes: true },
    }));
    return NextResponse.json({ songs });
  } catch (error) {
    if (error instanceof PipeBrandError) return NextResponse.json({ error: error.message }, { status: 400 });
    throw error;
  }
}

/** POST { brand, songId, status: building|ready|failed, backingUrl? (ready), note? }. */
export async function POST(request: Request) {
  const auth = authenticateOperationsRequest(request.headers.get("authorization"));
  if (!auth.ok) return unauthorized(auth.status);
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const songId = typeof body?.songId === "string" ? body.songId : "";
  const status = body?.status as (typeof STATUSES)[number];
  const backingUrl = typeof body?.backingUrl === "string" ? body.backingUrl.trim() : "";
  const note = typeof body?.note === "string" ? body.note.trim().slice(0, 500) : "";
  if (!songId || !STATUSES.includes(status)) return NextResponse.json({ error: "songId and status (building, ready or failed) are required." }, { status: 400 });
  if (status === "ready" && !/^https:\/\/(www\.)?(youtu\.be|youtube\.com)\//.test(backingUrl)) {
    return NextResponse.json({ error: "A ready track needs its YouTube link in backingUrl." }, { status: 400 });
  }
  try {
    const context = await contextFor(typeof body?.brand === "string" ? body.brand.trim() : "");
    const { count } = await withBrandDataTransaction(context, (tx) => tx.musicSong.updateMany({
      where: { id: songId, brandId: context.brandId },
      data: { backingStatus: status, backingNote: note, ...(status === "ready" ? { backingUrl, firstBarAt: null } : {}) },
    }));
    if (!count) return NextResponse.json({ error: "No such song." }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof PipeBrandError) return NextResponse.json({ error: error.message }, { status: 400 });
    throw error;
  }
}
