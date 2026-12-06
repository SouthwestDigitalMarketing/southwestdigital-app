import { z } from "zod";
import { askJson } from "./llm";
import { DEFAULT_CTA, INTRO_LINE } from "./plan-guidance";
import { IDEA_PLAYLISTS, SHOW_GUIDANCE } from "./show-guidance";
import { saysThumbnail } from "./plan";
import type { PhaseEstimate } from "./phases";
import type { VideoReview } from "./review";
import { reviewItemsFor } from "./scores";

/**
 * Improve idea and Improve hook (Tom, 2026-12-05: "a way to improve our scores from their relevant screens"). One
 * model call reads the brain dump (Idea) or the picked title option (Hook) and returns why the score is where it is
 * plus 2-3 fix cards Tom takes or skips. Script keeps its own Analyze call (script-analyze.ts) in the same sheet.
 *
 * Reasons come from real data first: ripley's review of the finished cut, else the saved estimate's note, else the
 * model's own read (the route decides; see knownReasons).
 */

export const IMPROVE_PHASES = ["idea", "hook"] as const;
export type ImprovePhase = (typeof IMPROVE_PHASES)[number];

export const HOOK_FIELDS = ["title", "thumbnail", "firstLine"] as const;
export type HookField = (typeof HOOK_FIELDS)[number];
export const HOOK_FIELD_LABEL: Record<HookField, string> = { title: "TITLE", thumbnail: "THUMBNAIL WORDS", firstLine: "FIRST LINE" };

export const IDEA_KINDS = ["fit", "angle", "question", "story", "payoff"] as const;
export type IdeaKind = (typeof IDEA_KINDS)[number];
export const IDEA_KIND_LABEL: Record<IdeaKind, string> = { fit: "FIT TO THE GOAL", angle: "ANGLE", question: "THE QUESTION", story: "STORY MOMENT", payoff: "PAYOFF" };

/**
 * The idea score's five parts, 20 points each (Tom, 2026-12-06: "at every step ... ensure that we're building a video
 * that will progress us towards our overarching business goal"). Fit comes first: polish cannot fix an idea that does
 * not serve the goal.
 */
export const IDEA_PARTS = IDEA_KINDS;
export type IdeaParts = Partial<Record<IdeaKind, number>>;
export const IDEA_PART_LABEL: Record<IdeaKind, string> = { fit: "Fit", angle: "Angle", question: "Question", story: "Story", payoff: "Payoff" };
/** Fit under this (of 20) means the idea does not serve the goal yet. */
export const FIT_LOW = 12;

/** A short fingerprint of a brain dump, so a saved idea score is shown only for the words it scored. */
export function ideaKey(text: string): string {
  const clean = text.replace(/\s+/g, " ").trim();
  let hash = 5381;
  for (let i = 0; i < clean.length; i++) hash = ((hash << 5) + hash + clean.charCodeAt(i)) | 0;
  return `${clean.length}-${(hash >>> 0).toString(36)}`;
}

export const improveCardSchema = z.object({
  id: z.string().min(1).max(20),
  /** Hook: the field it rewrites (title, thumbnail, firstLine). Idea: angle, question, story or payoff. */
  target: z.string().min(1).max(20),
  /** Short label in capitals for the card's corner. */
  where: z.string().min(1).max(40),
  title: z.string().min(1).max(120),
  /** Hook: the field's words now. Idea: an exact quote from the brain dump it replaces, or "" to add a new line. */
  before: z.string().max(2000),
  after: z.string().min(1).max(2000),
  points: z.number().int().min(1).max(15),
  who: z.string().min(1).max(80),
});
export type ImproveCard = z.infer<typeof improveCardSchema>;

export const REASON_SOURCES = ["review", "estimate", "johnny"] as const;
export type ReasonSource = (typeof REASON_SOURCES)[number];
export type ImproveReason = { text: string; source: ReasonSource };

/** What POST /api/showrunner/improve returns. */
export type ImproveResult = {
  phase: ImprovePhase;
  /** The score the sheet starts from ("Why it's at N"): the score bar's number when there is one, else the model's estimate. */
  score: number;
  /** True when [score] is ripley's real score from the finished cut. */
  real: boolean;
  reasons: ImproveReason[];
  cards: ImproveCard[];
  /** The model's own estimate for this part (0-100). */
  estimate: number;
  /** Idea only: the five parts of 20 (IDEA_PARTS). */
  parts?: IdeaParts;
  model: string;
  at: string;
};

