import { z } from "zod";
import { askJson } from "./llm";
import { THREADS, type Thread } from "./editorial";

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
  /** A working video title (Tom, 2026-12-06: the card shows the title in bold, then one sentence). */
  title: z.string().trim().max(100).default(""),
  /** The video idea for this stage, one sentence (Johnny's draft or Tom's words). */
  idea: z.string().trim().max(400),
  /** The video made for this slot (ShowrunnerPlan id), or null. */
  planId: z.string().max(40).nullable(),
  /** Johnny's optional update so the journey stays cohesive after another slot changed; Tom applies or dismisses it. */
  suggestion: z.string().trim().max(400).nullable().default(null),
  /** The threads this video serves (Tom, 2026-12-06: show the buckets each video aligns to). */
  threads: z.array(z.enum(THREADS)).default([]),
  /** Tom's own words for this episode (Change this episode; Tom, 2026-12-06: "I need a way to see/update my actual input"). */
  input: z.string().trim().max(2000).default(""),
  /** One sentence: how this episode serves the business goal and audience (Tom, 2026-12-06: the organizing element). */
  fit: z.string().trim().max(300).default(""),
  /** How much this video would move the goal, 0-100: the provisional goal score (the real video's score is the actual). */
  score: z.number().int().min(0).max(100).nullable().default(null),
});
export type Slot = z.infer<typeof slotSchema>;

export const journeySchema = z.object({
  slots: z.array(slotSchema).length(STAGES.length),
  /** One sentence summing up the whole arc (Tom, 2026-12-06: the Overview between the last slot and the first). */
  arc: z.string().trim().max(300).default(""),
});
export type Journey = z.infer<typeof journeySchema>;

export function emptyJourney(): Journey {
  return { slots: STAGES.map(() => ({ title: "", idea: "", input: "", fit: "", planId: null, suggestion: null, threads: [], score: null })), arc: "" };
}

export function parseJourney(value: unknown): Journey {
  const parsed = journeySchema.safeParse(value);
  return parsed.success ? parsed.data : emptyJourney();
}

const FIT_RULE = `"fit": ONE sentence on how this episode serves the business goal (100 speaking engagements to real estate investors): what Mr. Property Owner gets from it, or why an event organizer would want Tom on stage after seeing it. Honest; if it is weak, say so plainly.`;

const SCORE_RULE = `an honest 0-100 for how much this video would move the goal: would a real estate investor care, would an event organizer be more likely to book Tom, is there a real story with stakes, a clear question and a payoff to show. Most land 50-80.`;

const THREADS_SCHEMA = { type: "array", items: { type: "string", enum: [...THREADS] } } as const;

function cleanThreads(value: unknown): Thread[] {
  return Array.isArray(value) ? [...new Set(value.filter((one): one is Thread => (THREADS as readonly string[]).includes(one as string)))] : [];
}

function cleanTitle(value: unknown): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, 100) : "";
}

function cleanFit(value: unknown): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, 300) : "";
}

function cleanScore(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.min(100, Math.round(value))) : null;
}

