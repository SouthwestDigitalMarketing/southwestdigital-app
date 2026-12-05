"use client";

import { useActionState } from "react";
import { planVideo, type PlanVideoState } from "@/app/(app)/showrunner/video/actions";
import { Waiting } from "./Waiting";

const start: PlanVideoState = { error: null };

/** Idea phase: Tom's brain dump, then Plan it (planVideo lands on the Hook phase). */
export function IdeaForm({ planId, concept, planned }: { planId: string; concept: string; planned: boolean }) {
  const [state, action, pending] = useActionState(planVideo, start);
  return (
    <form action={action} className="rounded-2xl border border-slate-200 bg-white p-4">
      <input type="hidden" name="id" value={planId} />
      <label className="block">
        <span className="block text-lg font-semibold text-slate-900">What&apos;s the video about?</span>
        <span className="mt-1 block text-sm text-slate-600">Say everything. Tap the mic on your keyboard to talk it.</span>
        <textarea
          name="concept"
          required
          minLength={5}
          rows={9}
          maxLength={50000}
          defaultValue={concept}
          placeholder="Invoice day: how we bill clients on the 1st and get paid fast"
          className="mt-3 w-full rounded-2xl border border-slate-200 bg-white p-3 text-base text-slate-900"
        />
      </label>
      {planned ? (
        <p className="mt-2 text-xs text-slate-500">Planning again makes a new plan and picks its first title. Your script stays as it is.</p>
      ) : null}
      <button
        type="submit"
        disabled={pending}
        className="mt-3 flex min-h-12 w-full items-center justify-center rounded-xl bg-[#ff0000] px-5 py-3 text-base font-semibold text-white disabled:opacity-50"
      >
        {pending ? "Planning…" : planned ? "Plan it again" : "Plan it"}
      </button>
      {pending ? (
        <Waiting label="Johnny is planning your video." hint="Usually about 15 seconds." />
      ) : (
        <p className="mt-2 text-center text-xs text-slate-500">Johnny writes the title options, first line and beats.</p>
      )}
      {state.error && !pending ? <p role="alert" className="mt-3 text-sm text-rose-700">{state.error}</p> : null}
    </form>
  );
}
