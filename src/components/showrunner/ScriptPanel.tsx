"use client";

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { Clapperboard } from "lucide-react";
import { editScriptPart, makeScript, type PlanFormState } from "@/app/(app)/showrunner/plan/actions";
import type { Script, ScriptPart } from "@/lib/showrunner/script";

const start: PlanFormState = { error: null };

function Waiting({ label }: { label: string }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setSeconds((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return (
    <p role="status" className="mt-3 rounded-xl bg-sky-50 p-3 text-sm text-sky-950">
      {label} Usually under a minute. It keeps going if you leave this page. <span className="tabular-nums">{seconds}s</span>
    </p>
  );
}

/**
 * The script under the plan (Tom, 2026-12-03): Johnny writes the words beat by beat; Tom can edit any part, ask for
 * a rewrite, or open the beat cards to film one beat at a time.
 */
export function ScriptPanel({ planId, script }: { planId: string; script: Script | null }) {
  const [state, action, pending] = useActionState(makeScript, start);
  if (!script) {
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-4">
        <h2 className="text-lg font-semibold text-slate-900">Script</h2>
        <p className="mt-1 text-sm text-slate-600">Johnny writes the words for each beat. You read one beat, look up, say it, and record it as its own clip.</p>
        <form action={action} className="mt-3">
          <input type="hidden" name="id" value={planId} />
          <button type="submit" disabled={pending} className="w-full rounded-full bg-slate-900 px-5 py-3 text-base font-semibold text-white disabled:bg-slate-400 sm:w-auto">
            {pending ? "Writing…" : "Write the script"}
          </button>
          {pending ? <Waiting label="Johnny is writing your script." /> : null}
          {state.error && !pending ? <p role="alert" className="mt-3 text-sm text-rose-700">{state.error}</p> : null}
        </form>
      </section>
    );
  }
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-slate-900">Script</h2>
        <span className="text-xs text-slate-500">{script.parts.length} clips</span>
      </div>
      <Link
        href={`/showrunner/script/${planId}`}
        className="mt-3 flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-base font-semibold text-white hover:bg-slate-700"
      >
        <Clapperboard size={18} aria-hidden="true" /> Film beat by beat
      </Link>
      <ol className="mt-4 space-y-3">
        {script.parts.map((part, index) => (
          <PartRow key={`${index}-${part.say}`} planId={planId} index={index} part={part} />
        ))}
      </ol>
      <form action={action} className="mt-4">
        <input type="hidden" name="id" value={planId} />
        <label className="block">
          <span className="block font-semibold text-slate-900">Change the script</span>
          <textarea
            name="ask"
            required
            rows={2}
            maxLength={50000}
            placeholder="Make beat 2 shorter. Sound less formal. Use the title I picked."
            className="mt-2 w-full rounded-2xl border border-slate-200 bg-white p-3 text-base text-slate-900"
          />
        </label>
        <button type="submit" disabled={pending} className="mt-2 w-full rounded-full border border-slate-300 px-5 py-2.5 text-sm font-semibold text-slate-700 disabled:opacity-60 sm:w-auto">
          {pending ? "Rewriting…" : "Rewrite the script"}
        </button>
        {pending ? <Waiting label="Johnny is rewriting the script." /> : null}
        {state.error && !pending ? <p role="alert" className="mt-3 text-sm text-rose-700">{state.error}</p> : null}
      </form>
    </section>
  );
}

function PartRow({ planId, index, part }: { planId: string; index: number; part: ScriptPart }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(async (previous: PlanFormState, data: FormData) => {
    const result = await editScriptPart(previous, data);
    if (!result.error) setOpen(false);
    return result;
  }, start);
  return (
    <li className="rounded-xl bg-slate-50 p-3">
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-semibold text-slate-900">
          {index + 1}. {part.name}
        </p>
        {part.kind !== "intro" && !open ? (
          <button type="button" onClick={() => setOpen(true)} className="shrink-0 rounded-full border border-slate-300 px-3 py-1 text-xs font-semibold text-slate-700">
            Edit
          </button>
        ) : null}
      </div>
      {open ? (
        <form action={action} className="mt-2 space-y-2">
          <input type="hidden" name="id" value={planId} />
          <input type="hidden" name="index" value={index} />
          <textarea name="say" required maxLength={2000} rows={6} defaultValue={part.say} className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-base text-slate-900" />
          <div className="flex gap-2">
            <button type="submit" disabled={pending} className="flex-1 rounded-full bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white disabled:bg-slate-400">
              {pending ? "Saving…" : "Save"}
            </button>
            <button type="button" onClick={() => setOpen(false)} className="rounded-full border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700">
              Cancel
            </button>
          </div>
          {state.error && !pending ? <p role="alert" className="text-sm text-rose-700">{state.error}</p> : null}
        </form>
      ) : (
        <>
          <p className="mt-1 whitespace-pre-line text-sm text-slate-800">{part.say}</p>
          {part.tip ? <p className="mt-1 text-xs text-slate-500">{part.tip}</p> : null}
        </>
      )}
    </li>
  );
}
