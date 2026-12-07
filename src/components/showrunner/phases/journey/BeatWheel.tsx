"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Check, ChevronDown, ChevronLeft, ChevronRight, Dices, MessageSquareText, Video } from "lucide-react";
import { isStageName, ROLE_LABELS, STAGES, VIEW_LABELS, type ViewKind, type ViewRole } from "@/lib/showrunner/journey";
import type { Beat, Episode } from "@/lib/showrunner/beats";
import { acceptBeat, addFilmingNote, approveBeat, rerollBeat, saveBeatScript, settleBeats, writeBeatScripts } from "@/app/(app)/showrunner/video/beats-actions";
import { PixelHero } from "@/app/(app)/showrunner/storylines/PixelHero";
import { DirectionSheet } from "@/app/(app)/showrunner/storylines/DirectionSheet";
import { HookBox } from "./HookBox";
import { ShotSheet } from "./ShotSheet";

const OVERVIEW = STAGES.length;
const STOPS = STAGES.length + 1;

/**
 * The video's eight beats on the hero's journey wheel (Tom, 2026-12-06): the wheel left, the beat right. Hovering a
 * beat shows it; clicking (or the arrows) pins it; the hero opens the Overview (its cards and every beat), where it starts. Each beat has
 * Re-roll and Change this beat (Tom's words are fact); accepting one asks Johnny which other beats should change
 * (amber numbers) and rescores the video.
 */
