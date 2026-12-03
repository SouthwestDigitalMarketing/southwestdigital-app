"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { createPlan, refinePlan, type PlanFormState } from "@/app/(app)/showrunner/plan/actions";

const start: PlanFormState = { error: null };

/** Counts the seconds while Johnny works, so the wait is honest (about 15 seconds on gpt-5.5). */
function Waiting({ label }: { label: string }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setSeconds((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return (
    <p role="status" className="mt-3 rounded-xl bg-sky-50 p-3 text-sm text-sky-950">
      {label} Usually about 15 seconds. <span className="tabular-nums">{seconds}s</span>
    </p>
  );
}

/** Tom types or dictates (phone keyboard mic) a rough concept; Johnny returns the plan. */
export function ConceptForm({ ideaId, initialConcept }: { ideaId?: string; initialConcept?: string } = {}) {
  const [state, action, pending] = useActionState(createPlan, start);
  return (
    <form action={action} className="rounded-2xl border border-slate-200 bg-white p-4">
      {ideaId ? <input type="hidden" name="ideaId" value={ideaId} /> : null}
      <label className="block">
        <span className="block text-lg font-semibold text-slate-900">What is the video about?</span>
        <span className="mt-1 block text-sm text-slate-600">A rough idea is enough. Tap the mic on your keyboard to talk it.</span>
        <textarea
          name="concept"
          required
          rows={4}
          maxLength={50000}
          defaultValue={initialConcept}
          placeholder="Invoice day: how we bill clients on the 1st and get paid fast"
          className="mt-3 w-full rounded-2xl border border-slate-200 bg-white p-3 text-base text-slate-900"
        />
      </label>
      <button
        type="submit"
        disabled={pending}
        className="mt-3 w-full rounded-full bg-slate-900 px-5 py-3 text-base font-semibold text-white disabled:bg-slate-400 sm:w-auto"
      >
        {pending ? "Planning…" : "Plan it"}
      </button>
      {pending ? <Waiting label="Johnny is planning your video." /> : null}
      {state.error && !pending ? <p role="alert" className="mt-3 text-sm text-rose-700">{state.error}</p> : null}
    </form>
  );
}

/** Refine by chat: "make it about agents", "shorter", "punchier opening". The whole plan is rewritten. */
export function RefineForm({ id }: { id: string }) {
  const [state, action, pending] = useActionState(refinePlan, start);
  const form = useRef<HTMLFormElement>(null);
  const [sent, setSent] = useState(0);
  useEffect(() => {
    if (!pending && sent > 0 && !state.error) form.current?.reset();
  }, [pending, sent, state.error]);
  return (
    <form ref={form} action={action} onSubmit={() => setSent((value) => value + 1)} className="rounded-2xl border border-slate-200 bg-white p-4">
      <input type="hidden" name="id" value={id} />
      <label className="block">
        <span className="block font-semibold text-slate-900">Change something</span>
        <textarea
          name="ask"
          required
          rows={2}
          maxLength={50000}
          placeholder="Shorter. Punchier opening. Make it about agents."
          className="mt-2 w-full rounded-2xl border border-slate-200 bg-white p-3 text-base text-slate-900"
        />
      </label>
      <button
        type="submit"
        disabled={pending}
        className="mt-2 w-full rounded-full bg-slate-900 px-5 py-3 text-base font-semibold text-white disabled:bg-slate-400 sm:w-auto"
      >
        {pending ? "Rewriting…" : "Rewrite the plan"}
      </button>
      {pending ? <Waiting label="Johnny is rewriting the plan." /> : null}
      {state.error && !pending ? <p role="alert" className="mt-3 text-sm text-rose-700">{state.error}</p> : null}
    </form>
  );
}
