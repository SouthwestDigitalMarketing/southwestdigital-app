"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Minus, Plus } from "lucide-react";
import type { ScriptPart } from "@/lib/showrunner/script";

const SIZES = ["text-2xl", "text-3xl", "text-4xl"] as const;

function stored(key: string, fallback: number): number {
  try {
    const value = Number(window.localStorage.getItem(key));
    return Number.isFinite(value) && window.localStorage.getItem(key) !== null ? value : fallback;
  } catch {
    return fallback;
  }
}

function store(key: string, value: number) {
  try {
    window.localStorage.setItem(key, String(value));
  } catch {}
}

/**
 * Beat cards (Tom, 2026-12-03, no teleprompter): read one part, look at the lens, say it, record it as its own clip,
 * then Next. The screen stays awake; the part Tom is on and the text size are remembered on this phone.
 */
export function BeatCards({ planId, parts }: { planId: string; parts: ScriptPart[] }) {
  const placeKey = `showrunner-beat:${planId}`;
  const [at, setAt] = useState(0);
  const [size, setSize] = useState(1);
  const [done, setDone] = useState<boolean[]>(() => parts.map(() => false));

  useEffect(() => {
    // Read the remembered place after mount; the server render has no storage.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAt(Math.min(Math.max(stored(placeKey, 0), 0), parts.length - 1));
    setSize(Math.min(Math.max(stored("showrunner-beat-size", 1), 0), SIZES.length - 1));
  }, [placeKey, parts.length]);

  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null;
    const nav = navigator as Navigator & { wakeLock?: { request: (type: "screen") => Promise<{ release: () => Promise<void> }> } };
    nav.wakeLock?.request("screen").then((got) => (lock = got)).catch(() => {});
    return () => {
      lock?.release().catch(() => {});
    };
  }, []);

  function go(next: number) {
    const to = Math.min(Math.max(next, 0), parts.length - 1);
    setAt(to);
    store(placeKey, to);
  }

  function resize(step: number) {
    const to = Math.min(Math.max(size + step, 0), SIZES.length - 1);
    setSize(to);
    store("showrunner-beat-size", to);
  }

  const part = parts[at];
  return (
    <div className="mx-auto flex min-h-[calc(100dvh-8rem)] max-w-2xl flex-col px-4 py-4">
      <div className="flex items-center justify-between gap-2">
        <Link href={`/showrunner/new?plan=${planId}`} className="inline-flex items-center gap-1 text-sm font-semibold text-slate-600">
          <ChevronLeft size={16} aria-hidden="true" /> Plan
        </Link>
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => resize(-1)} aria-label="Smaller text" className="rounded-full border border-slate-300 p-2 text-slate-700">
            <Minus size={16} aria-hidden="true" />
          </button>
          <button type="button" onClick={() => resize(1)} aria-label="Bigger text" className="rounded-full border border-slate-300 p-2 text-slate-700">
            <Plus size={16} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="mt-3 flex gap-1" aria-hidden="true">
        {parts.map((_, index) => (
          <span key={index} className={`progress-track h-1.5 flex-1 rounded-full ${index <= at ? "progress-fill bg-slate-900" : "bg-slate-200"}`} />
        ))}
      </div>
      <p className="mt-3 text-sm font-semibold text-slate-500">
        Clip {at + 1} of {parts.length} · {part.name}
      </p>

      <p className={`mt-3 flex-1 whitespace-pre-line font-semibold leading-snug text-slate-900 ${SIZES[size]}`}>{part.say}</p>
      {part.tip ? <p className="mt-4 text-sm text-slate-600">{part.tip}</p> : null}

      <button
        type="button"
        onClick={() => setDone(done.map((value, index) => (index === at ? !value : value)))}
        className={`mt-5 flex items-center justify-center gap-2 rounded-xl border px-4 py-3 text-base font-semibold ${done[at] ? "border-emerald-600 text-emerald-700" : "border-slate-300 text-slate-700"}`}
      >
        <Check size={18} aria-hidden="true" /> {done[at] ? "Filmed" : "Mark filmed"}
      </button>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button type="button" onClick={() => go(at - 1)} disabled={at === 0} className="flex items-center justify-center gap-1 rounded-xl border border-slate-300 px-4 py-4 text-base font-semibold text-slate-700 disabled:opacity-40">
          <ChevronLeft size={18} aria-hidden="true" /> Back
        </button>
        {at < parts.length - 1 ? (
          <button type="button" onClick={() => go(at + 1)} className="flex items-center justify-center gap-1 rounded-xl bg-[#ff0000] px-4 py-4 text-base font-semibold text-white">
            Next <ChevronRight size={18} aria-hidden="true" />
          </button>
        ) : (
          <Link href={`/showrunner/new?plan=${planId}`} className="flex items-center justify-center rounded-xl bg-[#ff0000] px-4 py-4 text-base font-semibold text-white">
            All filmed
          </Link>
        )}
      </div>
      <p className="mt-3 text-center text-xs text-slate-500">Read it, look at the lens, say it, and record it as its own clip. Then Next.</p>
    </div>
  );
}
