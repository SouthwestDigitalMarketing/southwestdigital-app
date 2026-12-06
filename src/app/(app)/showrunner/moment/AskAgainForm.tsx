"use client";

import { useActionState } from "react";
import { PendingButton } from "@/components/showrunner/phases/PendingButton";
import { MOMENT_NOTE_MAX } from "@/lib/showrunner/editorial";
import { askAgain, type MomentFormState } from "./actions";

const START: MomentFormState = { error: null };

/** Answer Johnny's question, push back on his angle, or tell him what happened since. */
export function AskAgainForm({ id }: { id: string }) {
  const [state, action] = useActionState(askAgain, START);
  return (
    <form action={action} className="mt-6 space-y-2 border-t border-slate-200 pt-4">
      <input type="hidden" name="id" value={id} />
      <label htmlFor="again-note" className="block text-sm font-semibold text-slate-700">Tell Johnny more</label>
      <textarea
        id="again-note"
        name="note"
        rows={3}
        maxLength={MOMENT_NOTE_MAX}
        placeholder="The client said yes to filming. Or: what happened since."
        className="block w-full rounded-xl border border-slate-300 bg-white p-3 text-sm text-slate-900 placeholder:text-slate-400"
      />
      {state.error ? <p role="alert" className="text-sm font-semibold text-rose-700">{state.error}</p> : null}
      <PendingButton
        pendingText="Johnny is thinking…"
        className="flex min-h-11 w-full items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800"
      >
        Ask Johnny again
      </PendingButton>
    </form>
  );
}
