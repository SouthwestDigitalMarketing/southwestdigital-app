"use client";

import { useActionState, useState, useTransition } from "react";
import Link from "next/link";
import { Dices, Sparkles } from "lucide-react";
import { PendingButton } from "@/components/showrunner/phases/PendingButton";
import { STAGES, type Journey } from "@/lib/showrunner/journey";
import { draftStoryJourney, rerollStorySlot, saveSlotIdea, settleSuggestions, startSlotVideo, type JourneyState } from "./actions";
import { PixelHero } from "./PixelHero";
import { Sheet } from "@/components/showrunner/phases/improve/Sheet";

const START: JourneyState = { error: null };

/**
 * The hero's journey as a wheel (Tom, 2026-12-06): eight video slots clockwise from the top around a pixel hero. Green
 * = a video is in the slot, gray = empty, dark = the one open. Tapping a slot opens a pop-up (Sheet): its video idea
 * (editable) and Make this video / Open video. Draft with Johnny fills the ideas.
 */
export function JourneyWheel({ storyId, journey, videos }: {
  storyId: string;
  journey: Journey;
  /** Titles and status lines of the videos linked in slots, by plan id. */
  videos: Record<string, { title: string; line: string; score: number | null }>;
}) {
  // The slot whose pop-up is open, or null (Tom, 2026-12-06: tapping a slot opens a modal).
  const [open, setOpen] = useState<number | null>(null);
  const [drafting, startDraft] = useTransition();
  const [draftError, setDraftError] = useState<string | null>(null);
  const empty = journey.slots.every((slot) => !slot.idea && !slot.planId);
  const suggested = journey.slots.filter((one) => one.suggestion).length;
  const [settling, startSettle] = useTransition();
  const settle = (index: number | null, apply: boolean) =>
    startSettle(async () => {
      await settleSuggestions(storyId, index, apply);
    });
  const slot = open === null ? null : journey.slots[open];
  const stage = open === null ? null : STAGES[open];
  const video = slot?.planId ? videos[slot.planId] : undefined;

  return (
    <div className="space-y-4">
      <div className="relative mx-auto aspect-square w-full max-w-md">
        <svg viewBox="0 0 100 100" aria-hidden="true" className="absolute inset-0 h-full w-full">
          <circle cx="50" cy="50" r="38" fill="none" stroke="#cbd5e1" strokeWidth="0.6" strokeDasharray="1.5 1.5" />
        </svg>
        <div className="absolute left-1/2 top-1/2 w-[22%] -translate-x-1/2 -translate-y-1/2">
          <PixelHero className="h-auto w-full" />
        </div>
        {STAGES.map((one, at) => {
          const angle = ((-90 + at * 45) * Math.PI) / 180;
          const left = 50 + 38 * Math.cos(angle);
          const top = 50 + 38 * Math.sin(angle);
          const filled = Boolean(journey.slots[at].planId);
          const isOpen = at === open;
          return (
            <button
              key={one.id}
              type="button"
              onClick={() => setOpen(at)}
              aria-pressed={isOpen}
              aria-label={`${at + 1}. ${one.name}${filled ? ", has a video" : ", empty"}`}
              style={{ left: `${left}%`, top: `${top}%` }}
              className="group absolute flex w-24 -translate-x-1/2 -translate-y-1/2 cursor-pointer flex-col items-center gap-1 sm:w-28"
            >
              {/* Hover colors are !important: SWapp's theme rules ([data-theme] .bg-white, .border-slate-300, .text-slate-500)
                  sit outside Tailwind's layers and would otherwise beat them. */}
              <span
                className={`flex h-10 w-10 items-center justify-center rounded-full border-2 text-sm font-bold shadow-sm transition duration-150 group-hover:scale-110 group-hover:shadow-md group-focus-visible:scale-110 sm:h-12 sm:w-12 ${
                  isOpen
                    ? "border-slate-900 bg-slate-900 text-white"
                    : filled
                      ? "border-emerald-500 bg-emerald-50 text-emerald-800 group-hover:!border-[#0f172a] group-hover:!bg-[#0f172a] group-hover:!text-white"
                      : "border-slate-300 bg-white text-slate-500 group-hover:!border-[#0f172a] group-hover:!bg-[#0f172a] group-hover:!text-white"
                }`}
              >
                {at + 1}
              </span>
              {journey.slots[at].suggestion ? (
                <span aria-label="Update suggested" className="absolute right-6 top-0 h-3 w-3 rounded-full border-2 border-white bg-amber-500 sm:right-7" />
              ) : null}
              <span className="text-center text-[11px] font-semibold leading-tight text-slate-700 transition group-hover:text-slate-900 group-hover:underline sm:text-xs">{one.name}</span>
              {/* On hover, the slot as a Videos-list card (Tom, 2026-12-06): thumbnail, title, date · state, score. */}
              <SlotCard number={at + 1} stage={one.name} idea={journey.slots[at].idea} video={journey.slots[at].planId ? videos[journey.slots[at].planId as string] : undefined} suggested={Boolean(journey.slots[at].suggestion)} />
            </button>
          );
        })}
      </div>

      {suggested ? (
        // Optional cohesion updates after a slot changed (Tom, 2026-12-06).
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
          <span className="flex-1 font-semibold">
            Johnny suggests updates to {suggested} {suggested === 1 ? "slot" : "slots"} so the story stays connected. Tap a slot with a dot to see it.
          </span>
          <button type="button" disabled={settling} onClick={() => settle(null, true)} className="min-h-10 rounded-lg bg-slate-900 px-3 font-semibold text-white disabled:opacity-60">
            Apply all
          </button>
          <button type="button" disabled={settling} onClick={() => settle(null, false)} className="min-h-10 rounded-lg border border-amber-300 bg-white px-3 font-semibold text-amber-950 disabled:opacity-60">
            Dismiss
          </button>
        </div>
      ) : null}

      {open !== null && slot && stage ? (
        <Sheet id={`slot-sheet-${open}`} kicker={`Slot ${open + 1} · ${stage.plain}`} heading={stage.name} onClose={() => setOpen(null)}>
          <div className="space-y-3 pb-2">
            {slot.suggestion ? (
              <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">Suggested update, so the story stays connected</p>
                <p className="text-sm text-slate-800">{slot.suggestion}</p>
                <div className="flex gap-2">
                  <button type="button" disabled={settling} onClick={() => settle(open, true)} className="min-h-10 rounded-lg bg-slate-900 px-3 text-sm font-semibold text-white disabled:opacity-60">
                    Use this
                  </button>
                  <button type="button" disabled={settling} onClick={() => settle(open, false)} className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 disabled:opacity-60">
                    Keep mine
                  </button>
                </div>
              </div>
            ) : null}
            <SlotIdea key={`${open}-${slot.idea}`} storyId={storyId} index={open} idea={slot.idea} locked={Boolean(slot.planId)} />
            {video ? (
              <Link
                href={`/showrunner/video/${encodeURIComponent(slot.planId as string)}`}
                className="flex min-h-12 items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3 text-sm"
              >
                <span>
                  <span className="block font-semibold text-slate-900">{video.title}</span>
                  <span className="block text-xs text-slate-600">{video.line}</span>
                </span>
                <span className="font-semibold text-emerald-800">Open video</span>
              </Link>
            ) : (
              <form action={startSlotVideo.bind(null, storyId, open)}>
                <PendingButton pendingText="Opening…" className="flex min-h-12 w-full items-center justify-center rounded-xl bg-[#ff0000] px-4 text-base font-semibold text-white hover:bg-red-700">
                  Make this video
                </PendingButton>
              </form>
            )}
          </div>
        </Sheet>
      ) : null}

      <button
        type="button"
        disabled={drafting}
        onClick={() =>
          startDraft(async () => {
            setDraftError(null);
            const result = await draftStoryJourney(storyId);
            if (result.error) setDraftError(result.error);
          })
        }
        className={`flex min-h-11 w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold disabled:opacity-60 ${
          empty ? "bg-[#ff0000] text-white hover:bg-red-700" : "border border-slate-300 bg-white text-slate-800 hover:bg-slate-50"
        }`}
      >
        <Sparkles size={16} aria-hidden="true" /> {drafting ? "Drafting the journey…" : empty ? "Draft the journey" : "Re-draft every slot without a video"}
      </button>
      {draftError ? <p role="alert" className="text-sm text-rose-700">{draftError}</p> : null}
    </div>
  );
}