export function BeatWheel({ planId, episode, onEpisode, focus, overview: overviewCards }: {
  planId: string;
  episode: Episode;
  onEpisode: (episode: Episode) => void;
  /** Open this stage from outside (the Overview's Hook card opens stage 1); n changes on every request. */
  focus?: { index: number; n: number };
  /** The Overview cards, shown on the Overview stop above the list of stages. */
  overview?: React.ReactNode;
}) {
  // Opens on the Overview, no stage selected, until Tom taps one (Tom, 2026-12-07).
  const [shown, setShown] = useState<number>(OVERVIEW);
  const [pinned, setPinned] = useState<number>(OVERVIEW);
  const select = (index: number) => {
    setShown(index);
    setPinned(index);
  };
  // A request from outside to open a stage: applied while rendering (React's "adjust state on a prop change"), then
  // the wheel scrolls into view.
  const wheel = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(focus?.n ?? 0);
  if (focus && focus.n !== seen) {
    setSeen(focus.n);
    setShown(focus.index);
    setPinned(focus.index);
  }
  useEffect(() => {
    if (focus?.n) wheel.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [focus?.n]);
  const [settling, startSettle] = useTransition();
  const settle = (index: number | null, apply: boolean) =>
    startSettle(async () => {
      const result = await settleBeats(planId, index, apply);
      if (result.episode) onEpisode(result.episode);
    });
  const overview = shown === OVERVIEW;
  const beat = episode.beats[overview ? 0 : shown];
  const suggested = episode.beats.filter((one) => one.suggestion).length;
  const part = (at: number) => (episode.twoPart ? `Part ${at < 4 ? 1 : 2}` : null);

  return (
    <div ref={wheel} className="space-y-4">
      {suggested ? (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
          <span className="flex-1 font-semibold">The amber numbers may need updating: open one to see the suggestion.</span>
          <button type="button" disabled={settling} onClick={() => settle(null, true)} className="min-h-10 rounded-lg bg-slate-900 px-3 font-semibold text-white disabled:opacity-60">
            Apply all
          </button>
          <button type="button" disabled={settling} onClick={() => settle(null, false)} className="min-h-10 rounded-lg border border-amber-300 bg-white px-3 font-semibold text-amber-950 disabled:opacity-60">
            Dismiss
          </button>
        </div>
      ) : null}
      {/* minmax(0, 1fr): long one-line previews in the Overview cards must not widen the columns (2026-12-07: the wheel
          was pushed off a phone screen). */}
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="min-w-0">
        {/* The arrows sit above the wheel, around the stop's name (Tom, 2026-12-07). */}
        <div className="mx-auto flex max-w-md items-center gap-2">
          <button
            type="button"
            onClick={() => select((pinned + STOPS - 1) % STOPS)}
            aria-label="Previous stage"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <ChevronLeft size={26} strokeWidth={1.75} aria-hidden="true" />
          </button>
          <p className="min-w-0 flex-1 truncate text-center text-sm font-semibold text-slate-700">
            {overview ? "Overview" : `${shown + 1}. ${STAGES[shown].name}${part(shown) ? ` · ${part(shown)}` : ""}`}
          </p>
          <button
            type="button"
            onClick={() => select((pinned + 1) % STOPS)}
            aria-label="Next stage"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <ChevronRight size={26} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
        <div className="relative mx-auto aspect-square w-full max-w-md">
          <svg viewBox="0 0 100 100" aria-hidden="true" className="absolute inset-0 h-full w-full">
            <circle cx="50" cy="50" r="38" fill="none" stroke="#cbd5e1" strokeWidth="0.6" strokeDasharray={pinned === OVERVIEW ? undefined : "1.5 1.5"} />
            {/* A two-part episode: a line between beat 4 and beat 5 (and 8 and 1) splits the wheel into its parts. */}
            {episode.twoPart ? <line x1="50" y1="8" x2="50" y2="92" stroke="#cbd5e1" strokeWidth="0.4" strokeDasharray="1 1.5" /> : null}
          </svg>
          <button
            type="button"
            onClick={() => select(OVERVIEW)}
            aria-label="Overview"
            aria-pressed={pinned === OVERVIEW}
            className="absolute left-1/2 top-1/2 w-[22%] -translate-x-1/2 -translate-y-1/2 cursor-pointer rounded-xl transition hover:scale-105"
          >
            <PixelHero className="h-auto w-full" />
          </button>
          {STAGES.map((one, at) => {
            // Beats 1-4 down the right side, 5-8 up the left: with two parts, each half is one part.
            const angle = ((-90 + 22.5 + at * 45) * Math.PI) / 180;
            const left = 50 + 38 * Math.cos(angle);
            const top = 50 + 38 * Math.sin(angle);
            const isOpen = at === pinned;
            const flagged = Boolean(episode.beats[at]?.suggestion);
            return (
              <button
                key={one.id}
                type="button"
                onClick={() => select(at)}
                onMouseEnter={() => setShown(at)}
                onFocus={() => setShown(at)}
                aria-pressed={isOpen}
                aria-label={`Beat ${at + 1}. ${one.name}${episode.beats[at]?.approved ? ", approved" : ""}${flagged ? ", may need updating" : ""}`}
                style={{ left: `${left}%`, top: `${top}%` }}
                className="group absolute flex w-24 -translate-x-1/2 -translate-y-1/2 cursor-pointer flex-col items-center gap-1 sm:w-28"
              >
                {/* Hover colors are !important: SWapp's theme rules sit outside Tailwind's layers. */}
                <span
                  className={`flex h-10 w-10 items-center justify-center rounded-full border-2 text-sm font-bold shadow-sm transition duration-150 group-hover:scale-110 group-hover:shadow-md sm:h-12 sm:w-12 ${
                    isOpen
                      ? "border-slate-900 bg-slate-900 text-white"
                      : episode.beats[at]?.approved && !flagged
                        ? // Approved for filming (Tom, 2026-12-07).
                          "!border-emerald-600 !bg-emerald-50 !text-emerald-800 group-hover:!border-[#0f172a]"
                      : flagged
                        ? "!border-amber-500 !bg-amber-50 !text-amber-800 group-hover:!border-[#0f172a]"
                        : pinned === OVERVIEW
                          ? "!border-[#0f172a] bg-white !text-[#0f172a]"
                          : "border-slate-300 bg-white text-slate-500 group-hover:!border-[#0f172a]"
                  }`}
                >
                  {at + 1}
                </span>
                <span className="text-center text-[11px] font-semibold leading-tight text-slate-700 group-hover:text-slate-900 group-hover:underline sm:text-xs">{one.name}</span>
              </button>
            );
          })}
        </div>
        </div>

        <section aria-label={overview ? "Overview" : `Beat ${shown + 1}`} className="min-w-0 space-y-3">
          {overview ? null : (
            <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                {STAGES[shown].name}
                {part(shown) ? ` · ${part(shown)}` : ""}
              </p>
              <p className="mt-0.5 font-bold text-slate-900">{(isStageName(beat.title, shown) ? "" : beat.title) || STAGES[shown].plain}</p>
              <p className="mt-1 text-sm text-slate-700">{beat.idea}</p>
              <ViewerPart beat={beat} />
            </div>
          )}
          {overview ? (
            <>
              {overviewCards}
              <Overview episode={episode} onPick={select} />
            </>
          ) : (
            <>
              {beat.suggestion ? (
                <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">Suggested update</p>
                  <p className="text-sm text-slate-800">{beat.suggestion}</p>
                  <div className="flex gap-2">
                    <button type="button" disabled={settling} onClick={() => settle(shown, true)} className="min-h-10 rounded-lg bg-slate-900 px-3 text-sm font-semibold text-white disabled:opacity-60">
                      Use this
                    </button>
                    <button type="button" disabled={settling} onClick={() => settle(shown, false)} className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 disabled:opacity-60">
                      Keep mine
                    </button>
                  </div>
                </div>
              ) : null}
              <ScriptBox
                planId={planId}
                episode={episode}
                index={shown}
                onEpisode={onEpisode}
                onApproved={(next) => {
                  // On to the next stage not approved yet, so Tom goes round the wheel in one pass.
                  const ahead = [...Array(STAGES.length).keys()].map((step) => (shown + 1 + step) % STAGES.length).find((at) => !next.beats[at]?.approved);
                  select(ahead ?? OVERVIEW);
                }}
              />
              <BeatEdit key={`${shown}-${beat.idea}-${beat.input}`} planId={planId} index={shown} beat={beat} onEpisode={onEpisode} />
              {/* Stage 1 is where the hook goes (Tom, 2026-12-07). */}
              {shown === 0 ? <HookBox planId={planId} episode={episode} onEpisode={onEpisode} /> : null}
            </>
          )}
        </section>
      </div>
    </div>
  );
}

/** For the viewer (Tom, 2026-12-07): what the stage means for a property owner who uses QuickBooks, and what is shown. */
function ViewerPart({ beat }: { beat: Pick<Beat, "viewer" | "visual" | "role"> }) {
  if (!beat.viewer && (!beat.visual || beat.visual.kind === "talk")) return null;
  return (
    <div className="mt-2 rounded-lg border border-blue-100 bg-blue-50 p-2">
      <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-blue-800">
        For the viewer {beat.role ? <RoleTag role={beat.role} /> : null} {beat.visual ? <ViewTag kind={beat.visual.kind} /> : null}
      </p>
      {beat.viewer ? <p className="mt-1 text-sm text-slate-800">{beat.viewer}</p> : null}
      {beat.visual?.what ? (
        <p className="mt-1 text-sm text-slate-600">
          <span className="font-semibold">Show: </span>
          {beat.visual.what}
        </p>
      ) : null}
    </div>
  );
}

/** The viewer note's place in the books' story: Problem (red), Fix (amber), Result (green). */
function RoleTag({ role }: { role: ViewRole }) {
  const tone: Record<ViewRole, string> = { problem: "bg-rose-600 text-white", fix: "bg-amber-500 text-white", result: "bg-emerald-600 text-white" };
  return <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold normal-case tracking-normal ${tone[role]}`}>{ROLE_LABELS[role]}</span>;
}

function ViewTag({ kind }: { kind: ViewKind }) {
  const tone: Record<ViewKind, string> = {
    quickbooks: "bg-emerald-50 text-emerald-800",
    double: "bg-sky-50 text-sky-800",
    taxreturn: "bg-rose-50 text-rose-800",
    diagram: "bg-violet-50 text-violet-800",
    chart: "bg-amber-50 text-amber-900",
    number: "bg-amber-50 text-amber-900",
    talk: "bg-slate-100 text-slate-600",
  };
  return <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold normal-case tracking-normal ${tone[kind]}`}>{VIEW_LABELS[kind]}</span>;
}

