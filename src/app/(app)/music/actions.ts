"use server";

import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireStaffBrandOrThrow } from "@/lib/brands/staff";
import { BACKING_CATALOG } from "@/lib/music/catalog";
import { draftChart } from "@/lib/music/draft";
import { recognize } from "@/lib/music/recognize";
import { researchSong } from "@/lib/music/songInfo";
import { listNameSchema, songFieldsSchema, songKey, suggestList, type Heard, type NewSong } from "@/lib/music/songs";
import { tagSongs } from "@/lib/music/tagger";
import { TAG_BATCH, tagFieldsSchema, vocalsSchema } from "@/lib/music/tags";
import { withBrandDataTransaction } from "@/lib/tenancy/context";

type Tx = Prisma.TransactionClient;
type Result = { error?: string; id?: string; added?: number; moved?: boolean };

const MAX_LISTS = 50;
const MAX_LIST_SONGS = 300;
const MAX_SONGS = 3000;

function reason(error: unknown): string {
  if (error instanceof z.ZodError) return error.issues[0]?.message ?? "Check the details.";
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return "Another list has that name.";
  if (error instanceof Error && !(error instanceof Prisma.PrismaClientKnownRequestError)) return error.message;
  return "That did not save. Try again.";
}

/** Authorize, set the RLS context, run one change, refresh every Music page. */
async function act(fn: (tx: Tx, brandId: string) => Promise<Omit<Result, "error"> | void>): Promise<Result> {
  const { dataContext } = await requireStaffBrandOrThrow();
  let result: Result = {};
  try {
    result = (await withBrandDataTransaction(dataContext, (tx) => fn(tx, dataContext.brandId))) ?? {};
  } catch (error) { return { error: reason(error) }; }
  revalidatePath("/music", "layout");
  return result;
}

