"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, MessageSquareText, Sparkles, TrendingUp } from "lucide-react";
import { PendingButton } from "@/components/showrunner/phases/PendingButton";
import { STAGES, type Journey } from "@/lib/showrunner/journey";
import type { Thread } from "@/lib/showrunner/editorial";
import { ThreadPills } from "@/components/showrunner/editorial/ThreadPills";
import { acceptSlotIdea, draftStoryJourney, rerollStorySlot, settleSuggestions, startSlotVideo } from "./actions";
import type { SlotRead } from "@/lib/showrunner/journey";
import { PixelHero } from "./PixelHero";
import { DirectionSheet } from "./DirectionSheet";
import { ImproveSheet } from "./ImproveSheet";


/**
 * The hero's journey as a wheel (Tom, 2026-12-06): eight video slots clockwise from the top around a pixel hero. Green
 * = a video is in the slot, gray = empty, dark = the one selected. Two columns (Tom, 2026-12-06; stacked on phones): the
 * wheel, and the selected slot's detail: a Videos-list card, its idea (edit or Re-roll), any suggested update, and
 * Make this video / Open video. Hovering a slot selects it (the whole panel follows). Draft the journey fills the ideas.
 */
/** A slot's video: its real title (null until planned), status, provisional score, and actual (scorecard) score. */
type VideoInfo = { title: string | null; line: string; score: number | null; actual: number | null; filming: boolean };

/** The Overview: a stop in the cycle between the last slot and the first (Tom, 2026-12-06). */
const OVERVIEW = STAGES.length;
const STOPS = STAGES.length + 1;