/**
 * For filming (Tom, 2026-12-07): the shot and the script for this stage, in large text, each with Edit (saved as typed),
 * then Approve this stage. Scripts are written for every stage at once.
 */
function ScriptBox({ planId, episode, index, onEpisode, onApproved }: {
  planId: string;
  episode: Episode;
  index: number;
  onEpisode: (episode: Episode) => void;
  onApproved: (episode: Episode) => void;
}) {
  const [busy, startBusy] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<"script" | "shot" | null>(null);
  const beat = episode.beats[index];
  const missing = episode.beats.filter((one) => !one.script).length;
  const run = (work: () => Promise<{ error: string | null; episode: Episode | null }>, then?: (episode: Episode) => void) =>
    startBusy(async () => {
      const result = await work();
      if (result.error) setError(result.error);
      else if (result.episode) {
        setError(null);
        onEpisode(result.episode);
        then?.(result.episode);
      }
    });
  if (!beat.script) {
    return (
      <div className="space-y-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => run(() => writeBeatScripts(planId))}
          className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-base font-semibold text-white disabled:opacity-60"
        >
          <Video size={18} aria-hidden="true" />
          {busy ? "Writing the scripts…" : missing > 1 ? `Write script and shot (${missing} stages)` : "Write script and shot"}
        </button>
        {error ? <p role="alert" className="text-sm text-rose-700">{error}</p> : null}
      </div>
    );
  }
  const editButton = (field: "script" | "shot") => (
    <button
      type="button"
      disabled={busy}
      onClick={() => setEditing(field)}
      className="rounded-lg border border-slate-300 bg-white px-2.5 py-0.5 text-xs font-semibold normal-case tracking-normal text-slate-700 hover:bg-slate-50 disabled:opacity-60"
    >
      Edit
    </button>
  );
  return (
    <div className="space-y-2">
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
        <p className="flex items-center justify-between gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
          <span className="flex items-center gap-1.5">
            <Video size={14} aria-hidden="true" /> Shot
          </span>
          {editButton("shot")}
        </p>
        <p className="mt-1 text-sm text-slate-800">{beat.shot || "No shot yet."}</p>
      </div>
      <div className="rounded-xl border border-slate-200 bg-white p-3">
        <p className="flex items-center justify-between gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
          <span>Script · say this</span>
          {editButton("script")}
        </p>
        <p className="mt-1 whitespace-pre-wrap text-lg leading-relaxed text-slate-900">{beat.script}</p>
      </div>
      {/* Approve this stage (Tom, 2026-12-07): its story, viewer note, shot and script; any change clears it. */}
      {beat.approved ? (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2">
          <span className="flex items-center gap-1.5 text-sm font-semibold text-emerald-800">
            <Check size={16} strokeWidth={3} aria-hidden="true" /> Approved for filming
          </span>
          <button
            type="button"
            disabled={busy}
            onClick={() => run(() => approveBeat(planId, index, false))}
            className="rounded-lg border border-emerald-300 bg-white px-3 py-1 text-sm font-semibold text-emerald-800 disabled:opacity-60"
          >
            Undo
          </button>
        </div>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={() => run(() => approveBeat(planId, index, true), onApproved)}
          className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-base font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
        >
          <Check size={18} strokeWidth={3} aria-hidden="true" /> {busy ? "Saving…" : "Approve this stage"}
        </button>
      )}
      {editing === "shot" ? (
        <ShotSheet
          planId={planId}
          index={index}
          stage={`Stage ${index + 1} · ${STAGES[index].name}`}
          current={beat.shot}
          onClose={() => setEditing(null)}
          onUse={(shot, everyStage) => {
            setEditing(null);
            run(async () => {
              // A note for every stage first (it may rewrite other shots), then this stage's chosen shot.
              if (everyStage) {
                const noted = await addFilmingNote(planId, everyStage);
                if (noted.error) return noted;
              }
              return saveBeatScript(planId, index, "shot", shot);
            });
          }}
        />
      ) : editing ? (
        <DirectionSheet
          episode={`Stage ${index + 1} · ${STAGES[index].name}`}
          heading="Edit the script"
          intro="The words you say for this stage. Saved exactly as you type them."
          initial={beat.script}
          action="Save"
          busy={busy}
          onClose={() => setEditing(null)}
          onSubmit={(text) => {
            setEditing(null);
            run(() => saveBeatScript(planId, index, "script", text));
          }}
        />
      ) : null}
      {error ? <p role="alert" className="text-sm text-rose-700">{error}</p> : null}
    </div>
  );
}

