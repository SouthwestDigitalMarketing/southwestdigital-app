"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, RotateCcw, X } from "lucide-react";
import { liveScore, type ScriptAnalysis, type SuggestionCard } from "@/lib/showrunner/script-analyze";
import { SCORE_TEXT_CLASS, scoreTone } from "@/lib/showrunner/scores";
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
const FOCUSABLE = 'button:not([disabled]), [href], textarea:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

function Num({ label, value }: { label: string; value: number }) {
  return (
    <span className="whitespace-nowrap">
      {label} <b className={SCORE_TEXT_CLASS[scoreTone(value)]}>~{value}</b>
    </span>
  );
}

/**
 * Analyze script as a sheet over the Script phase (Tom, 2026-12-05; same pattern as Johnny): the page stays visible,
 * dimmed, behind it. Three editor voices return suggestion cards; Take or Skip each one and the score updates live;
 * Apply writes a new script version with the taken changes and saves the score estimate.
 */
export function AnalyzeSheet({ planId, title, onClose }: { planId: string; title: string; onClose: () => void }) {
  const router = useRouter();
  const [analysis, setAnalysis] = useState<ScriptAnalysis | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [taken, setTaken] = useState<Set<string>>(new Set());
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  const [applying, setApplying] = useState(false);
  const sheet = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);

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

  // Escape closes, Tab stays inside, the page behind does not scroll.
  useEffect(() => {
    const el = sheet.current;
    el?.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    const locked = [document.body, ...Array.from(document.querySelectorAll<HTMLElement>("main.app-shell-main"))];
    const before = locked.map((node) => node.style.overflow);
    locked.forEach((node) => (node.style.overflow = "hidden"));
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close.current();
        return;
      }
      if (event.key !== "Tab" || !el) return;
      const items = Array.from(el.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((node) => node.offsetParent !== null);
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      locked.forEach((node, at) => (node.style.overflow = before[at]));
    };
  }, []);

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

  return (
    <div data-no-swipe className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6">
      <div aria-hidden="true" onClick={onClose} className="absolute inset-0 bg-slate-900/50" />
      <div
        ref={sheet}
        role="dialog"
        aria-modal="true"
        aria-labelledby="analyze-title"
        className="relative flex max-h-[88dvh] w-full flex-col rounded-t-2xl bg-white shadow-2xl sm:max-w-lg sm:rounded-2xl"
        style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
      >
        <header className="flex items-start gap-3 border-b border-slate-200 px-4 py-3">
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs text-slate-500">{title} · Script</p>
            <h2 id="analyze-title" className="text-lg font-semibold text-slate-900">Analyze script</h2>
            <p className="text-xs text-slate-500">Story editor, Cutting editor and Fresh eyes read it. Best ideas first.</p>
          </div>
          <button
            type="button"
            data-autofocus
            onClick={onClose}
            aria-label="Close"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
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
              {visible.length === 0 ? (
                <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-600">
                  {analysis.cards.length === 0 ? "The editors had no changes to suggest." : "You skipped every card."}
                </p>
              ) : null}
              <ul className="space-y-3">
                {visible.map((card) => {
                  const on = taken.has(card.id);
                  return (
                    <li key={card.id} className={`rounded-xl border p-3 ${on ? "border-emerald-500 bg-emerald-50/40" : "border-slate-200"}`}>
                      <p className="flex justify-between gap-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        <span>{card.where}</span>
                        <span className="text-right normal-case">{card.who}</span>
                      </p>
                      <p className="mt-1 font-semibold text-slate-900">{card.title}</p>
                      {card.before ? <p className="mt-1 text-sm text-slate-500 line-through decoration-rose-400">{card.before}</p> : (
                        <p className="mt-1 text-xs font-semibold text-amber-700">Missing section: this adds it.</p>
                      )}
                      <p className="mt-1 rounded-lg bg-emerald-50 p-2 text-sm text-emerald-950">{card.after}</p>
                      <div className="mt-2 flex items-center gap-2">
                        <span className="text-xs font-semibold text-emerald-700">
                          {AREA_LABEL[card.area]} +{card.points}
                        </span>
                        <span className="flex-1" />
                        <button type="button" onClick={() => skip(card)} className="min-h-10 rounded-full border border-slate-300 px-4 text-sm font-semibold text-slate-700">
                          Skip
                        </button>
                        <button
                          type="button"
                          onClick={() => toggle(card)}
                          aria-pressed={on}
                          className={`inline-flex min-h-10 items-center gap-1 rounded-full px-4 text-sm font-semibold text-white ${on ? "bg-emerald-700" : "bg-[#ff0000]"}`}
                        >
                          {on ? (
                            <>
                              <Check size={16} aria-hidden="true" /> Taken
                            </>
                          ) : (
                            "Take"
                          )}
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
              {skipped.size > 0 ? (
                <button type="button" onClick={() => setSkipped(new Set())} className="mt-3 min-h-10 text-sm font-semibold text-slate-600 underline">
                  Show {skipped.size} skipped
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => load(true)}
                className="mt-3 flex min-h-10 items-center gap-1 text-sm font-semibold text-slate-600"
              >
                <RotateCcw size={14} aria-hidden="true" /> Read it again
              </button>
              <p className="mt-1 text-[11px] text-slate-400">Scores are estimates (~) until ripley reviews the finished cut. Read by {analysis.model}.</p>
            </>
          ) : null}
        </div>

        {analysis && score && !loading ? (
          <footer className="border-t border-slate-200 px-4 py-3">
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
          </footer>
        ) : null}
      </div>
    </div>
  );
}
