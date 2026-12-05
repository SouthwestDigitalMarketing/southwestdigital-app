import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { SCORE_LABELS, SCORE_TEXT_CLASS, scoreText, scoreTone, type Score, type Scores } from "@/lib/showrunner/scores";

function Part({ label, score }: { label: string; score: Score }) {
  return (
    <span className="whitespace-nowrap">
      {label} <b className={`font-bold tabular-nums ${SCORE_TEXT_CLASS[scoreTone(score.value)]}`}>{scoreText(score)}</b>
    </span>
  );
}

/**
 * The small score bar on every phase (Tom, 2026-12-05): "Hook 88 · Open 71 · Body 64 · Total 74 ›", opening the
 * Score breakdown. Green 80+, yellow 60-79, red under 60; "~" = estimate, none = real, "–" = not scored.
 */
export function ScoreBar({ scores, href }: { scores: Scores; href: string }) {
  const real = scores.total.real;
  return (
    <Link
      href={href}
      aria-label={`Score breakdown. ${real ? "Real score from the finished cut" : "Estimate"}: total ${scoreText(scores.total)}`}
      className="flex min-h-10 items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600 hover:border-slate-400"
    >
      <Part label={SCORE_LABELS.hook} score={scores.hook} />
      <Part label={SCORE_LABELS.open} score={scores.open} />
      <Part label={SCORE_LABELS.body} score={scores.body} />
      <span className="ml-auto flex items-center gap-0.5">
        <Part label={SCORE_LABELS.total} score={scores.total} />
        <ChevronRight size={14} aria-hidden="true" className="text-slate-400" />
      </span>
    </Link>
  );
}
