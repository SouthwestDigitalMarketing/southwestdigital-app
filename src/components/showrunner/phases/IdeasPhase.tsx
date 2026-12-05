import { SEASON_GOAL_LINE } from "@/lib/showrunner/show-guidance";
import type { PhaseProps } from "./types";
import { IdeaCards } from "./ideas/IdeaCards";

/**
 * Phase 1: Ideas, the idea generator (Tom, 2026-12-05). What the show is going after, then Give me ideas: Johnny's 5
 * ideas from the show's goal and what already exists. Use this saves one as the brain dump and opens Idea. Nothing
 * else is saved (no idea lists).
 */
export function IdeasPhase({ ctx }: PhaseProps) {
  return (
    <div className="space-y-3">
      <section className="rounded-2xl border border-slate-200 bg-white p-4">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">What the show is going after</h2>
        <p className="mt-1 text-sm text-slate-800">{SEASON_GOAL_LINE}</p>
        <p className="mt-1 text-xs text-slate-500">For landlords first, bookkeepers second. Every video points to another one.</p>
      </section>
      <IdeaCards
        planId={ctx.planId}
        hasConcept={ctx.concept.trim() !== ""}
        planned={ctx.plan !== null}
        filmed={ctx.startedAt !== null || ctx.status !== null}
      />
    </div>
  );
}
