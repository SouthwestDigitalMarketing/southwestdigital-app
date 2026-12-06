"use client";

import { useActionState } from "react";
import { PendingButton } from "@/components/showrunner/phases/PendingButton";
import { MOMENT_TEXT_MAX } from "@/lib/showrunner/editorial";
import { captureMoment, type MomentFormState } from "./actions";

const START: MomentFormState = { error: null };

/** The capture box. Johnny's take takes 10-30 seconds; the button says so while it runs. */
export function CaptureForm({ forPlan }: { forPlan: string | null }) {
  const [state, action] = useActionState(captureMoment, START);
  return (
    <form action={action} className="mt-4 space-y-3">
      {forPlan ? <input type="hidden" name="forPlan" value={forPlan} /> : null}
      <label htmlFor="moment-text" className="sr-only">What happened</label>
      <textarea
        id="moment-text"
        name="text"
        required
        rows={9}
        maxLength={MOMENT_TEXT_MAX}
        placeholder="An investor client called. Their lender wants statements by Friday for a closing…"
        className="block w-full rounded-2xl border border-slate-300 bg-white p-4 text-base leading-relaxed text-slate-900 placeholder:text-slate-400"
      />
      {state.error ? <p role="alert" className="text-sm font-semibold text-rose-700">{state.error}</p> : null}
      <PendingButton
        pendingText="Johnny is reading it…"
        className="flex min-h-12 w-full items-center justify-center rounded-xl bg-[#ff0000] px-4 text-base font-semibold text-white hover:bg-red-700"
      >
        Tell Johnny
      </PendingButton>
      <p className="text-center text-xs text-slate-500">Johnny says if it’s a story, which thread it fits, and how to tell it. Nothing is made until you say so.</p>
    </form>
  );
}
