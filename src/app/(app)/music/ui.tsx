"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { barLabel, chordsIn, lineLyrics, parseChart, parseLyrics, timeline, tonicOf } from "@/lib/music/chart";
import { chordShape } from "@/lib/music/shapes";
import { youtubeId } from "@/lib/music/songs";
import { TAG_BATCH, tagChips, venueLabel, VOCALS } from "@/lib/music/tags";
import { addSongToListAction, createListAction, createSongAction, fillTagsAction, setVocalsAction, whatsPlayingAction, type HeardResult } from "./actions";

export const input = "rounded-md border border-slate-300 px-2 py-1.5 text-sm";
export const quiet = "rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:border-slate-500 disabled:opacity-60";
export const primary = "rounded-md bg-slate-900 px-4 py-1.5 text-sm font-medium text-white disabled:opacity-50";

type Result = { error?: string; id?: string; added?: number; moved?: boolean };

/** Runs one server action at a time and keeps its error for the page. */
export function useRun() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (fn: () => Promise<Result>, after?: (result: Result) => void) =>
    start(async () => {
      const result = await fn();
      setError(result.error ?? null);
      if (!result.error) after?.(result);
    });
  return { pending, error, run };
}

export function ErrorLine({ error }: { error: string | null }) {
  return error ? <p className="mt-2 text-sm text-red-700" role="alert">{error}</p> : null;
}

export function YouTube({ url, title }: { url: string; title: string }) {
  const id = youtubeId(url);
  if (!id) return url ? <a href={url} target="_blank" rel="noopener noreferrer" className="text-sm text-slate-700 underline">{url}</a> : null;
  return (
    <iframe
      src={`https://www.youtube-nocookie.com/embed/${id}?rel=0&playsinline=1`}
      title={title}
      allow="autoplay; encrypted-media; picture-in-picture"
      allowFullScreen
      className="aspect-video w-full max-w-xl rounded-lg border border-slate-200"
    />
  );
}

/** The whole chart on one page, for learning: numbers big, chord letters under them. */
export function ChartView({ chart, songKey, numbersKey, tempo, lyrics = "" }: { chart: string; songKey: string; numbersKey: string; tempo: number | null; lyrics?: string }) {
  const parsed = parseChart(chart);
  if (!parsed.sections.length) return <p className="text-sm text-slate-500">No chart yet.</p>;
  const tonic = tonicOf(songKey, numbersKey);
  const { bars, lines } = timeline(parsed, tempo ?? 120);
  const words = lineLyrics(lines, parseLyrics(lyrics));
  return (
    <div className="max-w-3xl rounded-lg bg-[#15171c] p-4 text-white">
      <p className="text-sm text-slate-300">
        {tonic ? `Numbers in ${tonic.name}${songKey && songKey !== tonic.name ? ` (key ${songKey})` : ""}` : "Add the key to see Nashville numbers"}
        {tempo ? ` · ${tempo} BPM` : ""}
      </p>
      {parsed.problems.length ? <p className="mt-1 text-sm text-amber-300">Not read as chords: {parsed.problems.join(", ")}</p> : null}
      <div className="mt-3 space-y-1">
        {lines.map((line, n) => (
          <div key={n}>
            <div className="grid grid-cols-[6.5rem_repeat(4,minmax(0,1fr))] items-baseline gap-x-2">
              <span className="truncate text-sm font-semibold text-slate-300">{line.firstOfSection ? line.section : ""}</span>
              {line.bars.map((i) => (
                <span key={i} className="border-l border-slate-600 pl-2">
                  <span className="block text-xl font-bold tabular-nums">{barLabel(bars[i].chords, tonic?.pc ?? null)}</span>
                  {tonic ? <span className="block text-xs text-slate-400">{barLabel(bars[i].chords, null)}</span> : null}
                </span>
              ))}
            </div>
            {words[n] ? <p className="ml-[7rem] text-sm italic text-slate-300">{words[n]}</p> : null}
          </div>
        ))}
      </div>
    </div>
  );
}