export function JourneyWheel({ storyId, journey, videos, question, initial }: {
  storyId: string;
  /** The slot to open first (the video page opens its own episode); else the first empty slot. */
  initial?: number;
  /** The storyline's question: the Overview's sentence until Johnny has written the arc. */
  question: string;
  journey: Journey;
  /** Titles and status lines of the videos linked in slots, by plan id. */
  videos: Record<string, VideoInfo>;
}) {
  // Two columns (Tom, 2026-12-06): the wheel, and the slot's detail. Clicking selects a slot; hovering previews one.
  const firstEmpty = journey.slots.findIndex((one) => !one.planId);
  const start = initial ?? (firstEmpty >= 0 ? firstEmpty : 0);
  const [selected, setShown] = useState(start);
  // The dark circle marks the slot Tom clicked (or reached with the arrows); hovering only outlines a slot, while the
  // panel follows the hover (Tom, 2026-12-06).
  const [pinned, setPinned] = useState(start);
  const setSelected = (index: number) => {
    setShown(index);
    setPinned(index);
  };
  // Hovering a slot selects it, so the whole detail panel follows the mouse and stays put while Tom uses it
  // (Tom, 2026-12-06: "when I hover over a stage, we should see the complete detail panel update").
  const open = selected;
  const [drafting, startDraft] = useTransition();
  const [draftError, setDraftError] = useState<string | null>(null);
  const empty = journey.slots.every((slot) => !slot.idea && !slot.planId);
  const suggested = journey.slots.filter((one) => one.suggestion).length;
  const [settling, startSettle] = useTransition();
  const settle = (index: number | null, apply: boolean) =>
    startSettle(async () => {
      await settleSuggestions(storyId, index, apply);
    });
  const overview = open === OVERVIEW;
  const slot = journey.slots[overview ? 0 : open];
  const stage = STAGES[overview ? 0 : open];
  const video = slot.planId ? videos[slot.planId] : undefined;

  return (
    <div className="space-y-4">
      {suggested ? (
        // Optional cohesion updates after a slot changed (Tom, 2026-12-06).
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
          <span className="flex-1 font-semibold">
            Johnny suggests updates to {suggested} {suggested === 1 ? "slot" : "slots"} so the story stays connected. The amber numbers may need updating: open one to see the suggestion.
          </span>
          <button type="button" disabled={settling} onClick={() => settle(null, true)} className="min-h-10 rounded-lg bg-slate-900 px-3 font-semibold text-white disabled:opacity-60">
            Apply all
          </button>
          <button type="button" disabled={settling} onClick={() => settle(null, false)} className="min-h-10 rounded-lg border border-amber-300 bg-white px-3 font-semibold text-amber-950 disabled:opacity-60">
            Dismiss
          </button>
        </div>
      ) : null}
      <div className="grid items-start gap-6 lg:grid-cols-2">
      <div className="relative mx-auto aspect-square w-full max-w-md">
        <svg viewBox="0 0 100 100" aria-hidden="true" className="absolute inset-0 h-full w-full">
          {/* On the Overview the ring turns solid, same color and weight, joining every episode (Tom, 2026-12-06). */}
          <circle
            cx="50"
            cy="50"
            r="38"
            fill="none"
            stroke="#cbd5e1"
            strokeWidth="0.6"
            strokeDasharray={selected === OVERVIEW ? undefined : "1.5 1.5"}
          />
        </svg>
        {/* The hero opens the Overview. */}
        <button
          type="button"
          onClick={() => setSelected(OVERVIEW)}
          aria-label="Overview of the whole journey"
          aria-pressed={selected === OVERVIEW}
          className="absolute left-1/2 top-1/2 w-[22%] -translate-x-1/2 -translate-y-1/2 cursor-pointer rounded-xl transition hover:scale-105"
        >
          <PixelHero className="h-auto w-full" />
        </button>
        {STAGES.map((one, at) => {
          const angle = ((-90 + at * 45) * Math.PI) / 180;
          const left = 50 + 38 * Math.cos(angle);
          const top = 50 + 38 * Math.sin(angle);
          const filled = Boolean(journey.slots[at].planId);
          const isOpen = at === pinned;
          const all = pinned === OVERVIEW;
          return (
            <button
              key={one.id}
              type="button"
              onClick={() => setSelected(at)}
              onMouseEnter={() => setShown(at)}
              onFocus={() => setShown(at)}
              aria-pressed={isOpen}
              aria-label={`${at + 1}. ${one.name}${filled ? ", has a video" : ", empty"}${journey.slots[at].suggestion ? ", may need updating" : ""}`}
              style={{ left: `${left}%`, top: `${top}%` }}
              className="group absolute flex w-24 -translate-x-1/2 -translate-y-1/2 cursor-pointer flex-col items-center gap-1 sm:w-28"
            >
              {/* Hover colors are !important: SWapp's theme rules ([data-theme] .bg-white, .border-slate-300, .text-slate-500)
                  sit outside Tailwind's layers and would otherwise beat them. */}
              <span
                className={`flex h-10 w-10 items-center justify-center rounded-full border-2 text-sm font-bold shadow-sm transition duration-150 group-hover:scale-110 group-hover:shadow-md group-focus-visible:scale-110 sm:h-12 sm:w-12 ${
                  isOpen
                    ? "border-slate-900 bg-slate-900 text-white"
                    : journey.slots[at].suggestion
                      ? // May need updating after another episode changed (Tom, 2026-12-06: shown by the number's color).
                        "!border-amber-500 !bg-amber-50 !text-amber-800 group-hover:!border-[#0f172a]"
                      : all
                      ? "!border-[#0f172a] bg-white !text-[#0f172a]"
                      : filled
                      ? "border-emerald-500 bg-emerald-50 text-emerald-800 group-hover:!border-[#0f172a]"
                      : "border-slate-300 bg-white text-slate-500 group-hover:!border-[#0f172a]"
                }`}
              >
                {at + 1}
              </span>
              <span className="text-center text-[11px] font-semibold leading-tight text-slate-700 transition group-hover:text-slate-900 group-hover:underline sm:text-xs">{one.name}</span>
            </button>
          );
        })}
      </div>


      {/* The slot's detail: the video card, its idea, and what to do next. */}
      <section aria-label={`Slot ${open + 1}: ${stage.name}`} className="space-y-3">
        {/* Arrows cycle through the episodes, wrapping around the circle: bare chevrons, narrow and tall (Tom, 2026-12-06). */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSelected((selected + STOPS - 1) % STOPS)}
            aria-label="Previous episode"
            className="flex h-20 w-6 shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <ChevronLeft size={28} strokeWidth={1.75} className="scale-y-150" aria-hidden="true" />
          </button>
          {/* The episode's card sits between the arrows, no slot line above it (Tom, 2026-12-06: saves height). */}
          <div className="min-w-0 flex-1">
            {overview ? (
              <p className="text-center text-xs font-semibold uppercase tracking-wide text-slate-500">Overview · the whole journey</p>
            ) : (
              <SlotCard title={slot.title} stage={stage.name} idea={slot.idea} video={video} suggested={Boolean(slot.suggestion)} threads={slot.threads} />
            )}
          </div>
          <button
            type="button"
            onClick={() => setSelected((selected + 1) % STOPS)}
            aria-label="Next episode"
            className="flex h-20 w-6 shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <ChevronRight size={28} strokeWidth={1.75} className="scale-y-150" aria-hidden="true" />
          </button>
        </div>
        {overview ? (
          <Overview arc={journey.arc || question} journey={journey} videos={videos} onPick={setSelected} />
        ) : (
        <>
        {/* The tie-in to the business goal, with a provisional and an actual score (Tom, 2026-12-06). */}
        <div className="rounded-xl border border-blue-200 bg-blue-50 p-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-blue-800">Business goal · 100 talks to real estate investors</p>
          <p className="mt-1 text-sm text-slate-800">{slot.fit || "Johnny has not said how this episode serves the goal yet. Re-roll or edit it to get one."}</p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <div className="rounded-lg bg-white p-2 text-center">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Provisional</p>
              <p className={`text-2xl font-extrabold tabular-nums ${scoreText(video?.score ?? slot.score)}`}>{video?.score ?? slot.score ?? "–"}</p>
              <p className="text-[11px] text-slate-500">Johnny’s estimate now</p>
            </div>
            <div className="rounded-lg bg-white p-2 text-center">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Actual</p>
              <p className={`text-2xl font-extrabold tabular-nums ${scoreText(video?.actual ?? null)}`}>{video?.actual ?? "–"}</p>
              <p className="text-[11px] text-slate-500">{video?.actual != null ? "From the finished video" : "After the video is finished"}</p>
            </div>
          </div>
        </div>
        {(
          <>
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
            <SlotIdea key={`${open}-${slot.idea}-${slot.input}`} storyId={storyId} index={open} input={slot.input} locked={Boolean(video?.filming)} score={video?.score ?? slot.score} />
            {video ? (
              <Link
                href={`/showrunner/video/${encodeURIComponent(slot.planId as string)}`}
                className="flex min-h-12 w-full items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-base font-semibold text-slate-900 hover:bg-slate-50"
              >
                Open video
              </Link>
            ) : (
              <form action={startSlotVideo.bind(null, storyId, open)}>
                <PendingButton pendingText="Opening…" className="flex min-h-12 w-full items-center justify-center rounded-xl bg-[#ff0000] px-4 text-base font-semibold text-white hover:bg-red-700">
                  Make this video
                </PendingButton>
              </form>
            )}
          </>
        )}
        </>
        )}
      </section>
      </div>

      {/* Only an empty journey offers a draft; once drafted, slots change one at a time (Tom, 2026-12-06: no re-draft). */}
      {empty ? (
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
          "bg-[#ff0000] text-white hover:bg-red-700"
        }`}
      >
        <Sparkles size={16} aria-hidden="true" /> {drafting ? "Drafting the journey…" : "Draft the journey"}
      </button>
      ) : null}
      {draftError ? <p role="alert" className="text-sm text-rose-700">{draftError}</p> : null}
    </div>
  );
}

/** Tom's input, Improve (fixes, or a plain re-roll) and Change this episode; accepting a rewrite asks Johnny for cohesion updates to the others. */
function SlotIdea({ storyId, index, input, locked, score }: { storyId: string; index: number; input: string; locked: boolean; score: number | null }) {
  const saving = false;
  const [rolling, startRoll] = useTransition();
  const [rollError, setRollError] = useState<string | null>(null);
  // A re-roll is a preview until Tom accepts it (Tom, 2026-12-06: accept, re-roll again, or cancel).
  const [candidate, setCandidate] = useState<SlotRead | null>(null);
  const [accepting, startAccept] = useTransition();
  // Change this episode (Tom, 2026-12-06): Tom tells Johnny what it should be instead; same preview as a re-roll.
  const [directing, setDirecting] = useState(false);
  const [usedDirection, setUsedDirection] = useState("");
  // Improve (Tom, 2026-12-06: replaces Re-roll): a fix Tom picks is an angle for the rewrite, not his words.
  const [improving, setImproving] = useState(false);
  // Make it client work starts the Change this episode box with Johnny's idea; Tom adds what really happened.
  const [seed, setSeed] = useState<string | null>(null);
  const [usedAngle, setUsedAngle] = useState("");
  const roll = (note = usedDirection, angle = usedAngle) =>
    startRoll(async () => {
      setRollError(null);
      setUsedDirection(note);
      setUsedAngle(angle);
      const result = await rerollStorySlot(storyId, index, note, angle);
      if (result.error || !result.read) setRollError(result.error ?? "Johnny did not write a new idea.");
      else setCandidate(result.read);
    });
  return (
    <div className="mt-2 space-y-2">
      {/* Tom's own words for the episode, in full (Tom, 2026-12-06: "I need a way to see/update my actual input"). */}
      {input ? (
        <div className="rounded-xl border border-slate-300 bg-white p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Your input</p>
            {locked ? null : (
              <button
                type="button"
                disabled={rolling || saving}
                onClick={() => setDirecting(true)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
              >
                {rolling && usedDirection ? "Rewriting…" : "Edit"}
              </button>
            )}
          </div>
          <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-slate-800">{input}</p>
        </div>
      ) : null}
      {/* No idea box: the card above already shows it (Tom, 2026-12-06); Change this episode rewrites it. */}
      <div className="flex flex-col gap-2">
        {locked || candidate ? null : (
          <button
            type="button"
            disabled={rolling || saving}
            onClick={() => setImproving(true)}
            className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            <TrendingUp size={16} aria-hidden="true" /> {rolling && !usedDirection ? "Rewriting…" : "Improve"}
          </button>
        )}
        {improving ? (
          <ImproveSheet
            storyId={storyId}
            index={index}
            episode={`${STAGES[index].name} · ${STAGES[index].plain}`}
            onClose={() => setImproving(false)}
            onFix={(change) => {
              setImproving(false);
              roll("", change);
            }}
            onTell={(start) => {
              setImproving(false);
              setSeed(start);
              setDirecting(true);
            }}
            onReroll={() => {
              setImproving(false);
              roll("", "");
            }}
          />
        ) : null}
        {locked || candidate || input ? null : (
          <button
            type="button"
            disabled={rolling || saving}
            onClick={() => setDirecting(true)}
            className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            <MessageSquareText size={16} aria-hidden="true" /> {rolling && usedDirection ? "Rewriting…" : "Change this episode"}
          </button>
        )}
        {directing ? (
          <DirectionSheet
            episode={`${STAGES[index].name} · ${STAGES[index].plain}`}
            initial={seed ? [input, seed].filter(Boolean).join("\n\n") : input}
            busy={rolling}
            onClose={() => {
              setDirecting(false);
              setSeed(null);
            }}
            onSubmit={(next) => {
              setDirecting(false);
              setSeed(null);
              roll(next, "");
            }}
          />
        ) : null}
        {candidate ? (
          <div className="space-y-2 rounded-xl border border-blue-200 bg-blue-50 p-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-blue-800">New version</p>
            {candidate.title ? <p className="text-sm font-semibold text-slate-900">{candidate.title}</p> : null}
            <p className="text-sm text-slate-800">{candidate.idea}</p>
            {/* How it answers the low-score reason, and its own goal sentence (Tom, 2026-12-06). */}
            {candidate.why ? (
              <p className="text-sm text-slate-800">
                <span className="font-semibold">What changed: </span>
                {candidate.why}
              </p>
            ) : null}
            {candidate.fit ? (
              <p className="text-sm text-slate-800">
                <span className="font-semibold">Business goal: </span>
                {candidate.fit}
              </p>
            ) : null}
            <span className="flex flex-wrap items-center gap-1">
              <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${scorePill(candidate.score)}`}>
                Score {score ?? "–"} → {candidate.score ?? "–"}
              </span>
              <ThreadPills threads={candidate.threads} />
            </span>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                disabled={accepting || rolling}
                onClick={() =>
                  startAccept(async () => {
                    const result = await acceptSlotIdea(storyId, index, candidate, usedDirection);
                    if (result.error) setRollError(result.error);
                    else {
                      setCandidate(null);
                    }
                  })
                }
                className="min-h-11 rounded-lg bg-slate-900 px-2 text-sm font-semibold text-white disabled:opacity-60"
              >
                {accepting ? "Saving…" : "Accept"}
              </button>
              <button type="button" disabled={accepting || rolling} onClick={() => roll()} className="min-h-11 rounded-lg border border-slate-300 bg-white px-2 text-sm font-semibold text-slate-700 disabled:opacity-60">
                {rolling ? "Working…" : usedDirection ? "Try again" : "Re-roll again"}
              </button>
              <button type="button" disabled={accepting} onClick={() => setCandidate(null)} className="min-h-11 rounded-lg border border-slate-300 bg-white px-2 text-sm font-semibold text-slate-700 disabled:opacity-60">
                Cancel
              </button>
            </div>
            {accepting ? <p className="text-xs text-slate-500">Saving, and checking whether the other slots still fit…</p> : null}
          </div>
        ) : null}
      </div>
      {rollError ? <p role="alert" className="text-sm text-rose-700">{rollError}</p> : null}
    </div>
  );
}

