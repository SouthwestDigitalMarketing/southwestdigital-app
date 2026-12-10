"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { BACKING_CATALOG } from "@/lib/music/catalog";
import { songKey } from "@/lib/music/songs";
import { createSongAction, importCatalogAction } from "../actions";
import { ErrorLine, input, primary, quiet, useRun } from "../ui";

type Row = { id: string; title: string; artist: string; key: string; tempo: number | null; hasChart: boolean; hasBacking: boolean; lists: string[] };

export function SongsClient({ songs }: { songs: Row[] }) {
  const router = useRouter();
  const { pending, error, run } = useRun();
  const [q, setQ] = useState("");
  const shown = songs.filter((s) => `${s.title} ${s.artist}`.toLowerCase().includes(q.trim().toLowerCase()));
  const catalogLeft = BACKING_CATALOG.filter((c) => !songs.some((s) => songKey(s) === songKey(c))).length;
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
      <form onSubmit={add} className="mt-4 flex flex-wrap gap-2">
        <input name="title" required placeholder="Song" aria-label="New song" className={`${input} w-56`} />
        <input name="artist" placeholder="Artist" aria-label="Artist" className={`${input} w-48`} />
        <button type="submit" disabled={pending} className={primary}>Add song</button>
      </form>
      <ErrorLine error={error} />
      {songs.length > 8 ? <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a song" aria-label="Find a song" className={`${input} mt-6 w-72`} /> : null}
      <ul className="mt-4 max-w-4xl divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
        {shown.map((s) => (
          <li key={s.id}>
            <Link href={`/music/songs/${s.id}`} className="flex flex-wrap items-baseline gap-x-3 px-4 py-2 text-sm hover:bg-slate-50">
              <span className="font-medium text-slate-900">{s.title}</span>
              {s.artist ? <span className="text-slate-600">{s.artist}</span> : null}
              <span className="text-xs text-slate-500">{[s.key, s.tempo ? `${s.tempo} BPM` : "", s.hasChart ? "chart" : "", s.hasBacking ? "backing track" : ""].filter(Boolean).join(" · ")}</span>
              <span className="ml-auto text-xs text-slate-500">{s.lists.join(", ")}</span>
            </Link>
          </li>
        ))}
        {!songs.length ? <li className="px-4 py-3 text-sm text-slate-500">No songs yet. Add one above, or add songs to a set list.</li> : null}
      </ul>
    </div>
  );
}
