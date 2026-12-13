"use client";

import { useState, useTransition } from "react";
import { PRIORITIES, PRIORITY_LABEL, type Priority } from "@/lib/run-sheet/build";
import { setPriority } from "./actions";
import { PRIORITY_STYLE } from "./priorityStyle";

/** Sort mode (Tom, 2026-12-13): set a row's priority group with one tap, right on the list. */
export function SortButtons({
  target,
  kind,
  itemId,
  priority,
}: {
  target: string;
  kind: string | null;
  itemId: string;
  priority: Priority;
}) {
  const [pending, start] = useTransition();
  const [chosen, setChosen] = useState(priority);
  const [failed, setFailed] = useState(false);
  return (
    <span className={`flex shrink-0 gap-1 pr-2 ${pending ? "opacity-60" : ""}`} role="group" aria-label="Priority">
      {PRIORITIES.map((p) => (
        <button
          key={p}
          type="button"
          disabled={pending}
          aria-pressed={p === chosen}
          aria-label={PRIORITY_LABEL[p]}
          title={failed ? "That did not save. Try again." : PRIORITY_LABEL[p]}
          onClick={() => {
            const before = chosen;
            setChosen(p);
            setFailed(false);
            start(async () => {
              try {
                await setPriority(target, kind, p, itemId);
              } catch {
                setChosen(before);
                setFailed(true);
              }
            });
          }}
          className={`h-7 w-7 rounded-full border text-xs font-semibold ${
            p === chosen ? PRIORITY_STYLE[p].on : "border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
          } ${failed ? "ring-2 ring-red-400" : ""}`}
        >
          {PRIORITY_STYLE[p].letter}
        </button>
      ))}
    </span>
  );
}
