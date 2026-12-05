"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, RotateCcw } from "lucide-react";
import { liveImproveScore, toggleTaken, type ImprovePhase, type ImproveResult } from "@/lib/showrunner/improve";
import { Waiting } from "../script/Waiting";
import { FixCard, Num, Reasons, Sheet } from "./Sheet";

async function requestImprove(planId: string, phase: ImprovePhase, fresh: boolean, concept?: string): Promise<{ data: ImproveResult } | { error: string }> {
  try {
    const response = await fetch("/api/showrunner/improve", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ planId, phase, fresh, ...(concept !== undefined ? { concept } : {}) }),
    });
    const data = (await response.json().catch(() => null)) as (ImproveResult & { error?: string }) | null;
    if (!response.ok || !data || !Array.isArray(data.cards)) return { error: data?.error || "Johnny could not read it. Try again." };
    return { data };
  } catch {
    return { error: "Johnny could not be reached. Check the connection and try again." };
  }
}

const COPY: Record<ImprovePhase, { heading: string; sub: string; part: string; waiting: string; missing: string }> = {
  idea: {
    heading: "Improve idea",
    sub: "Johnny reads your brain dump before you plan it.",
    part: "Idea",
    waiting: "Johnny is reading your idea.",
    missing: "New: this adds a line to your idea.",
  },
  hook: {
    heading: "Improve hook",
    sub: "Johnny and the packaging editor read your title, thumbnail words and first line.",
    part: "Hook",
    waiting: "Johnny is reading your title.",
    missing: "New",
  },
};

export type ImproveApply = (result: ImproveResult, taken: ReadonlySet<string>, live: number) => Promise<string | null>;

/**
 * Improve idea / Improve hook (Tom, 2026-12-05). First "Why it's at N" (2-4 plain reasons), then 2-3 fix cards to
 * Take or Skip; the score moves as cards are taken (an estimate, ~). Apply hands the taken cards to [onApply], which
 * returns an error or null (then the sheet closes).
 */
export function ImproveSheet({
  planId,
  phase,
  title,
  concept,
  notes = [],
  onApply,
  onClose,
}: {
  planId: string;
  phase: ImprovePhase;
  title: string;
  /** Idea only: the brain dump as typed now. */
  concept?: string;
  /** Plain notes above the cards ("This changes the plan. ..."). */
  notes?: string[];
  onApply: ImproveApply;
  onClose: () => void;
}) {
  const copy = COPY[phase];
  const [result, setResult] = useState<ImproveResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [taken, setTaken] = useState<Set<string>>(new Set());
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  const [applying, setApplying] = useState(false);
  // The brain dump as it was when the sheet opened (typing behind the sheet cannot happen; it is modal).
  const [askedConcept] = useState(concept);

  const receive = useCallback((answer: { data: ImproveResult } | { error: string }) => {
    if ("error" in answer) setError(answer.error);
    else {
      setResult(answer.data);
      setTaken(new Set());
      setSkipped(new Set());
    }
    setLoading(false);
  }, []);

  const load = (fresh: boolean) => {
    setLoading(true);
    setError(null);
    void requestImprove(planId, phase, fresh, askedConcept).then(receive);
  };

  useEffect(() => {
    let live = true;
    void requestImprove(planId, phase, false, askedConcept).then((answer) => {
      if (live) receive(answer);
    });
    return () => {
      live = false;
    };
  }, [planId, phase, askedConcept, receive]);

  const cards = result?.cards ?? [];
  const visible = cards.filter((card) => !skipped.has(card.id));
  const live = result ? liveImproveScore(result.score, cards, taken) : null;
  const count = taken.size;

  async function apply() {
    if (!result || live === null) return;
    setApplying(true);
    setError(null);
    try {
      const failed = await onApply(result, taken, live);
      if (failed) setError(failed);
      else onClose();
    } catch {
      setError("Apply did not go through. Try again.");
    } finally {
      setApplying(false);
    }
  }

  const footer =
    result && live !== null && !loading ? (
      <>
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm text-slate-700">
          <span>
            Taken: <b>{count}</b>
          </span>
          <Num label={copy.part} value={live} real={result.real && count === 0} />
        </div>
        <button
          type="button"
          onClick={() => void apply()}
          disabled={applying}
          className="mt-2 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#ff0000] px-4 text-base font-semibold text-white disabled:opacity-50"
        >
          {applying ? <Loader2 size={18} className="animate-spin" aria-hidden="true" /> : null}
          {count === 0 ? "Save the score, no changes" : `Apply ${count} ${count === 1 ? "change" : "changes"}`}
        </button>
      </>
    ) : null;

  return (
    <Sheet id={`improve-${phase}-title`} kicker={`${title} · ${copy.part}`} heading={copy.heading} sub={copy.sub} onClose={onClose} footer={footer}>
      {loading ? <Waiting label={copy.waiting} hint="Usually under 30 seconds." /> : null}
      {error ? (
        <div role="alert" className="mt-2 rounded-xl bg-rose-50 p-3 text-sm text-rose-800">
          <p>{error}</p>
          {!result && !loading ? (
            <button type="button" onClick={() => load(false)} className="mt-2 min-h-10 rounded-full border border-rose-300 px-4 text-sm font-semibold">
              Try again
            </button>
          ) : null}
        </div>
      ) : null}
      {result && !loading ? (
        <>
          <Reasons
            heading={
              <>
                Why it&apos;s at {result.real ? result.score : `~${result.score}`}
              </>
            }
            reasons={result.reasons}
          />
          {notes.map((note) => (
            <p key={note} className="mb-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
              {note}
            </p>
          ))}
          {visible.length === 0 ? (
            <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-600">{cards.length === 0 ? "Johnny had no fixes to suggest." : "You skipped every card."}</p>
          ) : null}
          <ul className="space-y-3">
            {visible.map((card) => (
              <FixCard
                key={card.id}
                where={card.where}
                who={card.who}
                title={card.title}
                before={card.before}
                missing={copy.missing}
                after={card.after}
                points={`${copy.part} +${card.points}`}
                on={taken.has(card.id)}
                onTake={() => setTaken((current) => toggleTaken(cards, current, card.id, phase === "hook"))}
                onSkip={() => {
                  setSkipped((current) => new Set(current).add(card.id));
                  setTaken((current) => {
                    const next = new Set(current);
                    next.delete(card.id);
                    return next;
                  });
                }}
              />
            ))}
          </ul>
          {skipped.size > 0 ? (
            <button type="button" onClick={() => setSkipped(new Set())} className="mt-3 min-h-10 text-sm font-semibold text-slate-600 underline">
              Show {skipped.size} skipped
            </button>
          ) : null}
          <button type="button" onClick={() => load(true)} className="mt-3 flex min-h-10 items-center gap-1 text-sm font-semibold text-slate-600">
            <RotateCcw size={14} aria-hidden="true" /> Read it again
          </button>
          <p className="mt-1 text-[11px] text-slate-400">
            {result.real ? "The starting score is real, from the review of the finished video. " : ""}Scores with ~ are estimates. Read by {result.model}.
          </p>
        </>
      ) : null}
    </Sheet>
  );
}
