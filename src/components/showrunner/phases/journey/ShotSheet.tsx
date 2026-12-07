"use client";

import { useState, useTransition } from "react";
import { Sheet } from "@/components/showrunner/phases/improve/Sheet";
import { getShotOptions } from "@/app/(app)/showrunner/video/beats-actions";

/**
 * Change a stage's shot (Tom, 2026-12-07: "the interior of my vehicle is messy, so an exterior shot"): Tom says what is
 * going on and taps Submit (Tom, 2026-12-07: Submit instead of Talk; the phone keyboard's mic dictates), Johnny offers
 * three shots that respect it; tap one to use it. "This goes for every stage"
 * also saves it as a filming note for the whole video. Or type the shot yourself and save it as typed.
 */
export function ShotSheet({ planId, index, stage, current, onUse, onClose }: {
  planId: string;
  index: number;
  stage: string;
  current: string;
  /** The chosen shot, and the note to keep for every stage (empty when it is just this stage). */
  onUse: (shot: string, everyStage: string) => void;
  onClose: () => void;
}) {
  const [note, setNote] = useState("");
  const [every, setEvery] = useState(false);
  const [shots, setShots] = useState<string[]>([]);
  const [own, setOwn] = useState(current);
  const [error, setError] = useState<string | null>(null);
  const [busy, startBusy] = useTransition();
  return (
    <Sheet id="shot-sheet" kicker={stage} heading="Change the shot" onClose={onClose}>
      <div className="space-y-3 pb-2">
        <label htmlFor="shot-note" className="block text-sm text-slate-600">
          What’s going on, or what do you want? Johnny takes it as fact.
        </label>
        <textarea
          id="shot-note"
          rows={4}
          maxLength={1000}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder="E.g. the inside of my truck is messy right now, so no interior shots."
          className="block w-full resize-y rounded-xl border border-slate-300 bg-white p-3 text-base leading-relaxed text-slate-900 placeholder:text-slate-400"
        />
        <label className="flex min-h-11 items-center gap-2 text-sm font-semibold text-slate-700">
          <input type="checkbox" checked={every} onChange={(event) => setEvery(event.target.checked)} className="h-5 w-5" />
          This goes for every stage (keep it as a filming note)
        </label>
        <button
          type="button"
          disabled={busy || note.trim().length < 3}
          onClick={() =>
            startBusy(async () => {
              const result = await getShotOptions(planId, index, note);
              setError(result.error);
              setShots(result.shots);
            })
          }
          className="flex min-h-12 w-full items-center justify-center rounded-xl bg-[#ff0000] px-4 text-base font-semibold text-white hover:bg-red-700 disabled:opacity-60"
        >
          {busy ? "Johnny is thinking…" : shots.length ? "Submit again for new options" : "Submit"}
        </button>
        {shots.length ? (
          <ul className="space-y-2">
            {shots.map((shot) => (
              <li key={shot}>
                <button
                  type="button"
                  onClick={() => onUse(shot, every ? note.trim() : "")}
                  className="block w-full rounded-xl border-2 border-slate-200 bg-white p-3 text-left text-sm text-slate-800 transition-colors hover:border-[#0f172a]"
                >
                  {shot}
                  <span className="mt-1 block text-xs font-semibold text-slate-500">Tap to use this shot</span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        {error ? <p role="alert" className="text-sm text-rose-700">{error}</p> : null}
        <details className="rounded-xl border border-slate-200 bg-slate-50">
          <summary className="cursor-pointer px-3 py-2 text-sm font-semibold text-slate-700">Or type the shot yourself</summary>
          <div className="space-y-2 px-3 pb-3">
            <textarea
              rows={3}
              maxLength={500}
              value={own}
              onChange={(event) => setOwn(event.target.value)}
              className="block w-full resize-y rounded-xl border border-slate-300 bg-white p-3 text-sm text-slate-900"
            />
            <button
              type="button"
              disabled={!own.trim()}
              onClick={() => onUse(own.trim(), every ? note.trim() : "")}
              className="flex min-h-11 w-full items-center justify-center rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 disabled:opacity-60"
            >
              Save as typed
            </button>
          </div>
        </details>
      </div>
    </Sheet>
  );
}
