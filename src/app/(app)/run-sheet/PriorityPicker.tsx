"use client";

import { useState, useTransition } from "react";
import { PRIORITIES, PRIORITY_LABEL, type Priority } from "@/lib/run-sheet/build";
import { setPriority } from "./actions";

const ON: Record<Priority, string> = {
  urgent: "border-red-600 bg-red-600 text-white",
  high: "border-amber-500 bg-amber-500 text-white",
  normal: "border-slate-600 bg-slate-600 text-white",
  low: "border-slate-400 bg-slate-400 text-white",
};

/** Which priority group this kind of item sits in on the Run Sheet (Tom, 2026-12-13). */
export function PriorityPicker({
  kind,
  itemId,
  priority,
  isDefault,
  canEdit,
}: {
  kind: string;
  itemId: string;
  priority: Priority;
  isDefault: boolean;
  canEdit: boolean;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const choose = (next: Priority | "") =>
    start(async () => {
      setError(null);
      try {
        await setPriority(kind, next, itemId);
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
              p === priority ? ON[p] : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
            } ${pending ? "opacity-60" : ""}`}
          >
            {PRIORITY_LABEL[p]}
          </button>
        ))}
        {!isDefault && canEdit ? (
          <button
            type="button"
            disabled={pending}
            onClick={() => choose("")}
            className="text-xs text-slate-500 underline hover:text-slate-800"
          >
            Back to default
          </button>
        ) : null}
      </div>
      <p className="mt-2 text-xs text-slate-500">
        {isDefault ? "Default. " : ""}Applies to every item of this kind. Highest group first on the Run Sheet, oldest first
        inside it.
      </p>
      {error ? <p className="mt-2 text-red-700">{error}</p> : null}
    </div>
  );
}
