import { z } from "zod";

/**
 * Song tags (Tom, 2026-12-29): year, album and genre, plus what decides where a song can be played.
 * Energy and lyrics are facts about the song; the venues it fits are suggested from them and Tom can
 * change them ("90s night" at a family beer garden is Gin Blossoms, at a dive bar it can be Pantera).
 */
export const ENERGY = [
  { value: "quiet", label: "Quiet", hint: "ballads, acoustic, soft" },
  { value: "easy", label: "Easy", hint: "mid-tempo, laid back" },
  { value: "upbeat", label: "Upbeat", hint: "happy, poppy, danceable" },
  { value: "hard", label: "Hard", hint: "loud, driving rock" },
  { value: "heavy", label: "Heavy", hint: "metal, aggressive, mosh" },
] as const;

export const LYRIC_RATINGS = [
  { value: "clean", label: "Clean", hint: "fine for kids" },
  { value: "mild", label: "Some language", hint: "a mild word or adult themes" },
  { value: "explicit", label: "Explicit", hint: "swearing or explicit themes" },
] as const;

export const VENUES = [
  { value: "quiet", label: "Quiet room", hint: "dinner, brunch, wine bar" },
  { value: "family", label: "Family friendly", hint: "beer garden, festival, wedding" },
  { value: "bar", label: "Bar", hint: "pub, sports bar, party" },
  { value: "dive", label: "Dive bar", hint: "late night, rock crowd" },
] as const;

/** Tom sets this himself: whether he sings the song or only plays guitar on it. */
export const VOCALS = [
  { value: "sing", label: "I sing" },
  { value: "guitar", label: "Guitar only" },
] as const;
export type Vocals = (typeof VOCALS)[number]["value"];
const vocalsValues = VOCALS.map((v) => v.value) as [Vocals, ...Vocals[]];
export const vocalsSchema = z.enum(vocalsValues).or(z.literal(""));

/** Songs per "Fill tags" call to Claude. */
export const TAG_BATCH = 20;

export type Energy = (typeof ENERGY)[number]["value"];
export type LyricRating = (typeof LYRIC_RATINGS)[number]["value"];
export type Venue = (typeof VENUES)[number]["value"];

const energyValues = ENERGY.map((e) => e.value) as [Energy, ...Energy[]];
const ratingValues = LYRIC_RATINGS.map((r) => r.value) as [LyricRating, ...LyricRating[]];
const venueValues = VENUES.map((v) => v.value) as [Venue, ...Venue[]];

export const tagFieldsSchema = z.object({
  year: z.coerce.number().int().min(1800, "Year is 1800 to 2100.").max(2100, "Year is 1800 to 2100.").nullable().default(null),
  album: z.string().trim().max(160).default(""),
  genre: z.string().trim().max(60).default(""),
  energy: z.enum(energyValues).or(z.literal("")).default(""),
  lyricRating: z.enum(ratingValues).or(z.literal("")).default(""),
  vocals: vocalsSchema.default(""),
  venues: z.array(z.enum(venueValues)).max(VENUES.length).default([]).transform((v) => venueValues.filter((x) => v.includes(x))),
});
export type TagFields = z.infer<typeof tagFieldsSchema>;

/**
 * Where a song can go, from its energy and lyrics. Quiet room: quiet or easy, clean. Family friendly:
 * anything short of heavy, clean. Bar: short of heavy, no explicit lyrics. Dive bar: anything.
 */
export function suggestVenues(energy: Energy | "", lyricRating: LyricRating | ""): Venue[] {
  if (!energy || !lyricRating) return [];
  const venues: Venue[] = [];
  if ((energy === "quiet" || energy === "easy") && lyricRating === "clean") venues.push("quiet");
  if (energy !== "heavy" && lyricRating === "clean") venues.push("family");
  if (energy !== "heavy" && lyricRating !== "explicit") venues.push("bar");
  venues.push("dive");
  return venues;
}

/** "1994" -> "1990s". */
export function decade(year: number | null | undefined): string {
  return year ? `${Math.floor(year / 10) * 10}s` : "";
}

export const energyLabel = (v: string) => ENERGY.find((e) => e.value === v)?.label ?? "";
export const lyricLabel = (v: string) => LYRIC_RATINGS.find((r) => r.value === v)?.label ?? "";
export const vocalsLabel = (v: string) => VOCALS.find((x) => x.value === v)?.label ?? "";
export const venueLabel = (v: string) => VENUES.find((x) => x.value === v)?.label ?? v;

/** Tags to show as chips, in a fixed order: year, artist, album, genre, energy, lyrics, vocals. */
export function tagChips(song: { year: number | null; artist: string; album: string; genre: string; energy: string; lyricRating: string; vocals?: string }): string[] {
  return [song.year ? String(song.year) : "", song.artist, song.album, song.genre, energyLabel(song.energy), lyricLabel(song.lyricRating), vocalsLabel(song.vocals ?? "")].filter(Boolean);
}

export const hasTags = (song: { year: number | null; genre: string; energy: string }) => Boolean(song.year || song.genre || song.energy);
