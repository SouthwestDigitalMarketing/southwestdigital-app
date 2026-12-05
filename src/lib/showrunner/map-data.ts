import "server-only";

import type { Prisma } from "@prisma/client";
import { requireStaffBrandOrThrow } from "@/lib/brands/staff";
import { showChannelBrand } from "@/lib/showrunner/channel-brand";
import { onePerEpisode } from "@/lib/showrunner/load";
import { createBrandDataContext, withBrandDataTransaction, type BrandDataContext } from "@/lib/tenancy/context";
import { getTopVideos } from "@/lib/youtube/analytics";
import { getYouTubeRefreshToken } from "@/lib/youtube/credentials";
import { youtubeSampleMode } from "@/lib/youtube/devSample";
import { getChannelUploads, getVideoPrivacy } from "@/lib/youtube/uploads";
import {
  buildChannelMap,
  gapsFor,
  modelTagger,
  parseChannelMap,
  starterMap,
  withTotals,
  youtubeId,
  type ChannelMap,
  type KnownVideo,
  type TopicGap,
} from "./channel-map";
import { DEMAND_DEADLINE_MS, demandUsable, fetchSearchDemand, parseSearchDemand, type SearchDemand } from "./search-demand";

/** Older than this, the map and demand show as stale (Tom: weekly). */
export const MAP_STALE_MS = 7 * 24 * 60 * 60_000;

export type MapData = {
  /** The saved live map, or the starter map (at: null) before the first refresh. Topic demand always from [demand]. */
  map: ChannelMap;
  demand: SearchDemand | null;
  gaps: TopicGap[];
  /** Map or demand missing, or older than 7 days. */
  stale: boolean;
};

export type MapRefresh = "demand" | "map" | "all";

/** Staff only; the channel's brand (The Real Estate Bookkeeper for Lochside), like the other Showrunner routes. */
export async function mapContext(): Promise<{ context: BrandDataContext; slug: string }> {
  const { brand: active, dataContext } = await requireStaffBrandOrThrow();
  const brand = await showChannelBrand(active);
  return { context: createBrandDataContext({ brandId: brand.id, actorUserId: dataContext.actorUserId }), slug: brand.slug };
}

const isStale = (at: string | null | undefined, now: number) => !at || !(now - Date.parse(at) < MAP_STALE_MS);

/** Shapes saved JSON for pages and routes. */
export function mapDataFrom(saved: { channelMap: unknown; searchDemand: unknown }, now = Date.now()): MapData {
  const demand = parseSearchDemand(saved.searchDemand);
  const stored = parseChannelMap(saved.channelMap);
  const map = stored ? withTotals(stored, demand) : starterMap(demand);
  return { map, demand, gaps: gapsFor(map, demand), stale: isStale(map.at, now) || isStale(demand?.at, now) };
}

/** The saved map data for the channel's brand; read only. */
export async function loadMapData(context: BrandDataContext): Promise<MapData> {
  const row = await withBrandDataTransaction(context, (tx) =>
    tx.showrunnerStudio.findUnique({ where: { brandId: context.brandId }, select: { channelMap: true, searchDemand: true } }),
  );
  return mapDataFrom({ channelMap: row?.channelMap ?? null, searchDemand: row?.searchDemand ?? null });
}

/** Creates the studio row when the brand has none yet (like the weekly push). */
export async function ensureStudio(context: BrandDataContext): Promise<void> {
  await withBrandDataTransaction(context, (tx) =>
    tx.showrunnerStudio.upsert({ where: { brandId: context.brandId }, create: { brandId: context.brandId }, update: {} }),
  );
}

type StatusRow = { batch: string; project: string | null; title: string | null; url: string | null; visibility: string | null };

/**
 * Every video SWapp knows is on YouTube: ripley's status rows with a link, then the YouTube connection's uploads with
 * lifetime views (these win on a match). Dev sample numbers are invented, so sample mode skips YouTube.
 */
