import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { SCORE_LABELS, SCORE_TEXT_CLASS, scoreText, scoreTone, type Score, type Scores } from "@/lib/showrunner/scores";

function Part({ label, score, href, aria }: { label: string; score: Score; href: string; aria: string }) {
  return (
    <Link href={href} aria-label={aria} className="inline-flex min-h-10 items-center whitespace-nowrap rounded-lg px-1.5 hover:bg-slate-100">
      {label}&nbsp;<b className={`font-bold tabular-nums ${SCORE_TEXT_CLASS[scoreTone(score.value)]}`}>{scoreText(score)}</b>
    </Link>
  );
}

/**
 * The small score bar on every phase (Tom, 2026-12-05): "Hook 88 · Open 71 · Body 64 · Total 74 ›". Each number is a
 * link: Hook opens Improve hook on the Hook screen, Open and Body open Improve script on the Script screen, Total
 * opens the Score breakdown. Green 80+, yellow 60-79, red under 60; "~" = estimate, none = real, "–" = not scored.
 */
export function ScoreBar({ scores, href }: { scores: Scores; href: string }) {
  // [href] is the Score page (/showrunner/video/<id>/score?...); the video page is the part before /score.
  const base = href.replace(/\/score(?:\?.*)?$/, "");
  const real = scores.total.real;
  const kind = (score: Score) => (score.value === null ? "not scored" : score.real ? "real score" : "estimate");
  return (
    <div className="flex min-h-10 items-center gap-1 rounded-xl border border-slate-200 bg-white px-1.5 py-0.5 text-xs text-slate-600">
      <Part
        label={SCORE_LABELS.hook}
        score={scores.hook}
        href={`${base}?phase=hook&improve=1`}
        aria={`Hook ${scoreText(scores.hook)}, ${kind(scores.hook)}. Improve hook`}
      />
      <Part
        label={SCORE_LABELS.open}
        score={scores.open}
        href={`${base}?phase=script&improve=1`}
        aria={`Open ${scoreText(scores.open)}, ${kind(scores.open)}. Improve script`}
      />
      <Part
        label={SCORE_LABELS.body}
        score={scores.body}
        href={`${base}?phase=script&improve=1`}
        aria={`Body ${scoreText(scores.body)}, ${kind(scores.body)}. Improve script`}
      />
      <Link
        href={href}
        aria-label={`Score breakdown. ${real ? "Real score from the finished cut" : "Estimate"}: total ${scoreText(scores.total)}`}
        className="ml-auto inline-flex min-h-10 items-center gap-0.5 whitespace-nowrap rounded-lg px-1.5 hover:bg-slate-100"
      >
        {SCORE_LABELS.total}&nbsp;<b className={`font-bold tabular-nums ${SCORE_TEXT_CLASS[scoreTone(scores.total.value)]}`}>{scoreText(scores.total)}</b>
        <ChevronRight size={14} aria-hidden="true" className="text-slate-400" />
      </Link>
    </div>
  );
}
