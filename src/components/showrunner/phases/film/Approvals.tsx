"use client";

import { createContext, useContext, type ReactNode } from "react";
import { Check, Loader2, RotateCcw } from "lucide-react";
import type { ApprovalKind, PhaseState } from "@/lib/showrunner/phases";
import { approvedCount } from "./items";
import { usePhaseSave } from "./save";

type ApprovalsValue = {
  kind: ApprovalKind;
  approvals: Record<string, boolean>;
  set: (key: string, value: boolean | null) => Promise<boolean>;
  pending: boolean;
};

const ApprovalsContext = createContext<ApprovalsValue | null>(null);

function useApprovals(): ApprovalsValue {
  const value = useContext(ApprovalsContext);
  if (!value) throw new Error("Approve buttons need an ApprovalsProvider.");
  return value;
}

/**
 * Holds one kind of approvals (graphics, animations, screens or storyboard) for a phase, so the server-rendered tiles
 * can carry client Approve buttons and one shared count (Tom, 2026-12-05: nothing is made until he approves).
 */
export function ApprovalsProvider({
  planId,
  kind,
  phases: initial,
  children,
}: {
  planId: string;
  kind: ApprovalKind;
  phases: PhaseState;
  children: ReactNode;
}) {
  const { phases, save, error, pending } = usePhaseSave(planId, initial);
  const approvals = phases.approvals[kind];
  const set = (key: string, value: boolean | null) =>
    save({ approvals: { [kind]: { [key]: value } } }, (state) => {
      const next = { ...state.approvals[kind] };
      if (value === null) delete next[key];
      else next[key] = value;
      return { ...state, approvals: { ...state.approvals, [kind]: next } };
    });
  return (
    <ApprovalsContext.Provider value={{ kind, approvals, set, pending }}>
      {error ? <p role="alert" className="mb-3 rounded-xl bg-rose-50 p-3 text-sm text-rose-800">{error}</p> : null}
      {children}
    </ApprovalsContext.Provider>
  );
}

/** "2 of 4 approved". */
export function ApprovedCount({ keys, className = "" }: { keys: string[]; className?: string }) {
  const { approvals, pending } = useApprovals();
  return (
    <span className={`inline-flex items-center gap-1.5 ${className}`}>
      {approvedCount(keys, approvals)} of {keys.length} approved
      {pending ? <Loader2 size={14} className="animate-spin text-slate-400" aria-label="Saving" /> : null}
    </span>
  );
}

/** Approve toggles; once approved it reads "Approved" and a tap takes it back. */
export function ApproveButton({ id, label = "Approve" }: { id: string; label?: string }) {
  const { approvals, set, pending } = useApprovals();
  const on = approvals[id] === true;
  return (
    <button
      type="button"
      disabled={pending}
      aria-pressed={on}
      onClick={() => set(id, on ? null : true)}
      className={`inline-flex h-10 items-center justify-center gap-1.5 rounded-xl px-4 text-sm font-semibold disabled:opacity-60 ${
        on ? "bg-emerald-600 text-white hover:bg-emerald-700" : "bg-[#ff0000] text-white hover:bg-red-700"
      }`}
    >
      {on ? <Check size={15} aria-hidden="true" /> : null}
      {on ? "Approved" : label}
    </button>
  );
}

/**
 * Redo / Change: takes the approval back (stored as false, so ripley can tell "asked to redo" from "not looked at")
 * and points Tom to Johnny, who takes the change in words.
 */
export function RedoButton({ id, label = "Redo", hint }: { id: string; label?: string; hint: string }) {
  const { approvals, set, pending } = useApprovals();
  const asked = approvals[id] === false;
  return (
    <span className="inline-flex flex-col items-end gap-1">
      <button
        type="button"
        disabled={pending}
        aria-pressed={asked}
        onClick={() => set(id, asked ? null : false)}
        className={`inline-flex h-10 items-center gap-1.5 rounded-xl border px-4 text-sm font-semibold disabled:opacity-60 ${
          asked ? "border-amber-400 bg-amber-50 text-amber-900" : "border-slate-300 text-slate-700 hover:bg-slate-50"
        }`}
      >
        <RotateCcw size={15} aria-hidden="true" /> {label}
      </button>
      {asked ? <span className="max-w-60 text-right text-xs text-amber-800">{hint}</span> : null}
    </span>
  );
}

/** A tile's border follows its approval. */
export function ApprovalFrame({ id, children, className = "" }: { id: string; children: ReactNode; className?: string }) {
  const { approvals } = useApprovals();
  const state = approvals[id];
  const border = state === true ? "border-emerald-400" : state === false ? "border-amber-400" : "border-slate-200";
  return <div className={`rounded-2xl border bg-white ${border} ${className}`}>{children}</div>;
}
