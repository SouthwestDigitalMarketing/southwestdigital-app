import Link from "next/link";
import { SCORE_LABELS, SCORE_TEXT_CLASS, scoreText, scoreTone, type Score, type Scores } from "@/lib/showrunner/scores";

// Labels are not shown (Tom, 2026-12-06); each number's name is in its aria-label and its tooltip.
function Part({ label, score, href, aria }: { label: string; score: Score; href: string; aria: string }) {
  return (
    <Link href={href} aria-label={aria} title={label} className="rounded-lg px-1 py-1 hover:bg-slate-100/70">
      <b className={`text-3xl font-extrabold leading-none tracking-tight tabular-nums sm:text-4xl ${SCORE_TEXT_CLASS[scoreTone(score.value)]}`}>
        {scoreText(score)}
      </b>
    </Link>
  );
}

/**
 * The score row on every phase (Tom, 2026-12-05; restyled 2026-12-06: prominent, tall bold numbers, and no card so it
 * does not compete with the panel below): Spark · Idea · Hook · Open · Body, then Total set apart by a line; centered (Tom, 2026-12-06). Each number is a
 * link: Hook opens Improve hook on the Hook screen, Open and Body open Improve script on the Script screen, Total
 * opens the Score breakdown. Green 80+, yellow 60-79, red under 60; "~" = estimate, none = real, "–" = not scored.
 */
export function ScoreBar({ scores, href }: { scores: Scores; href: string }) {
  // [href] is the Score page (/showrunner/video/<id>/score?...); the video page is the part before /score.
  const base = href.replace(/\/score(?:\?.*)?$/, "");
  const real = scores.total.real;
  const kind = (score: Score) => (score.value === null ? "not scored" : score.real ? "real score" : "estimate");
  return (
    <div className="flex items-center justify-center gap-3 sm:gap-8">
      <Part
        label={SCORE_LABELS.spark}
        score={scores.spark}
        href={`${base}?phase=ideas`}
        aria={`Spark ${scoreText(scores.spark)}, ${kind(scores.spark)}. Johnny's checks`}
      />
      <Part
        label={SCORE_LABELS.idea}
        score={scores.idea}
        href={`${base}?phase=ideas&improve=1`}
        aria={`Idea ${scoreText(scores.idea)}, ${kind(scores.idea)}. Improve idea`}
      />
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
      <div className="border-l border-slate-200 pl-3 sm:pl-8">
        <Part
          label={SCORE_LABELS.total}
          score={scores.total}
          href={href}
          aria={`Score breakdown. ${real ? "Real score from the finished cut" : "Estimate"}: total ${scoreText(scores.total)}`}
        />
      </div>
    </div>
  );
}