// ---------------------------------------------------------------------------------------------------------------
// Live score and applying cards (pure; the sheet and the tests use them)
// ---------------------------------------------------------------------------------------------------------------

const cap = (value: number) => Math.max(0, Math.min(100, Math.round(value)));

/** The score after taking [taken] cards: each adds its points. */
export function liveImproveScore(base: number, cards: ImproveCard[], taken: ReadonlySet<string>): number {
  return cap(base + cards.reduce((sum, card) => sum + (taken.has(card.id) ? card.points : 0), 0));
}

/**
 * Taking a Hook card un-takes any other card for the same field (two new titles cannot both win). Idea cards stack.
 */
export function toggleTaken(cards: ImproveCard[], taken: ReadonlySet<string>, id: string, exclusive: boolean): Set<string> {
  const next = new Set(taken);
  if (next.has(id)) {
    next.delete(id);
    return next;
  }
  const card = cards.find((c) => c.id === id);
  if (!card) return next;
  if (exclusive) for (const other of cards) if (other.target === card.target) next.delete(other.id);
  next.add(id);
  return next;
}

export type HookOption = { title: string; thumbnail: string; firstLine: string };

/** The picked option with the taken cards' new words in place. */
export function buildHookOption(option: HookOption, cards: ImproveCard[], taken: ReadonlySet<string>): HookOption {
  const out = { ...option };
  for (const card of cards) {
    if (!taken.has(card.id) || !(HOOK_FIELDS as readonly string[]).includes(card.target)) continue;
    out[card.target as HookField] = card.after;
  }
  return out;
}

function fold(text: string): string {
  return text.replace(/[’‘]/g, "'").replace(/[“”]/g, '"').toLowerCase();
}

function locate(text: string, quote: string): number {
  if (!quote) return -1;
  const exact = text.indexOf(quote);
  return exact >= 0 ? exact : fold(text).indexOf(fold(quote));
}

export const CONCEPT_MAX = 50000;

/** The brain dump with the taken Idea cards in: a card with a quote replaces it, else its words go on a new line. */
export function applyIdeaCards(concept: string, cards: ImproveCard[], taken: ReadonlySet<string>): string {
  let text = concept;
  for (const card of cards) {
    if (!taken.has(card.id)) continue;
    const where = locate(text, card.before);
    if (card.before && where >= 0) text = `${text.slice(0, where)}${card.after}${text.slice(where + card.before.length)}`;
    else text = `${text.trimEnd()}\n\n${card.after}`;
  }
  return text.trim().slice(0, CONCEPT_MAX);
}

// ---------------------------------------------------------------------------------------------------------------
// Reasons from real data
// ---------------------------------------------------------------------------------------------------------------

/** Review items (ripley's scorecard) as reasons: the ones that lost points, biggest loss first. */
export function reviewReasons(items: { title: string; points: number; max: number; reason: string }[], most = 4): ImproveReason[] {
  return items
    .filter((item) => item.points < item.max)
    .sort((a, b) => b.max - b.points - (a.max - a.points))
    .slice(0, most)
    .map((item) => {
      const why = item.reason || "Lost points.";
      return { text: (item.title ? `${item.title}: ${why}` : why).slice(0, 300), source: "review" as const };
    });
}

/** Real reasons first (review, then the saved estimate's note), topped up by the model's own read, 2-4 in all. */
export function mergeReasons(known: ImproveReason[], model: string[], most = 4): ImproveReason[] {
  const out = known.slice(0, most);
  // Two or more real reasons stand alone; fewer are topped up with the model's read to three.
  const target = known.length >= 2 ? out.length : Math.min(3, most);
  for (const text of model) {
    if (out.length >= target) break;
    const clean = text.trim().slice(0, 300);
    if (clean && !out.some((r) => r.text === clean)) out.push({ text: clean, source: "johnny" });
  }
  return out;
}

/** The Hook's real reasons: ripley's scorecard items that lost points, else the saved estimate's note. */
export function knownHookReasons(review: VideoReview | null, estimate: PhaseEstimate): ImproveReason[] {
  if (review) {
    const reasons = reviewReasons(reviewItemsFor(review, "hook"));
    if (reasons.length) return reasons;
  }
  const note = estimate.notes?.hook?.trim();
  return note ? [{ text: note, source: "estimate" }] : [];
}

