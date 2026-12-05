"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, RotateCcw } from "lucide-react";
import { liveScore, type ScriptAnalysis, type SuggestionCard } from "@/lib/showrunner/script-analyze";
import { scoreText, type Score } from "@/lib/showrunner/scores";
import { FixCard, Num, Reasons, Sheet, type ReasonRow } from "../improve/Sheet";
import { applyAnalysis } from "./actions";
import { Waiting } from "./Waiting";

async function requestAnalysis(planId: string, fresh: boolean): Promise<{ data: ScriptAnalysis } | { error: string }> {
  try {
    const response = await fetch("/api/showrunner/script-analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ planId, fresh }),
    });
    const data = (await response.json().catch(() => null)) as (ScriptAnalysis & { error?: string }) | null;
    if (!response.ok || !data || !Array.isArray(data.cards)) return { error: data?.error || "The editors could not read it. Try again." };
    return { data };
  } catch {
    return { error: "The editors could not be reached. Check the connection and try again." };
  }
}

const AREA_LABEL = { hook: "Hook", open: "Open", body: "Body" } as const;

/** What the Script screen knows before the editors read: the bar's Open and Body, and the review's reasons. */
export type ScriptImprove = { open: Score; body: Score; reasons: ReasonRow[] };

/** The review's reasons when ripley reviewed the cut, else the editors' notes on Open and Body. */
function scriptReasons(known: ReasonRow[], analysis: ScriptAnalysis): ReasonRow[] {
  if (known.length) return known.slice(0, 4);
  return [analysis.notes.open, analysis.notes.body].map((text) => text.trim()).filter(Boolean).map((text) => ({ text, source: "johnny" as const }));
}

/**
 * Improve script (was Analyze script) as a sheet over the Script phase (Tom, 2026-12-05; same pattern as Johnny):
 * the page stays visible, dimmed, behind it. First why Open and Body are where they are, then three editor voices'
 * suggestion cards; Take or Skip each one and the score updates live; Apply writes a new script version with the
 * taken changes and saves the score estimate.
 */
export function AnalyzeSheet({
  planId,
  title,
  improve,
  onClose,
}: {
  planId: string;
  title: string;
  improve?: ScriptImprove;
  onClose: () => void;
}) {
  const router = useRouter();
  const [analysis, setAnalysis] = useState<ScriptAnalysis | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [taken, setTaken] = useState<Set<string>>(new Set());
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  const [applying, setApplying] = useState(false);
  const receive = useCallback(
    (result: { data: ScriptAnalysis } | { error: string }) => {
      if ("error" in result) {
        setError(result.error);
      } else {
        setAnalysis(result.data);
        setTaken(new Set());
        setSkipped(new Set());
        // Strengths and energy on the page behind come from the saved analysis.
        router.refresh();
      }
      setLoading(false);
    },
    [router],
  );

  const load = (fresh: boolean) => {
    setLoading(true);
    setError(null);
    void requestAnalysis(planId, fresh).then(receive);
  };

  useEffect(() => {
    let live = true;
    void requestAnalysis(planId, false).then((result) => {
      if (live) receive(result);
    });
    return () => {
      live = false;
    };
  }, [planId, receive]);

  const toggle = (card: SuggestionCard) =>
    setTaken((current) => {
      const next = new Set(current);
      if (next.has(card.id)) next.delete(card.id);
      else next.add(card.id);
      return next;
    });
  const skip = (card: SuggestionCard) => {
    setSkipped((current) => new Set(current).add(card.id));
    setTaken((current) => {
      const next = new Set(current);
      next.delete(card.id);
      return next;
    });
  };

  async function apply() {
    if (!analysis) return;
    setApplying(true);
    setError(null);
    try {
      const result = await applyAnalysis(planId, analysis.forAt, [...taken]);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.refresh();
      if (result.skipped > 0) {
        setError(`${result.applied} applied. ${result.skipped} could not be placed (an earlier change already rewrote those words).`);
        setAnalysis(null);
        return;
      }
      onClose();
    } catch {
      setError("Apply did not go through. Try again.");
    } finally {
      setApplying(false);
    }
  }

  const visible = analysis ? analysis.cards.filter((card) => !skipped.has(card.id)) : [];
  const score = analysis ? liveScore(analysis.estimate, analysis.cards, taken) : null;
  const count = taken.size;

  // "Why it's at N": the bar's numbers (real after ripley's review), else the editors' estimate.
  const openNow = improve?.open.value !== null && improve?.open.value !== undefined ? scoreText(improve.open) : analysis ? `~${analysis.estimate.open}` : "–";
  const bodyNow = improve?.body.value !== null && improve?.body.value !== undefined ? scoreText(improve.body) : analysis ? `~${analysis.estimate.body}` : "–";

  const footer =
    analysis && score && !loading ? (
      <>
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm text-slate-700">
          <span>
            Taken: <b>{count}</b>
          </span>
          <span className="flex flex-wrap gap-x-2">
            <Num label="Hook" value={score.hook} />
            <Num label="Open" value={score.open} />
            <Num label="Body" value={score.body} />
            <Num label="Total" value={score.total} />
          </span>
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
    <Sheet
      id="analyze-title"
      kicker={`${title} · Script`}
      heading="Improve script"
      sub="Story editor, Cutting editor and Fresh eyes read it. Best ideas first."
      onClose={onClose}
      footer={footer}
    >
      {loading ? <Waiting label="The editors are reading your script." /> : null}
      {error ? (
        <div role="alert" className="mt-2 rounded-xl bg-rose-50 p-3 text-sm text-rose-800">
          <p>{error}</p>
          {!analysis && !loading ? (
            <button type="button" onClick={() => load(false)} className="mt-2 min-h-10 rounded-full border border-rose-300 px-4 text-sm font-semibold">
              Try again
            </button>
          ) : null}
        </div>
      ) : null}
      {analysis && !loading ? (
        <>
          <Reasons
            heading={
              <>
                Why Open is at {openNow} and Body is at {bodyNow}
              </>
            }
            reasons={scriptReasons(improve?.reasons ?? [], analysis)}
          />
          {visible.length === 0 ? (
            <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-600">
              {analysis.cards.length === 0 ? "The editors had no changes to suggest." : "You skipped every card."}
            </p>
          ) : null}
          <ul className="space-y-3">
            {visible.map((card) => (
              <FixCard
                key={card.id}
                where={card.where}
                who={card.who}
                title={card.title}
                before={card.before}
                missing="Missing section: this adds it."
                after={card.after}
                points={`${AREA_LABEL[card.area]} +${card.points}`}
                on={taken.has(card.id)}
                onTake={() => toggle(card)}
                onSkip={() => skip(card)}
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
          <p className="mt-1 text-[11px] text-slate-400">Scores are estimates (~) until ripley reviews the finished cut. Read by {analysis.model}.</p>
        </>
      ) : null}
    </Sheet>
  );
}
