import "server-only";
import { z } from "zod";
import { getAccessToken } from "./analytics";
import { SAMPLE_REFRESH_TOKEN } from "./devSample";

export type ChannelUpload = { videoId: string; title: string; publishedAt: string; thumbnailUrl: string };

/** The channel's uploads playlist, newest first (public, unlisted and scheduled uploads alike). */
export async function getChannelUploads(channelId: string, refreshToken: string, limit = 200): Promise<ChannelUpload[]> {
  const accessToken = await getAccessToken(refreshToken);
  const headers = { Authorization: `Bearer ${accessToken}` };

  const chRes = await fetch(
    `https://www.googleapis.com/youtube/v3/channels?part=contentDetails&id=${encodeURIComponent(channelId)}`,
    { headers },
  );
  if (!chRes.ok) throw new Error(`YouTube channels API HTTP ${chRes.status}`);
  type ChJson = { items?: [{ contentDetails?: { relatedPlaylists?: { uploads?: string } } }] };
  const playlistId = ((await chRes.json()) as ChJson).items?.[0]?.contentDetails?.relatedPlaylists?.uploads;
  if (!playlistId) throw new Error("Could not resolve uploads playlist for channel.");

  const uploads: ChannelUpload[] = [];
  let pageToken: string | undefined;
  do {
    const params = new URLSearchParams({
      part: "snippet,contentDetails",
      playlistId,
      maxResults: "50",
      ...(pageToken ? { pageToken } : {}),
    });
    const res = await fetch(`https://www.googleapis.com/youtube/v3/playlistItems?${params}`, { headers });
    if (!res.ok) throw new Error(`YouTube playlistItems API HTTP ${res.status}`);
    type PlJson = {
      nextPageToken?: string;
      items?: Array<{
        snippet?: { title?: string };
        contentDetails?: { videoId?: string; videoPublishedAt?: string };
      }>;
    };
    const json = (await res.json()) as PlJson;
    for (const item of json.items ?? []) {
      const videoId = item.contentDetails?.videoId;
      if (!videoId) continue;
      uploads.push({
        videoId,
        title: item.snippet?.title ?? videoId,
        publishedAt: item.contentDetails?.videoPublishedAt ?? "",
        thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
      });
    }
    pageToken = json.nextPageToken;
  } while (pageToken && uploads.length < limit);

  return uploads
    .slice(0, limit)
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
}

const videoStatusSchema = z.object({
  items: z.array(z.object({ id: z.string(), status: z.object({ privacyStatus: z.string() }).partial().optional() })).default([]),
});

/**
 * privacyStatus ("public", "unlisted", "private") for each video id, 50 per call (videos.list part=status). Ids
 * YouTube does not return are missing from the map. Throws on an HTTP error or a bad shape.
 */
export async function getVideoPrivacy(videoIds: string[], refreshToken: string): Promise<Map<string, string>> {
  const accessToken = await getAccessToken(refreshToken);
  const headers = { Authorization: `Bearer ${accessToken}` };
  const out = new Map<string, string>();
  const ids = [...new Set(videoIds)];
  for (let i = 0; i < ids.length; i += 50) {
    const params = new URLSearchParams({ part: "status", id: ids.slice(i, i + 50).join(","), maxResults: "50" });
    const res = await fetch(`https://www.googleapis.com/youtube/v3/videos?${params}`, { headers });
    if (!res.ok) throw new Error(`YouTube videos API HTTP ${res.status}`);
    for (const item of videoStatusSchema.parse(await res.json()).items) {
      if (item.status?.privacyStatus) out.set(item.id, item.status.privacyStatus);
    }
  }
  return out;
}

const videoStatsSchema = z.object({
  items: z
    .array(
      z.object({
        id: z.string(),
        statistics: z.object({ viewCount: z.string() }).partial().optional(),
        snippet: z.object({ publishedAt: z.string() }).partial().optional(),
      }),
    )
    .default([]),
});

export type VideoStats = { views: number | null; publishedAt: string | null };

/**
 * Lifetime views and the publish time for each video id (Tom, 2026-12-06: views on the Videos list on every refresh).
 * videos.list part=statistics,snippet, 50 ids per call, 1 quota unit per call (free quota: 10,000 a day). Ids YouTube
 * does not return are missing from the map. Dev sample mode gives made-up counts so the list can be seen.
 */
export async function getVideoStats(videoIds: string[], refreshToken: string): Promise<Map<string, VideoStats>> {
  const ids = [...new Set(videoIds)];
  const out = new Map<string, VideoStats>();
  if (refreshToken === SAMPLE_REFRESH_TOKEN) {
    for (const id of ids) out.set(id, { views: 100 + ([...id].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) * 37) % 4900, publishedAt: null });
    return out;
  }
  const accessToken = await getAccessToken(refreshToken);
  const headers = { Authorization: `Bearer ${accessToken}` };
  for (let i = 0; i < ids.length; i += 50) {
    const params = new URLSearchParams({
      part: "statistics,snippet",
      id: ids.slice(i, i + 50).join(","),
      maxResults: "50",
      fields: "items(id,statistics/viewCount,snippet/publishedAt)",
    });
    const res = await fetch(`https://www.googleapis.com/youtube/v3/videos?${params}`, { headers, cache: "no-store" });
    if (!res.ok) throw new Error(`YouTube videos API HTTP ${res.status}`);
    for (const item of videoStatsSchema.parse(await res.json()).items) {
      const views = Number(item.statistics?.viewCount);
      out.set(item.id, { views: Number.isFinite(views) ? views : null, publishedAt: item.snippet?.publishedAt ?? null });
    }
  }
  return out;
}
