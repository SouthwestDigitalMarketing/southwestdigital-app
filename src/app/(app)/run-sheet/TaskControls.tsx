"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { taskAction } from "./actions";

/** Clear a task from the Run Sheet, park it, or note what happened (Tom, 2026-12-13). */
export function TaskControls({ itemId, waiting }: { itemId: string; waiting: boolean }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (op: "done" | "waiting" | "todo" | "note") =>
    start(async () => {
      setError(null);
      try {
        await taskAction(itemId, op, text);
        if (op === "note") setText("");
        if (op === "done") router.push("/run-sheet");
      } catch (e) {
        setError(e instanceof Error ? e.message : "That did not work.");
      }
    });
  const button = "rounded-lg px-3 py-2 text-sm font-medium disabled:opacity-50";
  return (
    <div className="mt-4 rounded-xl border border-slate-200 bg-white p-3 text-sm">
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={pending} onClick={() => run("done")} className={`${button} bg-emerald-700 text-white hover:bg-emerald-800`}>
          Done
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => run(waiting ? "todo" : "waiting")}
          className={`${button} border border-slate-300 text-slate-700 hover:bg-slate-50`}
        >
          {waiting ? "Back to to-do" : "Waiting on someone"}
        </button>
      </div>
      <div className="mt-3 flex gap-2">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={2}
          placeholder="What happened? (e.g. mailed certified 12/15)"
          aria-label="Note"
          className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2"
        />
        <button type="button" disabled={pending || !text.trim()} onClick={() => run("note")} className={`${button} self-end border border-slate-300 text-slate-700 hover:bg-slate-50`}>
          Add note
        </button>
      </div>
      {error ? <p className="mt-2 text-red-700">{error}</p> : null}
    </div>
  );
}