/** One chord box: six strings, frets down from the nut (or the base fret), dots where fingers go. */
export function ChordDiagram({ chord }: { chord: string }) {
  const shape = chordShape(chord);
  const W = 70, H = 84, left = 10, top = 18, gap = 10, fretH = 13, frets = 5;
  return (
    <figure className="w-[78px] text-center">
      <figcaption className="text-sm font-semibold text-slate-900">{chord}</figcaption>
      {shape ? (
        <svg viewBox={`0 0 ${W} ${H}`} className="mx-auto h-[84px] w-[70px] text-slate-800" role="img" aria-label={`${chord} chord shape`}>
          {shape.baseFret > 1 ? <text x="0" y={top + fretH * 0.8} fontSize="8" fill="currentColor">{shape.baseFret}</text> : <rect x={left} y={top - 2} width={gap * 5} height="2" fill="currentColor" />}
          {Array.from({ length: frets + 1 }, (_, f) => <line key={`f${f}`} x1={left} x2={left + gap * 5} y1={top + f * fretH} y2={top + f * fretH} stroke="currentColor" strokeWidth="0.6" />)}
          {Array.from({ length: 6 }, (_, s) => <line key={`s${s}`} x1={left + s * gap} x2={left + s * gap} y1={top} y2={top + frets * fretH} stroke="currentColor" strokeWidth="0.6" />)}
          {shape.frets.map((f, s) => {
            const x = left + s * gap;
            if (f < 0) return <text key={s} x={x} y={top - 5} fontSize="8" textAnchor="middle" fill="currentColor">×</text>;
            if (f === 0) return <circle key={s} cx={x} cy={top - 7} r="2.5" fill="none" stroke="currentColor" strokeWidth="0.8" />;
            const row = f - (shape.baseFret > 1 ? shape.baseFret - 1 : 0);
            return <circle key={s} cx={x} cy={top + (row - 0.5) * fretH} r="3.6" fill="currentColor" />;
          })}
        </svg>
      ) : <p className="mt-6 text-xs text-slate-500">No shape</p>}
    </figure>
  );
}

export function ChordShapes({ chart }: { chart: string }) {
  const chords = chordsIn(parseChart(chart));
  if (!chords.length) return null;
  return <div className="flex flex-wrap gap-3">{chords.map((c) => <ChordDiagram key={c} chord={c} />)}</div>;
}

const LISTEN_MS = 9000;

/**
 * "What's playing?" (Tom, 2026-12-10): listen for a few seconds in a cafe, name the song, then add it
 * to the list that fits or start the list it suggests. Needs a secure page (https) for the microphone.
 */
export function WhatsPlaying({ lists }: { lists: Array<{ id: string; name: string }> }) {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "listening" | "asking">("idle");
  const [result, setResult] = useState<HeardResult | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [target, setTarget] = useState<string>("");
  const { pending, error, run } = useRun();
  const stop = useRef<(() => void) | null>(null);

  const listen = async () => {
    setResult(null);
    setMessage(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setMessage("This page cannot use the microphone. Open SWapp on its https address.");
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true } });
    } catch {
      setMessage("The microphone is blocked. Allow it for this site and try again.");
      return;
    }
    const recorder = new MediaRecorder(stream);
    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    recorder.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      setState("asking");
      const form = new FormData();
      form.set("clip", new Blob(chunks, { type: recorder.mimeType || "audio/webm" }));
      const answer = await whatsPlayingAction(form).catch(() => ({ error: "That did not work. Try again." }) as HeardResult);
      setResult(answer);
      setTarget(answer.suggestion?.listId ?? (answer.suggestion?.newName ? "new" : lists[0]?.id ?? "new"));
      setState("idle");
    };
    const timer = setTimeout(() => recorder.state === "recording" && recorder.stop(), LISTEN_MS);
    stop.current = () => { clearTimeout(timer); if (recorder.state === "recording") recorder.stop(); };
    recorder.start();
    setState("listening");
  };

  const heard = result?.heard;
  const newName = result?.suggestion?.newName ?? (heard ? "New list" : "");
  const add = () => {
    if (!heard) return;
    run(async () => {
      let listId = target;
      if (listId === "new") {
        const made = await createListAction(newName);
        if (made.error || !made.id) return made;
        listId = made.id;
      }
      const name = lists.find((l) => l.id === listId)?.name ?? newName;
      const done = result?.songId ? await addSongToListAction(listId, result.songId) : await createSongAction({ title: heard.title, artist: heard.artist }, listId);
      if (!done.error) setMessage(`Added to ${name}.`);
      return done;
    }, () => router.refresh());
  };

  return (
    <section className="mt-5 max-w-4xl rounded-lg border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center gap-3">
        {state === "listening" ? (
          <button type="button" onClick={() => stop.current?.()} className="rounded-full bg-red-700 px-5 py-2 text-sm font-semibold text-white">Listening… tap to stop</button>
        ) : (
          <button type="button" disabled={state === "asking"} onClick={listen} className="rounded-full bg-slate-900 px-5 py-2 text-sm font-semibold text-white disabled:opacity-60">
            {state === "asking" ? "Finding the song…" : "What's playing?"}
          </button>
        )}
        <span className="text-sm text-slate-600">Hold the phone toward the music for about 9 seconds.</span>
      </div>
      {result && !heard ? <p className="mt-3 text-sm text-slate-700">{result.error ?? "No match. Try again closer to the speaker."}</p> : null}
      {heard ? (
        <div className="mt-3 text-sm">
          <p className="text-base">
            <span className="font-semibold text-slate-900">{heard.title}</span>
            {heard.artist ? <span className="text-slate-600"> · {heard.artist}</span> : null}
            {heard.year || heard.genres.length ? <span className="text-slate-500"> ({[heard.genres.filter((g) => g !== "Music").join(", "), heard.year].filter(Boolean).join(", ")})</span> : null}
          </p>
          {result?.onLists?.length ? <p className="mt-1 text-slate-600">Already on {result.onLists.map((l) => l.name).join(", ")}.</p> : null}
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <label className="text-slate-600" htmlFor="heard-list">Add to</label>
            <select id="heard-list" value={target} onChange={(e) => setTarget(e.target.value)} className={input}>
              {lists.map((l) => <option key={l.id} value={l.id}>{l.name}{l.id === result?.suggestion?.listId ? " (fits)" : ""}</option>)}
              <option value="new">New list: {newName}</option>
            </select>
            <button type="button" disabled={pending} onClick={add} className={primary}>Add</button>
            {result?.songId ? <Link href={`/music/songs/${result.songId}`} className="text-slate-600 underline">Song page</Link> : null}
          </div>
        </div>
      ) : null}
      {message ? <p className="mt-2 text-sm text-slate-700" role="status">{message}</p> : null}
      <ErrorLine error={error} />
    </section>
  );
}

