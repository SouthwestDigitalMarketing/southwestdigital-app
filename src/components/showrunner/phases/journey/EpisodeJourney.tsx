"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Dices, Mic, Square } from "lucide-react";
import type { Episode } from "@/lib/showrunner/beats";
import { recognitionCtor, transcriptOf, type Recognition } from "@/components/showrunner/speech";
import { clearBeats, fillLogline, pickAngle, planFromBeats, rollEpisodeIdeas, saveBrainDump, type BeatsState } from "@/app/(app)/showrunner/video/beats-actions";
import { BeatWheel } from "./BeatWheel";
import { DirectionSheet } from "@/app/(app)/showrunner/storylines/DirectionSheet";

/**
 * The video's Hero's journey (Tom, 2026-12-06): 1 brain dump the concept, 2 roll six angle cards (client work or
 * metaphor) and pick one, 3 the eight beats on the wheel, 4 Plan this video (the plan follows the beats).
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
  const [picking, setPicking] = useState<number | null>(null);
  const [planning, startPlan] = useTransition();
  // Tapping a card opens Tom's notes on that angle first (Tom, 2026-12-06: "add a couple details/comments").
  const [noting, setNoting] = useState<number | null>(null);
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
  const take = (result: BeatsState) => {
    if (result.error) setError(result.error);
    else if (result.episode) {
      setError(null);
      setEpisode(result.episode);
    }
  };

  if (episode.beats.length) {
    return (
      <div className="space-y-4">
        {/* Three cards (Tom, 2026-12-07): the logline, the angle (folded), the scores (folded). */}
        {/* Folded, the logline shows its first line; open, the whole sentence. */}
        <details className="group rounded-xl border border-slate-200 bg-white">
          <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-3 py-2 [&::-webkit-details-marker]:hidden">
            <span className="shrink-0 text-xs font-semibold uppercase tracking-wide text-slate-500">Logline</span>
            <span className={`min-w-0 flex-1 truncate group-open:invisible ${episode.logline ? "text-slate-900" : "animate-pulse text-slate-400"}`}>
              {episode.logline || "Johnny is writing the one-line teaser…"}
            </span>
            <ChevronDown size={18} aria-hidden="true" className="shrink-0 text-slate-500 transition-transform group-open:rotate-180" />
          </summary>
          <p className="border-t border-slate-200 px-3 pb-3 pt-2 text-base leading-snug text-slate-900">{episode.logline || "Johnny is writing the one-line teaser…"}</p>
        </details>
        <AngleCard episode={episode} busy={rolling} onChange={() => startRoll(async () => take(await clearBeats(planId)))} />
        <GoalBox fit={episode.fit} score={episode.score} actual={actual} />
        <BeatWheel planId={planId} episode={episode} onEpisode={setEpisode} />
        {error ? <p role="alert" className="text-sm text-rose-700">{error}</p> : null}
        <button
          type="button"
          disabled={planning}
          onClick={() =>
            startPlan(async () => {
              const result = await planFromBeats(planId);
              if (result.error) setError(result.error);
              else router.push(`/showrunner/video/${encodeURIComponent(planId)}?phase=hook`);
            })
          }
          className={`flex min-h-12 w-full items-center justify-center rounded-xl px-4 text-base font-semibold disabled:opacity-60 ${
            planned ? "border border-slate-300 bg-white text-slate-900 hover:bg-slate-50" : "bg-[#ff0000] text-white hover:bg-red-700"
          }`}
        >
          {planning ? "Planning… about 20 seconds" : planned ? "Plan again from these beats" : "Plan this video"}
        </button>
      </div>
    );
  }

  const ideas = episode.ideas && episode.ideas.for === text.trim() ? episode.ideas : null;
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
        <>
          {ideas.holdsBack ? <p className="mx-auto max-w-2xl pb-1 pt-1 text-center text-base leading-relaxed text-rose-700">{ideas.holdsBack}</p> : null}
          {/* Six angle cards, each tagged; picking one writes the eight beats (Tom, 2026-12-06). */}
          <ul className="grid gap-2 sm:grid-cols-2">
            {ideas.cards.map((card, at) => (
              <li key={card.label} className="flex">
                <button
                  type="button"
                  disabled={picking !== null}
                  onClick={() => setNoting(at)}
                  className="flex w-full flex-col rounded-xl border border-slate-300 bg-white p-4 text-left transition-colors hover:border-[#0f172a] disabled:opacity-60"
                >
                  <span className="flex items-center justify-between gap-3">
                    <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${card.kind === "client" ? "bg-blue-50 text-blue-800" : "bg-violet-50 text-violet-800"}`}>
                      {card.kind === "client" ? "Client work" : "Metaphor"}
                    </span>
                    {card.expected !== null ? (
                      <span className="shrink-0 text-sm font-bold tabular-nums">
                        <span className="text-slate-400">→</span> <span className={tone(card.expected)}>{card.expected}</span>
                      </span>
                    ) : null}
                  </span>
                  <span className="mt-2 font-semibold text-slate-900">{picking === at ? "Writing the beats…" : card.label}</span>
                  <span className="mt-1 block text-sm text-slate-700">{card.change}</span>
                </button>
              </li>
            ))}
          </ul>
          {noting !== null && ideas.cards[noting] ? (
            <DirectionSheet
              episode={`${ideas.cards[noting].kind === "client" ? "Client work" : "Metaphor"}${ideas.cards[noting].expected !== null ? ` · → ${ideas.cards[noting].expected}` : ""}`}
              heading={ideas.cards[noting].label}
              intro={`${ideas.cards[noting].change} Add details or comments if you like; Johnny takes them as fact.`}
              placeholder="E.g. a detail from your own experience, what to stress, or what to leave out."
              action="Write the beats"
              optional
              busy={picking !== null}
              onClose={() => setNoting(null)}
              onSubmit={(notes) => {
                const at = noting;
                setNoting(null);
                setPicking(at);
                startRoll(async () => {
                  take(await pickAngle(planId, at, notes));
                  setPicking(null);
                });
              }}
            />
          ) : null}
        </>
      ) : null}
    </div>
  );
}

/** The picked angle: tag and name on one line; open it for the angle, Tom's notes and Change angle. */
function AngleCard({ episode, busy, onChange }: { episode: Episode; busy: boolean; onChange: () => void }) {
  const split = episode.angle.indexOf(": ");
  const name = split > 0 ? episode.angle.slice(0, split) : "The angle";
  const change = split > 0 ? episode.angle.slice(split + 2) : episode.angle;
  const client = episode.angleKind === "client";
  return (
    <details className="group rounded-xl border border-slate-200 bg-white">
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-3 py-2 [&::-webkit-details-marker]:hidden">
        <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${client ? "bg-blue-50 text-blue-800" : "bg-violet-50 text-violet-800"}`}>
          {client ? "Client work" : "Metaphor"}
        </span>
        <span className="min-w-0 flex-1 truncate font-semibold text-slate-900">{name}</span>
        <ChevronDown size={18} aria-hidden="true" className="shrink-0 text-slate-500 transition-transform group-open:rotate-180" />
      </summary>
      <div className="space-y-3 border-t border-slate-200 px-3 pb-3 pt-3">
        <p className="text-sm leading-relaxed text-slate-800">{change}</p>
        {episode.angleNotes ? (
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Your notes</p>
            <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-slate-800">{episode.angleNotes}</p>
          </div>
        ) : null}
        <button
          type="button"
          disabled={busy}
          onClick={onChange}
          className="flex min-h-11 w-full items-center justify-center rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
        >
          Change angle
        </button>
      </div>
    </details>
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