// ---------------------------------------------------------------------------------------------------------------
// The model call
// ---------------------------------------------------------------------------------------------------------------

/** The scorecard line, shared by both prompts (SHOW_GUIDANCE does not carry it). */
const SCORECARD = `THE SCORECARD (100 points): Title and thumbnail 30, Opening 35, Middle and end 35. Every video: cold open with the reveal first, title screen, Tom's fixed intro line ("${INTRO_LINE}"), the content, one call to action near the close ("${DEFAULT_CTA}"), a mid-video Pitch and a Watch next at the end.`;

/** Improve hook's picture of the channel (playlists as the Spark phase uses them, show-guidance.ts). */
const CHANNEL = `Tom's YouTube channel is The Real Estate Bookkeeper. Tom runs a small bookkeeping firm in Conroe, Texas and is growing it into a national real estate bookkeeping brand. He films alone on his phone, talking to camera, plus his own b-roll.
WHAT THE VIDEOS ARE FOR: get Tom onto stages in front of real estate investors (the goal: 100 talks) and win clients. The main viewer is a landlord or real estate investor who needs a bookkeeper (prospects first: show what working with us is like and how easy it is). The second viewer is a bookkeeper growing a firm (an inside look at how we do it). Speak to the viewer's problem or goal, never to Tom's week.
THE SHOW: character-driven. Tom is the character; the goal is 100 speaking engagements to real estate investors, told through three threads: The Mission (the road to 100 talks), The Craft (mastering real estate bookkeeping), The Evolution (building an exceptional firm). Playlists: ${IDEA_PLAYLISTS.map((p) => `"${p}"`).join(", ")}. Each video answers one clear question, with stakes, an obstacle, the answer and a payoff.
${SCORECARD}
RULES: never invent facts, client results, prices or numbers (use "[our number]" for a number Tom must pull). No client names. Never imply Tom answers the phone himself. Plain words, short sentences, 5th-grade reading level, in Tom's voice (clear, candid, practical, a little self-deprecating).`;

/** Improve idea works from the same picture of the show as the Spark phase (show-guidance.ts), plus the scorecard. */
export const IDEA_GUIDANCE = `You are Johnny, the showrunner. Tom typed a brain dump for his next video. Before he taps Plan it, make the idea stronger.
${SHOW_GUIDANCE}
${SCORECARD}

Rate the idea in five parts, each 0-20 ("parts"), honest and strict (most rough ideas land 8-14 per part):
- "fit": does it move the business goal? Would it make a real estate investor more likely to hire us, or an event organizer more likely to book Tom to speak? Is it for landlords and investors (not other bookkeepers)? Does it clearly serve The Mission, The Craft or The Evolution? Never reward the firm's own money trouble or generic business advice.
- "angle": a sharp, specific position from the investor's side.
- "question": one clear question the video answers, the way an investor would ask it.
- "story": a real story or character moment that carries the point.
- "payoff": a payoff saved for the end, ideally one you can SEE.
"score" is the sum of the five parts (0-100).
"reasons": 2 to 4 short lines on what holds it back most (plain words, under 20 words each). If fit is under ${FIT_LOW}, the first reason says plainly why it does not serve the goal.
"cards": 2 or 3 fixes for the LOWEST parts, best first. If fit is under ${FIT_LOW}, the first card is a "fit" card: the same real event retold from the investor's side, if there is an honest way; if there is none, its "after" says so plainly and suggests telling Johnny about another event. Each card is one of:
- "fit": an angle that ties the idea to the goal (investor-facing, serves a thread).
- "angle": a sharper angle aimed at the landlord or investor viewer (their money, time, taxes, peace of mind).
- "question": the one clear question the video answers, said the way a landlord would ask it.
- "story": a story or character moment from Tom's real work week that carries the point (only from what Tom wrote; if he gave none, ask for one in his words, e.g. "Tell the time a client's books ... [what happened]").
- "payoff": the payoff the video saves for the end.
For each card: "before" is an EXACT quote copied character for character from the brain dump that this replaces, or "" to add it as a new line. "after" is the new words written as Tom's own brain-dump note (1-3 sentences). "points" is how much it lifts the idea's strength (1-15, honest). "title" says what it does in under 8 words. "who": "Johnny".
Return only the requested JSON.`;

