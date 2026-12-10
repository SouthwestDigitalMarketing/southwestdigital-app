"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { SongView } from "@/lib/music/data";
import { deleteSongAction, saveSongAction } from "../../actions";
import { ChartView, ErrorLine, input, primary, quiet, useRun, YouTube } from "../../ui";

const search = (q: string) => encodeURIComponent(q);

export function SongClient({ song, lists, backTo }: { song: SongView; lists: Array<{ id: string; name: string }>; backTo: string | null }) {
  const router = useRouter();
  const { pending, error, run } = useRun();
  const [editing, setEditing] = useState(!song.chart && !song.key);
  const [chart, setChart] = useState(song.chart);
  const [key, setKey] = useState(song.key);
  const [numbersKey, setNumbersKey] = useState(song.numbersKey);
  const [tempo, setTempo] = useState(song.tempo ? String(song.tempo) : "");
  const [removing, setRemoving] = useState(false);
  const name = `${song.title}${song.artist ? ` ${song.artist}` : ""}`;
  const back = backTo ? lists.find((l) => l.id === backTo) : null;

  const save = (form: HTMLFormElement) => {
    const d = new FormData(form);
    const n = (k: string) => (String(d.get(k) ?? "").trim() === "" ? null : d.get(k));
    run(() => saveSongAction(song.id, {
      title: d.get("title"), artist: d.get("artist"), key: d.get("key"), numbersKey: d.get("numbersKey"), tempo: n("tempo"), feel: d.get("feel"),
      chart: d.get("chart"), countIn: d.get("countIn"), firstBarAt: n("firstBarAt"), backingUrl: d.get("backingUrl"), originalUrl: d.get("originalUrl"), notes: d.get("notes"),
    }), () => setEditing(false));
  };

  return (
    <div className="p-4 sm:p-8">
      <Link href={back ? `/music/lists/${back.id}` : "/music/songs"} className="text-sm text-slate-600 hover:underline">← {back ? back.name : "All songs"}</Link>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold text-slate-900">{song.title}</h1>
        {song.artist ? <span className="text-lg text-slate-600">{song.artist}</span> : null}
        <Link href={`/music/stage?song=${song.id}${back ? `&list=${back.id}` : ""}`} className="ml-auto rounded-full bg-emerald-700 px-6 py-2 text-base font-semibold text-white hover:bg-emerald-800">Practice ▶</Link>
      </div>
      <p className="mt-1 text-sm text-slate-600">
        {[song.key && `Key ${song.key}`, song.tempo && `${song.tempo} BPM`, song.feel].filter(Boolean).join(" · ") || "No key or tempo yet."}
        {lists.length ? ` On ${lists.map((l) => l.name).join(", ")}.` : ""}
      </p>
      <ErrorLine error={error} />

      {editing ? (
        <form className="mt-5 max-w-4xl space-y-4" onSubmit={(e) => { e.preventDefault(); save(e.currentTarget); }}>
          <div className="flex flex-wrap gap-3">
            <Field label="Song"><input name="title" defaultValue={song.title} required className={`${input} w-56`} /></Field>
            <Field label="Artist"><input name="artist" defaultValue={song.artist} className={`${input} w-48`} /></Field>
            <Field label="Key"><input name="key" value={key} onChange={(e) => setKey(e.target.value)} placeholder="F#m" className={`${input} w-20`} /></Field>
            <Field label="Numbers from"><input name="numbersKey" value={numbersKey} onChange={(e) => setNumbersKey(e.target.value)} placeholder="auto" title="Leave empty: minor keys count from the relative major. Minor blues: put the minor root, e.g. G." className={`${input} w-24`} /></Field>
            <Field label="BPM"><input name="tempo" value={tempo} onChange={(e) => setTempo(e.target.value)} inputMode="numeric" className={`${input} w-20`} /></Field>
            <Field label="Feel"><input name="feel" defaultValue={song.feel} placeholder="shuffle" className={`${input} w-28`} /></Field>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Field label="Chart: one section per line, bars split by |, two chords in a bar share it">
              <textarea
                name="chart" value={chart} onChange={(e) => setChart(e.target.value)} rows={14} spellCheck={false}
                placeholder={"Intro: F#m | A E | F#m | A E\nVerse 1: F#m | A E | F#m | A E\nChorus: D | D | B | B\nEnd: F#m"}
                className="w-full rounded-md border border-slate-300 p-2 font-mono text-sm"
              />
            </Field>
            <div>
              <span className="text-xs font-medium text-slate-600">Preview</span>
              <ChartView chart={chart} songKey={key} numbersKey={numbersKey} tempo={Number(tempo) || null} />
            </div>
          </div>
          <div className="flex flex-wrap gap-3">
            <Field label="Backing track (YouTube link)"><input name="backingUrl" defaultValue={song.backingUrl} placeholder="https://youtu.be/…" className={`${input} w-80`} /></Field>
            <Field label="Count-in bars"><input name="countIn" defaultValue={song.countIn} inputMode="numeric" className={`${input} w-16`} /></Field>
            <Field label="Bar 1 starts at (seconds)"><input name="firstBarAt" defaultValue={song.firstBarAt ?? ""} placeholder="after count-in" className={`${input} w-36`} /></Field>
            <Field label="Original recording (link)"><input name="originalUrl" defaultValue={song.originalUrl} placeholder="https://youtu.be/…" className={`${input} w-80`} /></Field>
          </div>
          <Field label="Notes: tone, licks, who sings, what to watch for">
            <textarea name="notes" defaultValue={song.notes} rows={4} className="w-full rounded-md border border-slate-300 p-2 text-sm" />
          </Field>
          <div className="flex gap-2">
            <button type="submit" disabled={pending} className={primary}>Save</button>
            <button type="button" onClick={() => setEditing(false)} className={quiet}>Cancel</button>
          </div>
        </form>
      ) : (
        <div className="mt-5 max-w-4xl space-y-6">
          <button type="button" onClick={() => setEditing(true)} className={quiet}>Edit song, chart and links</button>
          <section>
            <h2 className="mb-2 text-lg font-semibold text-slate-900">Chart</h2>
            <ChartView chart={song.chart} songKey={song.key} numbersKey={song.numbersKey} tempo={song.tempo} />
          </section>
          {song.notes ? (
            <section>
              <h2 className="text-lg font-semibold text-slate-900">Notes</h2>
              <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{song.notes}</p>
            </section>
          ) : null}
          <section className="grid gap-4 lg:grid-cols-2">
            <div>
              <h2 className="mb-2 text-lg font-semibold text-slate-900">Backing track</h2>
              {song.backingUrl ? <YouTube url={song.backingUrl} title={`${song.title} backing track`} /> : <p className="text-sm text-slate-500">None yet.</p>}
            </div>
            <div>
              <h2 className="mb-2 text-lg font-semibold text-slate-900">Original</h2>
              {song.originalUrl ? <YouTube url={song.originalUrl} title={`${song.title} original`} /> : <p className="text-sm text-slate-500">None yet.</p>}
            </div>
          </section>
          <section>
            <h2 className="text-lg font-semibold text-slate-900">Find</h2>
            <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm">
              <li><a className="underline" target="_blank" rel="noopener noreferrer" href={`https://www.youtube.com/results?search_query=${search(`${name} backing track`)}`}>Backing tracks on YouTube</a></li>
              <li><a className="underline" target="_blank" rel="noopener noreferrer" href={`https://www.youtube.com/results?search_query=${search(name)}`}>The original on YouTube</a></li>
              <li><a className="underline" target="_blank" rel="noopener noreferrer" href={`https://www.youtube.com/results?search_query=${search(`${name} guitar lesson`)}`}>Guitar lessons</a></li>
              <li><a className="underline" target="_blank" rel="noopener noreferrer" href={`https://www.ultimate-guitar.com/search.php?search_type=title&value=${search(name)}`}>Chords and tabs</a></li>
            </ul>
          </section>
          <div className="border-t border-slate-200 pt-4">
            {removing ? (
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="text-slate-700">Delete “{song.title}” from your songs{lists.length ? ` and from ${lists.length === 1 ? "1 list" : `${lists.length} lists`}` : ""}?</span>
                <button type="button" disabled={pending} onClick={() => run(() => deleteSongAction(song.id), () => router.push(back ? `/music/lists/${back.id}` : "/music/songs"))} className="rounded-md bg-red-700 px-3 py-1.5 font-medium text-white">Delete the song</button>
                <button type="button" onClick={() => setRemoving(false)} className="text-slate-500">Keep it</button>
              </div>
            ) : (
              <button type="button" onClick={() => setRemoving(true)} className="text-sm text-slate-500 hover:text-red-700">Delete this song</button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-slate-600">{label}</span>
      {children}
    </label>
  );
}
