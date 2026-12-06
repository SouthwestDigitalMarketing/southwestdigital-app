import { REVIEW_SECTIONS, type ReviewItem, type VideoReview } from "./review";
import type { PhaseState } from "./phases";

/**
 * The score bar on every phase (Tom, 2026-12-05): Hook · Open · Body · Total. Real scores come from ripley's review
 * of the finished cut (the scorecard); before that, the estimate from the script (phases.estimate); else not scored.
 * Green 80+, yellow 60-79, red under 60. Estimates show "~", real scores do not, "–" means not scored.
 */
export type Score = { value: number | null; real: boolean };
/** idea: the idea score (Tom, 2026-12-06), always Johnny's estimate; the others follow the scorecard. */
export type Scores = { spark: Score; idea: Score; hook: Score; open: Score; body: Score; total: Score };
export const SCORE_PARTS = ["hook", "open", "body"] as const;
export type ScorePart = (typeof SCORE_PARTS)[number];
export const SCORE_LABELS: Record<ScorePart | "spark" | "idea" | "total", string> = { spark: "Spark", idea: "Idea", hook: "Hook", open: "Open", body: "Body", total: "Total" };

/** Scorecard section for each part: Title and thumbnail = Hook, Opening = Open, Middle and end = Body. */
const SECTION_FOR: Record<ScorePart, string> = {
  hook: "Title and thumbnail",
  open: "Opening",
  body: "Middle and end",
};

/** What scoresFor reads (a VideoPhaseContext fits). */
export type ScoresInput = { status: { review: VideoReview | null } | null; phases: PhaseState };

const NONE: Score = { value: null, real: false };

function percent(items: ReviewItem[]): number | null {
  const most = items.reduce((sum, item) => sum + item.max, 0);
  if (most <= 0) return null;
  return Math.round((100 * items.reduce((sum, item) => sum + item.points, 0)) / most);
}

/** The scorecard items in one part (empty when the review has none of that section). */
export function reviewItemsFor(review: VideoReview, part: ScorePart): ReviewItem[] {
  const ids = REVIEW_SECTIONS.find((s) => s.name === SECTION_FOR[part])?.ids ?? [];
  const byId = new Map(review.items.map((item) => [item.id, item]));
  return ids.map((id) => byId.get(id)).filter((item): item is ReviewItem => item !== undefined);
}

function estimate(value: number | undefined): Score {
  return typeof value === "number" && Number.isFinite(value) ? { value: Math.round(value), real: false } : NONE;
}

export function scoresFor(input: ScoresInput): Scores {
  const review = input.status?.review ?? null;
  if (review) {
    const part = (p: ScorePart): Score => {
      const value = percent(reviewItemsFor(review, p));
      return value === null ? NONE : { value, real: true };
    };
    const total = percent(review.items);
    return { spark: estimate(input.phases.estimate.spark), idea: estimate(input.phases.estimate.idea), hook: part("hook"), open: part("open"), body: part("body"), total: total === null ? NONE : { value: total, real: true } };
  }
  const e = input.phases.estimate;
  return { spark: estimate(e.spark), idea: estimate(e.idea), hook: estimate(e.hook), open: estimate(e.open), body: estimate(e.body), total: estimate(e.total) };
}

export type ScoreTone = "green" | "yellow" | "red" | "none";

export function scoreTone(value: number | null): ScoreTone {
  if (value === null) return "none";
  return value >= 80 ? "green" : value >= 60 ? "yellow" : "red";
}

/** "88" when real, "~88" when an estimate, "–" when not scored. */
export function scoreText(score: Score): string {
  if (score.value === null) return "–";
  return score.real ? String(score.value) : `~${score.value}`;
}

/** Tailwind text colors for the tones (on white). */
export const SCORE_TEXT_CLASS: Record<ScoreTone, string> = {
  green: "text-emerald-700",
  yellow: "text-amber-600",
  red: "text-rose-600",
  none: "text-slate-400",
};
export const SCORE_BAR_CLASS: Record<ScoreTone, string> = {
  green: "bg-emerald-500",
  yellow: "bg-amber-400",
  red: "bg-rose-500",
  none: "bg-slate-200",
};
