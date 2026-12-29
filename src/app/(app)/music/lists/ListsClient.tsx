"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { SUGGESTED_LIST_NAMES } from "@/lib/music/songs";
import { createListAction, moveListAction, removeListsAction, renameListAction } from "../actions";
import { BulkBar, ErrorLine, input, primary, quiet, tick, useRun, useSelection } from "../ui";

type Row = { id: string; name: string; titles: string[] };
const arrow = "rounded border border-slate-300 px-2 text-sm text-slate-600 hover:border-slate-500 disabled:opacity-30";

export function ListsClient({ lists }: { lists: Row[] }) {
  const router = useRouter();
  const { pending, error, run } = useRun();
  const [name, setName] = useState("");
  const [renaming, setRenaming] = useState<string | null>(null);
  const pick = useSelection(lists.map((l) => l.id));
  const [deleting, setDeleting] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const create = (value: string) => run(() => createListAction(value), (r) => { setName(""); if (r.id) router.push(`/music/lists/${r.id}`); });
  const onSubmit = (event: FormEvent) => { event.preventDefault(); create(name); };
  const suggestions = SUGGESTED_LIST_NAMES.filter((s) => !lists.some((l) => l.name.toLowerCase() === s.toLowerCase()));

  return (
    <>
      {done ? <p className="mt-4 text-sm text-emerald-800" role="status">{done}</p> : null}
      <BulkBar count={pick.selected.length} total={lists.length} noun={["list", "lists"]} all={pick.all} clear={() => { pick.clear(); setDeleting(false); }}>
        {deleting ? (
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-red-800">Delete {pick.selected.length === 1 ? "this list" : `these ${pick.selected.length} lists`}? The songs stay in your songs.</span>
            <button type="button" disabled={pending} onClick={() => run(() => removeListsAction(pick.selected), (r) => { pick.clear(); setDeleting(false); setDone(`Deleted ${r.added ?? 0} ${r.added === 1 ? "list" : "lists"}.`); })} className="rounded-md bg-red-700 px-3 py-1.5 font-medium text-white disabled:opacity-60">Delete</button>
            <button type="button" onClick={() => setDeleting(false)} className="text-slate-600">Keep them</button>
          </span>
        ) : (
          <button type="button" onClick={() => setDeleting(true)} className="text-slate-600 hover:text-red-700">Delete…</button>
        )}
      </BulkBar>
      {lists.length ? (
        <ol className="mt-6 max-w-4xl divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
          {lists.map((list, i) => (
            <li key={list.id} className="flex items-center gap-3 px-4 py-3">
              <input type="checkbox" checked={pick.has(list.id)} onChange={() => pick.toggle(list.id)} aria-label={`Pick ${list.name}`} className={tick} />
              <span className="w-6 text-right text-sm tabular-nums text-slate-400">{i + 1}.</span>
              {renaming === list.id ? (
                <form className="flex min-w-0 flex-1 flex-wrap gap-2" onSubmit={(event) => {
                  event.preventDefault();
                  run(() => renameListAction(list.id, new FormData(event.currentTarget).get("name")), () => setRenaming(null));
                }}>
                  <input name="name" defaultValue={list.name} required maxLength={80} aria-label={`New name for ${list.name}`} className={`${input} w-64`} autoFocus />
                  <button type="submit" disabled={pending} className={quiet}>Save</button>
                  <button type="button" onClick={() => setRenaming(null)} className="text-sm text-slate-500">Cancel</button>
                </form>
              ) : (
              <Link href={`/music/lists/${list.id}`} className="min-w-0 flex-1">
                <span className="block font-semibold text-slate-900 hover:underline">{list.name}</span>
                <span className="block truncate text-sm text-slate-600">
                  {list.titles.length === 1 ? "1 song" : `${list.titles.length} songs`}
                  {list.titles.length ? ` · ${list.titles.slice(0, 4).join(", ")}${list.titles.length > 4 ? "…" : ""}` : ""}
                </span>
              </Link>
              )}
              {renaming === list.id ? null : <button type="button" disabled={pending} onClick={() => setRenaming(list.id)} className="text-sm text-slate-500 hover:text-slate-900">Rename</button>}
              {list.titles.length ? <Link href={`/music/stage?list=${list.id}`} className="rounded-full bg-emerald-700 px-3 py-1 text-sm font-semibold text-white">Go</Link> : null}
              <span className="flex gap-1">
                <button type="button" disabled={pending || i === 0} onClick={() => run(() => moveListAction(list.id, i - 1))} aria-label={`Move ${list.name} up`} className={arrow}>↑</button>
                <button type="button" disabled={pending || i === lists.length - 1} onClick={() => run(() => moveListAction(list.id, i + 1))} aria-label={`Move ${list.name} down`} className={arrow}>↓</button>
              </span>
            </li>
          ))}
        </ol>
      ) : null}
      <section className="mt-8 max-w-4xl">
        <h2 className="text-lg font-semibold text-slate-900">New list</h2>
        <form onSubmit={onSubmit} className="mt-2 flex flex-wrap gap-2">
          <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} placeholder="Name, e.g. Blues night" aria-label="New list name" className={`${input} w-64`} />
          <button type="submit" disabled={pending} className={primary}>Make the list</button>
        </form>
        {suggestions.length ? (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
            <span className="text-slate-500">Or start:</span>
            {suggestions.map((s) => (
              <button key={s} type="button" disabled={pending} onClick={() => create(s)} className="rounded-full border border-slate-300 px-3 py-1 text-slate-700 hover:border-slate-500 disabled:opacity-60">{s}</button>
            ))}
          </div>
        ) : null}
        <ErrorLine error={error} />
      </section>
    </>
  );
}
