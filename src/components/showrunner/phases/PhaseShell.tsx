import Link from "next/link";
import { scoresFor } from "@/lib/showrunner/scores";
import { groupOf } from "@/lib/showrunner/phases";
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
 * The frame of every phase screen (Tom, 2026-12-05): the title (screen readers only), the score bar, the three group
 * tabs (Plan, Make, Ship), the slider with that group's steps, the phase itself, and Johnny's button. Phase components fill `children` only.
 */
export function PhaseShell({ ctx, children }: { ctx: VideoPhaseContext; children: React.ReactNode }) {
  const scoreHref = `/showrunner/video/${encodeURIComponent(ctx.planId)}/score?from=${ctx.phase}`;
  return (
    // data-no-swipe: Showrunner's SwipeBetweenTabs must not turn a sideways swipe here (the slider invites one) into
    // a jump to another tab.
    <div data-no-swipe className="w-full px-4 pb-28 pt-4 sm:px-8">
      {/* No back link and no visible title (Tom, 2026-12-06): the Videos tab above goes back; the scores lead. */}
      <h1 className="sr-only">{ctx.title}</h1>
      {ctx.episode ? (
        // Two-part episode (Tom, 2026-12-06): Part 1 is the problem, Part 2 the resolution; each is its own video.
        <nav aria-label="Episode" className="mb-2 flex justify-center gap-1.5">
          {([1, 2] as const).map((part) => {
            const id = part === 1 ? ctx.episode?.partOneId : ctx.episode?.partTwoId;
            const on = ctx.episode?.part === part;
            const name = part === 1 ? "Part 1 · Problem" : "Part 2 · Resolution";
            return on || !id ? (
              <span key={part} aria-current={on ? "page" : undefined} className={`rounded-full px-3 py-1.5 text-xs font-bold ${on ? "bg-slate-900 text-white" : "border border-slate-200 text-slate-400"}`}>
                {name}
              </span>
            ) : (
              <Link key={part} href={`/showrunner/video/${encodeURIComponent(id)}?phase=ideas`} className="rounded-full border border-slate-300 px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-50">
                {name}
              </Link>
            );
          })}
        </nav>
      ) : null}
      <div>
        <ScoreBar scores={scoresFor(ctx)} href={scoreHref} />
      </div>
      <div className="mt-4">
        <PhaseGroups planId={ctx.planId} active={ctx.phase} current={ctx.current} done={ctx.done} />
      </div>
      {/* The panel the group tab opens onto: the steps and the phase sit inside it. */}
      <div className="rounded-b-2xl border border-t-0 border-slate-300 bg-white p-3 sm:p-4">
        {/* A one-step tab (Hero's journey) has no steps to show. */}
        {groupOf(ctx.phase).steps.length > 1 ? <PhaseSlider planId={ctx.planId} active={ctx.phase} done={ctx.done} /> : null}
        <div className={groupOf(ctx.phase).steps.length > 1 ? "mt-4" : ""}>{children}</div>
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