export const HOOK_GUIDANCE = `You are Johnny, the showrunner, with the packaging editor. Tom picked a title option for his next video: a title, thumbnail words and a first line (the cold-open sentence). Make it score higher on the scorecard's Title and thumbnail section.
${CHANNEL}

PACKAGING RULES: title under 50 characters, a strong specific position (not mild), honest, no clickbait. Thumbnail words: 3 or 4 words as "LINE ONE / LINE TWO" (line one 1-2 words); they ADD to the title (the emotional hook for the same subject), never repeat it, and name a thing (a process, a mistake, a number) over a vague feeling. Title and thumbnail are about the SAME subject. The first line confirms the title at once, goes further, and must contain the thumbnail words in the same order (other words may sit between them).

Rate the current option 0-100 ("score") as a percent of the 30 packaging points. Be honest and strict.
"reasons": 2 to 4 short lines saying what costs the most points (plain words, under 20 words each).
"cards": 2 or 3 fixes, best first. Each card rewrites ONE field: "field" is "title", "thumbnail" or "firstLine"; "after" is the whole new value of that field. A thumbnail card must use words that are already in the first line, in order, unless you also give a firstLine card that says them. "points" is how much it lifts the score (1-15, honest). "title" says what the fix does in under 8 words. "who": "Johnny" or "Packaging editor".
If ALLOWED_FIELDS leaves out firstLine, the video is already filmed: never give a firstLine card.
Return only the requested JSON.`;

const str = { type: "string" } as const;
const int = { type: "integer" } as const;

export const ideaJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["score", "parts", "reasons", "cards"],
  properties: {
    score: int,
    parts: {
      type: "object",
      additionalProperties: false,
      required: [...IDEA_KINDS],
      properties: Object.fromEntries(IDEA_KINDS.map((kind) => [kind, int])),
    },
    reasons: { type: "array", items: str },
    cards: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["kind", "title", "before", "after", "points", "who"],
        properties: { kind: { type: "string", enum: [...IDEA_KINDS] }, title: str, before: str, after: str, points: int, who: str },
      },
    },
  },
} as const;

export const hookJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["score", "reasons", "cards"],
  properties: {
    score: int,
    reasons: { type: "array", items: str },
    cards: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["field", "title", "after", "points", "who"],
        properties: { field: { type: "string", enum: [...HOOK_FIELDS] }, title: str, after: str, points: int, who: str },
      },
    },
  },
} as const;

const rawIdea = z.object({
  score: z.number(),
  parts: z.record(z.string(), z.number()).optional(),
  reasons: z.array(z.string()),
  cards: z.array(z.object({ kind: z.enum(IDEA_KINDS), title: z.string(), before: z.string(), after: z.string(), points: z.number(), who: z.string() })),
});
const rawHook = z.object({
  score: z.number(),
  reasons: z.array(z.string()),
  cards: z.array(z.object({ field: z.enum(HOOK_FIELDS), title: z.string(), after: z.string(), points: z.number(), who: z.string() })),
});

const clampInt = (value: number, min: number, max: number) => Math.max(min, Math.min(max, Math.round(value)));

function parseRaw<T>(schema: z.ZodType<T>, raw: string): T {
  try {
    return schema.parse(JSON.parse(raw));
  } catch {
    throw new Error("Johnny sent back notes that did not fit. Try again.");
  }
}

export type ModelRead = { score: number; reasons: string[]; cards: ImproveCard[]; parts?: IdeaParts };

function cleanReasons(reasons: string[]): string[] {
  return reasons.map((r) => r.trim().slice(0, 300)).filter(Boolean).slice(0, 4);
}

function finishCard(fields: Omit<ImproveCard, "id">, index: number): ImproveCard | null {
  const parsed = improveCardSchema.safeParse({ ...fields, id: `c${index + 1}` });
  return parsed.success ? parsed.data : null;
}

