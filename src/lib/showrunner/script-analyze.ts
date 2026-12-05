import { z } from "zod";
import { askJson } from "./llm";
import { DEFAULT_CTA, INTRO_LINE } from "./plan-guidance";
import { parseScript, type Script, type ScriptPart } from "./script";

/**
 * The living script on the Script phase (Tom, 2026-12-05): script versions with tracked changes, the required Pitch
 * and Watch next sections, and "Analyze script": three editor voices read the script and return suggestion cards Tom
 * takes or skips, a strength and energy per part, and a score estimate.
 *
 * Storage: ShowrunnerPlan.script stays the current Script (what parseScript and ripley read). Two extra keys ride in
 * the same JSON and are ignored by parseScript: `history` (older versions, oldest first) and `analysis` (the last
 * Analyze result, tied to the version it read by `forAt`). Writes that go through plan/actions.ts (makeScript,
 * editScriptPart) drop both keys, because they save parseScript's output.
 */

// ---------------------------------------------------------------------------------------------------------------
// Stored script: current + history + analysis
// ---------------------------------------------------------------------------------------------------------------

export const HISTORY_MAX = 20;

export const AREAS = ["hook", "open", "body"] as const;
export type Area = (typeof AREAS)[number];

export const EDITORS = ["Story editor", "Cutting editor", "Fresh eyes"] as const;

const level = z.number().int().min(1).max(5);
const pct = z.number().min(0).max(100);

export const partScoreSchema = z.object({ strength: level, energy: level, note: z.string().max(300) });
export type PartScore = z.infer<typeof partScoreSchema>;

export const cardSchema = z.object({
  id: z.string().min(1).max(20),
  /** Index of the part this changes, or -1 for a new part (a missing Pitch or Watch next). */
  part: z.number().int().min(-1).max(11),
  /** Name of the new part when part is -1. */
  newName: z.string().max(80),
  where: z.string().min(1).max(60),
  who: z.string().min(1).max(80),
  area: z.enum(AREAS),
  title: z.string().min(1).max(120),
  before: z.string().max(2000),
  after: z.string().min(1).max(2000),
  points: z.number().int().min(1).max(15),
});
export type SuggestionCard = z.infer<typeof cardSchema>;

export const estimateSchema = z.object({ hook: pct, open: pct, body: pct, total: pct });
export type ScoreEstimate = z.infer<typeof estimateSchema>;

const notesSchema = z.object({ hook: z.string().max(300), open: z.string().max(300), body: z.string().max(300) });

export const analysisSchema = z.object({
  /** The script version (Script.at) this analysis read. */
  forAt: z.string(),
  at: z.string(),
  model: z.string(),
  /** One per part of that version; null for a part changed after the analysis. */
  parts: z.array(partScoreSchema.nullable()).max(12),
  cards: z.array(cardSchema).max(12),
  estimate: estimateSchema,
  notes: notesSchema,
});
export type ScriptAnalysis = z.infer<typeof analysisSchema>;

export type StoredScript = { current: Script; history: Script[]; analysis: ScriptAnalysis | null };

/** Reads ShowrunnerPlan.script with its history and analysis. Never throws; null when there is no script. */
export function parseStoredScript(value: unknown): StoredScript | null {
  const current = parseScript(value);
  if (!current) return null;
  const raw = value as { history?: unknown; analysis?: unknown };
  const history = Array.isArray(raw.history)
    ? raw.history.flatMap((row) => {
        const parsed = parseScript(row);
        return parsed ? [parsed] : [];
      })
    : [];
  const analysis = analysisSchema.safeParse(raw.analysis);
  return { current, history: history.slice(-HISTORY_MAX), analysis: analysis.success ? analysis.data : null };
}

/** The JSON to save in ShowrunnerPlan.script. */
export function storedScriptJson(stored: StoredScript): Script & { history: Script[]; analysis?: ScriptAnalysis } {
  return {
    ...stored.current,
    history: stored.history.slice(-HISTORY_MAX).map((s) => ({ parts: s.parts, at: s.at, model: s.model, ask: s.ask })),
    ...(stored.analysis ? { analysis: stored.analysis } : {}),
  };
}

/**
 * The JSON to save when [next] replaces the whole current script from outside the Script phase (makeScript,
 * editScriptPart, Johnny's rescript): the old version goes into history, so the version switcher keeps working.
 */
export function scriptJsonWithNewVersion(raw: unknown, next: Script): Script & { history: Script[]; analysis?: ScriptAnalysis } {
  const stored = parseStoredScript(raw);
  return storedScriptJson(stored ? withNewVersion(stored, next) : { current: next, history: [], analysis: null });
}