async function knownVideos(context: BrandDataContext, slug: string): Promise<KnownVideo[]> {
  const { statuses, theme } = await withBrandDataTransaction(context, async (tx) => ({
    statuses: await tx.showrunnerVideoStatus.findMany({
      where: { brandId: context.brandId, url: { not: null } },
      select: { batch: true, project: true, title: true, url: true, visibility: true },
      orderBy: { batch: "desc" },
      take: 400,
    }),
    theme: await tx.brandTheme.findUnique({ where: { brandId: context.brandId }, select: { youtubeChannelId: true } }),
  }));
  const known: KnownVideo[] = [];
  for (const row of onePerEpisode<StatusRow>(statuses)) {
    const title = (row.title ?? row.project ?? "").trim();
    if (!title || !row.url) continue;
    known.push({ id: youtubeId(row.url), title, url: row.url, views: null, published: row.visibility === "public" });
  }

  if (!theme?.youtubeChannelId || youtubeSampleMode()) return known;
  try {
    const refreshToken = await getYouTubeRefreshToken(context.brandId, slug);
    if (!refreshToken) return known;
    const uploads = await getChannelUploads(theme.youtubeChannelId, refreshToken);
    const oldest = uploads.at(-1)?.publishedAt.slice(0, 10) || "2010-01-01";
    const today = new Date().toISOString().slice(0, 10);
    let views = new Map<string, number>();
    try {
      views = new Map((await getTopVideos(theme.youtubeChannelId, refreshToken, oldest, today, 200)).map((row) => [row.videoId, row.views]));
    } catch (error) {
      console.warn("[showrunner/map] YouTube views skipped:", error instanceof Error ? error.message : error);
    }
    // Uploads include unlisted and private videos: only YouTube's privacyStatus says public. Without it, a status
    // row decides, and an upload with neither counts as not public.
    let privacy: Map<string, string> | null = null;
    try {
      privacy = await getVideoPrivacy(uploads.map((upload) => upload.videoId), refreshToken);
    } catch (error) {
      console.warn("[showrunner/map] YouTube privacy skipped:", error instanceof Error ? error.message : error);
    }
    const visibility = new Map(known.filter((video) => video.id).map((video) => [video.id!, video.published]));
    for (const upload of uploads) {
      const status = privacy?.get(upload.videoId);
      known.push({
        id: upload.videoId,
        title: upload.title,
        url: `https://www.youtube.com/watch?v=${upload.videoId}`,
        // Lifetime views when Analytics has the video; null (unknown), never 0, when it does not.
        views: views.get(upload.videoId) ?? null,
        published: status ? status === "public" : (visibility.get(upload.videoId) ?? false),
      });
    }
  } catch (error) {
    console.warn("[showrunner/map] YouTube uploads skipped:", error instanceof Error ? error.message : error);
  }
  return known;
}

/**
 * Recomputes and saves. "map": the channel map (one model call for new videos); "demand": search demand from the
 * map's topics (~300 autocomplete requests, about a minute); "all": map first, then demand from its topics.
 * Network work happens outside the database transaction.
 */
export type MapRefreshResult = MapData & {
  tagged?: number;
  untagged?: number;
  /** "all" only: the search refresh found nothing usable (blocked or down); the saved searches were kept. */
  demandFailed?: boolean;
  /** The saved searches stopped early (time limit or failures): some phrases may be missing. */
  demandIncomplete?: boolean;
};

/** The whole refresh must end well inside the route's 300 s. */
const REFRESH_BUDGET_MS = 240_000;

export async function refreshMapData(context: BrandDataContext, slug: string, what: MapRefresh): Promise<MapRefreshResult> {
  const started = Date.now();
  const saved = await withBrandDataTransaction(context, (tx) =>
    tx.showrunnerStudio.findUnique({ where: { brandId: context.brandId }, select: { channelMap: true, searchDemand: true } }),
  );
  let map = parseChannelMap(saved?.channelMap ?? null);
  let demand = parseSearchDemand(saved?.searchDemand ?? null);
  let tagged: number | undefined;
  let untagged: number | undefined;
  let demandFailed: boolean | undefined;
  let fresh = false;

  if (what === "map" || what === "all") {
    const built = await buildChannelMap({ known: await knownVideos(context, slug), previous: map, demand, tag: modelTagger() });
    map = built.map;
    tagged = built.tagged;
    untagged = built.untagged;
  }
  if (what === "demand" || what === "all") {
    const deadlineMs = Math.max(30_000, Math.min(DEMAND_DEADLINE_MS, REFRESH_BUDGET_MS - (Date.now() - started)));
    const found = await fetchSearchDemand((map ?? starterMap()).topics.map((topic) => topic.name), { deadlineMs });
    if (demandUsable(found)) {
      demand = found;
      fresh = true;
    } else {
      // Keep the last good searches. A searches-only refresh fails (502); "all" still saves the map.
      console.warn(`[showrunner/map] search refresh unusable: ${found.terms.length} terms, ${found.failed} of ${found.asked ?? "?"} failed`);
      if (what === "demand") throw new Error("Search demand refresh found nothing usable.");
      demandFailed = true;
    }
  }
  const current = map ? withTotals(map, demand) : null;

  const data: { channelMap?: Prisma.InputJsonValue; searchDemand?: Prisma.InputJsonValue } = {};
  // After a demand-only refresh, a saved map is saved again so its topic demand follows the new terms.
  if (current) data.channelMap = current as unknown as Prisma.InputJsonValue;
  if (demand && fresh) data.searchDemand = demand as unknown as Prisma.InputJsonValue;
  await withBrandDataTransaction(context, (tx) =>
    tx.showrunnerStudio.upsert({ where: { brandId: context.brandId }, create: { brandId: context.brandId, ...data }, update: data }),
  );
  return {
    ...mapDataFrom({ channelMap: current, searchDemand: demand }),
    tagged,
    untagged,
    ...(demandFailed ? { demandFailed } : {}),
    ...(demand?.incomplete ? { demandIncomplete: true } : {}),
  };
}