/** The model's Idea JSON: up to 3 cards, quotes that are not in the brain dump become "add a new line" cards. */
export function ideaRead(raw: string, concept: string): ModelRead {
  const data = parseRaw(rawIdea, raw);
  const cards: ImproveCard[] = [];
  for (const card of data.cards) {
    const after = card.after.trim();
    if (!after) continue;
    const before = card.before && locate(concept, card.before) >= 0 ? card.before : "";
    const done = finishCard(
      {
        target: card.kind,
        where: IDEA_KIND_LABEL[card.kind],
        title: card.title.trim().slice(0, 120) || "Make the idea stronger",
        before: before.slice(0, 2000),
        after: after.slice(0, 2000),
        points: clampInt(card.points, 1, 15),
        who: card.who.trim().slice(0, 80) || "Johnny",
      },
      cards.length,
    );
    if (done) cards.push(done);
    if (cards.length >= 3) break;
  }
  // The five parts decide the score when the model gave them (its own sum can be off by a few).
  const parts: IdeaParts = {};
  for (const kind of IDEA_KINDS) {
    const value = data.parts?.[kind];
    if (typeof value === "number" && Number.isFinite(value)) parts[kind] = clampInt(value, 0, 20);
  }
  const complete = IDEA_KINDS.every((kind) => parts[kind] !== undefined);
  const score = complete ? IDEA_KINDS.reduce((sum, kind) => sum + (parts[kind] as number), 0) : clampInt(data.score, 0, 100);
  return { score, reasons: cleanReasons(data.reasons), cards, ...(complete ? { parts } : {}) };
}

const OPTION_MAX: Record<HookField, number> = { title: 90, thumbnail: 60, firstLine: 300 };

/**
 * The model's Hook JSON: one card per field at most (the first), only allowed fields, only real changes, values
 * within the option's limits. A thumbnail card whose words the first line does not say is dropped unless a
 * firstLine card in the same answer says them.
 */
export function hookRead(raw: string, option: HookOption, allowed: readonly HookField[]): ModelRead {
  const data = parseRaw(rawHook, raw);
  const byField = new Map<HookField, (typeof data.cards)[number]>();
  for (const card of data.cards) {
    const after = card.after.trim();
    if (!allowed.includes(card.field) || byField.has(card.field) || !after || after.length > OPTION_MAX[card.field]) continue;
    if (after === option[card.field].trim()) continue;
    byField.set(card.field, { ...card, after });
  }
  const thumb = byField.get("thumbnail");
  if (thumb) {
    const line = byField.get("firstLine")?.after ?? option.firstLine;
    if (!saysThumbnail({ thumbnail: thumb.after, firstLine: line })) byField.delete("thumbnail");
  }
  const cards: ImproveCard[] = [];
  // Map order = the model's order (best first).
  for (const [field, card] of byField) {
    const done = finishCard(
      {
        target: field,
        where: HOOK_FIELD_LABEL[field],
        title: card.title.trim().slice(0, 120) || "Sharper packaging",
        before: option[field].slice(0, 2000),
        after: card.after,
        points: clampInt(card.points, 1, 15),
        who: card.who.trim().slice(0, 80) || "Johnny",
      },
      cards.length,
    );
    if (done) cards.push(done);
  }
  return { score: clampInt(data.score, 0, 100), reasons: cleanReasons(data.reasons), cards };
}

export type IdeaAsk = { concept: string; known: string[] };
export type HookAsk = { concept: string; option: HookOption; viewer: string | null; allowed: readonly HookField[]; known: string[] };

/** One call: Johnny reads the brain dump. Throws a plain message on failure. */
export async function readIdea(ask: IdeaAsk, fetcher: typeof fetch = fetch): Promise<ModelRead & { model: string }> {
  const input = JSON.stringify({ brainDump: ask.concept.slice(0, 8000), ...(ask.known.length ? { alreadyKnownProblems: ask.known } : {}) });
  const { raw, model } = await askJson({ instructions: IDEA_GUIDANCE, input, schema: ideaJsonSchema, name: "improve_idea", maxTokens: 3000 }, fetcher);
  return { ...ideaRead(raw, ask.concept), model };
}

/** One call: Johnny and the packaging editor read the picked option. Throws a plain message on failure. */
export async function readHook(ask: HookAsk, fetcher: typeof fetch = fetch): Promise<ModelRead & { model: string }> {
  const input = JSON.stringify({
    brainDump: ask.concept.slice(0, 4000),
    ...(ask.viewer ? { viewer: ask.viewer } : {}),
    title: ask.option.title,
    thumbnailWords: ask.option.thumbnail,
    firstLine: ask.option.firstLine,
    ALLOWED_FIELDS: ask.allowed,
    ...(ask.known.length ? { alreadyKnownProblems: ask.known } : {}),
  });
  const { raw, model } = await askJson({ instructions: HOOK_GUIDANCE, input, schema: hookJsonSchema, name: "improve_hook", maxTokens: 3000 }, fetcher);
  return { ...hookRead(raw, ask.option, ask.allowed), model };
}
