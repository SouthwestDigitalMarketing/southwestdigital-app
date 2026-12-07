"use client";

import { useState, useTransition } from "react";
import { Check, Dices, MessageSquareText } from "lucide-react";
import type { Episode } from "@/lib/showrunner/beats";
import { HOOK_PARTS } from "@/lib/showrunner/journey";
import { pickHook, rollHooks } from "@/app/(app)/showrunner/video/beats-actions";
import { DirectionSheet } from "@/app/(app)/showrunner/storylines/DirectionSheet";

/**
 * The hook, on stage 1 (Tom, 2026-12-07): three matched sets of title, thumbnail words and first spoken line, each with
 * a hook score and what holds it back. Pick one (Plan this video then uses it), Re-roll, or Change with Tom's words.
 */
export function HookBox({ planId, episode, onEpisode }: { planId: string; episode: Episode; onEpisode: (episode: Episode) => void }) {
  const [busy, startBusy] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [directing, setDirecting] = useState(false);
  const run = (work: () => Promise<{ error: string | null; episode: Episode | null }>) =>
    startBusy(async () => {
      const result = await work();
      if (result.error) setError(result.error);
      else if (result.episode) {
        setError(null);
        onEpisode(result.episode);
      }
    });
  const { options, picked } = episode.hook;
  return (
    <section aria-label="Hook" className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Hook · title, thumbnail and first line</p>
      {options.length ? (
        <ul className="space-y-2">
          {options.map((option, at) => {
            const isPicked = picked === at;
            return (
              <li key={`${at}-${option.title}`}>
                <button
                  type="button"
                  disabled={busy}
                  aria-pressed={isPicked}
                  onClick={() => run(() => pickHook(planId, isPicked ? null : at))}
                  className={`block w-full rounded-xl border-2 bg-white p-3 text-left transition-colors disabled:opacity-60 ${
                    isPicked ? "border-[#0f172a]" : "border-slate-200 hover:border-slate-400"
                  }`}
                >
                  {option.type ? <span className="mb-1 inline-block rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold capitalize text-slate-600">{option.type}</span> : null}
                  <span className="flex items-start justify-between gap-3">
                    <span className="font-bold text-slate-900">{option.title}</span>
                    <span className="flex shrink-0 items-center gap-1 text-sm font-bold tabular-nums">
                      {isPicked ? <Check size={16} strokeWidth={3} aria-label="Picked" className="text-[#0f172a]" /> : null}
                      <span className={tone(option.score)}>{option.score ?? "–"}</span>
                    </span>
                  </span>
                  {option.thumbnail ? (
                    <span className="mt-1 inline-block rounded bg-[#0f172a] px-2 py-0.5 text-xs font-extrabold uppercase tracking-wide text-white">{option.thumbnail}</span>
                  ) : null}
                  <span className="mt-1.5 block text-sm italic text-slate-800">“{option.line}”</span>
                  {option.coldOpen ? (
                    <span className="mt-1 block text-xs text-slate-600">
                      <span className="font-semibold">Cold open: </span>
                      {option.coldOpen}
                    </span>
                  ) : null}
                  {/* Hook strength: the six parts, the weakest in red (Tom, 2026-12-07). */}
                  {Object.keys(option.parts).length ? (
                    <span className="mt-2 grid grid-cols-3 gap-1 sm:grid-cols-6">
                      {HOOK_PARTS.map((part) => {
                        const got = option.parts[part.id] ?? 0;
                        const weak = got / part.max < 0.6;
                        return (
                          <span key={part.id} className={`rounded-md px-1.5 py-1 text-center text-[11px] leading-tight ${weak ? "bg-rose-50 text-rose-800" : "bg-slate-100 text-slate-700"}`}>
                            <span className="block font-semibold">{part.label}</span>
                            <span className="tabular-nums">
                              {got}/{part.max}
                            </span>
                          </span>
                        );
                      })}
                    </span>
                  ) : null}
                  {option.holdsBack && (option.score ?? 0) < 85 ? <span className="mt-1.5 block text-xs text-rose-700">{option.holdsBack}</span> : null}
                  {option.checks.map((check) => (
                    <span key={check} className="mt-1 block text-xs font-semibold text-amber-800">
                      ⚠ {check}
                    </span>
                  ))}
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
      <div className={`grid gap-2 ${options.length ? "grid-cols-2" : ""}`}>
        <button
          type="button"
          disabled={busy}
          onClick={() => run(() => rollHooks(planId))}
          className={`flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl px-3 text-sm font-semibold disabled:opacity-60 ${
            options.length ? "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50" : "bg-slate-900 text-white"
          }`}
        >
          <Dices size={16} aria-hidden="true" /> {busy ? "Writing hooks…" : options.length ? "Re-roll" : "Write hook options"}
        </button>
        {options.length ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => setDirecting(true)}
            className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            <MessageSquareText size={16} aria-hidden="true" /> Change
          </button>
        ) : null}
      </div>
      {directing ? (
        <DirectionSheet
          episode="Hook · stage 1"
          heading="Change the hook"
          intro="What should the hook say or do? Johnny writes three new ones that follow it."
          placeholder="E.g. open on the truck dying on the highway, or ask what happens to your books when your vehicle dies."
          action="Write new hooks"
          busy={busy}
          onClose={() => setDirecting(false)}
          onSubmit={(note) => {
            setDirecting(false);
            run(() => rollHooks(planId, note));
          }}
        />
      ) : null}
      {error ? <p role="alert" className="text-sm text-rose-700">{error}</p> : null}
    </section>
  );
}

function tone(score: number | null): string {
  if (score === null) return "text-slate-400";
  return score >= 80 ? "text-emerald-700" : score >= 50 ? "text-amber-700" : "text-rose-700";
}
