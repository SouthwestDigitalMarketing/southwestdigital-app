/**
 * Best performing (Tom, 2026-12-06): one 0-100 score per published video, from three things, each ranked against the
 * channel's other published videos (a percentile, so one huge video does not flatten the rest):
 * - reach: views per day since publishing, counting at least 7 days so a day-old video cannot top the list;
 * - attention: the average percent of the video people watched (YouTube Analytics, 2-3 days behind);
 * - business: clicks on the video's description link (Cloudflare short-link counts).
 * Weights 30 / 30 / 40: the point is talks and clients, not views. A part nobody has a number for (no analytics yet,
 * no clicks on any video) drops out and the others share its weight.
 */

export const PERFORMANCE_WEIGHTS = { reach: 0.3, attention: 0.3, business: 0.4 } as const;
export const MIN_DAYS = 7;
const DAY = 86_400_000;

export type PerformanceInput = {
  id: string;
  views: number | null;
  publishedAt: string | null;
  /** Average percent viewed, 0-100. */
  attention: number | null;
  /** Description-link clicks, all time. */
  clicks: number | null;
};

export type Part = keyof typeof PERFORMANCE_WEIGHTS;

export type Performance = {
  score: number;
  /** Each part's percentile, 0-1; null when the part had no number. */
  parts: Record<Part, number | null>;
  /** Plain words for the strong parts, e.g. "top in clicks, holds attention". */
  reason: string;
};

export function viewsPerDay(views: number | null, publishedAt: string | null, now: Date): number | null {
  if (views === null || !publishedAt) return null;
  const at = Date.parse(publishedAt);
  if (!Number.isFinite(at)) return null;
  return views / Math.max((now.getTime() - at) / DAY, MIN_DAYS);
}

/** Share of the other values this one beats (ties count half): 0 = lowest, 1 = highest. Null in, null out. */
function percentiles(values: (number | null)[]): (number | null)[] {
  const known = values.filter((value): value is number => value !== null);
  if (known.length === 0) return values.map(() => null);
  if (known.length === 1) return values.map((value) => (value === null ? null : 1));
  return values.map((value) => {
    if (value === null) return null;
    let below = 0;
    let same = 0;
    for (const other of known) {
      if (other < value) below += 1;
      else if (other === value) same += 1;
    }
    return (below + (same - 1) / 2) / (known.length - 1);
  });
}

const WORDS: Record<Part, [top: string, strong: string]> = {
  reach: ["top in views per day", "good reach"],
  attention: ["top in watch time", "holds attention"],
  business: ["top in clicks", "gets clicks"],
};

export function performanceScores(videos: PerformanceInput[], now = new Date()): Map<string, Performance> {
  const reach = percentiles(videos.map((video) => viewsPerDay(video.views, video.publishedAt, now)));
  const attention = percentiles(videos.map((video) => video.attention));
  // No clicks on any video yet says nothing about which is better: leave the part out.
  const anyClicks = videos.some((video) => (video.clicks ?? 0) > 0);
  const business = anyClicks ? percentiles(videos.map((video) => video.clicks ?? 0)) : videos.map(() => null);
  const out = new Map<string, Performance>();
  videos.forEach((video, at) => {
    const parts: Record<Part, number | null> = { reach: reach[at], attention: attention[at], business: business[at] };
    const used = (Object.keys(parts) as Part[]).filter((part) => parts[part] !== null);
    if (used.length === 0) return;
    const weight = used.reduce((sum, part) => sum + PERFORMANCE_WEIGHTS[part], 0);
    const score = Math.round((100 * used.reduce((sum, part) => sum + PERFORMANCE_WEIGHTS[part] * (parts[part] as number), 0)) / weight);
    const reason = used
      .filter((part) => (parts[part] as number) >= 0.67)
      .sort((a, b) => (parts[b] as number) - (parts[a] as number))
      .map((part) => WORDS[part][(parts[part] as number) >= 0.9 ? 0 : 1])
      .join(", ");
    out.set(video.id, { score, parts, reason });
  });
  return out;
}
