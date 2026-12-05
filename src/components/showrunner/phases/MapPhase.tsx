import type { PhaseProps } from "./types";

/**
 * Map, the first step of Plan (Tom, 2026-12-05): a look at the channel before picking an idea. It counts as done
 * whenever Spark is. Placeholder: another builder fills this body.
 */
export function MapPhase({ ctx }: PhaseProps) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-600" data-plan-id={ctx.planId}>
      The channel map shows up here soon.
    </section>
  );
}
