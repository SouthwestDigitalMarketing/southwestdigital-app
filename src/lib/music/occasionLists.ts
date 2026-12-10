import { z } from "zod";
import { parsePastedSongs } from "./setList";

/**
 * Named set lists (Tom, 2026-12-10): songs for an occasion such as blues night or Christmas,
 * kept in play order beside the wedding list. Stored in `MusicSetList.lists`.
 */
export const SUGGESTED_LIST_NAMES = ["Blues night", "Christmas", "Open mic jam", "Top 40"] as const;

const text = (max: number) => z.string().trim().max(max);

export const listSongSchema = z.object({
  id: z.string().min(1).max(64),
  title: text(160).min(1, "Add the song title."),
  artist: text(160).default(""),
  /** Key, who sings, capo: whatever helps on the night. */
  note: text(200).default(""),
});
export type ListSong = z.infer<typeof listSongSchema>;

export const occasionListSchema = z.object({
  id: z.string().min(1).max(64),
  name: text(80).min(1, "Name the list."),
  songs: z.array(listSongSchema).default([]),
});
export type OccasionList = z.infer<typeof occasionListSchema>;

/** Stored JSON is trusted only after this: bad lists and bad songs are dropped. */
export function parseLists(value: unknown): OccasionList[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((row) => {
    if (!row || typeof row !== "object") return [];
    const songs = Array.isArray((row as { songs?: unknown }).songs) ? (row as { songs: unknown[] }).songs : [];
    const parsed = occasionListSchema.safeParse({
      ...row,
      songs: songs.flatMap((song) => {
        const ok = listSongSchema.safeParse(song);
        return ok.success ? [ok.data] : [];
      }),
    });
    return parsed.success ? [parsed.data] : [];
  });
}

const newSong = listSongSchema.omit({ id: true });
const listId = z.string().min(1);
const name = text(80).min(1, "Name the list.");

export const listChangeSchema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("createList"), name }),
  z.object({ op: z.literal("renameList"), listId, name }),
  z.object({ op: z.literal("removeList"), listId }),
  z.object({ op: z.literal("addSongs"), listId, songs: z.array(newSong).min(1).max(200) }),
  z.object({ op: z.literal("updateSong"), listId, id: z.string().min(1), song: newSong.partial() }),
  z.object({ op: z.literal("removeSong"), listId, id: z.string().min(1) }),
  z.object({ op: z.literal("moveSong"), listId, id: z.string().min(1), by: z.union([z.literal(-1), z.literal(1)]) }),
]);
export type ListChange = z.infer<typeof listChangeSchema>;

const MAX_LISTS = 50;
const MAX_SONGS = 300;

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Applies one validated change and returns the new lists plus the list it touched. */
export function changeLists(
  lists: OccasionList[],
  change: unknown,
  makeId: () => string = () => crypto.randomUUID(),
): { lists: OccasionList[]; listId: string | null } {
  const parsed = listChangeSchema.parse(change);
  if (parsed.op === "createList") {
    const existing = lists.find((list) => sameName(list.name, parsed.name));
    if (existing) return { lists, listId: existing.id };
    if (lists.length >= MAX_LISTS) throw new Error(`Keep up to ${MAX_LISTS} lists.`);
    const list = { id: makeId(), name: parsed.name, songs: [] };
    return { lists: [...lists, list], listId: list.id };
  }

  const list = lists.find((l) => l.id === parsed.listId);
  if (!list) throw new Error("That list is gone. Reload the page.");
  const put = (songs: ListSong[], next: Partial<OccasionList> = {}) => ({
    lists: lists.map((l) => (l.id === list.id ? { ...l, ...next, songs } : l)),
    listId: list.id,
  });

  if (parsed.op === "removeList") return { lists: lists.filter((l) => l.id !== list.id), listId: null };
  if (parsed.op === "renameList") {
    if (lists.some((l) => l.id !== list.id && sameName(l.name, parsed.name))) throw new Error("Another list has that name.");
    return put(list.songs, { name: parsed.name });
  }
  if (parsed.op === "addSongs") {
    // Skip songs already on this list (same title and artist, any case).
    const key = (s: { title: string; artist: string }) => `${s.title}|${s.artist}`.toLowerCase();
    const seen = new Set(list.songs.map(key));
    const fresh = parsed.songs.filter((s) => !seen.has(key(s)) && seen.add(key(s)));
    if (list.songs.length + fresh.length > MAX_SONGS) throw new Error(`A list holds up to ${MAX_SONGS} songs.`);
    return put([...list.songs, ...fresh.map((s) => listSongSchema.parse({ ...s, id: makeId() }))]);
  }

  const index = list.songs.findIndex((song) => song.id === parsed.id);
  if (index < 0) throw new Error("That song is no longer on the list.");
  if (parsed.op === "removeSong") return put(list.songs.filter((song) => song.id !== parsed.id));
  if (parsed.op === "moveSong") {
    const to = index + parsed.by;
    if (to < 0 || to >= list.songs.length) return { lists, listId: list.id };
    const songs = [...list.songs];
    [songs[index], songs[to]] = [songs[to], songs[index]];
    return put(songs);
  }
  return put(list.songs.map((song) => (song.id === parsed.id ? listSongSchema.parse({ ...song, ...parsed.song, id: song.id }) : song)));
}

/**
 * Typed or pasted songs, one per line. Understands the wedding list's paste formats
 * (`12. "Levels" – Avicii`, `Title - Artist`) and also takes a bare title ("Mustang Sally").
 * Lines that read like chat prose (ending in ":" or longer than 10 words) are skipped.
 */
export function parseTypedSongs(text: string): Array<{ title: string; artist: string; note: string }> {
  const songs: Array<{ title: string; artist: string; note: string }> = [];
  for (const raw of text.split(/\r?\n/)) {
    const [pasted] = parsePastedSongs(raw);
    if (pasted) {
      songs.push({ title: pasted.title, artist: pasted.artist, note: "" });
      continue;
    }
    const line = raw.trim().replace(/^[-*•]\s*/, "").replace(/^\d+[.)]\s*/, "").replace(/^["“”']|["“”']$/g, "").trim();
    if (!line || line.endsWith(":") || line.split(/\s+/).length > 10) continue;
    songs.push({ title: line.slice(0, 160), artist: "", note: "" });
  }
  return songs;
}
