"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { barLabel, parseChart, timeline, tonicOf } from "@/lib/music/chart";
import { youtubeId } from "@/lib/music/songs";
import { addSongToListAction, createListAction, createSongAction, whatsPlayingAction, type HeardResult } from "./actions";

export const input = "rounded-md border border-slate-300 px-2 py-1.5 text-sm";
export const quiet = "rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:border-slate-500 disabled:opacity-60";
export const primary = "rounded-md bg-slate-900 px-4 py-1.5 text-sm font-medium text-white disabled:opacity-50";

type Result = { error?: string; id?: string; added?: number };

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
export function ChartView({ chart, songKey, numbersKey, tempo }: { chart: string; songKey: string; numbersKey: string; tempo: number | null }) {
  const parsed = parseChart(chart);
  if (!parsed.sections.length) return <p className="text-sm text-slate-500">No chart yet.</p>;
  const tonic = tonicOf(songKey, numbersKey);
  const { bars, lines } = timeline(parsed, tempo ?? 120);
  return (
    <div className="max-w-3xl rounded-lg bg-[#15171c] p-4 text-white">
      <p className="text-sm text-slate-300">
        {tonic ? `Numbers in ${tonic.name}${songKey && songKey !== tonic.name ? ` (key ${songKey})` : ""}` : "Add the key to see Nashville numbers"}
        {tempo ? ` · ${tempo} BPM` : ""}
      </p>
      {parsed.problems.length ? <p className="mt-1 text-sm text-amber-300">Not read as chords: {parsed.problems.join(", ")}</p> : null}
      <div className="mt-3 space-y-1">
        {lines.map((line, n) => (
          <div key={n} className="grid grid-cols-[6.5rem_repeat(4,minmax(0,1fr))] items-baseline gap-x-2">
            <span className="truncate text-sm font-semibold text-slate-300">{line.firstOfSection ? line.section : ""}</span>
            {line.bars.map((i) => (
              <span key={i} className="border-l border-slate-600 pl-2">
                <span className="block text-xl font-bold tabular-nums">{barLabel(bars[i].chords, tonic?.pc ?? null)}</span>
                {tonic ? <span className="block text-xs text-slate-400">{barLabel(bars[i].chords, null)}</span> : null}
              </span>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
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