const GUIDANCE = `You are Johnny, the showrunner for Tom's YouTube channel The Real Estate Bookkeeper. The goal is 100 speaking engagements to real estate investors. Every storyline is told as a hero's journey across about eight videos; Tom is the hero, and real events move it.

Draft one video idea per stage, in this order: ${STAGES.map((stage, at) => `${at + 1} ${stage.name} (${stage.plain})`).join("; ")}.
Each slot has a "title": a working YouTube title for that video, under 50 characters, specific and honest, no clickbait. Each "idea" is ONE plain sentence: what Tom does or tries in that video, the open question at stake, and what it means for Mr. Property Owner (the viewer, a real estate investor, Tom's sidekick on the journey). The last stage lands on "goingTo" (the lesson or talk).
These are slots for videos not made yet: describe actions and questions ("Tom tries X: will it bring in investor calls?"), NEVER outcomes. Never say how many clients, how much money, or that something worked or failed; never dramatize hardship that did not happen (no "runs out of money"); never make the firm's own money trouble the story. A stage with a video in it describes only what that video is about.
"videos" are videos already on this storyline (id, title): put each one in the stage it fits best by giving its id in that stage's "videoId" ("" for none; use each id at most once; never make up an id). A stage with a video gets an idea that describes that video.
Also give "arc": ONE sentence summing up the whole journey, from the ordinary world to where it is going, in plain words.
For each slot also give ${FIT_RULE} And "threads" (the thread ids it serves: "mission" = the road to 100 talks, "craft" = mastering real estate bookkeeping, "evolution" = building an exceptional firm) and "score": ${SCORE_RULE}
Plain words, 5th-grade reading level.\nFACTS: "facts" is Tom's own account of the situation. Every idea must stay true to it (places, what broke, what he has, the money range he gave); never contradict it or add details it does not have. Return only the requested JSON.`;

const jsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["arc", "slots"],
  properties: {
    arc: { type: "string" },
    slots: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["title", "idea", "fit", "videoId", "threads", "score"],
        properties: { title: { type: "string" }, idea: { type: "string" }, fit: { type: "string" }, videoId: { type: "string" }, threads: THREADS_SCHEMA, score: { type: "integer" } },
      },
    },
  },
} as const;

/** Johnny's draft of the eight slots. Keeps any slot that already has a video linked, and never invents a video id. */
export async function draftJourney(
  input: { title: string; question: string; destination: string; background?: string; videos: { id: string; title: string }[]; current: Journey },
  fetcher: typeof fetch = fetch,
): Promise<Journey> {
  const answer = await askJson(
    {
      instructions: GUIDANCE,
      input: JSON.stringify({ storyline: input.title, question: input.question, goingTo: input.destination, facts: input.background ?? "", videos: input.videos.slice(0, 20) }),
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
  const parsed = z
    .object({
      arc: z.string().default(""),
      slots: z.array(z.object({ title: z.string().default(""), idea: z.string(), fit: z.string().default(""), videoId: z.string().default(""), threads: z.array(z.string()).default([]), score: z.number().nullable().default(null) })),
    })
    .safeParse(json);
  if (!parsed.success) throw new Error("Johnny's answer was missing parts. Try again.");
  const known = new Set(input.videos.map((video) => video.id));
  const used = new Set(input.current.slots.flatMap((slot) => slot.planId ?? []));
  return {
    arc: parsed.data.arc.replace(/\s+/g, " ").trim().slice(0, 300),
    slots: STAGES.map((_, at) => {
      const now = input.current.slots[at];
      if (now?.planId) return now; // a linked video stays where Tom put it
      const draft = parsed.data.slots[at];
      const videoId = draft && known.has(draft.videoId) && !used.has(draft.videoId) ? draft.videoId : null;
      if (videoId) used.add(videoId);
      return {
        title: cleanTitle(draft?.title),
        input: now?.input ?? "", // Tom's own words stay with the slot through a redraft
        fit: cleanFit(draft?.fit),
        idea: (draft?.idea ?? "").replace(/\s+/g, " ").trim().slice(0, 400),
        planId: videoId,
        suggestion: null,
        threads: cleanThreads(draft?.threads),
        score: cleanScore(draft?.score),
      };
    }),
  };
}

type StoryInput = { title: string; question: string; destination: string; background?: string };

const RULES = `Stay true to "facts", Tom's own account (never contradict it or add details it does not have). Describe actions and the open question at stake, NEVER outcomes: no counts of clients, no money amounts, nothing that worked or failed, no hardship that did not happen, never the firm's own money trouble as the story. One or two plain sentences, 5th-grade reading level, what it means for a real estate investor.`;

function cleanIdea(value: unknown): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, 400) : "";
}