/** Tom's words for the beat, Re-roll and Change this beat; a new version is a preview until he accepts it. */
function BeatEdit({ planId, index, beat, onEpisode }: { planId: string; index: number; beat: Beat; onEpisode: (episode: Episode) => void }) {
  const [rolling, startRoll] = useTransition();
  const [accepting, startAccept] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [candidate, setCandidate] = useState<Pick<Beat, "title" | "idea" | "viewer" | "visual" | "role"> | null>(null);
  const [directing, setDirecting] = useState(false);
  const [used, setUsed] = useState("");
  const roll = (note = used) =>
    startRoll(async () => {
      setError(null);
      setUsed(note);
      const result = await rerollBeat(planId, index, note);
      if (result.error || !result.beat) setError(result.error ?? "Johnny did not write a new beat.");
      else setCandidate(result.beat);
    });
  const stage = STAGES[index];
  return (
    <div className="space-y-2">
      {beat.input ? (
        <div className="rounded-xl border border-slate-300 bg-white p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Your input</p>
            <button
              type="button"
              disabled={rolling}
              onClick={() => setDirecting(true)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              Edit
            </button>
          </div>
          <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-slate-800">{beat.input}</p>
        </div>
      ) : null}
      {candidate ? (
        <div className="space-y-2 rounded-xl border border-blue-200 bg-blue-50 p-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-blue-800">New version</p>
          {candidate.title ? <p className="text-sm font-semibold text-slate-900">{candidate.title}</p> : null}
          <p className="text-sm text-slate-800">{candidate.idea}</p>
          <ViewerPart beat={candidate} />
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              disabled={accepting || rolling}
              onClick={() =>
                startAccept(async () => {
                  const result = await acceptBeat(planId, index, candidate, used);
                  if (result.error) setError(result.error);
                  else if (result.episode) {
                    setCandidate(null);
                    onEpisode(result.episode);
                  }
                })
              }
              className="min-h-11 rounded-xl bg-slate-900 px-3 text-sm font-semibold text-white disabled:opacity-60"
            >
              {accepting ? "Saving, checking the other beats…" : "Accept"}
            </button>
            <button type="button" disabled={accepting || rolling} onClick={() => roll()} className="min-h-11 rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 disabled:opacity-60">
              {rolling ? "Working…" : used ? "Try again" : "Re-roll again"}
            </button>
            <button type="button" disabled={accepting} onClick={() => setCandidate(null)} className="min-h-11 rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 disabled:opacity-60">
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <>
          <button
            type="button"
            disabled={rolling}
            onClick={() => roll("")}
            className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            <Dices size={16} aria-hidden="true" /> {rolling && !used ? "Re-rolling…" : "Re-roll"}
          </button>
          {beat.input ? null : (
            <button
              type="button"
              disabled={rolling}
              onClick={() => setDirecting(true)}
              className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              <MessageSquareText size={16} aria-hidden="true" /> {rolling && used ? "Rewriting…" : "Change this beat"}
            </button>
          )}
        </>
      )}
      {directing ? (
        <DirectionSheet
          episode={`Beat ${index + 1} · ${stage.name} · ${stage.plain}`}
          heading="Change this beat"
          action="Rewrite this beat"
          placeholder="What should happen in this beat instead? Say what really happened."
          initial={beat.input}
          busy={rolling}
          onClose={() => setDirecting(false)}
          onSubmit={(next) => {
            setDirecting(false);
            roll(next);
          }}
        />
      ) : null}
      {error ? <p role="alert" className="text-sm text-rose-700">{error}</p> : null}
    </div>
  );
}

/**
 * The Outline (Tom, 2026-12-07): one row per beat, the stage small, the beat's own title in bold and its first sentence;
 * a row opens that beat. No arc line: the logline above covers it.
 */
function Overview({ episode, onPick }: { episode: Episode; onPick: (index: number) => void }) {
  const flagged = episode.beats.filter((beat) => beat.suggestion).length;
  const approved = episode.beats.filter((beat) => beat.approved).length;
  // The Outline (Tom, 2026-12-07), folded to one row like the other Overview cards.
  return (
    <details className="group rounded-xl border border-slate-200 bg-white">
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-3 py-2 [&::-webkit-details-marker]:hidden">
        <span className="shrink-0 text-xs font-semibold uppercase tracking-wide text-slate-500">Outline</span>
        <span className="min-w-0 flex-1 truncate text-slate-900">
          {episode.beats.length} stages
          {approved ? <span className="text-emerald-700"> · {approved} approved</span> : null}
          {flagged ? <span className="text-amber-700"> · {flagged} may need updating</span> : null}
        </span>
        <ChevronDown size={18} aria-hidden="true" className="shrink-0 text-slate-500 transition-transform group-open:rotate-180" />
      </summary>
    <ol className="divide-y divide-slate-300 border-t border-slate-300">
      {episode.beats.map((beat, at) => {
        const title = isStageName(beat.title, at) ? "" : beat.title;
        const first = beat.idea.match(/^.*?[.!?](\s|$)/)?.[0]?.trim() || beat.idea;
        return (
          <li key={STAGES[at].id}>
            <button type="button" onClick={() => onPick(at)} className="block w-full px-3 py-2.5 text-left transition-colors duration-150 hover:bg-slate-100">
              <span className="block text-xs font-semibold uppercase tracking-wide text-slate-500">
                {at + 1} · {STAGES[at].name}
                {episode.twoPart ? ` · Part ${at < 4 ? 1 : 2}` : ""}
                {beat.suggestion ? <span className="ml-1 normal-case text-amber-700">· may need updating</span> : null}
                {beat.approved ? <span className="ml-1 normal-case text-emerald-700">· ✓ approved</span> : null}
              </span>
              {title ? <span className="mt-0.5 block font-semibold text-slate-900">{title}</span> : null}
              <span className="mt-0.5 line-clamp-2 block text-sm text-slate-700">{first}</span>
              {/* For the viewer: its tag stacked over the line, on a light blue panel (Tom, 2026-12-07). */}
              {beat.viewer ? (
                <span className="mt-2 block rounded-lg bg-blue-50 px-2.5 py-2">
                  <span className="flex flex-wrap items-center gap-1.5">
                    {beat.role ? <RoleTag role={beat.role} /> : null}
                    <ViewTag kind={beat.visual?.kind ?? "talk"} />
                  </span>
                  <span className="mt-1 line-clamp-2 block text-sm text-slate-800">{beat.viewer}</span>
                </span>
              ) : null}
            </button>
          </li>
        );
      })}
    </ol>
    </details>
  );
}
