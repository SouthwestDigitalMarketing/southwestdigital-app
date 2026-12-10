import { z } from "zod";
import { parsePastedSongs } from "./setList";

/** Named set lists (Tom, 2026-12-10): one-tap starts for the occasions he named first. */
export const SUGGESTED_LIST_NAMES = ["Blues night", "Christmas", "Open mic jam", "Top 40"] as const;

const text = (max: number) => z.string().trim().max(max);
const url = text(500).refine((v) => v === "" || /^https?:\/\//i.test(v), "Links start with http:// or https://.");

export const songFieldsSchema = z.object({
  title: text(160).min(1, "Add the song title."),
  artist: text(160).default(""),
  key: text(12).default(""),
  numbersKey: text(12).default(""),
  tempo: z.coerce.number().int().min(30, "Tempo is 30 to 300 BPM.").max(300, "Tempo is 30 to 300 BPM.").nullable().default(null),
  feel: text(40).default(""),
  chart: text(20000).default(""),
  countIn: z.coerce.number().int().min(0).max(8).default(1),
  firstBarAt: z.coerce.number().min(0).max(3600).nullable().default(null),
  backingUrl: url.default(""),
  originalUrl: url.default(""),
  notes: text(5000).default(""),
  lyrics: text(20000).default(""),
});
export type SongFields = z.infer<typeof songFieldsSchema>;
export type NewSong = Pick<SongFields, "title" | "artist"> & Partial<SongFields>;

export const listNameSchema = text(80).min(1, "Name the list.");

/** Same song = same title and artist, any case and spacing. */
export function songKey(song: { title: string; artist: string }): string {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  return `${norm(song.title)}|${norm(song.artist)}`;
}

/** The 11-character video id in a YouTube link (watch, youtu.be, shorts, embed, live), or null. */
export function youtubeId(link: string): string | null {
  const m = link.trim().match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/))([\w-]{11})/i);
  return m ? m[1] : null;
}

/**
 * Typed or pasted songs, one per line. Understands the wedding list's paste formats
 * (`12. "Levels" – Avicii`, `Title - Artist`) and also takes a bare title ("Mustang Sally").
 * Lines that read like chat prose (ending in ":" or longer than 10 words) are skipped.
 */
