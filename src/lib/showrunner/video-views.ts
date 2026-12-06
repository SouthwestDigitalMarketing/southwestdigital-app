import "server-only";

import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getYouTubeRefreshToken } from "@/lib/youtube/credentials";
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
