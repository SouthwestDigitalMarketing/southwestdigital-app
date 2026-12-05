import type { VideoCard } from "@/components/showrunner/VideosInProgress";
import { productionItem } from "@/lib/showrunner/production";
import type { ReviewResults } from "@/lib/showrunner/review";
import type { PhasePublish, PhaseStatePatch } from "@/lib/showrunner/phases";

/**
 * Pure helpers for the last four phases (Build, Review, Publish, Results; Tom 2026-12-05). Everything shown comes
 * from ripley's status row or what Tom saved; nothing here makes up a number.
 */

export type BuildView =
  | { kind: "none" }
  | { kind: "built" }
  | {
      kind: "building";
      percent: number;
      label: string;
      stopped: boolean;
      waiting: boolean;
      minutesLeft: number | null;
      step: number | null;
      steps: number | null;
    };

/** Where ripley's build is, from the same numbers the production bar uses. */
export function buildView(video: VideoCard | null): BuildView {
  if (!video) return { kind: "none" };
  if (video.url) return { kind: "built" };
  const item = productionItem(video);
  if (!item) return { kind: "built" };
  const minutes = video.render?.minutesLeft;
  return {
    kind: "building",
    percent: Math.floor(Math.min(1, Math.max(0, item.progress)) * 100),
    label: item.label,
    stopped: item.stopped,
    waiting: item.waiting,
    minutesLeft: typeof minutes === "number" && minutes > 0 ? Math.round(minutes) : null,
    step: item.step,
    steps: item.steps,
  };
}

/** "a, b\nc" -> ["a", "b", "c"]: trimmed, no repeats (case-insensitive), at most 50 tags of 100 characters. */
export function parseTags(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of text.split(/[,\n]/)) {
    const tag = raw.trim().replace(/^#/, "").slice(0, 100).trim();
    if (!tag) continue;
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(tag);
    if (out.length >= 50) break;
  }
  return out;
}

export type PublishForm = { description: string; tags: string; category: string; language: string };

/** The Details form as a savePhaseState patch: an empty field removes the saved value (null). */
export function publishPatch(form: PublishForm): PhaseStatePatch {
  const description = form.description.trim().slice(0, 5000);
  const tags = parseTags(form.tags);
  const category = form.category.trim().slice(0, 60);
  const language = form.language.trim().slice(0, 20);
  return {
    publish: {
      description: description || null,
      tags: tags.length ? tags : null,
      category: category || null,
      language: language || null,
    },
  };
}

/** Saved publish details back into the form's strings. */
export function publishForm(saved: PhasePublish): PublishForm {
  return {
    description: saved.description ?? "",
    tags: (saved.tags ?? []).join(", "),
    category: saved.category ?? "",
    language: saved.language ?? "",
  };
}

/** YouTube's categories that fit this channel (the full list is longer; these are the ones Tom would pick). */
export const YOUTUBE_CATEGORIES = [
  "Education",
  "Howto & Style",
  "People & Blogs",
  "Science & Technology",
  "News & Politics",
  "Entertainment",
] as const;

export const YOUTUBE_LANGUAGES = [
  { value: "en", label: "English" },
  { value: "es", label: "Spanish" },
] as const;

export type ResultTile = { label: string; value: string | null; note: string };

const NOT_TRACKED = "Not tracked yet";

/**
 * The Results tiles. Views, retention and 30-second hold come from ripley's review (YouTube Analytics). Click rate
 * and watch-next clicks are not collected per video anywhere yet, so they say so instead of showing a number.
 */
export function resultTiles(results: ReviewResults | null): ResultTile[] {
  const real = results && !("waiting" in results) ? results : null;
  const pct = (value: number | null | undefined) => (typeof value === "number" ? `${Math.round(value)}%` : null);
  return [
    {
      label: "Views",
      value: real ? real.views.toLocaleString("en-US") : null,
      note: real ? "From YouTube" : "Waiting for YouTube",
    },
    { label: "Click rate", value: null, note: NOT_TRACKED },
    {
      label: "Stayed past 30 s",
      value: real ? pct(real.stillWatchingAt30s) : null,
      note: real ? (real.stillWatchingAt30s === null ? "YouTube has not reported it" : "From YouTube") : "Waiting for YouTube",
    },
    {
      label: "Watched on average",
      value: real ? pct(real.averagePercent) : null,
      note: real
        ? `${real.averageMinutes} min${real.typicalPercent !== null ? ` · your typical video ${Math.round(real.typicalPercent)}%` : ""}`
        : "Waiting for YouTube",
    },
    { label: "Clicked watch next", value: null, note: NOT_TRACKED },
  ];
}
