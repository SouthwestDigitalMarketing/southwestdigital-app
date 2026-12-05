import { NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimit } from "@/lib/simpleRateLimit";
import { ensureStudio, loadMapData, mapContext, refreshMapData } from "@/lib/showrunner/map-data";

export const dynamic = "force-dynamic";
// A demand refresh asks autocomplete ~300 times, gently (about a minute); "all" adds one model call.
export const maxDuration = 300;

/**
 * Map step (Tom, 2026-12-05): the live channel map and search demand for the channel's brand.
 * GET -> { map, demand, gaps, stale }. POST { refresh: "demand" | "map" | "all" } recomputes, saves and returns the
 * same shape plus { tagged, untagged } after a map refresh. Staff only.
 */
export async function GET() {
  let scope;
  try {
    scope = await mapContext();
  } catch {
    return NextResponse.json({ error: "Staff access required." }, { status: 403 });
  }
  await ensureStudio(scope.context);
  return NextResponse.json(await loadMapData(scope.context));
}

const postSchema = z.object({ refresh: z.enum(["demand", "map", "all"]) });

export async function POST(request: Request) {
  const body = postSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Say what to refresh: demand, map or all." }, { status: 400 });
  let scope;
  try {
    scope = await mapContext();
  } catch {
    return NextResponse.json({ error: "Staff access required." }, { status: 403 });
  }
  if (!checkRateLimit(`showrunner-map:${scope.context.actorUserId}`, 6, 60 * 60_000).allowed) {
    return NextResponse.json({ error: "Too many refreshes this hour. Try again later." }, { status: 429 });
  }
  try {
    return NextResponse.json(await refreshMapData(scope.context, scope.slug, body.data.refresh));
  } catch (error) {
    console.warn("[showrunner/map] refresh failed:", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "The map could not be refreshed. Try again." }, { status: 502 });
  }
}
