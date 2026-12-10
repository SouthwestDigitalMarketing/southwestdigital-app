"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { SUGGESTED_LIST_NAMES, parseTypedSongs, type ListSong, type OccasionList } from "@/lib/music/occasionLists";
import { changeListAction } from "./actions";

const input = "rounded-md border border-slate-300 px-2 py-1.5 text-sm";
const quiet = "rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:border-slate-500 disabled:opacity-60";

type Result = { error?: string; listId?: string | null };

function useRun() {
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

/** New list: type a name, or tap one of the occasions Tom named that does not exist yet. */
export function NewListForm({ taken }: { taken: string[] }) {
  const router = useRouter();
  const { pending, error, run } = useRun();
  const [name, setName] = useState("");
  const create = (value: string) =>
    run(() => changeListAction({ op: "createList", name: value }), (result) => {
      setName("");
      if (result.listId) router.push(`/music/lists/${result.listId}`);
    });
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    create(name);
  };
  const suggestions = SUGGESTED_LIST_NAMES.filter((s) => !taken.some((t) => t.toLowerCase() === s.toLowerCase()));

  return (
    <section className="mt-8 max-w-4xl">
      <h2 className="text-lg font-semibold text-slate-900">New list</h2>
      <form onSubmit={onSubmit} className="mt-2 flex flex-wrap gap-2">
        <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} placeholder="Name, e.g. Blues night" aria-label="New list name" className={`${input} w-64`} />
        <button type="submit" disabled={pending} className="rounded-md bg-slate-900 px-4 py-1.5 text-sm font-medium text-white disabled:opacity-60">
          {pending ? "Making…" : "Make the list"}
        </button>
      </form>
      {suggestions.length ? (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          <span className="text-slate-500">Or start:</span>
          {suggestions.map((s) => (
            <button key={s} type="button" disabled={pending} onClick={() => create(s)} className="rounded-full border border-slate-300 px-3 py-1 text-slate-700 hover:border-slate-500 disabled:opacity-60">
              {s}
            </button>
          ))}
        </div>
      ) : null}
      {error ? <p className="mt-2 text-sm text-red-700" role="alert">{error}</p> : null}
    </section>
  );
}

/** One list: songs in play order, typed or pasted in, moved, edited and removed. */
export function ListClient({ list }: { list: OccasionList }) {
  const router = useRouter();
  const { pending, error, run } = useRun();
  const change = (body: Record<string, unknown>, after?: (result: Result) => void) =>
    run(() => changeListAction({ ...body, listId: list.id }), after);
  const [renaming, setRenaming] = useState(false);
  const [removing, setRemoving] = useState(false);

  return (
    <div className="p-4 sm:p-8">
      <Link href="/music/lists" className="text-sm text-slate-600 hover:underline">← All set lists</Link>
      {renaming ? (
        <form
          className="mt-2 flex flex-wrap gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const name = String(new FormData(event.currentTarget).get("name") ?? "");
            change({ op: "renameList", name }, () => setRenaming(false));
          }}
        >
          <input name="name" defaultValue={list.name} required maxLength={80} aria-label="List name" className={`${input} w-64 text-base`} autoFocus />
          <button type="submit" disabled={pending} className={quiet}>Save</button>
          <button type="button" onClick={() => setRenaming(false)} className="text-sm text-slate-500">Cancel</button>
        </form>
      ) : (
        <h1 className="mt-2 text-2xl font-semibold text-slate-900">
          {list.name}{" "}
          <button type="button" onClick={() => setRenaming(true)} className="align-middle text-sm font-normal text-slate-500 hover:text-slate-900">Rename</button>
        </h1>
      )}
      <p className="mt-1 text-sm text-slate-600">{list.songs.length === 1 ? "1 song" : `${list.songs.length} songs`}, in play order</p>
      {error ? <p className="mt-2 text-sm text-red-700" role="alert">{error}</p> : null}

      <ol className="mt-4 max-w-4xl divide-y divide-slate-200">
        {list.songs.map((song, index) => (
          <SongRow key={song.id} song={song} index={index} last={index === list.songs.length - 1} pending={pending} change={change} />
        ))}
      </ol>

      <AddSongs pending={pending} change={change} />

      <div className="mt-10 max-w-4xl border-t border-slate-200 pt-4">
        {removing ? (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-slate-700">Delete “{list.name}” and its {list.songs.length} songs?</span>
            <button type="button" disabled={pending} onClick={() => change({ op: "removeList" }, () => router.push("/music/lists"))} className="rounded-md bg-red-700 px-3 py-1.5 font-medium text-white disabled:opacity-60">
              Delete the list
            </button>
            <button type="button" onClick={() => setRemoving(false)} className="text-slate-500">Keep it</button>
          </div>
        ) : (
          <button type="button" onClick={() => setRemoving(true)} className="text-sm text-slate-500 hover:text-red-700">Delete this list</button>
        )}
      </div>
    </div>
  );
}