/** Re-roll one slot (Tom, 2026-12-06): a fresh idea for that stage that fits the others. */
export type SlotRead = {
  title: string;
  idea: string;
  fit: string;
  threads: Thread[];
  score: number | null;
  /** A rewrite only: how it answers what kept the old version's goal score down (Tom, 2026-12-06), or that it does not. */
  why?: string;
};

/**
 * Re-roll one slot, or rewrite it from Tom's direction (note; Tom, 2026-12-06: "start at the beginning, when I bought
 * the vehicle"). Tom's direction is fact and wins over the old idea.
 */
export async function rerollSlot(input: StoryInput & { journey: Journey; index: number; note?: string; angle?: string }, fetcher: typeof fetch = fetch): Promise<SlotRead> {
  const stage = STAGES[input.index];
  const answer = await askJson(
    {
      instructions: `You are Johnny, the showrunner for Tom's YouTube channel The Real Estate Bookkeeper (goal: 100 speaking engagements to real estate investors). A storyline is told as a hero's journey of eight videos. Write a NEW, different video idea for stage ${input.index + 1}, "${stage.name}" (${stage.plain}), that fits between the slots around it and moves toward "goingTo". If "tomsDirection" is given, the episode MUST follow it: it is Tom's own account and choice, treat what it states as fact, and build the episode from it (it may move the story's starting point; the other slots will be updated after). If "improvement" is given, apply it: it is a change of angle or framing that raises the score, never new facts. "currentGoalFit" says why the current version scored "currentScore" on the business goal: the new version must fix that problem. Give "why": ONE plain sentence naming exactly how the new version fixes what currentGoalFit says is wrong; if it does not, say so honestly. Score the new version on the same scale; if the idea is about the same as "replacing", its score must stay within 5 points of currentScore. ${RULES} Also give "title" (a working YouTube title under 50 characters), ${FIT_RULE} "threads" (ids: "mission", "craft", "evolution") and "score": ${SCORE_RULE} The idea is ONE sentence. Return only the requested JSON.`,
      input: JSON.stringify({
        storyline: input.title,
        question: input.question,
        goingTo: input.destination,
        facts: input.background ?? "",
        slots: input.journey.slots.map((slot, at) => ({ stage: STAGES[at].name, idea: slot.idea })),
        replacing: input.journey.slots[input.index]?.idea ?? "",
        currentGoalFit: input.journey.slots[input.index]?.fit ?? "",
        currentScore: input.journey.slots[input.index]?.score ?? null,
        // Tom's direction now, else what he said for this episode before: always his facts.
        tomsDirection: (input.note || input.journey.slots[input.index]?.input || "").slice(0, 2000),
        improvement: (input.angle ?? "").slice(0, 600),
      }),
      schema: {
        type: "object",
        additionalProperties: false,
        required: ["title", "idea", "fit", "why", "threads", "score"],
        properties: { title: { type: "string" }, idea: { type: "string" }, fit: { type: "string" }, why: { type: "string" }, threads: THREADS_SCHEMA, score: { type: "integer" } },
      },
      name: "journey_reroll",
      maxTokens: 600,
    },
    fetcher,
  );
  let read: SlotRead = { title: "", idea: "", fit: "", threads: [], score: null };
  try {
    const json = JSON.parse(answer.raw) as { title?: unknown; idea?: unknown; fit?: unknown; why?: unknown; threads?: unknown; score?: unknown };
    read = { title: cleanTitle(json.title), idea: cleanIdea(json.idea), fit: cleanFit(json.fit), why: cleanFit(json.why), threads: cleanThreads(json.threads), score: cleanScore(json.score) };
  } catch {
    // handled below
  }
  if (!read.idea) throw new Error("Johnny did not write a new idea. Try again.");
  const slot = input.journey.slots[input.index];
  if (slot?.idea && slot.fit && slot.score !== null) return { ...read, ...(await judgeRewrite({ old: slot, next: read }, fetcher)) };
  return read;
}

