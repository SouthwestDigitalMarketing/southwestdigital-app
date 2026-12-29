import "server-only";

import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { DraftError } from "./draft";
import { ENERGY, LYRIC_RATINGS, suggestVenues, TAG_BATCH, type TagFields } from "./tags";

/**
 * "Fill tags" (Tom, 2026-12-29): Claude tags a batch of songs in one call: year and album of the
 * version named, one main genre, energy and how clean the lyrics are. Venues follow from energy and
 * lyrics. Marked unchecked until Tom checks them. Key: ANTHROPIC_API_KEY.
 */
const TagSchema = z.object({
  songs: z.array(z.object({
    n: z.number().int().describe("The song's number from the list"),
    year: z.number().int().nullable().describe("Year the named version was first released; null if unsure"),
    album: z.string().describe("Album the named version first appeared on; empty for a single-only release or if unsure"),
    genre: z.string().describe('One main genre in common words, e.g. "Classic rock", "Pop", "Country", "Metal", "R&B", "Alternative", "Blues", "Hip hop"'),
    energy: z.enum(ENERGY.map((e) => e.value) as [string, ...string[]]),
    lyricRating: z.enum(LYRIC_RATINGS.map((r) => r.value) as [string, ...string[]]),
  })),
});

const SYSTEM = `You tag songs for a working cover musician who picks set lists by venue.
For each song, tag the version by the artist named (or the best-known version if none is named).
energy: ${ENERGY.map((e) => `"${e.value}" = ${e.hint}`).join("; ")}.
lyricRating: ${LYRIC_RATINGS.map((r) => `"${r.value}" = ${r.hint}`).join("; ")}. Judge the original album version, not a radio edit.
Return one entry for every song, using its number. Never quote lyrics.`;

export type SongTags = Omit<TagFields, "vocals"> & { id: string };

export async function tagSongs(songs: Array<{ id: string; title: string; artist: string }>, client = new Anthropic()): Promise<SongTags[]> {
  if (!process.env.ANTHROPIC_API_KEY) throw new DraftError("Fill tags needs the Anthropic key in SWapp (ANTHROPIC_API_KEY).");
  const batch = songs.slice(0, TAG_BATCH);
  if (!batch.length) return [];
  let response;
  try {
    response = await client.beta.messages.parse({
      model: "claude-opus-5-5",
      max_tokens: 8000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: betaZodOutputFormat(TagSchema) },
      system: SYSTEM,
      messages: [{ role: "user", content: batch.map((s, i) => `${i + 1}. ${s.title}${s.artist ? ` - ${s.artist}` : ""}`).join("\n") }],
    });
  } catch (error) {
    if (error instanceof Anthropic.RateLimitError) throw new DraftError("The AI is busy. Try again in a minute.");
    if (error instanceof Anthropic.AuthenticationError) throw new DraftError("The Anthropic key in SWapp was refused.");
    if (error instanceof Anthropic.APIError) throw new DraftError(`The AI did not answer (${error.status ?? "no status"}). Try again.`);
    throw error;
  }
  if (response.stop_reason === "refusal") throw new DraftError("The AI declined to tag these.");
  if (!response.parsed_output) throw new DraftError("The tags came back unreadable. Try again.");
  return shapeTags(batch, response.parsed_output.songs);
}

/** Matches answers to songs by number, keeps them in range, and suggests venues. Songs with no answer are left out. */
export function shapeTags(
  batch: Array<{ id: string }>,
  answers: Array<{ n: number; year: number | null; album: string; genre: string; energy: string; lyricRating: string }>,
): SongTags[] {
  const out: SongTags[] = [];
  for (const [i, song] of batch.entries()) {
    const a = answers.find((x) => x.n === i + 1);
    if (!a) continue;
    const energy = ENERGY.find((e) => e.value === a.energy)?.value ?? "";
    const lyricRating = LYRIC_RATINGS.find((r) => r.value === a.lyricRating)?.value ?? "";
    out.push({
      id: song.id,
      year: a.year && a.year >= 1800 && a.year <= 2100 ? a.year : null,
      album: a.album.trim().slice(0, 160),
      genre: a.genre.trim().slice(0, 60),
      energy,
      lyricRating,
      venues: suggestVenues(energy, lyricRating),
    });
  }
  return out;
}