/** Locks one list for a change to its order, so two taps cannot interleave positions. */
async function lockList(tx: Tx, brandId: string, listId: string) {
  const rows = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT "id" FROM "MusicList" WHERE "id" = ${listId} AND "brandId" = ${brandId} FOR UPDATE`;
  if (!rows.length) throw new Error("That list is gone. Reload the page.");
}

async function renumber(tx: Tx, listId: string, songIds: string[]) {
  await Promise.all(songIds.map((songId, position) => tx.musicListSong.update({ where: { listId_songId: { listId, songId } }, data: { position } })));
}

/** Finds each song in the library (same title and artist) or creates it; returns ids in input order. */
async function upsertSongs(tx: Tx, brandId: string, songs: NewSong[]): Promise<string[]> {
  const existing = await tx.musicSong.findMany({ where: { brandId }, select: { id: true, title: true, artist: true } });
  const byKey = new Map(existing.map((s) => [songKey(s), s.id]));
  const ids: string[] = [];
  for (const raw of songs) {
    const song = songFieldsSchema.partial().extend({ title: songFieldsSchema.shape.title }).parse(raw);
    const key = songKey({ title: song.title, artist: song.artist ?? "" });
    let id = byKey.get(key);
    if (!id) {
      if (byKey.size >= MAX_SONGS) throw new Error(`The library holds up to ${MAX_SONGS} songs.`);
      id = (await tx.musicSong.create({ data: { ...song, brandId }, select: { id: true } })).id;
      byKey.set(key, id);
    }
    ids.push(id);
  }
  return ids;
}

/** Song or list ids picked on a page for a bulk action. */
const pickedIds = z.array(z.string().min(1)).min(1, "Pick at least one.").max(MAX_SONGS);

/** Takes songs off a list (the list must be locked) and closes the gaps. Returns how many came off. */
async function dropFromList(tx: Tx, listId: string, songIds: string[]): Promise<number> {
  const { count } = await tx.musicListSong.deleteMany({ where: { listId, songId: { in: songIds } } });
  const rows = await tx.musicListSong.findMany({ where: { listId }, orderBy: { position: "asc" }, select: { songId: true } });
  await renumber(tx, listId, rows.map((r) => r.songId));
  return count;
}

async function appendToList(tx: Tx, brandId: string, listId: string, songIds: string[]): Promise<number> {
  await lockList(tx, brandId, listId);
  const current = await tx.musicListSong.findMany({ where: { listId }, select: { songId: true } });
  const have = new Set(current.map((r) => r.songId));
  const fresh = [...new Set(songIds)].filter((id) => !have.has(id));
  if (current.length + fresh.length > MAX_LIST_SONGS) throw new Error(`A list holds up to ${MAX_LIST_SONGS} songs.`);
  if (fresh.length) {
    await tx.musicListSong.createMany({ data: fresh.map((songId, i) => ({ brandId, listId, songId, position: current.length + i })) });
  }
  return fresh.length;
}

// Lists

export async function createListAction(name: unknown): Promise<Result> {
  return act(async (tx, brandId) => {
    const clean = listNameSchema.parse(name);
    const lists = await tx.musicList.findMany({ where: { brandId }, select: { id: true, name: true } });
    const same = lists.find((l) => l.name.toLowerCase() === clean.toLowerCase());
    if (same) return { id: same.id };
    if (lists.length >= MAX_LISTS) throw new Error(`Keep up to ${MAX_LISTS} lists.`);
    const list = await tx.musicList.create({ data: { brandId, name: clean, position: lists.length }, select: { id: true } });
    return { id: list.id };
  });
}

export async function renameListAction(listId: string, name: unknown): Promise<Result> {
  return act(async (tx, brandId) => {
    const clean = listNameSchema.parse(name);
    const others = await tx.musicList.findMany({ where: { brandId, NOT: { id: listId } }, select: { name: true } });
    if (others.some((l) => l.name.toLowerCase() === clean.toLowerCase())) throw new Error("Another list has that name.");
    const { count } = await tx.musicList.updateMany({ where: { id: listId, brandId }, data: { name: clean } });
    if (!count) throw new Error("That list is gone. Reload the page.");
  });
}

export async function removeListAction(listId: string): Promise<Result> {
  return removeListsAction([listId]);
}

/** Deletes several lists; their songs stay in the library. `added` is how many lists went. */
export async function removeListsAction(listIds: string[]): Promise<Result> {
  return act(async (tx, brandId) => {
    const ids = pickedIds.parse(listIds);
    const { count } = await tx.musicList.deleteMany({ where: { id: { in: ids }, brandId } });
    const rest = await tx.musicList.findMany({ where: { brandId }, orderBy: [{ position: "asc" }, { createdAt: "asc" }], select: { id: true } });
    await Promise.all(rest.map((l, position) => tx.musicList.update({ where: { id: l.id }, data: { position } })));
    return { added: count };
  });
}

/** Moves a list to `to` (0-based) in the lists page order. */
export async function moveListAction(listId: string, to: number): Promise<Result> {
  return act(async (tx, brandId) => {
    const lists = await tx.musicList.findMany({ where: { brandId }, orderBy: [{ position: "asc" }, { createdAt: "asc" }], select: { id: true } });
    const ids = lists.map((l) => l.id).filter((id) => id !== listId);
    if (ids.length === lists.length) throw new Error("That list is gone. Reload the page.");
    ids.splice(Math.max(0, Math.min(ids.length, Math.trunc(to))), 0, listId);
    await Promise.all(ids.map((id, position) => tx.musicList.update({ where: { id }, data: { position } })));
  });
}

// Songs in a list

/** Typed, pasted or uploaded songs: matched to the library or created, then added to the end of the list. */
export async function addSongsToListAction(listId: string, songs: unknown): Promise<Result> {
  return act(async (tx, brandId) => {
    const parsed = z.array(z.object({ title: z.string(), artist: z.string().default("") }).passthrough()).min(1).max(MAX_LIST_SONGS).parse(songs) as NewSong[];
    const ids = await upsertSongs(tx, brandId, parsed);
    return { added: await appendToList(tx, brandId, listId, ids) };
  });
}

export async function addSongToListAction(listId: string, songId: string): Promise<Result> {
  return addLibrarySongsToListAction(listId, [songId]);
}

/** Library songs picked on the Songs page, added to the end of a list in the order picked. */
export async function addLibrarySongsToListAction(listId: string, songIds: string[]): Promise<Result> {
  return act(async (tx, brandId) => {
    const ids = pickedIds.parse(songIds);
    const found = await tx.musicSong.findMany({ where: { id: { in: ids }, brandId }, select: { id: true } });
    const have = new Set(found.map((s) => s.id));
    if (!have.size) throw new Error(ids.length === 1 ? "That song is gone. Reload the page." : "Those songs are gone. Reload the page.");
    return { added: await appendToList(tx, brandId, listId, ids.filter((id) => have.has(id))) };
  });
}

/** Moves one song to `to` (0-based) in the list's play order. */
export async function moveSongAction(listId: string, songId: string, to: number): Promise<Result> {
  return act(async (tx, brandId) => {
    await lockList(tx, brandId, listId);
    const rows = await tx.musicListSong.findMany({ where: { listId }, orderBy: { position: "asc" }, select: { songId: true } });
    const ids = rows.map((r) => r.songId).filter((id) => id !== songId);
    if (ids.length === rows.length) throw new Error("That song is no longer on the list.");
    ids.splice(Math.max(0, Math.min(ids.length, Math.trunc(to))), 0, songId);
    await renumber(tx, listId, ids);
  });
}

export async function removeSongFromListAction(listId: string, songId: string): Promise<Result> {
  return removeSongsFromListAction(listId, [songId]);
}

/** Takes the picked songs off one list; they stay in the library. `added` is how many came off. */
export async function removeSongsFromListAction(listId: string, songIds: string[]): Promise<Result> {
  return act(async (tx, brandId) => {
    const ids = pickedIds.parse(songIds);
    await lockList(tx, brandId, listId);
    return { added: await dropFromList(tx, listId, ids) };
  });
}

/**
 * Swaps one song on a list for another in the same spot (Tom, 2026-12-28): a library song by id, or a
 * typed title and artist matched to the library or created. A replacement already on the list moves
 * into the spot instead of doubling. The old song stays in the library.
 */
export async function replaceSongInListAction(listId: string, songId: string, replacement: unknown): Promise<Result> {
  return act(async (tx, brandId) => {
    const pick = z.union([z.object({ songId: z.string().min(1) }), z.object({ title: z.string(), artist: z.string().default("") })]).parse(replacement);
    await lockList(tx, brandId, listId);
    const rows = await tx.musicListSong.findMany({ where: { listId }, orderBy: { position: "asc" }, select: { songId: true } });
    const at = rows.findIndex((r) => r.songId === songId);
    if (at < 0) throw new Error("That song is no longer on the list.");
    let newId: string;
    if ("songId" in pick) {
      const song = await tx.musicSong.findFirst({ where: { id: pick.songId, brandId }, select: { id: true } });
      if (!song) throw new Error("That song is gone. Reload the page.");
      newId = song.id;
    } else {
      [newId] = await upsertSongs(tx, brandId, [pick]);
    }
    if (newId === songId) throw new Error("Pick a different song.");
    const moved = rows.some((r) => r.songId === newId);
    const ids = rows.map((r) => r.songId);
    ids[at] = newId;
    await tx.musicListSong.deleteMany({ where: { listId, songId } });
    if (!moved) await tx.musicListSong.createMany({ data: [{ brandId, listId, songId: newId, position: at }] });
    await renumber(tx, listId, ids.filter((id, i) => id !== newId || i === at));
    return { id: newId, moved };
  });
}

/**
 * Copies one song to the end of another set list, or moves it there (Tom, 2026-12-27). A song
 * already on the other list stays where it is there; a move still takes it off this one.
 */
export async function copySongToListAction(fromListId: string, songId: string, toListId: string, move = false): Promise<Result> {
  return sendSongsToListAction(fromListId, [songId], toListId, move);
}

/**
 * The bulk form (Tom, 2026-12-29): the picked songs go to the end of the other list in this list's
 * order. Songs already there are not doubled; a move still takes every picked song off this list.
 */
export async function sendSongsToListAction(fromListId: string, songIds: string[], toListId: string, move = false): Promise<Result> {
  return act(async (tx, brandId) => {
    const picked = pickedIds.parse(songIds);
    if (fromListId === toListId) throw new Error("Pick a different list.");
    // Lock both lists in one fixed order, so a copy each way at once cannot deadlock.
    for (const id of [fromListId, toListId].sort()) await lockList(tx, brandId, id);
    const rows = await tx.musicListSong.findMany({ where: { listId: fromListId }, orderBy: { position: "asc" }, select: { songId: true } });
    const ids = rows.map((r) => r.songId).filter((id) => picked.includes(id));
    if (!ids.length) throw new Error(picked.length === 1 ? "That song is no longer on the list." : "Those songs are no longer on the list.");
    const added = await appendToList(tx, brandId, toListId, ids);
    if (move) await dropFromList(tx, fromListId, ids);
    return { added };
  });
}

// The song library

export async function createSongAction(fields: unknown, listId?: string): Promise<Result> {
  return act(async (tx, brandId) => {
    const song = songFieldsSchema.parse(fields);
    const [id] = await upsertSongs(tx, brandId, [song]);
    if (listId) await appendToList(tx, brandId, listId, [id]);
    return { id };
  });
}

export async function saveSongAction(songId: string, fields: unknown): Promise<Result> {
  return act(async (tx, brandId) => {
    const data = songFieldsSchema.parse(fields);
    const song = await tx.musicSong.findFirst({ where: { id: songId, brandId }, select: { chart: true } });
    if (!song) throw new Error("That song is gone. Reload the page.");
    // Editing the chart by hand counts as checking the draft.
    await tx.musicSong.update({ where: { id: songId }, data: { ...data, ...(data.chart !== song.chart ? { chartDraft: false } : {}) } });
  });
}

async function songFor(tx: Tx, brandId: string, songId: string) {
  const song = await tx.musicSong.findFirst({ where: { id: songId, brandId } });
  if (!song) throw new Error("That song is gone. Reload the page.");
  return song;
}

/** Draft chart: Claude fills key, tempo, feel and the chart for the version on the page, marked unchecked. */
export async function draftChartAction(songId: string): Promise<Result & { note?: string }> {
  const { dataContext } = await requireStaffBrandOrThrow();
  try {
    const song = await withBrandDataTransaction(dataContext, (tx) => songFor(tx, dataContext.brandId, songId));
    if (song.chart && !song.chartDraft) throw new Error("This song already has a checked chart. Clear the chart first to draft a new one.");
    const draft = await draftChart(song.title, song.artist);
    await withBrandDataTransaction(dataContext, (tx) => tx.musicSong.update({
      where: { id: song.id },
      data: { key: draft.key, numbersKey: draft.numbersKey, tempo: draft.tempo, feel: draft.feel, chart: draft.chart, chartDraft: true },
    }));
    revalidatePath("/music", "layout");
    return { note: draft.note };
  } catch (error) { return { error: reason(error) }; }
}

export async function checkChartAction(songId: string): Promise<Result> {
  return act(async (tx, brandId) => {
    await tx.musicSong.updateMany({ where: { id: songId, brandId }, data: { chartDraft: false } });
  });
}

// Tags

/** Tom's own tags: saving them counts as checking them. */
export async function saveTagsAction(songId: string, fields: unknown): Promise<Result> {
  return act(async (tx, brandId) => {
    const data = tagFieldsSchema.parse(fields);
    const { count } = await tx.musicSong.updateMany({ where: { id: songId, brandId }, data: { ...data, tagsDraft: false } });
    if (!count) throw new Error("That song is gone. Reload the page.");
  });
}

/** Bulk: mark the picked songs "I sing" or "Guitar only" (or clear it). `added` is how many changed. */
export async function setVocalsAction(songIds: string[], vocals: unknown): Promise<Result> {
  return act(async (tx, brandId) => {
    const ids = pickedIds.parse(songIds);
    const { count } = await tx.musicSong.updateMany({ where: { id: { in: ids }, brandId }, data: { vocals: vocalsSchema.parse(vocals) } });
    return { added: count };
  });
}

export async function checkTagsAction(songId: string): Promise<Result> {
  return act(async (tx, brandId) => {
    await tx.musicSong.updateMany({ where: { id: songId, brandId }, data: { tagsDraft: false } });
  });
}

/**
 * Fill tags: Claude tags up to TAG_BATCH songs in one call, marked unchecked. Songs whose tags Tom
 * already checked or wrote are left alone. `added` is how many songs got tags.
 */
export async function fillTagsAction(songIds: string[]): Promise<Result> {
  const { dataContext } = await requireStaffBrandOrThrow();
  try {
    const ids = z.array(z.string().min(1)).min(1).max(TAG_BATCH).parse(songIds);
    const songs = await withBrandDataTransaction(dataContext, (tx) => tx.musicSong.findMany({
      where: { id: { in: ids }, brandId: dataContext.brandId },
      select: { id: true, title: true, artist: true, year: true, genre: true, energy: true, tagsDraft: true },
    }));
    const open = songs.filter((s) => s.tagsDraft || !(s.year || s.genre || s.energy));
    if (!open.length) return { added: 0 };
    const tags = await tagSongs(open);
    await withBrandDataTransaction(dataContext, async (tx) => {
      for (const { id, ...data } of tags) {
        // Tom may have saved his own tags while Claude was working: keep his.
        await tx.musicSong.updateMany({ where: { id, brandId: dataContext.brandId, OR: [{ tagsDraft: true }, { year: null, genre: "", energy: "" }] }, data: { ...data, tagsDraft: true } });
      }
    });
    revalidatePath("/music", "layout");
    return { added: tags.length };
  } catch (error) { return { error: reason(error) }; }
}

/** Song info: writers, first recording, history and versions, researched on the web. */
export async function songInfoAction(songId: string): Promise<Result> {
  const { dataContext } = await requireStaffBrandOrThrow();
  try {
    const song = await withBrandDataTransaction(dataContext, (tx) => songFor(tx, dataContext.brandId, songId));
    const info = await researchSong(song.title, song.artist);
    await withBrandDataTransaction(dataContext, (tx) => tx.musicSong.update({
      where: { id: song.id },
      data: {
        writers: info.writers, firstRecorded: info.firstRecorded, history: info.history,
        versions: info.versions as Prisma.InputJsonValue, infoSources: info.sources as Prisma.InputJsonValue, infoAt: new Date(),
      },
    }));
    revalidatePath("/music", "layout");
    return {};
  } catch (error) { return { error: reason(error) }; }
}

/** "Use this version": the artist on the page becomes that version; the chart and backing follow it. */
export async function pickVersionAction(songId: string, artist: unknown): Promise<Result> {
  return act(async (tx, brandId) => {
    const clean = songFieldsSchema.shape.artist.parse(artist);
    const song = await songFor(tx, brandId, songId);
    const others = await tx.musicSong.findMany({ where: { brandId, NOT: { id: songId } }, select: { title: true, artist: true } });
    if (others.some((o) => songKey(o) === songKey({ title: song.title, artist: clean }))) throw new Error("That version is already its own song in your library.");
    // A checked chart for another version may not fit this one: keep it, but mark it to check again.
    await tx.musicSong.update({ where: { id: songId }, data: { artist: clean, ...(song.chart ? { chartDraft: true } : {}) } });
  });
}

/** Asks for a backing track made in Ardour; the agent on ripley picks it up through /api/music/backing. */
export async function requestBackingAction(songId: string, cancel = false): Promise<Result> {
  return act(async (tx, brandId) => {
    const song = await songFor(tx, brandId, songId);
    if (!cancel && (!song.chart || !song.tempo || !song.key)) throw new Error("Add the key, BPM and chart first: the backing track is built from them.");
    if (cancel && song.backingStatus !== "requested") throw new Error("The track is already being built.");
    await tx.musicSong.update({
      where: { id: songId },
      data: cancel ? { backingStatus: "", backingRequestedAt: null } : { backingStatus: "requested", backingRequestedAt: new Date(), backingNote: "" },
    });
  });
}

/** Stage mode "Sync": where bar 1 starts in this song's backing video. */
export async function setFirstBarAction(songId: string, seconds: number | null): Promise<Result> {
  return act(async (tx, brandId) => {
    const firstBarAt = seconds === null ? null : z.number().min(0).max(3600).parse(Math.round(seconds * 1000) / 1000);
    await tx.musicSong.updateMany({ where: { id: songId, brandId }, data: { firstBarAt } });
  });
}

/** Renames a song, or the version it is (artist). Same title and artist as another library song is refused. */
export async function renameSongAction(songId: string, title: unknown, artist: unknown): Promise<Result> {
  return act(async (tx, brandId) => {
    const clean = { title: songFieldsSchema.shape.title.parse(title), artist: songFieldsSchema.shape.artist.parse(artist) };
    const others = await tx.musicSong.findMany({ where: { brandId, NOT: { id: songId } }, select: { title: true, artist: true } });
    if (others.some((o) => songKey(o) === songKey(clean))) throw new Error("Another song in your library has that name and artist.");
    const { count } = await tx.musicSong.updateMany({ where: { id: songId, brandId }, data: clean });
    if (!count) throw new Error("That song is gone. Reload the page.");
  });
}

export async function deleteSongAction(songId: string): Promise<Result> {
  return deleteSongsAction([songId]);
}

/** Deletes songs from the library and from every list they are on. `added` is how many went. */
export async function deleteSongsAction(songIds: string[]): Promise<Result> {
  return act(async (tx, brandId) => {
    const ids = pickedIds.parse(songIds);
    const lists = await tx.musicListSong.findMany({ where: { songId: { in: ids }, brandId }, select: { listId: true }, distinct: ["listId"] });
    const { count } = await tx.musicSong.deleteMany({ where: { id: { in: ids }, brandId } });
    for (const { listId } of lists) {
      const rows = await tx.musicListSong.findMany({ where: { listId }, orderBy: { position: "asc" }, select: { songId: true } });
      await renumber(tx, listId, rows.map((r) => r.songId));
    }
    return { added: count };
  });
}

/**
 * Adds the songs we already built backing tracks for, with charts and video links. A song already
 * in the library gets the chart, tempo and backing link only where those are still empty.
 */
export async function importCatalogAction(listId?: string): Promise<Result> {
  return act(async (tx, brandId) => {
    const ids = await upsertSongs(tx, brandId, BACKING_CATALOG.map((s) => ({ title: s.title, artist: s.artist })));
    const rows = await tx.musicSong.findMany({ where: { id: { in: ids } } });
    for (const [i, entry] of BACKING_CATALOG.entries()) {
      const row = rows.find((r) => r.id === ids[i]);
      if (!row) continue;
      await tx.musicSong.update({
        where: { id: row.id },
        data: {
          key: row.key || entry.key,
          numbersKey: row.numbersKey || entry.numbersKey,
          tempo: row.tempo ?? entry.tempo,
          feel: row.feel || entry.feel,
          chart: row.chart || entry.chart,
          backingUrl: row.backingUrl || entry.backingUrl,
        },
      });
    }
    return { added: listId ? await appendToList(tx, brandId, listId, ids) : ids.length };
  });
}

// What's playing?

export type HeardResult = {
  error?: string;
  heard?: Heard | null;
  /** Library song with the same title and artist, and the lists it is already on. */
  songId?: string | null;
  onLists?: Array<{ id: string; name: string }>;
  suggestion?: { listId: string | null; newName: string | null };
};

/** A few seconds from the microphone: name the song, then say which list fits. Saves nothing. */
export async function whatsPlayingAction(form: FormData): Promise<HeardResult> {
  const { dataContext } = await requireStaffBrandOrThrow();
  const clip = form.get("clip");
  if (!(clip instanceof Blob) || clip.size < 1000) return { error: "No sound came through. Check the microphone and try again." };
  if (clip.size > 900_000) return { error: "That clip is too long. Try again." };
  const { heard, error } = await recognize(clip);
  if (!heard) return { heard: null, error };
  return withBrandDataTransaction(dataContext, async (tx) => {
    const lists = await tx.musicList.findMany({ where: { brandId: dataContext.brandId }, orderBy: { position: "asc" }, select: { id: true, name: true } });
    const songs = await tx.musicSong.findMany({ where: { brandId: dataContext.brandId }, select: { id: true, title: true, artist: true, lists: { select: { listId: true } } } });
    const match = songs.find((s) => songKey(s) === songKey(heard)) ?? null;
    const onLists = match ? lists.filter((l) => match.lists.some((m) => m.listId === l.id)) : [];
    return { heard, songId: match?.id ?? null, onLists, suggestion: suggestList(heard, lists.filter((l) => !onLists.some((o) => o.id === l.id))) };
  });
}