/** Every version, oldest first; the last is current. */
export function scriptVersions(stored: StoredScript): Script[] {
  return [...stored.history, stored.current];
}

/** A new current version; the old one goes into history. Strengths carry over to parts whose words did not change. */
export function withNewVersion(stored: StoredScript, next: Script): StoredScript {
  const analysis = stored.analysis && stored.analysis.forAt === stored.current.at ? carryAnalysis(stored.analysis, stored.current.parts, next) : null;
  return { current: next, history: [...stored.history, stored.current].slice(-HISTORY_MAX), analysis };
}

function carryAnalysis(analysis: ScriptAnalysis, oldParts: ScriptPart[], next: Script): ScriptAnalysis {
  const parts = next.parts.map((part) => {
    const at = oldParts.findIndex((old) => old.say === part.say);
    return at >= 0 ? (analysis.parts[at] ?? null) : null;
  });
  return { ...analysis, forAt: next.at, parts, cards: [] };
}

// ---------------------------------------------------------------------------------------------------------------
// Words, read time, required sections
// ---------------------------------------------------------------------------------------------------------------

export function wordCount(text: string): number {
  return text.trim() ? text.trim().split(/\s+/).length : 0;
}

/** Spoken at about 150 words a minute. */
export const WORDS_PER_MINUTE = 150;

export function readSeconds(parts: ScriptPart[]): number {
  return Math.round((parts.reduce((sum, part) => sum + wordCount(part.say), 0) / WORDS_PER_MINUTE) * 60);
}

export function clock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

const SITE = /realestatebookkeeper\.com/i;
const WATCH_NEXT = /\b(watch|check out|see|click)\b[^.!?]{0,80}\b(video|episode|one)\b|\bnext (video|episode)\b/i;

/** Where the required sections are (part indexes), null when missing. */
export function requiredSections(parts: ScriptPart[]): { pitch: number | null; watchNext: number | null } {
  // The Pitch is a mid-video ad: a part named Pitch, or a beat (not the ending's call to action) selling the site.
  let pitch = parts.findIndex((p) => p.kind !== "intro" && /\bpitch\b/i.test(p.name));
  if (pitch < 0) pitch = parts.findIndex((p) => p.kind === "beat" && SITE.test(p.say));
  let watchNext = parts.findIndex((p) => /watch next/i.test(p.name));
  if (watchNext < 0) watchNext = parts.findIndex((p) => p.kind !== "intro" && WATCH_NEXT.test(p.say));
  return { pitch: pitch < 0 ? null : pitch, watchNext: watchNext < 0 ? null : watchNext };
}

// ---------------------------------------------------------------------------------------------------------------
// Tracked changes
// ---------------------------------------------------------------------------------------------------------------

export type Segment = { op: "same" | "del" | "add"; text: string };

function tokens(text: string): string[] {
  return text.match(/\S+\s*/g) ?? [];
}

/** Word-level changes from before to after (deleted words, then added words, in reading order). */
export function diffWords(before: string, after: string): Segment[] {
  const a = tokens(before);
  const b = tokens(after);
  const key = (t: string) => t.trim();
  // Longest common subsequence table, from the end.
  const rows = a.length + 1;
  const cols = b.length + 1;
  const table = new Uint16Array(rows * cols);
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      table[i * cols + j] = key(a[i]) === key(b[j]) ? table[(i + 1) * cols + j + 1] + 1 : Math.max(table[(i + 1) * cols + j], table[i * cols + j + 1]);
    }
  }
  const out: Segment[] = [];
  const push = (op: Segment["op"], text: string) => {
    const last = out.at(-1);
    if (last && last.op === op) last.text += text;
    else out.push({ op, text });
  };
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (key(a[i]) === key(b[j])) {
      push("same", b[j]);
      i++;
      j++;
    } else if (table[(i + 1) * cols + j] >= table[i * cols + j + 1]) {
      push("del", a[i++]);
    } else {
      push("add", b[j++]);
    }
  }
  while (i < a.length) push("del", a[i++]);
  while (j < b.length) push("add", b[j++]);
  return out;
}

export type PartChange = { part: ScriptPart; segments: Segment[] | null; changed: boolean };

/**
 * Each part of [next] against [previous]: matched by kind and name first, else by position. segments is null for a
 * part that is new in [next]. removed lists previous parts with no match.
 */
