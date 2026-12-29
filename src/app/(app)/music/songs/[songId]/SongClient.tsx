"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { SongView } from "@/lib/music/data";
import { readSources, readVersions, songKey } from "@/lib/music/songs";
import { ENERGY, LYRIC_RATINGS, suggestVenues, tagChips, VENUES, VOCALS, type Energy, type LyricRating, type Venue } from "@/lib/music/tags";
import {
  checkChartAction, checkTagsAction, deleteSongAction, draftChartAction, fillTagsAction, renameSongAction, requestBackingAction, saveSongAction, saveTagsAction, songInfoAction, pickVersionAction,
} from "../../actions";
import { ChartView, ChordShapes, ErrorLine, input, primary, quiet, TagLine, useRun, YouTube } from "../../ui";

const search = (q: string) => encodeURIComponent(q);
const BACKING_STATUS: Record<string, string> = {
  requested: "Asked for. Ummon builds it in Ardour on ripley and puts it on YouTube (Unlisted).",
  building: "Being built in Ardour.",
  ready: "Ready.",
  failed: "The last build did not work.",
};

export function SongClient({ song, lists, backTo }: { song: SongView; lists: Array<{ id: string; name: string }>; backTo: string | null }) {
  const router = useRouter();
  const { pending, error, run } = useRun();
  const [editing, setEditing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [busy, setBusy] = useState<"draft" | "info" | "tags" | null>(null);
  const [editingTags, setEditingTags] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [draftNote, setDraftNote] = useState<string | null>(null);
  const [otherVersion, setOtherVersion] = useState("");
  const name = `${song.title}${song.artist ? ` ${song.artist}` : ""}`;
  const back = backTo ? lists.find((l) => l.id === backTo) : null;
  const versions = readVersions(song.versions);
  const sources = readSources(song.infoSources);

  const slow = (kind: "draft" | "info" | "tags", fn: () => Promise<{ error?: string; note?: string }>) => {
    setBusy(kind);
    run(async () => {
      const result = await fn();
      if (result.note) setDraftNote(result.note);
      return result;
    }, () => router.refresh());
  };
  const busyNow = pending && busy !== null;

  return (
    <div className="p-4 sm:p-8">
      <Link href={back ? `/music/lists/${back.id}` : "/music/songs"} className="text-sm text-slate-600 hover:underline">← {back ? back.name : "All songs"}</Link>
      {renaming ? (
        <form className="mt-2 flex flex-wrap items-end gap-2" onSubmit={(e) => {
          e.preventDefault();
          const d = new FormData(e.currentTarget);
          run(() => renameSongAction(song.id, d.get("title"), d.get("artist")), () => setRenaming(false));
        }}>
          <Field label="Song"><input name="title" defaultValue={song.title} required maxLength={160} className={`${input} w-64 text-base`} autoFocus /></Field>
          <Field label="Artist"><input name="artist" defaultValue={song.artist} maxLength={160} className={`${input} w-56 text-base`} /></Field>
          <button type="submit" disabled={pending} className={quiet}>Save</button>
          <button type="button" onClick={() => setRenaming(false)} className="text-sm text-slate-500">Cancel</button>
        </form>
      ) : null}
      <div className={`mt-2 flex flex-wrap items-center gap-3 ${renaming ? "hidden" : ""}`}>
        <h1 className="text-2xl font-semibold text-slate-900">{song.title}</h1>
        {song.artist ? <span className="text-lg text-slate-600">{song.artist}&apos;s version</span> : null}
        <button type="button" onClick={() => setRenaming(true)} className={quiet}>Rename</button>
        <Link href={`/music/stage?song=${song.id}${back ? `&list=${back.id}` : ""}`} className="ml-auto rounded-full bg-emerald-700 px-6 py-2 text-base font-semibold text-white hover:bg-emerald-800">Practice ▶</Link>
      </div>
      <p className="mt-1 text-sm text-slate-600">
        {[song.key && `Key ${song.key}`, song.tempo && `${song.tempo} BPM`, song.feel].filter(Boolean).join(" · ") || "No key or tempo yet."}
        {lists.length ? ` On ${lists.map((l) => l.name).join(", ")}.` : ""}
      </p>
      <ErrorLine error={error} />

      {editing ? (
        <SongForm song={song} pending={pending} onCancel={() => setEditing(false)} onSave={(fields) => run(() => saveSongAction(song.id, fields), () => setEditing(false))} />
      ) : (
        <div className="mt-5 max-w-4xl space-y-8">
          <section>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold text-slate-900">Tags</h2>
              {!tagChips(song).filter((t) => t !== song.artist).length || song.tagsDraft ? (
                <button type="button" disabled={pending} onClick={() => slow("tags", () => fillTagsAction([song.id]))} className={quiet}>
                  {busyNow && busy === "tags" ? "Filling…" : song.tagsDraft ? "Fill again" : "Fill tags"}
                </button>
              ) : null}
              {editingTags ? null : <button type="button" onClick={() => setEditingTags(true)} className={quiet}>Edit tags</button>}
            </div>
            {editingTags ? (
              <TagForm song={song} pending={pending} onCancel={() => setEditingTags(false)} onSave={(fields) => run(() => saveTagsAction(song.id, fields), () => setEditingTags(false))} />
            ) : (
              <>
                <TagLine song={song} />
                {song.tagsDraft ? (
                  <div className="mt-2 flex flex-wrap items-center gap-2 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
                    <span>These tags are an AI guess. Check the lyrics rating before a family gig.</span>
                    <button type="button" disabled={pending} onClick={() => run(() => checkTagsAction(song.id))} className="font-medium underline">They&apos;re right</button>
                  </div>
                ) : null}
              </>
            )}
          </section>

          <section>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold text-slate-900">The song</h2>
              <button type="button" disabled={pending} onClick={() => slow("info", () => songInfoAction(song.id))} className={quiet}>
                {busyNow && busy === "info" ? "Looking it up… (about a minute)" : song.infoAt ? "Look it up again" : "Get song info"}
              </button>
            </div>
            {song.infoAt ? (
              <div className="mt-2 space-y-2 text-sm text-slate-700">
                {song.writers ? <p><span className="font-medium text-slate-900">Written by</span> {song.writers}</p> : null}
                {song.firstRecorded ? <p><span className="font-medium text-slate-900">First recorded by</span> {song.firstRecorded}</p> : null}
                {song.history ? <p className="whitespace-pre-wrap">{song.history}</p> : null}
                {sources.length ? (
                  <p className="text-xs text-slate-500">
                    Found on the web (check before you tell a crowd):{" "}
                    {sources.slice(0, 6).map((s, i) => (
                      <span key={s.url}>{i ? " · " : ""}<a href={s.url} target="_blank" rel="noopener noreferrer" className="underline">{s.title || new URL(s.url).hostname}</a></span>
                    ))}
                  </p>
                ) : null}
              </div>
            ) : <p className="mt-1 text-sm text-slate-500">Who wrote it, who recorded it first and when, and the versions worth learning from.</p>}
          </section>

          <section>
            <h2 className="text-lg font-semibold text-slate-900">Versions</h2>
            <p className="text-sm text-slate-600">Pick the version you learn, play and record against. The chart draft and the backing track follow it.</p>
            <ul className="mt-2 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white text-sm">
              {song.artist && !versions.some((v) => songKey({ title: "", artist: v.artist }) === songKey({ title: "", artist: song.artist })) ? (
                <li className="flex items-center gap-3 px-3 py-2"><span className="flex-1 font-medium text-slate-900">{song.artist}</span><span className="text-emerald-700">You play this one</span></li>
              ) : null}
              {versions.map((v) => {
                const mine = songKey({ title: "", artist: v.artist }) === songKey({ title: "", artist: song.artist });
                return (
                  <li key={`${v.artist}-${v.year}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
                    <span className="min-w-0 flex-1">
                      <span className="font-medium text-slate-900">{v.artist}</span>
                      {v.year ? <span className="text-slate-500"> ({v.year})</span> : null}
                      {v.note ? <span className="block text-xs text-slate-600">{v.note}</span> : null}
                    </span>
                    <a href={`https://www.youtube.com/results?search_query=${search(`${song.title} ${v.artist}`)}`} target="_blank" rel="noopener noreferrer" className="text-slate-600 underline">Listen</a>
                    {mine ? <span className="text-emerald-700">You play this one</span> : (
                      <button type="button" disabled={pending} onClick={() => run(() => pickVersionAction(song.id, v.artist))} className="text-slate-700 hover:text-slate-900">Use this version</button>
                    )}
                  </li>
                );
              })}
            </ul>
            <form className="mt-2 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); run(() => pickVersionAction(song.id, otherVersion), () => setOtherVersion("")); }}>
              <input value={otherVersion} onChange={(e) => setOtherVersion(e.target.value)} placeholder="Another version: artist" aria-label="Another version" className={`${input} w-64`} required />
              <button type="submit" disabled={pending} className={quiet}>Use it</button>
            </form>
          </section>

          <section>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold text-slate-900">How to play it</h2>
              {!song.chart || song.chartDraft ? (
                <button type="button" disabled={pending} onClick={() => slow("draft", () => draftChartAction(song.id))} className={quiet}>
                  {busyNow && busy === "draft" ? "Drafting… (about a minute)" : song.chart ? "Draft again" : `Draft chart${song.artist ? ` (${song.artist})` : ""}`}
                </button>
              ) : null}
              <button type="button" onClick={() => setEditing(true)} className={quiet}>Edit chart, lyrics and links</button>
            </div>
            {song.chartDraft && song.chart ? (
              <div className="mt-2 flex flex-wrap items-center gap-2 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
                <span>This chart is an AI draft. Play it against the recording before a gig.</span>
                <button type="button" disabled={pending} onClick={() => run(() => checkChartAction(song.id))} className="font-medium underline">It&apos;s right</button>
              </div>
            ) : null}
            {draftNote ? <p className="mt-1 text-sm text-slate-600">{draftNote}</p> : null}
            <div className="mt-3"><ChordShapes chart={song.chart} /></div>
            <div className="mt-3"><ChartView chart={song.chart} songKey={song.key} numbersKey={song.numbersKey} tempo={song.tempo} lyrics={song.lyrics} /></div>
            {song.chart && !song.lyrics ? <p className="mt-1 text-xs text-slate-500">Paste your lyrics under Edit to see them under the chart and on stage.</p> : null}
            {song.notes ? <p className="mt-3 whitespace-pre-wrap text-sm text-slate-700">{song.notes}</p> : null}
          </section>

          <section className="grid gap-6 lg:grid-cols-2">
            <div>
              <h2 className="mb-2 text-lg font-semibold text-slate-900">Backing track</h2>
              {song.backingUrl ? <YouTube url={song.backingUrl} title={`${song.title} backing track`} /> : null}
              {song.backingStatus ? <p className="mt-2 text-sm text-slate-700">{BACKING_STATUS[song.backingStatus] ?? song.backingStatus}{song.backingNote ? ` ${song.backingNote}` : ""}</p> : null}
              <div className="mt-2 flex flex-wrap gap-2">
                {song.backingStatus === "requested" ? (
                  <button type="button" disabled={pending} onClick={() => run(() => requestBackingAction(song.id, true))} className={quiet}>Cancel the request</button>
                ) : song.backingStatus !== "building" ? (
                  <button type="button" disabled={pending} onClick={() => run(() => requestBackingAction(song.id))} className={quiet}>
                    {song.backingUrl ? "Build a new one in Ardour" : "Build a backing track in Ardour"}
                  </button>
                ) : null}
                <a className="self-center text-sm underline" target="_blank" rel="noopener noreferrer" href={`https://www.youtube.com/results?search_query=${search(`${name} backing track`)}`}>Find one on YouTube</a>
              </div>
            </div>
            <div>
              <h2 className="mb-2 text-lg font-semibold text-slate-900">Recording</h2>
              {song.originalUrl ? <YouTube url={song.originalUrl} title={`${song.title} recording`} /> : (
                <a className="text-sm underline" target="_blank" rel="noopener noreferrer" href={`https://www.youtube.com/results?search_query=${search(name)}`}>Find {song.artist ? `${song.artist}'s` : "the"} recording on YouTube</a>
              )}
            </div>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-slate-900">Learn</h2>
            <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm">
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

const GENRES = ["Classic rock", "Rock", "Alternative", "Pop", "Country", "Blues", "R&B", "Soul", "Funk", "Hip hop", "Metal", "Folk", "Reggae", "Jazz", "Christmas"];

function TagForm({ song, pending, onSave, onCancel }: { song: SongView; pending: boolean; onSave: (fields: Record<string, unknown>) => void; onCancel: () => void }) {
  const [energy, setEnergy] = useState(song.energy as Energy | "");
  const [lyricRating, setLyricRating] = useState(song.lyricRating as LyricRating | "");
  const [vocals, setVocals] = useState(song.vocals);
  const [venues, setVenues] = useState<string[]>(song.venues);
  // Venues follow energy and lyrics until Tom ticks one himself.
  const [ownVenues, setOwnVenues] = useState(!song.tagsDraft && song.venues.length > 0);
  const follow = (e: Energy | "", l: LyricRating | "") => { if (!ownVenues) setVenues(suggestVenues(e, l)); };
  const submit = (form: HTMLFormElement) => {
    const d = new FormData(form);
    onSave({ year: String(d.get("year") ?? "").trim() === "" ? null : d.get("year"), album: d.get("album"), genre: d.get("genre"), energy, lyricRating, vocals, venues });
  };
  return (
    <form className="mt-3 space-y-3" onSubmit={(e) => { e.preventDefault(); submit(e.currentTarget); }}>
      <div className="flex flex-wrap gap-3">
        <Field label="Year"><input name="year" defaultValue={song.year ?? ""} inputMode="numeric" placeholder="1994" className={`${input} w-20`} /></Field>
        <Field label="Album"><input name="album" defaultValue={song.album} className={`${input} w-56`} /></Field>
        <Field label="Genre">
          <input name="genre" defaultValue={song.genre} list="music-genres" className={`${input} w-40`} />
          <datalist id="music-genres">{GENRES.map((g) => <option key={g} value={g} />)}</datalist>
        </Field>
        <Field label="Energy">
          <select value={energy} onChange={(e) => { const v = e.target.value as Energy | ""; setEnergy(v); follow(v, lyricRating); }} className={input}>
            <option value="">—</option>
            {ENERGY.map((x) => <option key={x.value} value={x.value}>{x.label}: {x.hint}</option>)}
          </select>
        </Field>
        <Field label="Lyrics">
          <select value={lyricRating} onChange={(e) => { const v = e.target.value as LyricRating | ""; setLyricRating(v); follow(energy, v); }} className={input}>
            <option value="">—</option>
            {LYRIC_RATINGS.map((x) => <option key={x.value} value={x.value}>{x.label}: {x.hint}</option>)}
          </select>
        </Field>
        <Field label="Vocals">
          <select value={vocals} onChange={(e) => setVocals(e.target.value)} className={input}>
            <option value="">—</option>
            {VOCALS.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}
          </select>
        </Field>
      </div>
      <fieldset>
        <legend className="mb-1 text-xs font-medium text-slate-600">Fits these venues</legend>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {VENUES.map((v) => (
            <label key={v.value} className="flex items-center gap-1.5 text-slate-700">
              <input type="checkbox" checked={venues.includes(v.value)} onChange={(e) => { setOwnVenues(true); setVenues((cur) => (e.target.checked ? [...cur, v.value] : cur.filter((x) => x !== v.value)) as Venue[]); }} />
              {v.label} <span className="text-xs text-slate-500">({v.hint})</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex gap-2">
        <button type="submit" disabled={pending} className={primary}>Save tags</button>
        <button type="button" onClick={onCancel} className={quiet}>Cancel</button>
      </div>
    </form>
  );
}

function SongForm({ song, pending, onSave, onCancel }: { song: SongView; pending: boolean; onSave: (fields: Record<string, unknown>) => void; onCancel: () => void }) {
  const [chart, setChart] = useState(song.chart);
  const [lyrics, setLyrics] = useState(song.lyrics);
  const [key, setKey] = useState(song.key);
  const [numbersKey, setNumbersKey] = useState(song.numbersKey);
  const [tempo, setTempo] = useState(song.tempo ? String(song.tempo) : "");
  const submit = (form: HTMLFormElement) => {
    const d = new FormData(form);
    const n = (k: string) => (String(d.get(k) ?? "").trim() === "" ? null : d.get(k));
    onSave({
      title: d.get("title"), artist: d.get("artist"), key: d.get("key"), numbersKey: d.get("numbersKey"), tempo: n("tempo"), feel: d.get("feel"),
      chart: d.get("chart"), countIn: d.get("countIn"), firstBarAt: n("firstBarAt"), backingUrl: d.get("backingUrl"), originalUrl: d.get("originalUrl"),
      notes: d.get("notes"), lyrics: d.get("lyrics"),
    });
  };
  return (
    <form className="mt-5 max-w-5xl space-y-4" onSubmit={(e) => { e.preventDefault(); submit(e.currentTarget); }}>
      <div className="flex flex-wrap gap-3">
        <Field label="Song"><input name="title" defaultValue={song.title} required className={`${input} w-56`} /></Field>
        <Field label="Version (artist)"><input name="artist" defaultValue={song.artist} className={`${input} w-48`} /></Field>
        <Field label="Key"><input name="key" value={key} onChange={(e) => setKey(e.target.value)} placeholder="F#m" className={`${input} w-20`} /></Field>
        <Field label="Numbers from"><input name="numbersKey" value={numbersKey} onChange={(e) => setNumbersKey(e.target.value)} placeholder="auto" title="Leave empty: minor keys count from the relative major. Minor blues: put the minor root, e.g. G." className={`${input} w-24`} /></Field>
        <Field label="BPM"><input name="tempo" value={tempo} onChange={(e) => setTempo(e.target.value)} inputMode="numeric" className={`${input} w-20`} /></Field>
        <Field label="Feel"><input name="feel" defaultValue={song.feel} placeholder="shuffle" className={`${input} w-28`} /></Field>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-4">
          <Field label="Chart: one section per line, bars split by |, two chords in a bar share it">
            <textarea name="chart" value={chart} onChange={(e) => setChart(e.target.value)} rows={12} spellCheck={false}
              placeholder={"Intro: F#m | A E | F#m | A E\nVerse 1: F#m | A E | F#m | A E\nChorus: D | D | B | B\nEnd: F#m"}
              className="w-full rounded-md border border-slate-300 p-2 font-mono text-sm" />
          </Field>
          <Field label="Lyrics (your copy, private): a section name, then one line per chart line">
            <textarea name="lyrics" value={lyrics} onChange={(e) => setLyrics(e.target.value)} rows={10}
              placeholder={"Verse 1:\nfirst line of words\nsecond line of words\n\nChorus:\n..."}
              className="w-full rounded-md border border-slate-300 p-2 text-sm" />
          </Field>
        </div>
        <div>
          <span className="text-xs font-medium text-slate-600">Preview</span>
          <ChartView chart={chart} songKey={key} numbersKey={numbersKey} tempo={Number(tempo) || null} lyrics={lyrics} />
        </div>
      </div>
      <div className="flex flex-wrap gap-3">
        <Field label="Backing track (YouTube link)"><input name="backingUrl" defaultValue={song.backingUrl} placeholder="https://youtu.be/…" className={`${input} w-80`} /></Field>
        <Field label="Count-in bars"><input name="countIn" defaultValue={song.countIn} inputMode="numeric" className={`${input} w-16`} /></Field>
        <Field label="Bar 1 starts at (seconds)"><input name="firstBarAt" defaultValue={song.firstBarAt ?? ""} placeholder="after count-in" className={`${input} w-36`} /></Field>
        <Field label="Recording (YouTube link)"><input name="originalUrl" defaultValue={song.originalUrl} placeholder="https://youtu.be/…" className={`${input} w-80`} /></Field>
      </div>
      <Field label="Notes: tone, licks, who sings, what to watch for">
        <textarea name="notes" defaultValue={song.notes} rows={4} className="w-full rounded-md border border-slate-300 p-2 text-sm" />
      </Field>
      <div className="flex gap-2">
        <button type="submit" disabled={pending} className={primary}>Save</button>
        <button type="button" onClick={onCancel} className={quiet}>Cancel</button>
      </div>
    </form>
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
