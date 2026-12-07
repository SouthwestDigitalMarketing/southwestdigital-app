"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronDown, Dices, Mic, Square, Video } from "lucide-react";
import { STAGES } from "@/lib/showrunner/journey";
import type { Episode, EpisodeIdeas } from "@/lib/showrunner/beats";
import { recognitionCtor, transcriptOf, type Recognition } from "@/components/showrunner/speech";
import { acceptStages, fillLogline, fillViewer, pickAngle, previewStages, readyToFilm, rollEpisodeIdeas, saveBrainDump, saveOverview, type BeatsState, type StagesDraft } from "@/app/(app)/showrunner/video/beats-actions";
import { BeatWheel } from "./BeatWheel";
import { DirectionSheet } from "@/app/(app)/showrunner/storylines/DirectionSheet";

/**
 * The video's Hero's journey (Tom, 2026-12-06): 1 brain dump the concept, 2 roll six angle cards (client work or
 * metaphor) and pick one, 3 the eight beats on the wheel, 4 approve each stage, then Go film (the stages become the plan and script). Two levels
 * (2026-12-07): the Overview (your input, the episode, the scorecard) drives the stages; editing it never wipes them,
 * it offers Rewrite stages from overview as a preview that keeps the stages Tom shaped himself.
 */
export function EpisodeJourney({ planId, concept, initial, planned, actual }: {
  planId: string;
  concept: string;
  initial: Episode;
  planned: boolean;
  /** The scorecard's real total once the finished video is reviewed. */
  actual: number | null;
}) {
  const router = useRouter();
  const [episode, setEpisode] = useState(initial);
  const [text, setText] = useState(concept);
  const [twoPart, setTwoPart] = useState(initial.twoPart);
  const [error, setError] = useState<string | null>(null);
  const [rolling, startRoll] = useTransition();
  const [planning, startPlan] = useTransition();
  // The overview level (Tom, 2026-12-07): editing Tom's input, picking a new angle, and a stages rewrite as a preview.
  const [editing, setEditing] = useState<"concept" | "notes" | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [draft, setDraft] = useState<StagesDraft | null>(null);
  const [drafting, startDraft] = useTransition();
  const approvedCount = episode.beats.filter((beat) => beat.approved).length;
  const allApproved = episode.beats.length > 0 && approvedCount === episode.beats.length;
  // Opens a stage on the wheel from outside (Approve the stages opens the first one not approved).
  const [focus, setFocus] = useState({ index: 0, n: 0 });
  const film = () =>
    startPlan(async () => {
      const result = await readyToFilm(planId);
      if (result.error) setError(result.error);
      else router.push(`/showrunner/video/${encodeURIComponent(planId)}?phase=beats`);
    });
  const ideasNow = episode.ideas && episode.ideas.for === text.trim() ? episode.ideas : null;
  // An episode written before loglines gets one the first time it opens.
  const needsLogline = episode.beats.length > 0 && !episode.logline;
  useEffect(() => {
    if (!needsLogline) return;
    let live = true;
    void fillLogline(planId).then((result) => {
      if (live && result.episode) setEpisode(result.episode);
    });
    return () => {
      live = false;
    };
  }, [needsLogline, planId]);
  // An episode written before "For the viewer" gets it the first time it opens (Tom, 2026-12-07).
  const needsViewer = episode.beats.length > 0 && episode.beats.some((beat) => !beat.visual);
  useEffect(() => {
    if (!needsViewer) return;
    let live = true;
    void fillViewer(planId).then((result) => {
      if (live && result.episode) setEpisode(result.episode);
    });
    return () => {
      live = false;
    };
  }, [needsViewer, planId]);
  const take = (result: BeatsState) => {
    if (result.error) setError(result.error);
    else if (result.episode) {
      setError(null);
      setEpisode(result.episode);
    }
  };

  if (episode.beats.length) {
    const preview = (card: number | null, notes: string | null) =>
      startDraft(async () => {
        const result = await previewStages(planId, card, notes);
        if (result.error || !result.draft) setError(result.error ?? "Johnny could not rewrite the stages.");
        else {
          setError(null);
          setDraft(result.draft);
        }
      });
    // The Overview cards (Tom, 2026-12-07): shown on the wheel's Overview stop only; a picked stage shows just itself.
    const overviewCards = (
      <div className="space-y-3">
        <Fold label="Your input" preview={text || "Your brain dump"}>
          <div>
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Brain dump</p>
              <SmallButton onClick={() => setEditing("concept")}>Edit</SmallButton>
            </div>
            <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-slate-800">{text}</p>
          </div>
          <div>
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Your notes on the angle</p>
              <SmallButton onClick={() => setEditing("notes")}>{episode.angleNotes ? "Edit" : "Add"}</SmallButton>
            </div>
            {episode.angleNotes ? <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-slate-800">{episode.angleNotes}</p> : null}
          </div>
        </Fold>
        <EpisodeCard episode={episode} busy={drafting} onChange={() => setChoosing(true)} />
        <GoalBox fit={episode.fit} score={episode.score} actual={actual} />
      </div>
    );
    return (
      <div className="space-y-4">
        {/* Two levels (Tom, 2026-12-07): the Overview (on the wheel's Overview stop) drives the stages; each stage can
            then be changed on its own. */}
        {editing ? (
          <DirectionSheet
            episode="Your input"
            heading={editing === "concept" ? "Your brain dump" : "Your notes on the angle"}
            intro={editing === "concept" ? "What happened, in your own words. Saving does not change the stages until you rewrite them." : "Details and comments on the angle; Johnny takes them as fact."}
            placeholder={editing === "concept" ? "What happened, in your own words. Just the facts." : "A detail from your own experience, what to stress, or what to leave out."}
            initial={editing === "concept" ? text : episode.angleNotes}
            action="Save"
            optional={editing === "notes"}
            busy={rolling}
            onClose={() => setEditing(null)}
            onSubmit={(next) => {
              const which = editing;
              setEditing(null);
              if (which === "concept") setText(next);
              startRoll(async () => take(await saveOverview(planId, which === "concept" ? next : text, which === "notes" ? next : episode.angleNotes)));
            }}
          />
        ) : null}
        {episode.stale && !draft && !choosing ? (
          <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3">
            <p className="text-sm font-semibold text-amber-950">Your input changed since the stages were written.</p>
            <button
              type="button"
              disabled={drafting}
              onClick={() => preview(null, null)}
              className="flex min-h-11 w-full items-center justify-center rounded-xl bg-slate-900 px-3 text-sm font-semibold text-white disabled:opacity-60"
            >
              {drafting ? "Rewriting the stages…" : "Rewrite stages from overview"}
            </button>
          </div>
        ) : null}
        {choosing && !draft ? (
          <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-semibold text-slate-900">Pick a new angle</p>
              <SmallButton onClick={() => setChoosing(false)}>Cancel</SmallButton>
            </div>
            <button
              type="button"
              disabled={rolling}
              onClick={() => startRoll(async () => take(await rollEpisodeIdeas(planId, text, episode.twoPart)))}
              className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              <Dices size={16} aria-hidden="true" /> {rolling ? "Rolling…" : ideasNow ? "Roll again" : "Roll ideas"}
            </button>
            {ideasNow ? <IdeaCards ideas={ideasNow} busy={drafting} action="Rewrite the stages" initialNotes={episode.angleNotes} onPick={(at, notes) => preview(at, notes)} /> : null}
          </div>
        ) : null}
        {draft ? (
          <StagesPreview
            draft={draft}
            current={episode}
            busy={drafting}
            onAccept={() =>
              startDraft(async () => {
                const result = await acceptStages(planId, draft);
                take(result);
                if (!result.error) {
                  setDraft(null);
                  setChoosing(false);
                }
              })
            }
            onCancel={() => setDraft(null)}
          />
        ) : null}
        {error ? <p role="alert" className="text-sm text-rose-700">{error}</p> : null}
        <BeatWheel planId={planId} episode={episode} onEpisode={setEpisode} focus={focus} overview={overviewCards} />
        {/* One next step (Tom, 2026-12-07): approve the stages, then Go film. Go film saves the plan and the script from
            the stages and opens the shot list (Make > Beats); filming early stays possible. */}
        {allApproved ? (
          <button
            type="button"
            disabled={planning}
            onClick={film}
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#ff0000] px-4 text-base font-semibold text-white hover:bg-red-700 disabled:opacity-60"
          >
            <Video size={18} aria-hidden="true" /> {planning ? "Getting it ready…" : planned ? "Go film (update the plan)" : "Go film"}
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={() => setFocus((now) => ({ index: Math.max(0, episode.beats.findIndex((beat) => !beat.approved)), n: now.n + 1 }))}
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#ff0000] px-4 text-base font-semibold text-white hover:bg-red-700"
            >
              <Check size={18} strokeWidth={3} aria-hidden="true" /> Approve the stages · {approvedCount} of {episode.beats.length}
            </button>
            <button
              type="button"
              disabled={planning}
              onClick={film}
              className="mx-auto block min-h-10 text-sm font-semibold text-slate-600 underline underline-offset-2 disabled:opacity-60"
            >
              {planning ? "Getting it ready…" : "Film without approving all"}
            </button>
          </>
        )}
      </div>
    );
  }

  const ideas = ideasNow;
  return (
    <div className="space-y-4">
      <BrainDump value={text} onChange={setText} onLeave={() => void saveBrainDump(planId, text, twoPart)} />
      <label className="flex min-h-11 items-center gap-2 text-sm font-semibold text-slate-700">
        <input type="checkbox" checked={twoPart} onChange={(event) => setTwoPart(event.target.checked)} className="h-5 w-5" />
        Two-part episode (beats 1–4 now, 5–8 after I carry out the plan)
      </label>
      <button
        type="button"
        disabled={rolling || text.trim().length < 10}
        onClick={() => startRoll(async () => take(await rollEpisodeIdeas(planId, text, twoPart)))}
        className={`flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-4 text-base font-semibold disabled:opacity-60 ${
          ideas ? "border border-slate-300 bg-white text-slate-900 hover:bg-slate-50" : "bg-[#ff0000] text-white hover:bg-red-700"
        }`}
      >
        <Dices size={18} aria-hidden="true" /> {rolling ? "Rolling…" : ideas ? "Roll again" : "Roll ideas"}
      </button>
      {error ? <p role="alert" className="text-sm text-rose-700">{error}</p> : null}
      {ideas ? (
        <IdeaCards
          ideas={ideas}
          busy={rolling}
          action="Write the beats"
          initialNotes=""
          onPick={(at, notes) =>
            startRoll(async () => {
              take(await pickAngle(planId, at, notes));
            })
          }
        />
      ) : null}
    </div>
  );
}

/** The angle cards (six, tagged): what holds the concept back, then the cards; tapping one asks for Tom's notes first. */
function IdeaCards({ ideas, busy, action, initialNotes, onPick }: {
  ideas: EpisodeIdeas;
  busy: boolean;
  action: string;
  initialNotes: string;
  onPick: (card: number, notes: string) => void;
}) {
  const [noting, setNoting] = useState<number | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const card = noting === null ? null : ideas.cards[noting];
  return (
    <>
      {ideas.holdsBack ? <p className="mx-auto max-w-2xl pb-1 pt-1 text-center text-base leading-relaxed text-rose-700">{ideas.holdsBack}</p> : null}
      <ul className="grid gap-2 sm:grid-cols-2">
        {ideas.cards.map((one, at) => (
          <li key={one.label} className="flex">
            <button
              type="button"
              disabled={busy}
              onClick={() => setNoting(at)}
              className="flex w-full flex-col rounded-xl border border-slate-300 bg-white p-4 text-left transition-colors hover:border-[#0f172a] disabled:opacity-60"
            >
              <span className="flex items-center justify-between gap-3">
                <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${one.kind === "client" ? "bg-blue-50 text-blue-800" : "bg-violet-50 text-violet-800"}`}>
                  {one.kind === "client" ? "Client work" : "Metaphor"}
                </span>
                {one.expected !== null ? (
                  <span className="shrink-0 text-sm font-bold tabular-nums">
                    <span className="text-slate-400">→</span> <span className={tone(one.expected)}>{one.expected}</span>
                  </span>
                ) : null}
              </span>
              <span className="mt-2 font-semibold text-slate-900">{busy && picked === at ? "Writing the beats…" : one.label}</span>
              <span className="mt-1 block text-sm text-slate-700">{one.change}</span>
            </button>
          </li>
        ))}
      </ul>
      {card && noting !== null ? (
        <DirectionSheet
          episode={`${card.kind === "client" ? "Client work" : "Metaphor"}${card.expected !== null ? ` · → ${card.expected}` : ""}`}
          heading={card.label}
          intro={`${card.change} Add details or comments if you like; Johnny takes them as fact.`}
          placeholder="E.g. a detail from your own experience, what to stress, or what to leave out."
          initial={initialNotes}
          action={action}
          optional
          busy={busy}
          onClose={() => setNoting(null)}
          onSubmit={(notes) => {
            const at = noting;
            setNoting(null);
            setPicked(at);
            onPick(at, notes);
          }}
        />
      ) : null}
    </>
  );
}

/** A rewrite of the stages, before it is saved: the new logline and score, each stage (Tom's own marked kept). */
function StagesPreview({ draft, current, busy, onAccept, onCancel }: { draft: StagesDraft; current: Episode; busy: boolean; onAccept: () => void; onCancel: () => void }) {
  return (
    <div className="space-y-3 rounded-xl border border-blue-200 bg-blue-50 p-3">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-blue-800">New stages</p>
        <p className="text-sm font-bold tabular-nums">
          <span className={tone(current.score)}>{current.score ?? "–"}</span> <span className="text-slate-400">→</span>{" "}
          <span className={tone(draft.score)}>{draft.score ?? "–"}</span>
        </p>
      </div>
      {draft.logline ? <p className="text-base font-semibold leading-snug text-slate-900">{draft.logline}</p> : null}
      <ol className="space-y-2">
        {draft.beats.map((beat, at) => (
          <li key={STAGES[at].id} className="rounded-lg bg-white p-2 text-sm">
            <p className="font-semibold text-slate-900">
              {at + 1}. {beat.title || STAGES[at].name}
              {current.beats[at]?.input ? <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">Yours, kept</span> : null}
            </p>
            <p className="mt-0.5 text-slate-700">{beat.idea}</p>
            {beat.viewer ? <p className="mt-0.5 text-blue-800">For the viewer: {beat.viewer}</p> : null}
          </li>
        ))}
      </ol>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" disabled={busy} onClick={onAccept} className="min-h-11 rounded-xl bg-slate-900 px-3 text-sm font-semibold text-white disabled:opacity-60">
          {busy ? "Saving…" : "Accept"}
        </button>
        <button type="button" disabled={busy} onClick={onCancel} className="min-h-11 rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 disabled:opacity-60">
          Cancel
        </button>
      </div>
    </div>
  );
}

function SmallButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="rounded-lg border border-slate-300 bg-white px-3 py-1 text-sm font-semibold text-slate-700 hover:bg-slate-50">
      {children}
    </button>
  );
}

/** A card folded to one row: its label and the first line of what is inside. */
function Fold({ label, preview, pending = false, children }: { label: string; preview: string; pending?: boolean; children: React.ReactNode }) {
  return (
    <details className="group rounded-xl border border-slate-200 bg-white">
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-3 py-2 [&::-webkit-details-marker]:hidden">
        <span className="shrink-0 text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</span>
        <span className={`min-w-0 flex-1 truncate group-open:invisible ${pending ? "animate-pulse text-slate-400" : "text-slate-900"}`}>{preview}</span>
        <ChevronDown size={18} aria-hidden="true" className="shrink-0 text-slate-500 transition-transform group-open:rotate-180" />
      </summary>
      <div className="space-y-3 border-t border-slate-200 px-3 pb-3 pt-2">{children}</div>
    </details>
  );
}

/** The episode: folded, its logline; open, the logline, then the angle as the episode's description, and Change angle. */
function EpisodeCard({ episode, busy, onChange }: { episode: Episode; busy: boolean; onChange: () => void }) {
  const split = episode.angle.indexOf(": ");
  const name = split > 0 ? episode.angle.slice(0, split) : "The angle";
  const change = split > 0 ? episode.angle.slice(split + 2) : episode.angle;
  const client = episode.angleKind === "client";
  const logline = episode.logline || "Johnny is writing the one-line teaser…";
  return (
    <Fold label="Angle" preview={logline} pending={!episode.logline}>
      <p className={`text-base font-semibold leading-snug ${episode.logline ? "text-slate-900" : "animate-pulse text-slate-400"}`}>{logline}</p>
      <div>
        <p className="flex items-center gap-2">
          <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${client ? "bg-blue-50 text-blue-800" : "bg-violet-50 text-violet-800"}`}>
            {client ? "Client work" : "Metaphor"}
          </span>
          <span className="font-semibold text-slate-900">{name}</span>
        </p>
        <p className="mt-1 text-sm leading-relaxed text-slate-800">{change}</p>
      </div>
      <button
        type="button"
        disabled={busy}
        onClick={onChange}
        className="flex min-h-11 w-full items-center justify-center rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
      >
        Change angle
      </button>
    </Fold>
  );
}

/**
 * The tie-in to the business goal (Tom, 2026-12-06), folded to one row of scores so the wheel fits on a phone
 * (2026-12-07); open it for the one-sentence reason.
 */
function GoalBox({ fit, score, actual }: { fit: string; score: number | null; actual: number | null }) {
  return (
    <details className="group rounded-xl border border-blue-200 bg-blue-50">
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 px-3 py-2 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1 truncate text-xs font-semibold uppercase tracking-wide text-blue-800">Business goal</span>
        <span className="flex items-baseline gap-1.5">
          <span className="text-xs text-slate-500">Provisional</span>
          <span className={`text-xl font-extrabold tabular-nums ${tone(score)}`}>{score ?? "–"}</span>
        </span>
        <span className="flex items-baseline gap-1.5">
          <span className="text-xs text-slate-500">Actual</span>
          <span className={`text-xl font-extrabold tabular-nums ${tone(actual)}`}>{actual ?? "–"}</span>
        </span>
        <ChevronDown size={18} aria-hidden="true" className="shrink-0 text-slate-500 transition-transform group-open:rotate-180" />
      </summary>
      <div className="space-y-1 border-t border-blue-200 px-3 pb-3 pt-2 text-sm text-slate-800">
        <p className="text-xs font-semibold uppercase tracking-wide text-blue-800">100 talks to real estate investors</p>
        {fit ? <p>{fit}</p> : null}
        <p className="text-xs text-slate-500">Provisional is Johnny’s estimate now; Actual comes from the finished video.</p>
      </div>
    </details>
  );
}

/** The brain dump: a big box and Talk (browser dictation, as in the capture box). Saved when Tom leaves it. */
function BrainDump({ value, onChange, onLeave }: { value: string; onChange: (text: string) => void; onLeave: () => void }) {
  const [listening, setListening] = useState(false);
  const [micNote, setMicNote] = useState<string | null>(null);
  const recognition = useRef<Recognition | null>(null);
  const before = useRef("");
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => () => recognition.current?.abort(), []);

  function start() {
    const Ctor = recognitionCtor();
    if (!Ctor) {
      setMicNote("This browser can’t take dictation here. Type it, or use the mic on your keyboard.");
      return;
    }
    const r = new Ctor();
    r.lang = "en-US";
    r.interimResults = true;
    r.continuous = true;
    before.current = box.current?.value.trim() ?? "";
    r.onresult = (event) => onChange([before.current, transcriptOf(event.results).trim()].filter(Boolean).join(" ").slice(0, 8000));
    r.onerror = (event) => {
      if (event.error === "not-allowed" || event.error === "service-not-allowed") setMicNote("The microphone is blocked for this site. Allow it, or type instead.");
    };
    r.onstart = () => {
      setListening(true);
      setMicNote(null);
    };
    r.onend = () => {
      setListening(false);
      recognition.current = null;
      onLeave();
    };
    recognition.current = r;
    try {
      r.start();
    } catch {
      recognition.current = null;
    }
  }

  return (
    <div className="space-y-2">
      <label htmlFor="brain-dump" className="sr-only">
        What is this video about?
      </label>
      <textarea
        id="brain-dump"
        ref={box}
        rows={8}
        maxLength={8000}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onBlur={onLeave}
        placeholder="What happened, in your own words. Just the facts."
        className="block min-h-48 w-full resize-y rounded-xl border border-slate-300 bg-white p-3 text-base leading-relaxed text-slate-900 placeholder:text-slate-400"
      />
      <button
        type="button"
        onClick={listening ? () => recognition.current?.stop() : start}
        aria-pressed={listening}
        className={`flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-4 text-base font-semibold text-white ${
          listening ? "animate-pulse bg-slate-900" : "bg-slate-700 hover:bg-slate-900"
        }`}
      >
        {listening ? <Square size={16} aria-hidden="true" /> : <Mic size={18} aria-hidden="true" />}
        {listening ? "Listening… tap to stop" : "Talk"}
      </button>
      {micNote ? <p className="text-sm text-amber-800">{micNote}</p> : null}
    </div>
  );
}

function tone(score: number | null): string {
  if (score === null) return "text-slate-400";
  return score >= 80 ? "text-emerald-700" : score >= 50 ? "text-amber-700" : "text-rose-700";
}