export function diffVersions(previous: Script | null, next: Script): { parts: PartChange[]; removed: ScriptPart[] } {
  if (!previous) return { parts: next.parts.map((part) => ({ part, segments: null, changed: false })), removed: [] };
  const used = new Set<number>();
  const match = next.parts.map((part) => {
    const at = previous.parts.findIndex((old, index) => !used.has(index) && old.kind === part.kind && old.name === part.name);
    if (at >= 0) used.add(at);
    return at;
  });
  next.parts.forEach((part, index) => {
    if (match[index] >= 0) return;
    const old = previous.parts[index];
    if (old && !used.has(index) && old.kind === part.kind) {
      match[index] = index;
      used.add(index);
    }
  });
  const parts = next.parts.map((part, index) => {
    const at = match[index];
    if (at < 0) return { part, segments: null, changed: true };
    const old = previous.parts[at];
    if (old.say === part.say) return { part, segments: [{ op: "same" as const, text: part.say }], changed: false };
    return { part, segments: diffWords(old.say, part.say), changed: true };
  });
  return { parts, removed: previous.parts.filter((_, index) => !used.has(index)) };
}

// ---------------------------------------------------------------------------------------------------------------
// Cards: placing, applying, live score
// ---------------------------------------------------------------------------------------------------------------

function fold(text: string): string {
  return text.replace(/[’‘]/g, "'").replace(/[“”]/g, '"').toLowerCase();
}

/** Where [quote] sits in [text] (exact, else ignoring case and curly quotes); -1 when not there. */
export function locate(text: string, quote: string): number {
  if (!quote) return -1;
  const exact = text.indexOf(quote);
  return exact >= 0 ? exact : fold(text).indexOf(fold(quote));
}

/** The live score after taking [taken] cards: each card adds its points to its area; the total moves by a third. */
export function liveScore(base: ScoreEstimate, cards: SuggestionCard[], taken: ReadonlySet<string>): ScoreEstimate {
  const gain: Record<Area, number> = { hook: 0, open: 0, body: 0 };
  for (const card of cards) if (taken.has(card.id)) gain[card.area] += card.points;
  const cap = (value: number) => Math.max(0, Math.min(100, Math.round(value)));
  return {
    hook: cap(base.hook + gain.hook),
    open: cap(base.open + gain.open),
    body: cap(base.body + gain.body),
    total: cap(base.total + (gain.hook + gain.open + gain.body) / 3),
  };
}

const MAX_PARTS = 12;

/** Where a new part goes: Watch next at the very end, a Pitch after the middle beat, anything else before the ending. */
function insertAt(parts: ScriptPart[], name: string): number {
  if (/watch next/i.test(name)) return parts.length;
  const beats = parts.flatMap((p, index) => (p.kind === "beat" ? [index] : []));
  if (/pitch/i.test(name) && beats.length) return beats[Math.floor((beats.length - 1) / 2)] + 1;
  const end = parts.findIndex((p) => p.kind === "end");
  return end >= 0 ? end : parts.length;
}

/**
 * The script with the taken cards applied, as a new version. A card whose words are no longer there (an earlier card
 * changed them) or that would pass 12 parts is skipped and reported.
 */
export function applyCards(
  script: Script,
  cards: SuggestionCard[],
  taken: ReadonlySet<string>,
  at = new Date().toISOString(),
): { script: Script; applied: string[]; skipped: string[] } {
  const chosen = cards.filter((card) => taken.has(card.id));
  // Edits first, by the original part index, then new parts (indexes shift once parts are inserted).
  let parts = script.parts.map((p) => ({ ...p }));
  const applied: string[] = [];
  const skipped: string[] = [];
  for (const card of chosen.filter((c) => c.part >= 0)) {
    const part = parts[card.part];
    const where = part && part.kind !== "intro" ? locate(part.say, card.before) : -1;
    if (!part || where < 0) {
      skipped.push(card.id);
      continue;
    }
    const say = `${part.say.slice(0, where)}${card.after}${part.say.slice(where + card.before.length)}`.trim();
    if (say.length > 2000) {
      skipped.push(card.id);
      continue;
    }
    parts[card.part] = { ...part, say };
    applied.push(card.id);
  }
  for (const card of chosen.filter((c) => c.part < 0)) {
    const name = (card.newName || card.where).trim().slice(0, 80);
    if (parts.length >= MAX_PARTS || !name || parts.some((p) => p.name.toLowerCase() === name.toLowerCase())) {
      skipped.push(card.id);
      continue;
    }
    const kind: ScriptPart["kind"] = /watch next/i.test(name) ? "end" : "beat";
    const index = insertAt(parts, name);
    parts = [...parts.slice(0, index), { kind, name, say: card.after.trim().slice(0, 2000), tip: "" }, ...parts.slice(index)];
    applied.push(card.id);
  }
  const n = applied.length;
  return {
    script: { parts, at, model: "editors", ask: n ? `Analyze script: took ${n} ${n === 1 ? "change" : "changes"}.` : null },
    applied,
    skipped,
  };
}

