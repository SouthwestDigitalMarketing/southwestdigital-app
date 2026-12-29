"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type DragEvent } from "react";
import { BACKING_CATALOG } from "@/lib/music/catalog";
import { guessColumns, parseCsv, parseTypedSongs, songKey, songsFromRows, type SheetColumn } from "@/lib/music/songs";
import type { SongView } from "@/lib/music/data";
import { venueLabel, VENUES } from "@/lib/music/tags";
import {
  addSongToListAction, addSongsToListAction, copySongToListAction, importCatalogAction, moveSongAction, removeListAction, removeSongFromListAction, renameListAction,
  removeSongsFromListAction, replaceSongInListAction, sendSongsToListAction,
} from "../../actions";
import { BulkBar, ErrorLine, fillTagsInBatches, input, primary, quiet, tick, TagLine, useRun, useSelection, VocalsButtons } from "../../ui";

type List = { id: string; name: string; songs: SongView[] };
type LibrarySong = { id: string; title: string; artist: string };
type OtherList = { id: string; name: string };
type Run = ReturnType<typeof useRun>["run"];

const arrow = "rounded border border-slate-300 px-2 text-sm text-slate-600 hover:border-slate-500 disabled:opacity-30";
const tab = (on: boolean) => `rounded-full px-3 py-1 text-sm ${on ? "bg-slate-900 text-white" : "border border-slate-300 text-slate-700 hover:border-slate-500"}`;