/** Edit the slot's idea directly, or Re-roll it; either one then asks Johnny for cohesion updates to the others. */
function SlotIdea({ storyId, index, idea, locked }: { storyId: string; index: number; idea: string; locked: boolean }) {
  const [state, action, saving] = useActionState(saveSlotIdea.bind(null, storyId, index), START);
  const [text, setText] = useState(idea);
  const [rolling, startRoll] = useTransition();
  const [rollError, setRollError] = useState<string | null>(null);
  return (
    <form action={action} className="mt-2 space-y-2">
      <label htmlFor={`slot-${index}`} className="sr-only">The video idea for this slot</label>
      <textarea
        id={`slot-${index}`}
        name="idea"
        rows={3}
        maxLength={400}
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder="What happens in this video?"
        className="block w-full rounded-xl border border-slate-300 bg-white p-3 text-sm text-slate-900 placeholder:text-slate-400"
      />
      <div className="flex flex-wrap gap-2">
        {text.trim() !== idea.trim() ? (
          <PendingButton pendingText="Saving, checking the other slots…" className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700">
            Save idea
          </PendingButton>
        ) : null}
        {locked ? null : (
          <button
            type="button"
            disabled={rolling || saving}
            onClick={() =>
              startRoll(async () => {
                setRollError(null);
                const result = await rerollStorySlot(storyId, index);
                if (result.error) setRollError(result.error);
              })
            }
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 disabled:opacity-60"
          >
            <Dices size={16} aria-hidden="true" /> {rolling ? "Re-rolling, checking the other slots…" : "Re-roll"}
          </button>
        )}
      </div>
      {state.error || rollError ? <p role="alert" className="text-sm text-rose-700">{state.error ?? rollError}</p> : null}
    </form>
  );
}