/**
 * A separate check on a rewrite (Tom, 2026-12-06: "explain how this new version addresses the rationale of the low
 * score"): does it fix what kept the old version's goal score down? The writer grades itself up, so this call does
 * the scoring, and the code holds it to its answer: "no" keeps the old score, "partly" adds at most 20.
 */
async function judgeRewrite(input: { old: Slot; next: SlotRead }, fetcher: typeof fetch): Promise<Pick<SlotRead, "why" | "score">> {
  const old = input.old.score ?? 0;
  try {
    const answer = await askJson(
      {
        instructions: `You check rewrites for Tom's YouTube channel The Real Estate Bookkeeper (goal: 100 speaking engagements to real estate investors; viewer: Mr. Property Owner, a real estate investor). The old episode scored ${old}/100 on that goal for the reason in "oldReason". Decide whether the new episode fixes that reason: "fixes" is "yes" (the reason no longer applies), "partly", or "no" (same problem, even if reworded). Be strict: new wording of the same events with no lesson for Mr. Property Owner is "no". Give "why": ONE plain sentence naming what in the new episode fixes the reason, or what still does not. Give "score": the new episode's goal score, 0-100, on the same scale. Return only the requested JSON.`,
        input: JSON.stringify({ oldEpisode: input.old.idea, oldReason: input.old.fit, oldScore: old, newEpisode: input.next.idea, newTitle: input.next.title }),
        schema: {
          type: "object",
          additionalProperties: false,
          required: ["fixes", "why", "score"],
          properties: { fixes: { type: "string", enum: ["yes", "partly", "no"] }, why: { type: "string" }, score: { type: "integer" } },
        },
        name: "journey_judge",
        maxTokens: 300,
      },
      fetcher,
    );
    const json = JSON.parse(answer.raw) as { fixes?: unknown; why?: unknown; score?: unknown };
    const said = cleanScore(json.score) ?? old;
    const score = json.fixes === "yes" ? said : json.fixes === "partly" ? Math.min(said, old + 20) : Math.min(said, old + 5);
    return { why: cleanFit(json.why) || input.next.why, score: Math.max(0, Math.min(100, score)) };
  } catch {
    // The check failed: no claim of a better score.
    return { why: input.next.why, score: Math.min(input.next.score ?? old, old) };
  }
}

/**
 * Improve (Tom, 2026-12-06): what holds an episode's goal score back, then six fixes, each tagged. "client": make it
 * real client work for real estate investors (onboarding, fixing books, filing taxes), which needs Tom's real events.
 * "metaphor": keep the story and frame it as a parallel to investor bookkeeping, tax, working with a bookkeeper, or the
 * firm.
 */
export type SlotFix = { kind: "client" | "metaphor"; label: string; change: string; expected: number | null };
export type SlotFixes = { holdsBack: string; fixes: SlotFix[] };

// Six fixes, each tagged; Johnny picks the mix, all metaphors when the episode suits it (Tom, 2026-12-06).
const FIX_ITEMS = {
  type: "array",
  items: {
    type: "object",
    additionalProperties: false,
    required: ["kind", "label", "change", "expected"],
    properties: { kind: { type: "string", enum: ["client", "metaphor"] }, label: { type: "string" }, change: { type: "string" }, expected: { type: "integer" } },
  },
};

