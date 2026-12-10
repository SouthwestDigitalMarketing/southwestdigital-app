import "server-only";

import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { parseChart } from "./chart";

/**
 * "Draft chart" on a song page (Tom, 2026-12-10): Claude drafts key, tempo, feel and a chord chart
 * in the backing-track format. A draft is marked unchecked until Tom checks it. Chords only, never lyrics.
 * Key: ANTHROPIC_API_KEY.
 */
const DraftSchema = z.object({
  key: z.string().describe('Key as usually played, e.g. "F#m" or "G"'),
  numbersKey: z.string().describe('Empty, or the root to number from for a minor blues, e.g. "G" for Gm blues'),
  tempo: z.number().int().describe("Tempo in BPM of the best-known recording"),
  feel: z.enum(["straight", "shuffle", "slow12", "drive", "swing", "ballad"]),
  chart: z.string().describe("The chart in the exact text format described"),
  note: z.string().describe("One or two sentences: which recording this follows and anything uncertain"),
});
export type ChartDraft = z.infer<typeof DraftSchema>;

const SYSTEM = `You write chord charts for a working guitarist who plays along to backing tracks and reads Nashville numbers on stage.

Write the chart for the recording named, in this exact text format, one section per line:
Intro: F#m | A E | F#m | A E
Verse 1: F#m | A E | F#m | A E | F#m | A E | F#m | A E
Pre-chorus: D | D | B | B
Chorus: F#m | A E | F#m | A E
End: F#m

Rules:
- Every bar is 4 beats. Bars are separated by "|". Two chords in one bar share it as two half-bars, separated by a space ("A E"). Never more than two chords in a bar.
- Write every bar of the song in order, start to finish, as the recording plays it: repeat sections in full each time they occur, and number verses (Verse 1, Verse 2...). A repeated chorus keeps the name "Chorus".
- The last line is "End: <chord>", the final hit.
- Chord names: root A-G with optional # or b, then one of: m, 7, m7, maj7, 5, sus4, sus2, add9, 6, 9, dim, aug, m6, m9, 13; optional slash bass like D/F#. Use N.C. for a bar with no chord.
- Use the key of the best-known recording unless the artist named recorded it in another key.
- Never include lyrics.`;

export class DraftError extends Error {}

export async function draftChart(title: string, artist: string, client = new Anthropic()): Promise<ChartDraft> {
  if (!process.env.ANTHROPIC_API_KEY) throw new DraftError("Draft chart needs the Anthropic key in SWapp (ANTHROPIC_API_KEY).");
  let response;
  try {
    response = await client.beta.messages.parse({
      model: "claude-opus-5-5",
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "high", format: betaZodOutputFormat(DraftSchema) },
      system: SYSTEM,
      messages: [{ role: "user", content: `Song: ${title}\nArtist or recording: ${artist || "(best-known recording)"}` }],
    });
  } catch (error) {
    if (error instanceof Anthropic.RateLimitError) throw new DraftError("The AI is busy. Try again in a minute.");
    if (error instanceof Anthropic.AuthenticationError) throw new DraftError("The Anthropic key in SWapp was refused.");
    if (error instanceof Anthropic.APIError) throw new DraftError(`The AI did not answer (${error.status ?? "no status"}). Try again.`);
    throw error;
  }
  if (response.stop_reason === "refusal") throw new DraftError("The AI declined to draft this one.");
  const draft = response.parsed_output;
  if (!draft) throw new DraftError("The draft came back unreadable. Try again.");
  const parsed = parseChart(draft.chart);
  if (!parsed.sections.length) throw new DraftError("The draft had no chart in it. Try again.");
  return { ...draft, key: draft.key.trim().slice(0, 12), numbersKey: draft.numbersKey.trim().slice(0, 12), tempo: Math.min(300, Math.max(30, draft.tempo)) };
}