export function parseTypedSongs(input: string): Array<{ title: string; artist: string }> {
  const songs: Array<{ title: string; artist: string }> = [];
  for (const raw of input.split(/\r?\n/)) {
    const [pasted] = parsePastedSongs(raw);
    if (pasted) {
      songs.push({ title: pasted.title, artist: pasted.artist });
      continue;
    }
    const line = raw.trim().replace(/^[-*•]\s*/, "").replace(/^\d+[.)]\s*/, "").replace(/^["“”']|["“”']$/g, "").trim();
    if (!line || line.endsWith(":") || line.split(/\s+/).length > 10) continue;
    songs.push({ title: line.slice(0, 160), artist: "" });
  }
  return songs;
}

export type SheetColumn = "title" | "artist" | "key" | "tempo" | "notes" | "backingUrl" | "skip";
const HEADER_WORDS: Array<[RegExp, SheetColumn]> = [
  [/^(song|title|song title|name|track)$/i, "title"],
  [/^(artist|band|by|performer|original artist)$/i, "artist"],
  [/^(key|song key)$/i, "key"],
  [/^(bpm|tempo)$/i, "tempo"],
  [/^(notes?|comments?|style|genre|feel)$/i, "notes"],
  [/^(backing( track)?|youtube|link|url|video)$/i, "backingUrl"],
];

/** Guesses what each column holds from the header row. Without a recognised title column, column 1 is the song. */
export function guessColumns(header: string[]): { columns: SheetColumn[]; hasHeader: boolean } {
  const columns = header.map((cell): SheetColumn => HEADER_WORDS.find(([re]) => re.test(cell.trim()))?.[1] ?? "skip");
  if (columns.includes("title")) return { columns, hasHeader: true };
  return { columns: header.map((_, i): SheetColumn => (i === 0 ? "title" : i === 1 ? "artist" : "skip")), hasHeader: false };
}

/** Spreadsheet rows to songs in sheet order; rows without a title are skipped. */
export function songsFromRows(rows: string[][], columns: SheetColumn[], hasHeader: boolean): NewSong[] {
  const songs: NewSong[] = [];
  for (const row of hasHeader ? rows.slice(1) : rows) {
    const song: Record<string, string> = {};
    columns.forEach((col, i) => {
      const cell = String(row[i] ?? "").trim();
      if (col !== "skip" && cell) song[col] = song[col] ? `${song[col]} · ${cell}` : cell;
    });
    const title = song.title?.replace(/^\d+[.)]\s*/, "").replace(/^["“”']|["“”']$/g, "").trim();
    if (!title) continue;
    const tempo = Number.parseInt(song.tempo ?? "", 10);
    songs.push({
      title: title.slice(0, 160),
      artist: (song.artist ?? "").slice(0, 160),
      ...(song.key ? { key: song.key.slice(0, 12) } : {}),
      ...(tempo >= 30 && tempo <= 300 ? { tempo } : {}),
      ...(song.notes ? { notes: song.notes.slice(0, 5000) } : {}),
      ...(song.backingUrl && /^https?:\/\//i.test(song.backingUrl) ? { backingUrl: song.backingUrl.slice(0, 500) } : {}),
    });
  }
  return songs;
}

/** Plain CSV (quotes, commas and new lines inside quotes). Tabs work too, for a paste from a sheet. */
export function parseCsv(input: string): string[][] {
  const sep = !input.includes(",") && input.includes("\t") ? "\t" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quoted) {
      if (ch === '"' && input[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === sep) { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && input[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim()));
}

export type Heard = { title: string; artist: string; genres: string[]; year: number | null };

const LIST_HINTS: Array<{ test: (h: Heard) => boolean; words: RegExp; name: string }> = [
  { test: (h) => h.genres.some((g) => /holiday|christmas/i.test(g)) || /christmas|santa|sleigh|snow|rudolph|noel|jingle/i.test(h.title), words: /christmas|holiday|xmas/i, name: "Christmas" },
  { test: (h) => h.genres.some((g) => /blues/i.test(g)), words: /blues/i, name: "Blues night" },
  { test: (h) => h.year !== null && h.year >= new Date().getFullYear() - 2, words: /top ?40|hits|pop/i, name: "Top 40" },
  { test: (h) => h.genres.some((g) => /country/i.test(g)), words: /country|honky/i, name: "Country" },
  { test: (h) => h.genres.some((g) => /rock/i.test(g)), words: /rock|jam|open mic/i, name: "Open mic jam" },
  { test: (h) => h.genres.some((g) => /soul|r&b|funk|motown/i.test(g)), words: /soul|motown|funk|r&b/i, name: "Soul night" },
];

/**
 * After "What's playing?": which of Tom's lists fits the song heard, or a new list to start.
 * Uses the genre and release year the recognition service gives back.
 */
export function suggestList(heard: Heard, lists: Array<{ id: string; name: string }>): { listId: string | null; newName: string | null } {
  for (const hint of LIST_HINTS) {
    if (!hint.test(heard)) continue;
    const list = lists.find((l) => hint.words.test(l.name));
    if (list) return { listId: list.id, newName: null };
  }
  const first = LIST_HINTS.find((hint) => hint.test(heard));
  const genre = heard.genres.find((g) => !/^music$/i.test(g));
  const name = first?.name ?? (genre ? `${genre} night` : null);
  if (name && !lists.some((l) => l.name.toLowerCase() === name.toLowerCase())) return { listId: null, newName: name };
  return { listId: null, newName: null };
}

export type SongVersion = { artist: string; year: number | null; note: string };

/** Stored song-info JSON (versions, sources) is trusted only after these. */
export function readVersions(value: unknown): SongVersion[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((v) => (v && typeof v === "object" && typeof (v as SongVersion).artist === "string"
    ? [{ artist: (v as SongVersion).artist, year: typeof (v as SongVersion).year === "number" ? (v as SongVersion).year : null, note: String((v as SongVersion).note ?? "") }]
    : []));
}

export function readSources(value: unknown): Array<{ title: string; url: string }> {
  if (!Array.isArray(value)) return [];
  return value.flatMap((s) => (s && typeof s === "object" && typeof (s as { url?: unknown }).url === "string" && /^https?:\/\//.test((s as { url: string }).url)
    ? [{ title: String((s as { title?: unknown }).title ?? (s as { url: string }).url), url: (s as { url: string }).url }]
    : []));
}
