"use client";

import { useEffect, useState } from "react";
import { Dices } from "lucide-react";
import { Sheet } from "@/components/showrunner/phases/improve/Sheet";
import type { SlotFixes } from "@/lib/showrunner/journey";
import { improveStorySlot } from "./actions";

/**
 * Improve an episode (Tom, 2026-12-06: "launch a modal to help us increase the score of this episode"). Johnny says
 * what holds the goal score back, then six fixes, each tagged: Client work (needs Tom's real events, so it opens Change
 * this episode started with the idea) or Metaphor (rewrites the episode as a preview, onFix). Re-roll is the
 * plain re-roll.
 */
export function ImproveSheet({ storyId, index, episode, score, onFix, onTell, onReroll, onClose }: {
  storyId: string;
  index: number;
  episode: string;
  score: number | null;
  onFix: (change: string) => void;
  /** Opens Change this episode, started with this text. */
  onTell: (start: string) => void;
  onReroll: () => void;
  onClose: () => void;
}) {
  const [fixes, setFixes] = useState<SlotFixes | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tries, setTries] = useState(0);

  useEffect(() => {
    let live = true;
    improveStorySlot(storyId, index).then((result) => {
      if (!live) return;
      if (result.error || !result.fixes) setError(result.error ?? "Johnny could not suggest fixes. Try again.");
      else setFixes(result.fixes);
    });
    return () => {
      live = false;
    };
  }, [storyId, index, tries]);

  return (
    <Sheet id="improve-episode" kicker={episode} heading="Improve this episode" onClose={onClose} wide hideTitle>
      <div className="space-y-3 pb-2">
        <div className="flex items-baseline justify-center gap-2 pt-2">
          <span className={`text-3xl font-extrabold tabular-nums ${tone(score)}`}>{score ?? "–"}</span>
          <span className="text-sm text-slate-600">goal score now</span>
        </div>
        {error ? (
          <div className="space-y-2">
            <p role="alert" className="text-sm text-rose-700">{error}</p>
            <button
              type="button"
              onClick={() => {
                setError(null);
                setTries((n) => n + 1);
              }}
              className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700"
            >
              Try again
            </button>
          </div>
        ) : !fixes ? (
          <p aria-live="polite" className="animate-pulse text-sm text-slate-500">Johnny is reading the episode…</p>
        ) : (
          <>
            {fixes.holdsBack ? <p className="text-sm text-slate-800">{fixes.holdsBack}</p> : null}
            {/* Six fixes in a two-column grid, each tagged Client work or Metaphor (Tom, 2026-12-06). */}
            <ul className="grid gap-2 sm:grid-cols-2">
              {fixes.fixes.map((fix) => (
                <li key={fix.label} className="flex">
                  <button
                    type="button"
                    onClick={() =>
                      fix.kind === "client"
                        ? onTell(`This episode is about ${fix.label.toLowerCase()}: ${fix.change}\n\nWhat really happened: `)
                        : onFix(`${fix.label}: ${fix.change}`)
                    }
                    className="flex w-full flex-col rounded-xl border border-slate-300 bg-white p-3 text-left transition-colors hover:border-[#0f172a]"
                  >
                    <span className="flex items-center justify-between gap-3">
                      <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${fix.kind === "client" ? "bg-blue-50 text-blue-800" : "bg-violet-50 text-violet-800"}`}>
                        {fix.kind === "client" ? "Client work" : "Metaphor"}
                      </span>
                      {fix.expected !== null ? <span className={`shrink-0 text-sm font-bold tabular-nums ${tone(fix.expected)}`}>→ {fix.expected}</span> : null}
                    </span>
                    <span className="mt-2 font-semibold text-slate-900">{fix.label}</span>
                    <span className="mt-1 block text-sm text-slate-700">{fix.change}</span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        <button type="button" onClick={onReroll} className="flex min-h-10 w-full items-center justify-center gap-1.5 text-sm font-semibold text-slate-600 underline underline-offset-2">
          <Dices size={16} aria-hidden="true" /> Re-roll
        </button>
      </div>
    </Sheet>
  );
}

function tone(score: number | null): string {
  if (score === null) return "text-slate-400";
  return score >= 80 ? "text-emerald-700" : score >= 50 ? "text-amber-700" : "text-rose-700";
}