// ---------------------------------------------------------------------------------------------------------------
// The model call
// ---------------------------------------------------------------------------------------------------------------

export const ANALYZE_GUIDANCE = `You are the editors' room for Tom's YouTube channel The Real Estate Bookkeeper (Tom runs a small bookkeeping firm and is growing it into a national real estate bookkeeping brand). Johnny, the showrunner, asked three editors to read Tom's script before he films it. Speak as all three:
- "Story editor": structure, promise and payoff, the arc, re-hooks.
- "Cutting editor": pace, cutting slow or wordy lines, saying numbers out loud, energy.
- "Fresh eyes": a first-time viewer; confusion, jargon, why keep watching.
"who" names the editor or editors who back the card, joined with " · " (e.g. "Story editor · Fresh eyes"), or "All three".

SCORING (the channel's 100-point scorecard; estimate what the finished video would score if filmed as written):
- hook (Title and thumbnail, 30 points as a percent): title under 50 characters with a strong specific position; thumbnail words add to the title; title, thumbnail and first line are about the same subject; the first line says the thumbnail words.
- open (Opening, 35 points as a percent): the first line confirms the title at once and goes further; no warm-up; the reveal first; busy first 30 seconds.
- body (Middle and end, 35 points as a percent): something to show every ~10 seconds; payoff promised early and saved for the end; no early wrap-up; stays on what the title promised; one call to action near the close.
- total: your estimate of the whole video, 0-100. Be honest and strict; most first drafts land 55-75.
- notes: one short line per area saying what costs it the most points.

PER PART (one entry for every part, same order, "index" = the part's index): strength 1-5 (how well this part does its job), energy 1-5 (how lively it sounds said out loud; 1-2 = viewers likely drop here), note (one short line, empty if nothing to say).

REQUIRED SECTIONS (Tom, 2026-12-05). Every script must have both:
1. "Pitch": a short mid-video ad read for realestatebookkeeper.com, woven into the content, humorous, in a quick, punchy, Ben Shapiro-style sponsor-read voice (a deadpan joke, then why it helps this viewer). It sits in the middle of the video, not at the end.
2. "Watch next": the last part; it must make the viewer want to watch another video on the channel (give a concrete reason to click), not just say "subscribe".
If either is missing, add a card with part -1, newName "Pitch" or "Watch next", before "", and after = the full words Tom would say (in his voice, 25-70 words). If one is there but weak, improve it with a normal card.

CARDS: 3 to 8 suggestion cards, best first. Each card changes ONE part:
- part: the part's index (never the intro, which is fixed), or -1 for a new required section.
- before: an EXACT quote copied character for character from that part's words (a phrase or sentence, not the whole part unless it is short). Empty only for part -1.
- after: the replacement words for that quote, in Tom's voice: short spoken sentences, contractions, 5th-grade words.
- where: short label in capitals, e.g. "BEAT 1", "COLD OPEN", "ENDING", "PITCH", "WATCH NEXT".
- area: which score it raises (hook, open or body); points: how many points of that area it adds (1-15, honest).
- title: what the change does in under 8 words. id: "c1", "c2", ...
- Never invent facts, client results, prices or numbers. Keep "[NUMBER]" placeholders as they are. No client names. Never imply Tom answers the phone himself.
- Tom's intro line is fixed: "${INTRO_LINE}" Never change it.
- The call to action today is "${DEFAULT_CTA}".

Return only the requested JSON.`;

const str = { type: "string" } as const;
const int = { type: "integer" } as const;

export const analyzeJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["parts", "cards", "estimate", "notes"],
  properties: {
    parts: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["index", "strength", "energy", "note"],
        properties: { index: int, strength: int, energy: int, note: str },
      },
    },
    cards: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["id", "part", "newName", "where", "who", "area", "title", "before", "after", "points"],
        properties: {
          id: str,
          part: int,
          newName: str,
          where: str,
          who: str,
          area: { type: "string", enum: [...AREAS] },
          title: str,
          before: str,
          after: str,
          points: int,
        },
      },
    },
    estimate: {
      type: "object",
      additionalProperties: false,
      required: ["hook", "open", "body", "total"],
      properties: { hook: int, open: int, body: int, total: int },
    },
    notes: {
      type: "object",
      additionalProperties: false,
      required: ["hook", "open", "body"],
      properties: { hook: str, open: str, body: str },
    },
  },
} as const;

