import "server-only";

import { DomainPurpose } from "@prisma/client";
import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getSourceTagClicksCumulative } from "@/lib/cloudflare/clickSnapshots";
import { getTopVideos } from "@/lib/youtube/analytics";
import { getYouTubeRefreshToken } from "@/lib/youtube/credentials";
import { getSourceTagVideos } from "@/lib/youtube/sourceTagVideos";
import { getVideoStats, type VideoStats } from "@/lib/youtube/uploads";

/**
 * Views and publish dates for the Videos list (Tom, 2026-12-06). Kept 5 minutes so quick refreshes stay instant and
 * the quota barely moves; an empty map when YouTube is not connected or does not answer (the list still shows).
 */
const cached = unstable_cache(
  async (brandId: string, slug: string, ids: string[]): Promise<[string, VideoStats][]> => {
    const refreshToken = await getYouTubeRefreshToken(brandId, slug);
    if (!refreshToken) return [];
    return [...(await getVideoStats(ids, refreshToken))];
  },
  ["showrunner-video-views"],
  { revalidate: 300 },
);

export async function loadVideoViews(brand: { id: string; slug: string }, ids: string[]): Promise<Map<string, VideoStats>> {
  if (!ids.length) return new Map();
  try {
    const theme = await prisma.brandTheme.findUnique({ where: { brandId: brand.id }, select: { youtubeChannelId: true } });
    if (!theme?.youtubeChannelId) return new Map();
    return new Map(await cached(brand.id, brand.slug, [...new Set(ids)].sort()));
  } catch {
    return new Map();
  }
}

export type PerformanceSignals = { attention: number | null; clicks: number | null };

/**
 * Watch time and link clicks per YouTube video id, for Best performing (performance.ts). YouTube Analytics (average
 * percent viewed, all time, 2-3 days behind) and the description short-link clicks (Cloudflare, on the links brand),
 * matched to videos through the links in their descriptions. Kept 30 minutes: both move slowly. Each part fails on
 * its own; an empty map when neither answers.
 */
const cachedSignals = unstable_cache(
  async (brandId: string, slug: string, linksId: string, linksSlug: string): Promise<[string, PerformanceSignals][]> => {
    const [theme, domain] = await Promise.all([
      prisma.brandTheme.findUnique({ where: { brandId }, select: { youtubeChannelId: true } }),
      prisma.brandDomain.findFirst({ where: { brandId: linksId, purpose: DomainPurpose.WEBSITE, isPrimary: true }, select: { hostname: true } }),
    ]);
    const channelId = theme?.youtubeChannelId;
    const refreshToken = channelId ? await getYouTubeRefreshToken(brandId, slug) : null;
    if (!channelId || !refreshToken) return [];
    const out = new Map<string, PerformanceSignals>();
    const signal = (id: string) => out.get(id) ?? { attention: null, clicks: null };
    const endDate = new Date(Date.now() - 3 * 86_400_000).toISOString().slice(0, 10);
    try {
      for (const row of await getTopVideos(channelId, refreshToken, "2020-01-01", endDate, 200)) {
        out.set(row.videoId, { ...signal(row.videoId), attention: row.views > 0 ? row.averageViewPercentage : null });
      }
    } catch (error) {
      console.warn("[showrunner/videos] watch time skipped:", error instanceof Error ? error.message : error);
    }
    if (domain?.hostname) {
      try {
        const [report, tags] = await Promise.all([
          getSourceTagClicksCumulative(linksId, linksSlug),
          getSourceTagVideos(channelId, refreshToken, domain.hostname, linksSlug),
        ]);
        const byTag = new Map(report.byTag.map((row) => [row.tag, row.clicks]));
        for (const [tag, video] of tags) out.set(video.videoId, { ...signal(video.videoId), clicks: byTag.get(tag) ?? 0 });
      } catch (error) {
        console.warn("[showrunner/videos] clicks skipped:", error instanceof Error ? error.message : error);
      }
    }
    return [...out];
  },
  ["showrunner-video-performance"],
  { revalidate: 1800 },
);

export async function loadPerformanceSignals(channel: { id: string; slug: string }, links: { id: string; slug: string }): Promise<Map<string, PerformanceSignals>> {
  try {
    return new Map(await cachedSignals(channel.id, channel.slug, links.id, links.slug));
  } catch {
    return new Map();
  }
}
