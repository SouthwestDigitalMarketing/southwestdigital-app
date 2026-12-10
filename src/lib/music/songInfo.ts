import "server-only";

import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { DraftError } from "./draft";

/**
 * Song info (Tom, 2026-12-10): who wrote it, who first recorded it and when, a short history, and the
 * versions worth learning from. Claude researches with web search first, then a second call turns the
 * notes into fields. Sources are kept so Tom can check them. Key: ANTHROPIC_API_KEY.
 */
const InfoSchema = z.object({
  writers: z.string().describe("Songwriters, comma separated"),
  firstRecorded: z.string().describe('First recording: artist and year, e.g. "Richard Himber and His Orchestra, 1934"'),
  history: z.string().describe("Three to six plain sentences of history a performer would enjoy telling a crowd"),
  versions: z.array(z.object({
    artist: z.string(),
    year: z.number().int().nullable(),
    note: z.string().describe("Short: the feel, tempo or key of this version, and why it matters"),
  })).describe("The original first, then the best-known or most-played covers, at most 8"),
});
export type SongInfo = z.infer<typeof InfoSchema> & { sources: Array<{ title: string; url: string }> };

const MODEL = "claude-opus-5-5";

export async function researchSong(title: string, artist: string, client = new Anthropic()): Promise<SongInfo> {
  if (!process.env.ANTHROPIC_API_KEY) throw new DraftError("Song info needs the Anthropic key in SWapp (ANTHROPIC_API_KEY).");
  try {
    const messages: Anthropic.Beta.BetaMessageParam[] = [{
      role: "user",
      content: `Research the song "${title}"${artist ? ` (the version I know is by ${artist})` : ""} for a guitarist who will perform it.
Find: the songwriters; the first recording (artist and year); a short history; and the notable versions or covers (artist, year, and what sets each apart: feel, tempo, key).
Use web search and prefer reliable sources (Wikipedia, Allmusic, SecondHandSongs, Library of Congress, label or artist sites). Write plain notes. Never quote lyrics.`,
    }];
    let research: Anthropic.Beta.BetaMessage | null = null;
    const blocks: Anthropic.Beta.BetaContentBlock[] = [];
    // Server-side search can pause a long turn; continue it a few times.
    for (let turn = 0; turn < 4; turn++) {
      research = await client.beta.messages.create({
        model: MODEL,
        max_tokens: 16000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: "medium" },
        tools: [{ type: "web_search_20260209", name: "web_search", max_uses: 6 }],
        messages,
      });
      blocks.push(...research.content);
      if (research.stop_reason !== "pause_turn") break;
      messages.push({ role: "assistant", content: research.content });
    }
    if (!research || research.stop_reason === "refusal") throw new DraftError("The AI declined to research this one.");
    const sources: Array<{ title: string; url: string }> = [];
    const notes: string[] = [];
    for (const block of blocks) {
      if (block.type === "text") notes.push(block.text);
      if (block.type === "web_search_tool_result" && Array.isArray(block.content)) {
        for (const r of block.content) if (r.type === "web_search_result" && !sources.some((s) => s.url === r.url)) sources.push({ title: r.title, url: r.url });
      }
    }
    const text = notes.join("\n").trim();
    if (!text) throw new DraftError("The research came back empty. Try again.");

    const shaped = await client.beta.messages.parse({
      model: MODEL,
      max_tokens: 8000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: betaZodOutputFormat(InfoSchema) },
      messages: [{ role: "user", content: `Turn these research notes about "${title}" into the fields. Use only what the notes say; leave a field empty when they do not say.\n\n${text}` }],
    });
    if (shaped.stop_reason === "refusal" || !shaped.parsed_output) throw new DraftError("The song info came back unreadable. Try again.");
    const info = shaped.parsed_output;
    return {
      writers: info.writers.slice(0, 300),
      firstRecorded: info.firstRecorded.slice(0, 300),
      history: info.history.slice(0, 4000),
      versions: info.versions.slice(0, 8).map((v) => ({ artist: v.artist.slice(0, 160), year: v.year, note: v.note.slice(0, 300) })),
      sources: sources.slice(0, 12),
    };
  } catch (error) {
    if (error instanceof DraftError) throw error;
    if (error instanceof Anthropic.RateLimitError) throw new DraftError("The AI is busy. Try again in a minute.");
    if (error instanceof Anthropic.AuthenticationError) throw new DraftError("The Anthropic key in SWapp was refused.");
    if (error instanceof Anthropic.APIError) throw new DraftError(`The AI did not answer (${error.status ?? "no status"}). Try again.`);
    throw error;
  }
}