/** A big score's color: green 80+, amber 50-79, red under 50, gray when not scored. */
function scoreText(score: number | null): string {
  if (score === null) return "text-slate-400";
  return score >= 80 ? "text-emerald-700" : score >= 50 ? "text-amber-700" : "text-rose-700";
}

function scorePill(score: number | null): string {
  if (score === null) return "bg-slate-100 text-slate-500";
  return score >= 80 ? "bg-emerald-50 text-emerald-800" : score >= 50 ? "bg-amber-50 text-amber-800" : "bg-rose-50 text-rose-800";
}

/** The first sentence of an idea (the card shows one sentence under the title). */
function firstSentence(text: string): string {
  const match = /^.*?[.!?](?=\s|$)/.exec(text.trim());
  return (match ? match[0] : text).trim();
}

/**
 * The slot as a card (Tom, 2026-12-06): the video's title in bold, one sentence under it, then the threads and status.
 * The real video's title wins once it is planned. Scores live in the Business goal box under it.
 */
function SlotCard({ title, stage, idea, video, suggested, threads }: {
  title: string;
  stage: string;
  idea: string;
  video?: VideoInfo;
  suggested: boolean;
  threads: Thread[];
}) {
  return (
    <span className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-2 text-left">
      <span className="aspect-video w-24 shrink-0 rounded-lg bg-slate-100" aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 text-sm font-semibold leading-snug text-slate-900">{video?.title || title || stage}</span>
        {idea ? <span className="mt-0.5 line-clamp-2 text-xs text-slate-600">{firstSentence(idea)}</span> : null}
        <span className="mt-1 flex flex-wrap items-center gap-1">
          <ThreadPills threads={threads} />
          <span className="text-xs text-slate-500">{video ? video.line : idea ? "Not started" : "Empty"}</span>
          {suggested ? <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800">Update suggested</span> : null}
        </span>
      </span>
    </span>
  );
}

/** The Overview: the arc in one sentence, then every episode in a table; a row opens that episode. */
function Overview({ arc, journey, videos, onPick }: {
  arc: string;
  journey: Journey;
  videos: Record<string, VideoInfo>;
  onPick: (index: number) => void;
}) {
  return (
    <div className="space-y-3">
      <p className="text-base font-semibold leading-snug text-slate-900">{arc || "Draft the journey to see the arc."}</p>
      <div className="overflow-x-auto rounded-xl border border-slate-200">
        {/* One line per episode (Tom, 2026-12-06). */}
        <table className="w-full min-w-[360px] whitespace-nowrap text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
            <tr>
              <th scope="col" className="px-3 py-2">#</th>
              <th scope="col" className="px-3 py-2">Episode</th>
              <th scope="col" className="px-3 py-2">Video title</th>
              <th scope="col" className="px-3 py-2 text-center">Score</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {journey.slots.map((slot, at) => {
              const video = slot.planId ? videos[slot.planId] : undefined;
              const score = video?.score ?? slot.score;
              return (
                <tr key={STAGES[at].id} onClick={() => onPick(at)} className="cursor-pointer align-middle transition-colors duration-150 hover:bg-slate-100">
                  <td className="px-3 py-2 font-semibold tabular-nums text-slate-500">{at + 1}</td>
                  <td className="px-3 py-2">
                    <button type="button" onClick={() => onPick(at)} className="whitespace-nowrap text-left font-semibold text-slate-900">
                      {STAGES[at].name}
                    </button>
                  </td>
                  {/* The video's title, else the slot's working title; status left off (Tom, 2026-12-06). */}
                  <td className="max-w-0 w-full truncate px-3 py-2 text-slate-700" title={video?.title || slot.title || undefined}>
                    {video?.title || slot.title || "–"}
                  </td>
                  <td className="px-3 py-2 text-center">
                    <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${scorePill(score)}`}>{score ?? "–"}</span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
