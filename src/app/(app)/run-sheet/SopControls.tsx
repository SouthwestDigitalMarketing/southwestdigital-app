"use client";

import { useState, useTransition } from "react";
import type { TrustState } from "@/lib/run-sheet/kinds";
import { linkSop, setTrust } from "./actions";

type Props = {
  kind: string;
  itemId: string;
  trust: TrustState;
  trustedAt: string | null;
  sop: { path: string; sha: string } | null;
  options: Array<{ path: string; title: string }>;
  canEdit: boolean;
};

/**
 * Tom's call on one kind of item (Tom, 2026-12-11): trust the SOP so the AI
 * does these, take trust back, or point the kind at a different SOP.
 */
export function SopControls({ kind, itemId, trust, trustedAt, sop, options, canEdit }: Props) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const run = (action: () => Promise<void>) => {
    setError(null);
    start(async () => {
      try {
        await action();
      } catch (e) {
        setError(e instanceof Error ? e.message : "That did not work.");
      }
    });
  };

  return (
    <div className="mt-4 rounded-xl border border-slate-200 bg-white p-3 text-sm">
      {trust === "trusted" ? (
        <p className="rounded-lg bg-emerald-50 px-3 py-2 text-emerald-900">
          <strong>Trusted.</strong> The AI does this kind of item by this SOP
          {trustedAt ? ` (since ${trustedAt})` : ""}.
        </p>
      ) : trust === "stale" ? (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-900">
          This SOP changed since you trusted it. Read it again; trust it again if it still holds.
        </p>
      ) : trust === "none" ? (
        <p className="rounded-lg bg-slate-50 px-3 py-2 text-slate-700">
          <strong>No SOP yet.</strong> Link one below. Writing a new one with the AI comes next.
        </p>
      ) : (
        <p className="rounded-lg bg-slate-50 px-3 py-2 text-slate-700">
          You do these today. Read the SOP below; if it would get this done right and safely, trust it.
        </p>
      )}

      {canEdit ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {sop && trust !== "trusted" ? (
            <button
              type="button"
              disabled={pending}
              onClick={() => run(() => setTrust(kind, sop.sha, itemId))}
              className="rounded-lg bg-emerald-700 px-3 py-2 font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              I trust this SOP. The AI does these.
            </button>
          ) : null}
          {trust === "trusted" || trust === "stale" ? (
            <button
              type="button"
              disabled={pending}
              onClick={() => run(() => setTrust(kind, null, itemId))}
              className="rounded-lg border border-slate-300 px-3 py-2 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Take back trust
            </button>
          ) : null}
          <label className="flex min-w-0 items-center gap-2 text-slate-600">
            <span className="shrink-0">SOP</span>
            <select
              disabled={pending}
              value={sop?.path ?? ""}
              onChange={(e) => run(() => linkSop(kind, e.target.value, itemId))}
              className="min-w-0 max-w-full truncate rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm"
            >
              <option value="">No SOP</option>
              {options.map((o) => (
                <option key={o.path} value={o.path}>
                  {o.title}
                </option>
              ))}
            </select>
          </label>
        </div>
      ) : null}
      {error ? <p className="mt-2 text-red-700">{error}</p> : null}
      <p className="mt-3 text-xs text-slate-500">
        Trust covers every item of this kind. For now it records your choice; agents start picking up trusted items
        in a later step. Changing the SOP takes trust back.
      </p>
    </div>
  );
}
