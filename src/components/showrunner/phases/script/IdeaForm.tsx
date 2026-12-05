"use client";

import { Suspense, useActionState, useState } from "react";
import { planVideo, type PlanVideoState } from "@/app/(app)/showrunner/video/actions";
import { applyIdeaCards } from "@/lib/showrunner/improve";
import { ImproveButton } from "../improve/ImproveButton";
import { ImproveSheet, type ImproveApply } from "../improve/ImproveSheet";
import { Waiting } from "./Waiting";

const start: PlanVideoState = { error: null };

/**
 * Idea phase: Tom's brain dump, Improve idea (fix cards that rewrite the brain dump; Tom then taps Plan it himself),
 * then Plan it (planVideo lands on the Hook phase).
 */
export function IdeaForm({
  planId,
  concept,
  planned,
  title = "New video",
  canImprove = true,
}: {
  planId: string;
  concept: string;
  planned: boolean;
  title?: string;
  /** False once the video is filmed: a better idea no longer changes it. */
  canImprove?: boolean;
}) {
  const [state, action, pending] = useActionState(planVideo, start);
  const [text, setText] = useState(concept);
  const notes = [
    planned
      ? "Apply changes the words in your idea. Your plan stays as it is until you tap Plan it again."
      : "Apply changes the words in your idea. Then tap Plan it.",
  ];
  const apply: ImproveApply = async (result, taken) => {
    if (taken.size > 0) setText((current) => applyIdeaCards(current, result.cards, taken));
    return null;
  };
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
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="Invoice day: how we bill clients on the 1st and get paid fast"
          className="mt-3 w-full rounded-2xl border border-slate-200 bg-white p-3 text-base text-slate-900"
        />
      </label>
      {canImprove ? (
        <div className="mt-2">
          <Suspense>
            <ImproveButton
              label="Improve idea"
              disabled={pending || text.trim().length < 5}
              sheet={(close) => <ImproveSheet planId={planId} phase="idea" title={title} concept={text} notes={notes} onApply={apply} onClose={close} />}
            />
          </Suspense>
        </div>
      ) : null}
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