function SongRow({ song, index, last, pending, change }: {
  song: ListSong; index: number; last: boolean; pending: boolean;
  change: (body: Record<string, unknown>, after?: (result: Result) => void) => void;
}) {
  const [editing, setEditing] = useState(false);
  if (editing) {
    return (
      <li className="py-2">
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            const next = { title: String(data.get("title") ?? ""), artist: String(data.get("artist") ?? ""), note: String(data.get("note") ?? "") };
            change({ op: "updateSong", id: song.id, song: next }, () => setEditing(false));
          }}
        >
          <input name="title" defaultValue={song.title} required aria-label="Song" className={`${input} w-56`} autoFocus />
          <input name="artist" defaultValue={song.artist} placeholder="Artist" aria-label="Artist" className={`${input} w-44`} />
          <input name="note" defaultValue={song.note} placeholder="Note (key, who sings…)" aria-label="Note" className={`${input} w-56`} />
          <button type="submit" disabled={pending} className={quiet}>Save</button>
          <button type="button" onClick={() => setEditing(false)} className="text-sm text-slate-500">Cancel</button>
        </form>
      </li>
    );
  }
  const arrow = "rounded border border-slate-300 px-2 text-sm text-slate-600 hover:border-slate-500 disabled:opacity-30";
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
      <span className="w-7 text-right text-sm tabular-nums text-slate-400">{index + 1}.</span>
      <span className="min-w-0 flex-1 text-sm">
        <span className="font-medium text-slate-900">{song.title}</span>
        {song.artist ? <span className="text-slate-600"> · {song.artist}</span> : null}
        {song.note ? <span className="block text-xs text-slate-500">{song.note}</span> : null}
      </span>
      <span className="flex items-center gap-1">
        <button type="button" disabled={pending || index === 0} onClick={() => change({ op: "moveSong", id: song.id, by: -1 })} aria-label={`Move ${song.title} up`} className={arrow}>↑</button>
        <button type="button" disabled={pending || last} onClick={() => change({ op: "moveSong", id: song.id, by: 1 })} aria-label={`Move ${song.title} down`} className={arrow}>↓</button>
      </span>
      <button type="button" onClick={() => setEditing(true)} className="text-sm text-slate-500 hover:text-slate-900">Edit</button>
      <button type="button" disabled={pending} onClick={() => change({ op: "removeSong", id: song.id })} className="text-sm text-slate-500 hover:text-red-700">Remove</button>
    </li>
  );
}

/** Type or paste songs, one per line; they go to the end of the list. */
function AddSongs({ pending, change }: { pending: boolean; change: (body: Record<string, unknown>, after?: (result: Result) => void) => void }) {
  const [text, setText] = useState("");
  const [done, setDone] = useState<string | null>(null);
  const found = parseTypedSongs(text);
  const add = () =>
    change({ op: "addSongs", songs: found }, () => {
      setDone(`Added up to ${found.length} ${found.length === 1 ? "song" : "songs"} (songs already on the list were skipped).`);
      setText("");
    });
  return (
    <section className="mt-6 max-w-4xl rounded-lg border border-slate-200 bg-white p-4">
      <h2 className="text-sm font-medium text-slate-900">Add songs</h2>
      <p className="mt-1 text-sm text-slate-600">
        Type or paste, one song per line. Add the artist after a dash if you like: <code>Mustang Sally - Wilson Pickett</code>.
      </p>
      <textarea
        value={text}
        onChange={(e) => { setText(e.target.value); setDone(null); }}
        onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && found.length && !pending) add(); }}
        rows={6}
        aria-label="Songs to add"
        className="mt-2 w-full rounded-md border border-slate-300 p-2 font-mono text-sm"
      />
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button type="button" disabled={pending || found.length === 0} onClick={add} className="rounded-md bg-slate-900 px-4 py-1.5 text-sm font-medium text-white disabled:opacity-50">
          {found.length ? `Add ${found.length} ${found.length === 1 ? "song" : "songs"}` : "Add songs"}
        </button>
        {done ? <span className="text-sm text-slate-600" role="status">{done}</span> : null}
      </div>
    </section>
  );
}