function scorePill(score: number | null): string {
  if (score === null) return "bg-slate-100 text-slate-500";
  return score >= 80 ? "bg-emerald-50 text-emerald-800" : score >= 50 ? "bg-amber-50 text-amber-800" : "bg-rose-50 text-rose-800";
}

/** The hover card: what the slot's video is (or would be), laid out like a card on the Videos list. */
function SlotCard({ number, stage, idea, video, suggested }: {
  number: number;
  stage: string;
  idea: string;
  video?: { title: string; line: string; score: number | null };
  suggested: boolean;
}) {
  const score = video?.score ?? null;
  return (
    <span
      role="tooltip"
      className="pointer-events-none absolute left-1/2 top-full z-20 mt-1 hidden w-80 -translate-x-1/2 items-center gap-3 rounded-xl border border-slate-200 bg-white p-2 text-left shadow-lg group-hover:flex group-focus-visible:flex"
    >
      <span className="aspect-video w-24 shrink-0 rounded-lg bg-slate-100" aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 text-sm font-semibold leading-snug text-slate-900">{video?.title ?? (idea || "Empty slot")}</span>
        <span className="mt-0.5 block text-xs text-slate-500">
          {video ? video.line : `Slot ${number} · ${stage} · ${idea ? "Not started" : "Empty"}`}
        </span>
        <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${scorePill(score)}`}>Score {score ?? "–"}</span>
        {suggested ? <span className="ml-1 inline-block rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800">Update suggested</span> : null}
      </span>
    </span>
  );
}
