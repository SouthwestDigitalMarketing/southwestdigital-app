"use client";

import { useState, type ReactNode } from "react";
import { FOLD_COOKIE, PANES, PANE_LABEL, type Pane } from "@/lib/run-sheet/panes";

function remember(folded: Pane[]) {
  document.cookie = `${FOLD_COOKIE}=${folded.join(".")}; path=/run-sheet; max-age=31536000; samesite=lax`;
}

/**
 * Clients | Everything else, split down the middle (Tom, 2026-12-21). Folding one leaves a slim
 * strip and gives the other the full width. On a phone they stack, and a folded one is just its bar.
 */
export function Panes({
  folded: initial,
  panes,
}: {
  folded: Pane[];
  panes: Record<Pane, { count: number; needYou: number; body: ReactNode }>;
}) {
  const [folded, setFolded] = useState(initial);
  const toggle = (pane: Pane) => {
    const next = folded.includes(pane) ? folded.filter((p) => p !== pane) : [...folded, pane];
    setFolded(next);
    remember(next);
  };
  return (
    <div className="mt-3 flex flex-col gap-4 lg:flex-row lg:items-start">
      {PANES.map((pane) => {
        const shut = folded.includes(pane);
        const { count, needYou, body } = panes[pane];
        return (
          <section key={pane} aria-label={PANE_LABEL[pane]} className={`min-w-0 ${shut ? "lg:w-11 lg:shrink-0" : "lg:flex-1 lg:basis-0"}`}>
            <h2>
              <button
                type="button"
                onClick={() => toggle(pane)}
                aria-expanded={!shut}
                aria-controls={`run-pane-${pane}`}
                title={shut ? `Show ${PANE_LABEL[pane]}` : `Hide ${PANE_LABEL[pane]}`}
                className={`flex w-full items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-left text-sm font-semibold text-slate-900 hover:bg-slate-50 ${
                  shut ? "lg:min-h-64 lg:flex-col lg:px-0 lg:py-3" : ""
                }`}
              >
                <span aria-hidden className={`inline-block text-slate-500 transition-transform motion-reduce:transition-none ${shut ? "" : "rotate-90"}`}>
                  ›
                </span>
                <span className={shut ? "lg:[writing-mode:vertical-rl]" : ""}>{PANE_LABEL[pane]}</span>
                <span className="font-normal text-slate-500">{count}</span>
                <span className={`ml-auto text-xs font-normal text-slate-500 ${shut ? "lg:hidden" : ""}`}>{needYou} need you</span>
              </button>
            </h2>
            <div id={`run-pane-${pane}`} hidden={shut}>
              {body}
            </div>
          </section>
        );
      })}
    </div>
  );
}
