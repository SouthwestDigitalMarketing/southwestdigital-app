"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";

const listeners = new Set<() => void>();
// The choice for this visit when the browser keeps no storage.
const memory = new Map<string, string>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null; // No storage: the default holds.
  }
}

/**
 * A section that opens and closes; each viewer's choice is remembered in this browser (Tom, 2026-12-02: the
 * scorecard on the episode page). Storage can be missing or blocked, so every read and write is guarded; without
 * it the choice lasts until the page reloads.
 */
export function Collapsible({
  storageKey,
  title,
  summary,
  defaultOpen = false,
  children,
}: {
  storageKey: string;
  title: string;
  summary?: ReactNode;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const saved = useSyncExternalStore(
    subscribe,
    () => read(storageKey) ?? memory.get(storageKey) ?? null,
    () => null,
  );
  const open = saved === null ? defaultOpen : saved === "open";
  const toggle = () => {
    const next = open ? "closed" : "open";
    memory.set(storageKey, next);
    try {
      window.localStorage.setItem(storageKey, next);
    } catch {
      // No storage: kept in memory for this visit.
    }
    listeners.forEach((listener) => listener());
  };
  return (
    <div className="mt-4 max-w-3xl">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-left"
      >
        <span className="text-lg font-semibold text-slate-900">{title}</span>
        <span className="flex items-center gap-2 text-sm text-slate-600">
          {summary}
          <ChevronDown size={18} aria-hidden="true" className={`transition-transform ${open ? "rotate-180" : ""}`} />
        </span>
      </button>
      {open ? children : null}
    </div>
  );
}
