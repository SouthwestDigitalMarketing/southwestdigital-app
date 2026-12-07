"use client";

import { Suspense, useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { planVideo, type PlanVideoState } from "@/app/(app)/showrunner/video/actions";
import { applyIdeaCards, FIT_LOW, IDEA_PART_LABEL, IDEA_PARTS, ideaKey, type IdeaParts, type ImproveResult } from "@/lib/showrunner/improve";
import { SCORE_TEXT_CLASS, scoreTone } from "@/lib/showrunner/scores";
import { ImproveButton } from "../improve/ImproveButton";
import { ImproveSheet, type ImproveApply } from "../improve/ImproveSheet";
import { Waiting } from "./Waiting";

const start: PlanVideoState = { error: null };

/** The idea score as saved with the video (phases.estimate): the score, its parts, its words' key and top reason. */
export type SavedIdeaScore = { score?: number; parts?: IdeaParts; key?: string; reason?: string };
type Read = { score: number; parts?: IdeaParts; reason: string; key: string };

/** Under this the idea needs work first: Improve idea is the main button, Plan it says "anyway" (Tom, 2026-12-06). */
const READY = 70;

/**
 * Idea phase: Tom's brain dump, its idea score (Tom, 2026-12-06: five parts of 20, Fit to the goal first; scored once on
 * open, again on request after a change), Improve idea (fix cards for the low parts; the main button while the score is
 * under 70), then Plan it (planVideo lands on the Hook phase; "Plan it anyway" under 70, never blocked).
 */
export function IdeaForm({
  planId,
  concept,
  planned,
  title = "New video",
  canImprove = true,
  saved,
}: {
  planId: string;
  concept: string;
  planned: boolean;
  title?: string;
  /** False once the video is filmed: a better idea no longer changes it. */
  canImprove?: boolean;
  saved?: SavedIdeaScore;
}) {
  const [state, action, pending] = useActionState(planVideo, start);
  const [text, setText] = useState(concept);
  const [read, setRead] = useState<Read | null>(
    saved?.score !== undefined && saved.key ? { score: saved.score, parts: saved.parts, reason: saved.reason ?? "", key: saved.key } : null,
  );
  const router = useRouter();
  const [scoring, setScoring] = useState(false);
  const [scoreError, setScoreError] = useState<string | null>(null);
  const current = ideaKey(text);
  const fresh = read !== null && read.key === current;

  // Johnny scores the idea against the goal (improve route, saved with the video). Once on open when the words have
  // no score yet; again when Tom asks after changing them.
  function score(words: string) {
    setScoring(true);
    setScoreError(null);
    fetch("/api/showrunner/improve", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ planId, phase: "idea", concept: words }),
    })
      .then(async (response) => {
        const body = (await response.json().catch(() => null)) as (ImproveResult & { error?: string }) | null;
        if (!response.ok || !body || typeof body.score !== "number") throw new Error(body?.error ?? "Johnny could not score it.");
        setRead({ score: body.score, parts: body.parts, reason: body.reasons[0]?.text ?? "", key: ideaKey(words) });
        // The route saved the words and the score: refresh so the score row at the top shows it too.
        router.refresh();
      })
      .catch((error: unknown) => setScoreError(error instanceof Error ? error.message : "Johnny could not score it."))
      .finally(() => setScoring(false));
  }
  useEffect(() => {
    // A callback (not a direct setState in the effect): score when the step opens and the words have no score yet.
    if (canImprove && concept.trim().length >= 5 && !(saved?.key && saved.key === ideaKey(concept))) void Promise.resolve().then(() => score(concept));
    // Once, when the step opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const low = fresh && read.score < READY;
  const fitLow = fresh && read.parts?.fit !== undefined && read.parts.fit < FIT_LOW;
  const notes = [
    planned
      ? "Apply changes the words in your idea. Your plan stays as it is until you tap Plan it again."
      : "Apply changes the words in your idea. Then tap Plan it.",
  ];
  // Taking fixes rewrites the box, then Johnny scores the new words at once (saving them, and the top row follows).
  const apply: ImproveApply = async (result, taken) => {
    if (taken.size === 0) return null;
    const next = applyIdeaCards(text, result.cards, taken);
    setText(next);
    score(next);
    return null;
  };
  return (
    <form action={action}>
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
        <div className="mt-3" aria-live="polite">
          {scoring ? (
            <p className="text-sm text-slate-500">Johnny is scoring the idea against the goal…</p>
          ) : fresh ? (
            <div className="space-y-1">
              <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className={`text-2xl font-extrabold tabular-nums ${SCORE_TEXT_CLASS[scoreTone(read.score)]}`}>Idea {read.score}</span>
                {read.parts ? (
                  <span className="text-xs text-slate-500">
                    {IDEA_PARTS.map((part) => (
                      <span key={part} className={`mr-2 whitespace-nowrap ${(read.parts?.[part] ?? 20) < FIT_LOW ? "font-semibold text-rose-700" : ""}`}>
                        {IDEA_PART_LABEL[part]} {read.parts?.[part] ?? "–"}/20
                      </span>
                    ))}
                  </span>
                ) : null}
              </p>
              {read.reason ? (
                <p className={`text-sm ${fitLow ? "font-semibold text-rose-800" : "text-slate-700"}`}>
                  {fitLow ? "Doesn’t serve the goal yet: " : read.score < 80 ? "Holding it back: " : ""}
                  {read.reason}
                </p>
              ) : null}
            </div>
          ) : read || concept.trim() !== text.trim() ? (
            text.trim().length >= 5 ? (
              <button type="button" onClick={() => score(text)} className="text-sm font-semibold text-slate-700 underline underline-offset-2">
                Idea changed · score it again
              </button>
            ) : null
          ) : null}
          {scoreError ? <p role="alert" className="mt-1 text-sm text-rose-700">{scoreError}</p> : null}
        </div>
      ) : null}
      {canImprove ? (
        <div className="mt-2">
          <Suspense>
            <ImproveButton
              primary={low}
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
        className={`mt-3 flex min-h-12 w-full items-center justify-center rounded-xl px-5 py-3 text-base font-semibold disabled:opacity-50 ${
          low ? "border border-slate-300 bg-white text-slate-800" : "bg-[#ff0000] text-white"
        }`}
      >
        {pending ? "Planning…" : planned ? "Plan it again" : low ? "Plan it anyway" : "Plan it"}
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