export function ListClient({ list, library, otherLists = [] }: { list: List; library: LibrarySong[]; otherLists?: OtherList[] }) {
  const router = useRouter();
  const { pending, error, run } = useRun();
  const [renaming, setRenaming] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const [sending, setSending] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const [replacing, setReplacing] = useState<string | null>(null);
  const [venue, setVenue] = useState("");
  const misfits = venue ? list.songs.filter((s) => !s.venues.includes(venue)) : [];
  const pick = useSelection(list.songs.map((s) => s.id));
  const [bulkTo, setBulkTo] = useState(otherLists[0]?.id ?? "");
  const [filling, setFilling] = useState(false);
  const songsWord = (n: number) => `${n} ${n === 1 ? "song" : "songs"}`;
  const bulkSend = (move: boolean) => {
    const to = otherLists.find((l) => l.id === bulkTo);
    if (!to) return;
    const n = pick.selected.length;
    run(() => sendSongsToListAction(list.id, pick.selected, to.id, move), (r) => {
      pick.clear();
      const skipped = n - (r.added ?? 0);
      setSent(`${move ? "Moved" : "Copied"} ${songsWord(r.added ?? 0)} to the end of ${to.name}.${skipped ? ` ${songsWord(skipped)} ${skipped === 1 ? "was" : "were"} already there${move ? " and only came off this list" : ""}.` : ""}`);
    });
  };

  const drop = (event: DragEvent, to: number) => {
    event.preventDefault();
    const id = dragging;
    setDragging(null);
    setOver(null);
    const from = list.songs.findIndex((s) => s.id === id);
    if (!id || from < 0 || from === to) return;
    run(() => moveSongAction(list.id, id, to));
  };

  return (
    <div className="p-4 sm:p-8">
      <Link href="/music/lists" className="text-sm text-slate-600 hover:underline">← All set lists</Link>
      {renaming ? (
        <form className="mt-2 flex flex-wrap gap-2" onSubmit={(event) => {
          event.preventDefault();
          run(() => renameListAction(list.id, new FormData(event.currentTarget).get("name")), () => setRenaming(false));
        }}>
          <input name="name" defaultValue={list.name} required maxLength={80} aria-label="List name" className={`${input} w-64 text-base`} autoFocus />
          <button type="submit" disabled={pending} className={quiet}>Save</button>
          <button type="button" onClick={() => setRenaming(false)} className="text-sm text-slate-500">Cancel</button>
        </form>
      ) : (
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold text-slate-900">{list.name}</h1>
          <button type="button" onClick={() => setRenaming(true)} className={quiet}>Rename list</button>
          {list.songs.length ? (
            <Link href={`/music/stage?list=${list.id}`} className="ml-auto rounded-full bg-emerald-700 px-6 py-2 text-base font-semibold text-white hover:bg-emerald-800">Go ▶</Link>
          ) : null}
        </div>
      )}
      <p className="mt-1 text-sm text-slate-600">
        {list.songs.length === 1 ? "1 song" : `${list.songs.length} songs`}, in play order. Drag a song, or use the arrows, to change the order.
      </p>
      {list.songs.length ? (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          <label htmlFor="venue-check" className="text-slate-700">Check for a venue:</label>
          <select id="venue-check" value={venue} onChange={(e) => setVenue(e.target.value)} className={input}>
            <option value="">—</option>
            {VENUES.map((v) => <option key={v.value} value={v.value}>{v.label} ({v.hint})</option>)}
          </select>
          {venue ? (
            <span className={misfits.length ? "text-red-700" : "text-emerald-800"}>
              {misfits.length ? `${misfits.length} ${misfits.length === 1 ? "song is" : "songs are"} not tagged for ${venueLabel(venue)}.` : `Every song fits ${venueLabel(venue)}.`}
            </span>
          ) : null}
        </div>
      ) : null}
      <ErrorLine error={error} />
      {sent ? <p className="mt-2 text-sm text-emerald-800" role="status">{sent}</p> : null}
      <BulkBar count={pick.selected.length} total={list.songs.length} noun={["song", "songs"]} all={pick.all} clear={pick.clear}>
        <button type="button" disabled={pending} onClick={() => run(() => removeSongsFromListAction(list.id, pick.selected), (r) => { pick.clear(); setSent(`Took ${songsWord(r.added ?? 0)} off this list. They are still in your songs.`); })} className={quiet}>Remove from list</button>
        {otherLists.length ? (
          <span className="flex flex-wrap items-center gap-1">
            <select value={bulkTo} onChange={(e) => setBulkTo(e.target.value)} aria-label="Send to list" className={input}>
              {otherLists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
            <button type="button" disabled={pending} onClick={() => bulkSend(false)} className={quiet}>Copy there</button>
            <button type="button" disabled={pending} onClick={() => bulkSend(true)} className={quiet}>Move there</button>
          </span>
        ) : null}
        <VocalsButtons ids={pick.selected} pending={pending} run={run} done={(t) => { pick.clear(); setSent(t); }} />
        <button type="button" disabled={pending || filling} onClick={async () => { setFilling(true); await fillTagsInBatches(pick.selected, setSent); setFilling(false); pick.clear(); router.refresh(); }} className={quiet}>Fill tags</button>
      </BulkBar>

      {list.songs.length ? (
        <ol className="mt-4 max-w-4xl divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white" onDragLeave={() => setOver(null)}>
          {list.songs.map((song, index) => (
            <li
              key={song.id}
              draggable={!pending}
              onDragStart={(e) => { setDragging(song.id); e.dataTransfer.effectAllowed = "move"; }}
              onDragEnd={() => { setDragging(null); setOver(null); }}
              onDragOver={(e) => { e.preventDefault(); setOver(index); }}
              onDrop={(e) => drop(e, index)}
              className={`flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 ${dragging === song.id ? "opacity-40" : ""} ${over === index && dragging !== song.id ? "bg-amber-50" : ""}`}
            >
              <input type="checkbox" checked={pick.has(song.id)} onChange={() => pick.toggle(song.id)} aria-label={`Pick ${song.title}`} className={tick} />
              <span className="cursor-grab select-none text-slate-400" aria-hidden>⠿</span>
              <span className="w-7 text-right text-sm tabular-nums text-slate-500">{index + 1}.</span>
              <Link href={`/music/songs/${song.id}?list=${list.id}`} className="min-w-0 flex-1 text-sm">
                <span className="font-medium text-slate-900 hover:underline">{song.title}</span>
                {song.artist ? <span className="text-slate-600"> · {song.artist}</span> : null}
                <span className="ml-2 text-xs text-slate-500">
                  {[song.key, song.tempo ? `${song.tempo} BPM` : "", song.chart ? "chart" : "", song.backingUrl ? "backing track" : ""].filter(Boolean).join(" · ")}
                </span>
                <span className="mt-1 block"><TagLine song={song} compact /></span>
                {venue && !song.venues.includes(venue) ? (
                  <span className="mt-1 block text-xs font-medium text-red-700">{song.venues.length ? `Not for ${venueLabel(venue)}` : "No venue tags yet"}</span>
                ) : null}
              </Link>
              <span className="flex items-center gap-1">
                <button type="button" disabled={pending || index === 0} onClick={() => run(() => moveSongAction(list.id, song.id, index - 1))} aria-label={`Move ${song.title} up`} className={arrow}>↑</button>
                <button type="button" disabled={pending || index === list.songs.length - 1} onClick={() => run(() => moveSongAction(list.id, song.id, index + 1))} aria-label={`Move ${song.title} down`} className={arrow}>↓</button>
              </span>
              <button type="button" disabled={pending} onClick={() => { setReplacing(replacing === song.id ? null : song.id); setSending(null); setSent(null); }} aria-expanded={replacing === song.id} className="text-sm text-slate-500 hover:text-slate-900">Replace</button>
              {otherLists.length ? (
                <button type="button" disabled={pending} onClick={() => { setSending(sending === song.id ? null : song.id); setReplacing(null); setSent(null); }} aria-expanded={sending === song.id} className="text-sm text-slate-500 hover:text-slate-900">Move or copy</button>
              ) : null}
              <button type="button" disabled={pending} onClick={() => run(() => removeSongFromListAction(list.id, song.id))} className="text-sm text-slate-500 hover:text-red-700">Remove</button>
              {replacing === song.id ? (
                <ReplaceSong
                  song={song}
                  library={library}
                  pending={pending}
                  cancel={() => setReplacing(null)}
                  replace={(pick, label) => run(() => replaceSongInListAction(list.id, song.id, pick), (r) => {
                    setReplacing(null);
                    setSent(`Replaced “${song.title}” with ${label} at number ${index + 1}${r.moved ? " (it was already on the list, so it moved here)" : ""}.`);
                  })}
                />
              ) : null}
              {sending === song.id ? (
                <SendToList
                  song={song}
                  otherLists={otherLists}
                  pending={pending}
                  cancel={() => setSending(null)}
                  send={(to, move) => run(() => copySongToListAction(list.id, song.id, to.id, move), (r) => {
                    setSending(null);
                    setSent(r.added
                      ? `${move ? "Moved" : "Copied"} “${song.title}” to the end of ${to.name}.`
                      : `“${song.title}” was already on ${to.name}${move ? ", so it was only taken off this list" : ""}.`);
                  })}
                />
              ) : null}
            </li>
          ))}
        </ol>
      ) : null}

      <AddSongs list={list} library={library} pending={pending} run={run} />

      <div className="mt-10 max-w-4xl border-t border-slate-200 pt-4">
        {removing ? (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-slate-700">Delete the list “{list.name}”? The songs stay in your song library.</span>
            <button type="button" disabled={pending} onClick={() => run(() => removeListAction(list.id), () => router.push("/music/lists"))} className="rounded-md bg-red-700 px-3 py-1.5 font-medium text-white disabled:opacity-60">Delete the list</button>
            <button type="button" onClick={() => setRemoving(false)} className="text-slate-500">Keep it</button>
          </div>
        ) : (
          <button type="button" onClick={() => setRemoving(true)} className="text-sm text-slate-500 hover:text-red-700">Delete this list</button>
        )}
      </div>
    </div>
  );
}

/** Pick another set list, then copy the song there or move it (Tom, 2026-12-27). */
function SendToList({ song, otherLists, pending, send, cancel }: {
  song: SongView; otherLists: OtherList[]; pending: boolean; send: (to: OtherList, move: boolean) => void; cancel: () => void;
}) {
  const [toId, setToId] = useState(otherLists[0]?.id ?? "");
  const to = otherLists.find((l) => l.id === toId);
  return (
    <div className="flex w-full flex-wrap items-center gap-2 pb-1 pl-10 text-sm">
      <label className="text-slate-700" htmlFor={`send-${song.id}`}>Send “{song.title}” to</label>
      <select id={`send-${song.id}`} value={toId} onChange={(e) => setToId(e.target.value)} className={input} autoFocus>
        {otherLists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
      </select>
      <button type="button" disabled={pending || !to} onClick={() => to && send(to, false)} className={quiet}>Copy</button>
      <button type="button" disabled={pending || !to} onClick={() => to && send(to, true)} className={quiet}>Move</button>
      <button type="button" onClick={cancel} className="text-slate-500">Cancel</button>
    </div>
  );
}

const songLabel = (s: { title: string; artist: string }) => (s.artist ? `${s.title} - ${s.artist}` : s.title);

/** Swap a song for another in the same spot: pick one from the library or type a new one (Tom, 2026-12-28). */
function ReplaceSong({ song, library, pending, replace, cancel }: {
  song: SongView; library: LibrarySong[]; pending: boolean;
  replace: (pick: { songId: string } | { title: string; artist: string }, label: string) => void; cancel: () => void;
}) {
  const [text, setText] = useState("");
  const choices = library.filter((s) => s.id !== song.id);
  const known = choices.find((s) => songLabel(s).toLowerCase() === text.trim().toLowerCase());
  const typed = known ? null : parseTypedSongs(text)[0] ?? null;
  const go = () => {
    if (known) replace({ songId: known.id }, `“${known.title}”`);
    else if (typed) replace(typed, `“${typed.title}”`);
  };
  return (
    <form className="flex w-full flex-wrap items-center gap-2 pb-1 pl-10 text-sm" onSubmit={(e) => { e.preventDefault(); go(); }}>
      <label className="text-slate-700" htmlFor={`replace-${song.id}`}>Replace “{song.title}” with</label>
      <input
        id={`replace-${song.id}`}
        list={`replace-songs-${song.id}`}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Pick a song or type one: Title - Artist"
        className={`${input} w-80`}
        autoFocus
      />
      <datalist id={`replace-songs-${song.id}`}>
        {choices.map((s) => <option key={s.id} value={songLabel(s)} />)}
      </datalist>
      <button type="submit" disabled={pending || (!known && !typed)} className={quiet}>Replace</button>
      <button type="button" onClick={cancel} className="text-slate-500">Cancel</button>
      {typed ? <span className="w-full text-xs text-slate-500">Not in your songs yet: it will be added to your library.</span> : null}
    </form>
  );
}

function AddSongs({ list, library, pending, run }: { list: List; library: LibrarySong[]; pending: boolean; run: Run }) {
  const [mode, setMode] = useState<"type" | "sheet" | "library">("type");
  const [done, setDone] = useState<string | null>(null);
  const report = (r: { added?: number }) => setDone(`Added ${r.added ?? 0} ${r.added === 1 ? "song" : "songs"} to the end of the list (songs already on it were skipped).`);
  const onList = new Set(list.songs.map((s) => s.id));
  const catalogLeft = BACKING_CATALOG.filter((c) => !list.songs.some((s) => songKey(s) === songKey(c))).length;

  return (
    <section className="mt-6 max-w-4xl rounded-lg border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-2 text-sm font-semibold text-slate-900">Add songs</h2>
        <button type="button" className={tab(mode === "type")} onClick={() => { setMode("type"); setDone(null); }}>Type or paste</button>
        <button type="button" className={tab(mode === "sheet")} onClick={() => { setMode("sheet"); setDone(null); }}>Spreadsheet</button>
        <button type="button" className={tab(mode === "library")} onClick={() => { setMode("library"); setDone(null); }}>From your songs</button>
      </div>
      {mode === "type" ? <TypeSongs pending={pending} add={(songs) => run(() => addSongsToListAction(list.id, songs), report)} /> : null}
      {mode === "sheet" ? <SheetSongs pending={pending} add={(songs) => run(() => addSongsToListAction(list.id, songs), report)} /> : null}
      {mode === "library" ? (
        <div className="mt-3">
          {catalogLeft ? (
            <p className="mb-3 text-sm text-slate-700">
              <button type="button" disabled={pending} onClick={() => run(() => importCatalogAction(list.id), report)} className={quiet}>
                Add our {catalogLeft} backing-track songs
              </button>{" "}
              Refugee and the ZZ Top songs, with charts and the YouTube backing tracks.
            </p>
          ) : null}
          <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto text-sm">
            {library.filter((s) => !onList.has(s.id)).map((s) => (
              <li key={s.id} className="flex items-center gap-2 py-1.5">
                <span className="min-w-0 flex-1">{s.title}{s.artist ? <span className="text-slate-500"> · {s.artist}</span> : null}</span>
                <button type="button" disabled={pending} onClick={() => run(() => addSongToListAction(list.id, s.id), report)} className="text-slate-600 hover:text-slate-900">Add</button>
              </li>
            ))}
          </ul>
          {library.every((s) => onList.has(s.id)) ? <p className="text-sm text-slate-500">Every song in your library is already on this list.</p> : null}
        </div>
      ) : null}
      {done ? <p className="mt-2 text-sm text-slate-600" role="status">{done}</p> : null}
    </section>
  );
}

function TypeSongs({ pending, add }: { pending: boolean; add: (songs: Array<{ title: string; artist: string }>) => void }) {
  const [text, setText] = useState("");
  const found = parseTypedSongs(text);
  const go = () => { add(found); setText(""); };
  return (
    <>
      <p className="mt-3 text-sm text-slate-600">One song per line. Add the artist after a dash if you like: <code>Mustang Sally - Wilson Pickett</code>.</p>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && found.length && !pending) go(); }}
        rows={6}
        aria-label="Songs to add"
        className="mt-2 w-full rounded-md border border-slate-300 p-2 font-mono text-sm"
      />
      <button type="button" disabled={pending || !found.length} onClick={go} className={`${primary} mt-2`}>
        {found.length ? `Add ${found.length} ${found.length === 1 ? "song" : "songs"}` : "Add songs"}
      </button>
    </>
  );
}

