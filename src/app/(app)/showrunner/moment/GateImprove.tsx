"use client";

import { useActionState } from "react";
import { Sparkles } from "lucide-react";
import { PendingButton } from "@/components/showrunner/phases/PendingButton";
import { askAgain, type MomentFormState } from "./actions";

const START: MomentFormState = { error: null };

/**
 * Improve one check (Tom, 2026-12-06: "we need an improve for each one of those items"): asks Johnny for a new take
 * that keeps Tom's facts and changes the angle, plan or storyline so this check passes. The take refreshes in place.
 */
export function GateImprove({ id, note }: { id: string; note: string }) {
  const [state, action] = useActionState(askAgain, START);
  return (
    <form action={action} className="shrink-0">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="note" value={note} />
      <input type="hidden" name="kind" value="improve" />
      <PendingButton
        pendingText="Working…"
        className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
      >
        <Sparkles size={14} aria-hidden="true" /> Improve
      </PendingButton>
      {state.error ? <p role="alert" className="mt-1 text-xs text-rose-700">{state.error}</p> : null}
    </form>
  );
}