/** Tag chips: year, artist, album, genre, energy, lyrics, then the venues it fits in green. */
export function TagLine({ song, compact = false }: { song: { year: number | null; artist: string; album: string; genre: string; energy: string; lyricRating: string; vocals?: string; venues: string[] }; compact?: boolean }) {
  const chips = tagChips(compact ? { ...song, artist: "" } : song);
  if (!song.year && !song.genre && !song.energy && !song.vocals && !song.venues.length) return compact ? null : <p className="mt-1 text-sm text-slate-500">Year, album, genre, how loud it is, how clean the words are, and where it fits.</p>;
  return (
    <div className={`${compact ? "" : "mt-2 "}flex flex-wrap gap-1.5 text-xs`}>
      {chips.map((t) => <span key={t} className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-700">{t}</span>)}
      {song.venues.map((v) => <span key={v} className="rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-800">{venueLabel(v)}</span>)}
    </div>
  );
}

/** Ticked rows for a bulk action (Tom, 2026-12-29). Ids no longer on the page drop out. */
export function useSelection(ids: string[]) {
  const [picked, setPicked] = useState<string[]>([]);
  const selected = picked.filter((id) => ids.includes(id));
  return {
    selected,
    has: (id: string) => selected.includes(id),
    toggle: (id: string) => setPicked((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id])),
    all: () => setPicked(ids),
    clear: () => setPicked([]),
  };
}

export const tick = "h-4 w-4 shrink-0 accent-slate-900";

/** The bar that appears once rows are ticked: count, Select all / Clear, then the page's actions. */
export function BulkBar({ count, total, noun, all, clear, children }: {
  count: number; total: number; noun: [string, string]; all: () => void; clear: () => void; children: React.ReactNode;
}) {
  if (!count) return null;
  return (
    <div className="sticky top-0 z-10 mt-4 flex max-w-4xl flex-wrap items-center gap-2 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm shadow-sm" role="toolbar" aria-label="Bulk actions">
      <span className="font-medium text-slate-900">{count} {count === 1 ? noun[0] : noun[1]} picked</span>
      {count < total ? <button type="button" onClick={all} className="text-slate-600 underline">Pick all {total}</button> : null}
      <button type="button" onClick={clear} className="text-slate-600 underline">Clear</button>
      <span className="mx-1 h-5 w-px bg-slate-300" aria-hidden />
      {children}
    </div>
  );
}

/** Bulk vocals: "I sing" / "Guitar only" for the picked songs. */
export function VocalsButtons({ ids, pending, run, done }: { ids: string[]; pending: boolean; run: ReturnType<typeof useRun>["run"]; done: (text: string) => void }) {
  return (
    <>
      {VOCALS.map((v) => (
        <button key={v.value} type="button" disabled={pending} onClick={() => run(() => setVocalsAction(ids, v.value), (r) => done(`Marked ${r.added ?? 0} ${r.added === 1 ? "song" : "songs"} “${v.label}”.`))} className={quiet}>{v.label}</button>
      ))}
    </>
  );
}

/** Fill tags for many songs, TAG_BATCH per call to Claude; reports as it goes. */
export async function fillTagsInBatches(ids: string[], report: (text: string) => void): Promise<void> {
  let tagged = 0;
  let failed = 0;
  for (let i = 0; i < ids.length; i += TAG_BATCH) {
    const batch = ids.slice(i, i + TAG_BATCH);
    report(`Tagging songs ${i + 1} to ${i + batch.length} of ${ids.length}…`);
    const result = await fillTagsAction(batch).catch(() => ({ error: "failed", added: 0 }));
    if (result.error) failed += batch.length;
    else tagged += result.added ?? 0;
  }
  report(`Tagged ${tagged} of ${ids.length} songs (songs whose tags you checked are left alone).${failed ? ` ${failed} did not get tags; try again.` : ""}`);
}