const COLUMN_LABELS: Record<SheetColumn, string> = { title: "Song", artist: "Artist", key: "Key", tempo: "BPM", notes: "Notes", backingUrl: "Backing link", skip: "Skip" };

/** CSV or Excel: read in the browser, columns guessed from the header and changeable, then added in sheet order. */
function SheetSongs({ pending, add }: { pending: boolean; add: (songs: ReturnType<typeof songsFromRows>) => void }) {
  const [rows, setRows] = useState<string[][] | null>(null);
  const [columns, setColumns] = useState<SheetColumn[]>([]);
  const [hasHeader, setHasHeader] = useState(true);
  const [problem, setProblem] = useState<string | null>(null);

  const read = async (file: File | undefined) => {
    setProblem(null);
    setRows(null);
    if (!file) return;
    try {
      let data: string[][];
      if (/\.xlsx$/i.test(file.name)) {
        const { readSheet } = await import("read-excel-file/browser");
        data = (await readSheet(file)).map((row) => row.map((cell) => (cell === null || cell === undefined ? "" : cell instanceof Date ? cell.toISOString().slice(0, 10) : String(cell))));
      } else if (/\.(csv|tsv|txt)$/i.test(file.name)) {
        data = parseCsv(await file.text());
      } else {
        setProblem("Use an Excel (.xlsx) or CSV file. From Google Sheets: File > Download > .xlsx or .csv.");
        return;
      }
      data = data.filter((r) => r.some((c) => c.trim()));
      if (!data.length) { setProblem("That sheet is empty."); return; }
      const guess = guessColumns(data[0]);
      setRows(data);
      setColumns(guess.columns);
      setHasHeader(guess.hasHeader);
    } catch {
      setProblem("That file could not be read. Save it again as .xlsx or .csv and try once more.");
    }
  };

  const width = rows ? Math.max(...rows.slice(0, 50).map((r) => r.length)) : 0;
  const songs = rows ? songsFromRows(rows, columns, hasHeader) : [];
  return (
    <div className="mt-3 text-sm">
      <p className="text-slate-600">Excel or CSV, one song per row, in play order. A header row with Song and Artist helps; Key, BPM and a backing-track link are picked up too.</p>
      <input type="file" accept=".xlsx,.csv,.tsv,.txt" onChange={(e) => read(e.target.files?.[0])} aria-label="Spreadsheet file" className="mt-2 block text-sm" />
      {problem ? <p className="mt-2 text-red-700">{problem}</p> : null}
      {rows ? (
        <>
          <div className="mt-3 overflow-x-auto">
            <table className="text-left">
              <thead>
                <tr>
                  {Array.from({ length: width }, (_, i) => (
                    <th key={i} className="pb-1 pr-2 font-normal">
                      <select value={columns[i] ?? "skip"} onChange={(e) => setColumns((c) => { const n = [...c]; n[i] = e.target.value as SheetColumn; return n; })} aria-label={`Column ${i + 1}`} className={input}>
                        {Object.entries(COLUMN_LABELS).map(([v, label]) => <option key={v} value={v}>{label}</option>)}
                      </select>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="text-slate-700">
                {rows.slice(0, 8).map((row, r) => (
                  <tr key={r} className={r === 0 && hasHeader ? "text-slate-400" : ""}>
                    {Array.from({ length: width }, (_, i) => <td key={i} className="max-w-48 truncate py-0.5 pr-2">{row[i]}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length > 8 ? <p className="mt-1 text-slate-500">…and {rows.length - 8} more rows.</p> : null}
          </div>
          <label className="mt-2 flex items-center gap-2 text-slate-700">
            <input type="checkbox" checked={hasHeader} onChange={(e) => setHasHeader(e.target.checked)} /> First row is a header
          </label>
          <button type="button" disabled={pending || !songs.length || !columns.includes("title")} onClick={() => { add(songs); setRows(null); }} className={`${primary} mt-2`}>
            Add {songs.length} {songs.length === 1 ? "song" : "songs"}
          </button>
        </>
      ) : null}
    </div>
  );
}
