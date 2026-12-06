import { z } from "zod";
import { askJson } from "./llm";

/**
 * The hero's journey of a storyline (Tom, 2026-12-06): eight video slots around a circle, clockwise from the top. Each
 * slot is one video that moves the storyline; Johnny drafts what each could be, Tom edits, and a slot links to the
 * video made for it. The beats are not known up front: the slots are a guide for crafting each video, not a script.
 */

export const STAGES = [
  { id: "ordinary", name: "The ordinary world", plain: "How things are now" },
  { id: "call", name: "The call", plain: "The problem shows up" },
  { id: "doubt", name: "Doubt", plain: "Why it’s hard" },
  { id: "crossing", name: "Crossing over", plain: "Committing to the plan" },
  { id: "tests", name: "Tests and allies", plain: "Trying things, getting help" },
  { id: "ordeal", name: "The ordeal", plain: "The big test or low point" },
  { id: "reward", name: "The reward", plain: "What worked" },
  { id: "return", name: "The return", plain: "What it means for investors" },
] as const;
export type StageId = (typeof STAGES)[number]["id"];

const slotSchema = z.object({
  /** The video idea for this stage (Johnny's draft or Tom's words). */
  idea: z.string().trim().max(400),
  /** The video made for this slot (ShowrunnerPlan id), or null. */
  planId: z.string().max(40).nullable(),
});
export type Slot = z.infer<typeof slotSchema>;

export const journeySchema = z.object({ slots: z.array(slotSchema).length(STAGES.length) });
export type Journey = z.infer<typeof journeySchema>;

export function emptyJourney(): Journey {
  return { slots: STAGES.map(() => ({ idea: "", planId: null })) };
}

export function parseJourney(value: unknown): Journey {
  const parsed = journeySchema.safeParse(value);
  return parsed.success ? parsed.data : emptyJourney();
}

const GUIDANCE = `You are Johnny, the showrunner for Tom's YouTube channel The Real Estate Bookkeeper. The goal is 100 speaking engagements to real estate investors. Every storyline is told as a hero's journey across about eight videos; Tom is the hero, and real events move it.

Draft one video idea per stage, in this order: ${STAGES.map((stage, at) => `${at + 1} ${stage.name} (${stage.plain})`).join("; ")}.
Each idea is one or two plain sentences: what Tom does or tries in that video, the open question at stake, and what it means for a real estate investor. The last stage lands on "goingTo" (the lesson or talk).
These are slots for videos not made yet: describe actions and questions ("Tom tries X: will it bring in investor calls?"), NEVER outcomes. Never say how many clients, how much money, or that something worked or failed; never dramatize hardship that did not happen (no "runs out of money"); never make the firm's own money trouble the story. A stage with a video in it describes only what that video is about.
"videos" are videos already on this storyline (id, title): put each one in the stage it fits best by giving its id in that stage's "videoId" ("" for none; use each id at most once; never make up an id). A stage with a video gets an idea that describes that video.
Plain words, 5th-grade reading level. Return only the requested JSON.`;

const jsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["slots"],
  properties: {
    slots: {
      type: "array",
      items: { type: "object", additionalProperties: false, required: ["idea", "videoId"], properties: { idea: { type: "string" }, videoId: { type: "string" } } },
    },
  },
} as const;

/** Johnny's draft of the eight slots. Keeps any slot that already has a video linked, and never invents a video id. */
export async function draftJourney(
  input: { title: string; question: string; destination: string; videos: { id: string; title: string }[]; current: Journey },
  fetcher: typeof fetch = fetch,
): Promise<Journey> {
  const answer = await askJson(
    {
      instructions: GUIDANCE,
      input: JSON.stringify({ storyline: input.title, question: input.question, goingTo: input.destination, videos: input.videos.slice(0, 20) }),
      schema: jsonSchema,
      name: "hero_journey",
      maxTokens: 1500,
    },
    fetcher,
  );
  let json: unknown;
  try {
    json = JSON.parse(answer.raw);
  } catch {
    throw new Error("Johnny's answer was not readable. Try again.");
  }
  const parsed = z.object({ slots: z.array(z.object({ idea: z.string(), videoId: z.string().default("") })) }).safeParse(json);
  if (!parsed.success) throw new Error("Johnny's answer was missing parts. Try again.");
  const known = new Set(input.videos.map((video) => video.id));
  const used = new Set(input.current.slots.flatMap((slot) => slot.planId ?? []));
  return {
    slots: STAGES.map((_, at) => {
      const now = input.current.slots[at];
      if (now?.planId) return now; // a linked video stays where Tom put it
      const draft = parsed.data.slots[at];
      const videoId = draft && known.has(draft.videoId) && !used.has(draft.videoId) ? draft.videoId : null;
      if (videoId) used.add(videoId);
      return { idea: (draft?.idea ?? "").replace(/\s+/g, " ").trim().slice(0, 400), planId: videoId };
    }),
  };
}
