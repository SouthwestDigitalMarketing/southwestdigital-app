"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { BACKING_CATALOG } from "@/lib/music/catalog";
import { songKey } from "@/lib/music/songs";
import { decade, ENERGY, hasTags, VENUES, VOCALS } from "@/lib/music/tags";
import { addLibrarySongsToListAction, createSongAction, deleteSongsAction, importCatalogAction, songInfoAction } from "../actions";
import { BulkBar, ErrorLine, fillTagsInBatches, input, primary, quiet, tick, TagLine, useRun, useSelection, VocalsButtons } from "../ui";

type Row = { id: string; title: string; artist: string; key: string; tempo: number | null; hasChart: boolean; hasBacking: boolean; hasInfo: boolean; firstRecorded: string;
  year: number | null; album: string; genre: string; energy: string; lyricRating: string; venues: string[]; tagsDraft: boolean; vocals: string; lists: string[] };

export function SongsClient({ songs, lists = [] }: { songs: Row[]; lists?: Array<{ id: string; name: string }> }) {
  const router = useRouter();
  const { pending, error, run } = useRun();
  const [q, setQ] = useState("");
  const [venue, setVenue] = useState("");
  const [era, setEra] = useState("");
  const [genre, setGenre] = useState("");
  const [energy, setEnergy] = useState("");
  const [vocals, setVocals] = useState("");
  const shown = songs.filter((s) =>
    `${s.title} ${s.artist} ${s.album}`.toLowerCase().includes(q.trim().toLowerCase())
    && (!venue || s.venues.includes(venue)) && (!era || decade(s.year) === era)
    && (!genre || s.genre.toLowerCase() === genre.toLowerCase()) && (!energy || s.energy === energy) && (!vocals || s.vocals === vocals));
  const eras = [...new Set(songs.map((s) => decade(s.year)).filter(Boolean))].sort();
  const genres = [...new Set(songs.map((s) => s.genre).filter(Boolean))].sort();
  const untagged = songs.filter((s) => !hasTags(s));
  const tagAll = async () => { await fillTagsInBatches(untagged.map((s) => s.id), setProgress); router.refresh(); };
  const pick = useSelection(shown.map((s) => s.id));
  const [bulkTo, setBulkTo] = useState(lists[0]?.id ?? "");
  const [deleting, setDeleting] = useState(false);
  const songsWord = (n: number) => `${n} ${n === 1 ? "song" : "songs"}`;
  const catalogLeft = BACKING_CATALOG.filter((c) => !songs.some((s) => songKey(s) === songKey(c))).length;
  const [progress, setProgress] = useState<string | null>(null);
  const missingInfo = songs.filter((s) => !s.hasInfo);
  /** One song at a time, so each lookup stays well inside a request's time limit. */
  const lookUpAll = async () => {
    let done = 0;
    const failed: string[] = [];
    for (const s of missingInfo) {
      setProgress(`Looking up ${s.title} (${done + 1} of ${missingInfo.length})…`);
      const result = await songInfoAction(s.id).catch(() => ({ error: "failed" }));
      if (result.error) failed.push(s.title);
      done++;
    }
    setProgress(`Looked up ${done - failed.length} of ${missingInfo.length} songs.${failed.length ? ` Not found: ${failed.join(", ")}.` : ""}`);
    router.refresh();
  };
  const add = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    run(() => createSongAction({ title: data.get("title"), artist: data.get("artist") }), (r) => r.id && router.push(`/music/songs/${r.id}`));
  };

  return (
    <div className="p-4 sm:p-8">
      <h1 className="text-2xl font-semibold text-slate-900">Songs</h1>
      <p className="mt-2 max-w-2xl text-sm text-slate-600">Every song on your lists. Open one to add its key, chart and backing track, learn it, and practice with the chart.</p>
      {catalogLeft ? (
        <p className="mt-4 text-sm text-slate-700">
          <button type="button" disabled={pending} onClick={() => run(() => importCatalogAction())} className={quiet}>Add our {catalogLeft} backing-track songs</button>{" "}
          Refugee and the ZZ Top songs, with charts and the YouTube backing tracks.
        </p>
      ) : null}
      {missingInfo.length ? (
        <p className="mt-3 text-sm text-slate-700">
          <button type="button" disabled={pending || (progress?.endsWith("…") ?? false)} onClick={lookUpAll} className={quiet}>
            Get song info for {missingInfo.length === 1 ? "1 song" : `all ${missingInfo.length} songs`}
          </button>{" "}
          Who wrote each one, who recorded it first and when, and the best-known versions (about a minute a song).
        </p>
      ) : null}
      {untagged.length ? (
        <p className="mt-3 text-sm text-slate-700">
          <button type="button" disabled={pending || (progress?.endsWith("…") ?? false)} onClick={tagAll} className={quiet}>
            Fill tags for {untagged.length === 1 ? "1 song" : `all ${untagged.length} songs`}
          </button>{" "}
          Year, album, genre, energy, how clean the lyrics are, and the venues each one fits. An AI guess you can change.
        </p>
      ) : null}
      {progress ? <p className="mt-1 text-sm text-slate-600" role="status">{progress}</p> : null}
      <form onSubmit={add} className="mt-4 flex flex-wrap gap-2">
        <input name="title" required placeholder="Song" aria-label="New song" className={`${input} w-56`} />
        <input name="artist" placeholder="Artist" aria-label="Artist" className={`${input} w-48`} />
        <button type="submit" disabled={pending} className={primary}>Add song</button>
      </form>
      <ErrorLine error={error} />
      <div className="mt-6 flex flex-wrap items-center gap-2">
        {songs.length > 8 ? <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a song, artist or album" aria-label="Find a song" className={`${input} w-72`} /> : null}
        <select value={venue} onChange={(e) => setVenue(e.target.value)} aria-label="Venue" className={input}>
          <option value="">Any venue</option>
          {VENUES.map((v) => <option key={v.value} value={v.value}>{v.label}</option>)}
        </select>
        {eras.length ? (
          <select value={era} onChange={(e) => setEra(e.target.value)} aria-label="Decade" className={input}>
            <option value="">Any decade</option>
            {eras.map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
        ) : null}
        {genres.length ? (
          <select value={genre} onChange={(e) => setGenre(e.target.value)} aria-label="Genre" className={input}>
            <option value="">Any genre</option>
            {genres.map((g) => <option key={g} value={g}>{g}</option>)}
          </select>
        ) : null}
        <select value={energy} onChange={(e) => setEnergy(e.target.value)} aria-label="Energy" className={input}>
          <option value="">Any energy</option>
          {ENERGY.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}
        </select>
        <select value={vocals} onChange={(e) => setVocals(e.target.value)} aria-label="Vocals" className={input}>
          <option value="">Sing or not</option>
          {VOCALS.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}
        </select>
        {venue || era || genre || energy || vocals ? <span className="text-sm text-slate-600">{shown.length} of {songs.length} songs</span> : null}
      </div>
      <BulkBar count={pick.selected.length} total={shown.length} noun={["song", "songs"]} all={pick.all} clear={() => { pick.clear(); setDeleting(false); }}>
        {lists.length ? (
          <span className="flex flex-wrap items-center gap-1">
            <select value={bulkTo} onChange={(e) => setBulkTo(e.target.value)} aria-label="Add to list" className={input}>
              {lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
            <button type="button" disabled={pending} onClick={() => {
              const to = lists.find((l) => l.id === bulkTo);
              if (to) run(() => addLibrarySongsToListAction(to.id, pick.selected), (r) => { pick.clear(); setProgress(`Added ${songsWord(r.added ?? 0)} to the end of ${to.name} (songs already on it were skipped).`); });
            }} className={quiet}>Add to list</button>
          </span>
        ) : null}
        <VocalsButtons ids={pick.selected} pending={pending} run={run} done={(t) => { pick.clear(); setProgress(t); }} />
        <button type="button" disabled={pending || (progress?.endsWith("…") ?? false)} onClick={async () => { await fillTagsInBatches(pick.selected, setProgress); pick.clear(); router.refresh(); }} className={quiet}>Fill tags</button>
        {deleting ? (
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-red-800">Delete {songsWord(pick.selected.length)} from your songs and every list?</span>
            <button type="button" disabled={pending} onClick={() => run(() => deleteSongsAction(pick.selected), (r) => { pick.clear(); setDeleting(false); setProgress(`Deleted ${songsWord(r.added ?? 0)}.`); })} className="rounded-md bg-red-700 px-3 py-1.5 font-medium text-white disabled:opacity-60">Delete</button>
            <button type="button" onClick={() => setDeleting(false)} className="text-slate-600">Keep them</button>
          </span>
        ) : (
          <button type="button" onClick={() => setDeleting(true)} className="text-slate-600 hover:text-red-700">Delete…</button>
        )}
      </BulkBar>
      <ul className="mt-4 max-w-4xl divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
        {shown.map((s) => (
          <li key={s.id} className="flex items-start gap-2 pl-3">
            <input type="checkbox" checked={pick.has(s.id)} onChange={() => pick.toggle(s.id)} aria-label={`Pick ${s.title}`} className={`${tick} mt-2.5`} />
            <Link href={`/music/songs/${s.id}`} className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 py-2 pl-1 pr-4 text-sm hover:bg-slate-50">
              <span className="font-medium text-slate-900">{s.title}</span>
              {s.artist ? <span className="text-slate-600">{s.artist}</span> : null}
              <span className="text-xs text-slate-500">{[s.key, s.tempo ? `${s.tempo} BPM` : "", s.hasChart ? "chart" : "", s.hasBacking ? "backing track" : ""].filter(Boolean).join(" · ")}</span>
              {s.firstRecorded ? <span className="w-full text-xs text-slate-500">First recorded by {s.firstRecorded}</span> : null}
              <span className="w-full"><TagLine song={s} compact />{s.tagsDraft ? <span className="text-xs text-amber-700">AI guess, not checked</span> : null}</span>
              <span className="ml-auto text-xs text-slate-500">{s.lists.join(", ")}</span>
            </Link>
          </li>
        ))}
        {!songs.length ? <li className="px-4 py-3 text-sm text-slate-500">No songs yet. Add one above, or add songs to a set list.</li> : null}
      </ul>
    </div>
  );
}
