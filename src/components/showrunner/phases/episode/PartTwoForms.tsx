"use client";

import { useActionState, useState } from "react";
import { addNote, reportResult, type EpisodeFormState } from "@/app/(app)/showrunner/video/episode-actions";
import { OUTCOMES, OUTCOME_LABEL, type Outcome } from "@/lib/showrunner/episode";
import { PendingButton } from "../PendingButton";

const START: EpisodeFormState = { error: null };

/** A note while doing the plan. */
export function NoteForm({ planId }: { planId: string }) {
  const [state, action] = useActionState(addNote, START);
  return (
    <form action={action} className="mt-2 flex gap-2">
      <input type="hidden" name="planId" value={planId} />
      <label htmlFor={`note-${planId}`} className="sr-only">Add a note</label>
      <input
        id={`note-${planId}`}
        name="note"
        maxLength={1000}
        placeholder="Fill plug is on the side of the transmission."
        className="min-h-11 min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400"
      />
      <PendingButton pendingText="…" className="min-h-11 shrink-0 rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-800">
        Add note
      </PendingButton>
      {state.error ? <p role="alert" className="text-sm text-rose-700">{state.error}</p> : null}
    </form>
  );
}

/** Did it work? Yes, Partly or No, and what happened in Tom's words. No and Partly are fine Part 2s. */
export function ResultForm({ planId }: { planId: string }) {
  const [state, action] = useActionState(reportResult, START);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="planId" value={planId} />
      <fieldset>
        <legend className="text-lg font-semibold text-slate-900">Did it work?</legend>
        <div className="mt-2 grid grid-cols-3 gap-2">
          {OUTCOMES.map((one) => (
            <label
              key={one}
              className={`flex min-h-11 cursor-pointer items-center justify-center rounded-xl border text-sm font-semibold ${
                outcome === one ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 bg-white text-slate-800"
              }`}
            >
              <input type="radio" name="outcome" value={one} className="sr-only" checked={outcome === one} onChange={() => setOutcome(one)} />
              {OUTCOME_LABEL[one]}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="block">
        <span className="text-sm font-semibold text-slate-700">What happened, in your words</span>
        <textarea
          name="text"
          rows={4}
          maxLength={4000}
          placeholder="Did it work? What did you find?"
          className="mt-1 block w-full rounded-xl border border-slate-300 bg-white p-3 text-sm text-slate-900 placeholder:text-slate-400"
        />
      </label>
      {state.error ? <p role="alert" className="text-sm font-semibold text-rose-700">{state.error}</p> : null}
      <PendingButton
        pendingText="Johnny is reading it…"
        className="flex min-h-12 w-full items-center justify-center rounded-xl bg-[#ff0000] px-4 text-base font-semibold text-white hover:bg-red-700"
      >
        Done · tell Johnny
      </PendingButton>
      <p className="text-center text-xs text-slate-500">“No” or “Partly” is a fine Part 2. Johnny never writes the result for you.</p>
    </form>
  );
}
