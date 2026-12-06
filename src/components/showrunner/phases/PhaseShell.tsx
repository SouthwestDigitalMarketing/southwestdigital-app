import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { scoresFor } from "@/lib/showrunner/scores";
import { JohnnyButton } from "./JohnnyButton";
import { PhaseGroups } from "./PhaseGroups";
import { PhaseSlider } from "./PhaseSlider";
import { ScoreBar } from "./ScoreBar";
import type { VideoPhaseContext } from "./types";

/** News for Johnny's red dot: ripley needs Tom on a change, or a change went wrong. */
function hasNews(ctx: VideoPhaseContext): boolean {
  const state = ctx.status?.changes?.state;
  return state === "waiting" || state === "error";
}

/**
 * The frame of every phase screen (Tom, 2026-12-05): back to Videos and the title, the score bar, the three group
 * tabs (Plan, Make, Ship), the slider with that group's steps, the phase itself, and Johnny's button. Phase components fill `children` only.
 */
export function PhaseShell({ ctx, children }: { ctx: VideoPhaseContext; children: React.ReactNode }) {
  const scoreHref = `/showrunner/video/${encodeURIComponent(ctx.planId)}/score?from=${ctx.phase}`;
  return (
    // data-no-swipe: Showrunner's SwipeBetweenTabs must not turn a sideways swipe here (the slider invites one) into
    // a jump to another tab.
    <div data-no-swipe className="w-full px-4 pb-28 pt-4 sm:px-8">
      <div className="flex min-h-10 items-center gap-2">
        <Link href="/showrunner/editor" className="-ml-1 inline-flex h-10 shrink-0 items-center gap-0.5 pr-1 text-sm font-semibold text-slate-600 hover:text-slate-900">
          <ChevronLeft size={18} aria-hidden="true" /> Videos
        </Link>
        <h1 className="min-w-0 flex-1 truncate text-base font-semibold text-slate-900">{ctx.title}</h1>
      </div>
      <div className="mt-2">
        <ScoreBar scores={scoresFor(ctx)} href={scoreHref} />
      </div>
      <div className="mt-4">
        <PhaseGroups planId={ctx.planId} active={ctx.phase} current={ctx.current} done={ctx.done} />
      </div>
      {/* The panel the group tab opens onto: the steps and the phase sit inside it. */}
      <div className="rounded-b-2xl border border-t-0 border-slate-200 bg-white p-3 sm:p-4">
        <PhaseSlider planId={ctx.planId} active={ctx.phase} done={ctx.done} />
        <div className="mt-4">{children}</div>
      </div>
      {ctx.batch ? (
        <p className="mt-6 text-center text-xs">
          <Link href={`/showrunner/editor/${encodeURIComponent(ctx.batch)}?tab=status`} className="inline-flex h-10 items-center font-semibold text-slate-500 underline">
            Old episode page
          </Link>
        </p>
      ) : null}
      <JohnnyButton planId={ctx.planId} phase={ctx.phase} news={hasNews(ctx)} />
    </div>
  );
}