export async function suggestSlotFixes(input: StoryInput & { journey: Journey; index: number }, fetcher: typeof fetch = fetch): Promise<SlotFixes> {
  const stage = STAGES[input.index];
  const slot = input.journey.slots[input.index];
  const answer = await askJson(
    {
      instructions: `You are Johnny, the showrunner for Tom's YouTube channel The Real Estate Bookkeeper. The business goal: 100 speaking engagements to real estate investors; the viewer is "Mr. Property Owner", a real estate investor. This episode (stage ${input.index + 1}, "${stage.name}": ${stage.plain}) scored ${slot?.score ?? "unscored"} out of 100 on how much it moves that goal. Give "holdsBack": ONE plain sentence on the biggest thing keeping the score down. Then "fixes": exactly 6, each with "kind" ("client" or "metaphor"), "label" (2 to 5 words), "change" (one or two plain sentences saying exactly how the episode changes) and "expected" (the score you expect after it, 0-100, honest).
Choose the mix for THIS episode: when its events lend themselves to a metaphor, all 6 may be metaphors; use "client" only where real client work truly grows out of the episode. Best first.
A "client" fix makes the episode directly about Tom's real work for real estate investors, grown out of THIS episode's own events and "tomsInput": find the client work inside or right beside what happens in it (the client he was on the way to, the client work that keeps the firm going while this happens, the client whose problem looks like this one, what he did for a client that day). Kinds of work: onboarding a client, fixing a client's books, a client's taxes, a month-end close, catching a costly mistake. Each "change" must name the link to this episode's events in plain words; client work that could sit in any episode is wrong. Direct fixes show real work, never a comparison ("like", "parallel", "just as"): comparisons are "metaphor" fixes. Say it as something for Tom to confirm or supply ("if a client's books were waiting when the truck died..."), never as something that happened: no invented clients, names, numbers or outcomes.
A "metaphor" fix keeps THIS episode's real events and use them as a metaphor for something Mr. Property Owner deals with: his bookkeeping, taxes, cash flow, rental property upkeep, working with a bookkeeper, or how Tom's firm works. Name the parallel plainly, in this story's own terms (the shape, not words to copy: "a roof leak you put off is like an expense you never sorted: small now, costly at tax time").
Use only what happens in THIS episode ("episode", "tomsInput"). "facts" covers the whole storyline, mostly later episodes: use it only to stay true, never to pull a later event (a breakdown, a repair) into this episode. Never contradict "facts" or "tomsInput". No money amounts. 5th-grade words. Return only the requested JSON.`,
      input: JSON.stringify({
        storyline: input.title,
        question: input.question,
        goingTo: input.destination,
        facts: input.background ?? "",
        episode: { title: slot?.title ?? "", idea: slot?.idea ?? "", goalFit: slot?.fit ?? "", score: slot?.score ?? null },
        tomsInput: slot?.input ?? "",
      }),
      schema: {
        type: "object",
        additionalProperties: false,
        required: ["holdsBack", "fixes"],
        properties: { holdsBack: { type: "string" }, fixes: FIX_ITEMS },
      },
      name: "journey_improve",
      maxTokens: 1400,
    },
    fetcher,
  );
  const line = (value: unknown, max: number) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "");
  const list = (value: unknown): SlotFix[] =>
    (Array.isArray(value) ? (value as { kind?: unknown; label?: unknown; change?: unknown; expected?: unknown }[]) : [])
      .map((fix): SlotFix => ({ kind: fix?.kind === "client" ? "client" : "metaphor", label: line(fix?.label, 60), change: line(fix?.change, 400), expected: cleanScore(fix?.expected) }))
      .filter((fix) => fix.label && fix.change)
      .slice(0, 6)
      .sort((a, b) => (b.expected ?? -1) - (a.expected ?? -1)); // best first
  try {
    const json = JSON.parse(answer.raw) as { holdsBack?: unknown; fixes?: unknown };
    const out = { holdsBack: line(json.holdsBack, 300), fixes: list(json.fixes) };
    if (out.fixes.length) return out;
  } catch {
    // handled below
  }
  throw new Error("Johnny could not suggest fixes. Try again.");
}

