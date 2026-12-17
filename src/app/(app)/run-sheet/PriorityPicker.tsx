"use client";

import { useState, useTransition } from "react";
import { PRIORITIES, PRIORITY_LABEL, type Priority, type RunItem } from "@/lib/run-sheet/build";
import { setPriority } from "./actions";
import { PRIORITY_STYLE } from "./priorityStyle";

const WHO: Record<RunItem["prioritySetBy"], string> = {
  tom: "Set by you. Locked: the agent leaves it alone.",
  agent: "Set by the agent",
  rules: "Set by a rule",
  default: "Default. The agent has not looked at it yet.",
};

/**
 * This item's priority group, who put it there and why (Tom, 2026-12-13). Tapping a group sets and
 * locks it; "Hand back to the agent" removes the lock so the agent judges it again.
 */
export function PriorityPicker({
  target,
  kind,
  itemId,
  priority,
  setBy,
  reason,
  perKind,
  canEdit,
}: {
  target: string;
  kind: string | null;
  itemId: string;
  priority: Priority;
  setBy: RunItem["prioritySetBy"];
  reason: string;
  /** Recurring duties share one priority across every row of the kind. */
  perKind: boolean;
  canEdit: boolean;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const choose = (next: Priority | "") =>
    start(async () => {
      setError(null);
      try {
        await setPriority(target, kind, next, itemId);
      } catch (e) {
        setError(e instanceof Error ? e.message : "That did not work.");
      }
    });

  return (
    <div className="mt-4 rounded-xl border border-slate-200 bg-white p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-1 text-slate-600">Priority</span>
        {PRIORITIES.map((p) => (
          <button
            key={p}
            type="button"
            disabled={!canEdit || pending}
            aria-pressed={p === priority}
            onClick={() => choose(p)}
            className={`rounded-full border px-3 py-1 text-xs font-medium disabled:cursor-default ${
              p === priority ? PRIORITY_STYLE[p].on : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
            } ${pending ? "opacity-60" : ""}`}
          >
            {PRIORITY_LABEL[p]}
          </button>
        ))}
        {setBy === "tom" && canEdit ? (
          <button
            type="button"
            disabled={pending}
            onClick={() => choose("")}
            className="text-xs text-slate-500 underline hover:text-slate-800"
          >
            Hand back to the agent
          </button>
        ) : null}
      </div>
      <p className="mt-2 text-xs text-slate-600">
        {WHO[setBy]}
        {reason && setBy !== "tom" ? `: ${reason}` : setBy === "agent" || setBy === "rules" ? "." : ""}
      </p>
      <p className="mt-1 text-xs text-slate-400">
        {perKind ? "Applies to every item of this kind. " : ""}Highest group first on the Run Sheet, oldest first inside
        it.
      </p>
      {error ? <p className="mt-2 text-red-700">{error}</p> : null}
    </div>
  );
}