/** What the model returns, loosely; analyzeResult tightens it. */
const rawSchema = z.object({
  parts: z.array(z.object({ index: z.number(), strength: z.number(), energy: z.number(), note: z.string() })),
  cards: z.array(
    z.object({
      id: z.string(),
      part: z.number(),
      newName: z.string(),
      where: z.string(),
      who: z.string(),
      area: z.enum(AREAS),
      title: z.string(),
      before: z.string(),
      after: z.string(),
      points: z.number(),
    }),
  ),
  estimate: z.object({ hook: z.number(), open: z.number(), body: z.number(), total: z.number() }),
  notes: z.object({ hook: z.string(), open: z.string(), body: z.string() }),
});

const clampInt = (value: number, min: number, max: number) => Math.max(min, Math.min(max, Math.round(value)));

/**
 * The model's raw JSON as an analysis of [script]: scores clamped, one score per part, and only cards that can be
 * applied (the quote is really in that part, the intro is never touched, new parts only for Pitch or Watch next).
 * Throws a plain message when the JSON does not fit at all.
 */
export function analyzeResult(raw: string, script: Script, model: string, at = new Date().toISOString()): ScriptAnalysis {
  let data: z.infer<typeof rawSchema>;
  try {
    data = rawSchema.parse(JSON.parse(raw));
  } catch {
    throw new Error("The editors sent back notes that did not fit. Try again.");
  }
  const parts = script.parts.map((_, index) => {
    const found = data.parts.find((p) => p.index === index);
    return found ? { strength: clampInt(found.strength, 1, 5), energy: clampInt(found.energy, 1, 5), note: found.note.trim().slice(0, 300) } : null;
  });
  const required = requiredSections(script.parts);
  const seen = new Set<string>();
  const cards: SuggestionCard[] = [];
  for (const card of data.cards) {
    const part = Math.trunc(card.part);
    const after = card.after.trim();
    if (!after) continue;
    if (part >= 0) {
      const target = script.parts[part];
      if (!target || target.kind === "intro" || locate(target.say, card.before) < 0) continue;
    } else {
      const name = card.newName.trim();
      const isPitch = /pitch/i.test(name);
      const isNext = /watch next/i.test(name);
      if (!(isPitch && required.pitch === null) && !(isNext && required.watchNext === null)) continue;
    }
    const key = `${part}|${card.before}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const parsed = cardSchema.safeParse({
      id: `c${cards.length + 1}`,
      part: part >= 0 ? part : -1,
      newName: part >= 0 ? "" : card.newName.trim().slice(0, 80),
      where: (card.where.trim() || (part >= 0 ? script.parts[part].name : card.newName)).toUpperCase().slice(0, 60),
      who: card.who.trim().slice(0, 80) || "Editors",
      area: card.area,
      title: card.title.trim().slice(0, 120) || "Suggested change",
      before: part >= 0 ? card.before : "",
      after: after.slice(0, 2000),
      points: clampInt(card.points, 1, 15),
    });
    if (parsed.success) cards.push(parsed.data);
    if (cards.length >= 12) break;
  }
  const e = data.estimate;
  return {
    forAt: script.at,
    at,
    model,
    parts,
    cards,
    estimate: { hook: clampInt(e.hook, 0, 100), open: clampInt(e.open, 0, 100), body: clampInt(e.body, 0, 100), total: clampInt(e.total, 0, 100) },
    notes: { hook: data.notes.hook.trim().slice(0, 300), open: data.notes.open.trim().slice(0, 300), body: data.notes.body.trim().slice(0, 300) },
  };
}

export type AnalyzeInput = {
  concept: string;
  script: Script;
  option: { title: string; thumbnail: string; firstLine: string } | null;
  viewer: string | null;
};

/** One call: the three editor voices read the script. Throws with a plain message on failure. */
export async function analyzeScript(input: AnalyzeInput, fetcher: typeof fetch = fetch): Promise<ScriptAnalysis> {
  const payload = {
    concept: input.concept.slice(0, 8000),
    ...(input.option ? { title: input.option.title, thumbnailWords: input.option.thumbnail, firstLine: input.option.firstLine } : {}),
    ...(input.viewer ? { viewer: input.viewer } : {}),
    parts: input.script.parts.map((part, index) => ({ index, kind: part.kind, name: part.name, words: part.say })),
  };
  const { raw, model } = await askJson(
    { instructions: ANALYZE_GUIDANCE, input: JSON.stringify(payload), schema: analyzeJsonSchema, name: "script_analysis", maxTokens: 8000 },
    fetcher,
  );
  return analyzeResult(raw, input.script, model);
}