/** Threads and score for slots whose idea changed by hand or by an applied suggestion. Missing ones come back null. */
export async function rateSlots(input: StoryInput & { journey: Journey; indices: number[] }, fetcher: typeof fetch = fetch): Promise<Map<number, Omit<SlotRead, "idea">>> {
  const out = new Map<number, Omit<SlotRead, "idea">>();
  if (!input.indices.length) return out;
  const answer = await askJson(
    {
      instructions: `You are Johnny, the showrunner for Tom's YouTube channel The Real Estate Bookkeeper (goal: 100 speaking engagements to real estate investors). For each listed slot of this storyline's hero's journey, give "title" (a working YouTube title for that video, under 50 characters, specific and honest), ${FIT_RULE} "threads" (ids: "mission" = the road to 100 talks, "craft" = mastering real estate bookkeeping, "evolution" = building an exceptional firm) and "score": ${SCORE_RULE} Return one entry per listed slot, in the same order. Return only the requested JSON.`,
      input: JSON.stringify({
        storyline: input.title,
        goingTo: input.destination,
        slots: input.indices.map((at) => ({ slot: at + 1, stage: STAGES[at].name, idea: input.journey.slots[at]?.idea ?? "" })),
      }),
      schema: {
        type: "object",
        additionalProperties: false,
        required: ["slots"],
        properties: {
          slots: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["title", "fit", "threads", "score"],
              properties: { title: { type: "string" }, fit: { type: "string" }, threads: THREADS_SCHEMA, score: { type: "integer" } },
            },
          },
        },
      },
      name: "journey_rate",
      maxTokens: 600,
    },
    fetcher,
  );
  try {
    const json = JSON.parse(answer.raw) as { slots?: { title?: unknown; fit?: unknown; threads?: unknown; score?: unknown }[] };
    input.indices.forEach((at, position) => {
      const row = json.slots?.[position];
      if (row) out.set(at, { title: cleanTitle(row.title), fit: cleanFit(row.fit), threads: cleanThreads(row.threads), score: cleanScore(row.score) });
    });
  } catch {
    // no ratings: the slots keep their old ones
  }
  return out;
}

/**
 * After one slot changed: Johnny suggests updates to the other slots so the journey stays cohesive (Tom, 2026-12-06).
 * Optional: Tom applies or dismisses them. Slots with a video, and the changed slot, never get a suggestion; a slot
 * that still fits gets none.
 */
export async function suggestCohesion(input: StoryInput & { journey: Journey; changed: number }, fetcher: typeof fetch = fetch): Promise<(string | null)[]> {
  const answer = await askJson(
    {
      instructions: `You are Johnny, the showrunner for Tom's YouTube channel The Real Estate Bookkeeper (goal: 100 speaking engagements to real estate investors). A storyline is told as a hero's journey of eight videos. Tom just changed slot ${input.changed + 1} ("${STAGES[input.changed].name}"). Read the whole journey and, so it reads as one connected story, suggest a rewrite ONLY for slots that no longer fit (they contradict the changed slot, repeat it, or lose the thread). If the change moves where the story starts (an earlier beginning) or where it is heading, the stages after it must flow from the new beginning: re-sequence them so each stage builds on the one before (e.g. a new "ordinary world" about buying the vehicle means "the call" is the breakdown, and later stages shift accordingly). For every other slot give "". Never touch slot ${input.changed + 1} or any slot marked "hasVideo". ${RULES} Return exactly eight entries in "suggestions", in order. Return only the requested JSON.`,
      input: JSON.stringify({
        storyline: input.title,
        question: input.question,
        goingTo: input.destination,
        facts: input.background ?? "",
        slots: input.journey.slots.map((slot, at) => ({ slot: at + 1, stage: STAGES[at].name, idea: slot.idea, hasVideo: Boolean(slot.planId) })),
      }),
      schema: { type: "object", additionalProperties: false, required: ["suggestions"], properties: { suggestions: { type: "array", items: { type: "string" } } } },
      name: "journey_cohesion",
      maxTokens: 1500,
    },
    fetcher,
  );
  let raw: unknown[] = [];
  try {
    const parsed = JSON.parse(answer.raw) as { suggestions?: unknown };
    raw = Array.isArray(parsed.suggestions) ? parsed.suggestions : [];
  } catch {
    raw = [];
  }
  return STAGES.map((_, at) => {
    const slot = input.journey.slots[at];
    const idea = cleanIdea(raw[at]);
    if (at === input.changed || slot.planId || !idea || idea === slot.idea) return null;
    return idea;
  });
}
