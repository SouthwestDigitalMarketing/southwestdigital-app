import { z } from "zod";
import { askJson } from "./llm";
import { HOOK_PARTS, HOOK_TYPES, isStageName, STAGES, VIEW_KINDS, VIEW_ROLES, type HookType, type ViewKind, type ViewRole } from "./journey";

/**
 * One video's hero's journey (Tom, 2026-12-06: "the hero's journey is how we construct individual episodes, and its
 * stages are the beats"). Tom brain dumps the concept; Johnny scores it and rolls six angle cards (client work or
 * metaphor); the picked angle becomes eight beats on the wheel, which Plan this video turns into the plan. A two-part
 * episode splits the wheel: beats 1-4 are Part 1 (ending on the plan), 5-8 are Part 2 (filmed after Tom carries it out).
 * Saved in ShowrunnerPlan.phases.journey.
 */

const fixSchema = z.object({
  kind: z.enum(["client", "metaphor"]),
  label: z.string().trim().max(60),
  change: z.string().trim().max(400),
  expected: z.number().int().min(0).max(100).nullable().default(null),
});
export type AngleCard = z.infer<typeof fixSchema>;

const ideasSchema = z.object({
  /** The brain dump these were rolled for; a changed brain dump needs a new roll. */
  for: z.string().max(8000),
  score: z.number().int().min(0).max(100).nullable().default(null),
  fit: z.string().max(300).default(""),
  holdsBack: z.string().max(300).default(""),
  cards: z.array(fixSchema).max(6).default([]),
});
export type EpisodeIdeas = z.infer<typeof ideasSchema>;

const beatSchema = z.object({
  title: z.string().trim().max(100).default(""),
  /** What happens, and what Tom says or shows. */
  idea: z.string().trim().max(500).default(""),
  /** Tom's own words for this beat (Change this beat). */
  input: z.string().trim().max(2000).default(""),
  /** A suggested update after another beat changed; null when none. */
  suggestion: z.string().trim().max(500).nullable().default(null),
  /** For filming (Tom, 2026-12-07): the words Tom says in this beat, and the shot (where, framing, what is on screen). */
  script: z.string().trim().max(2000).default(""),
  shot: z.string().trim().max(500).default(""),
  /** For the viewer (Tom, 2026-12-07): what this stage means for a property owner who uses QuickBooks ("" for a story-only
   * stage), and what is shown (null until written; "talk" = just Tom). */
  viewer: z.string().trim().max(500).default(""),
  visual: z.object({ kind: z.enum(VIEW_KINDS), what: z.string().trim().max(300).default("") }).nullable().default(null),
  /** Where this viewer note sits in the books' story: the problem, a fix, or the result. */
  role: z.enum(VIEW_ROLES).nullable().default(null),
  /** Tom approved this stage's story, viewer note, shot and script for filming (Tom, 2026-12-07). Any change clears it. */
  approved: z.boolean().default(false),
});
export type Beat = z.infer<typeof beatSchema>;

const hookOptionSchema = z.object({
  title: z.string().trim().max(100),
  thumbnail: z.string().trim().max(60).default(""),
  /** What Tom says in the first 5-10 seconds. */
  line: z.string().trim().max(400),
  score: z.number().int().min(0).max(100).nullable().default(null),
  /** One plain sentence: what holds this hook back (empty when nothing does). */
  holdsBack: z.string().trim().max(300).default(""),
  /** Hook strength (Tom, 2026-12-07): the kind of hook, the cold open, its six part scores, and packaging checks. */
  type: z.enum(HOOK_TYPES).nullable().default(null),
  coldOpen: z.string().trim().max(300).default(""),
  parts: z.record(z.string(), z.number().int().min(0).max(25)).default({}),
  checks: z.array(z.string().max(200)).max(6).default([]),
});
export type HookOption = z.infer<typeof hookOptionSchema>;

/** The hook (Tom, 2026-12-07): title, thumbnail words and first line as a set, written on stage 1. */
const hookSchema = z.object({
  options: z.array(hookOptionSchema).max(3).default([]),
  picked: z.number().int().min(0).max(2).nullable().default(null),
});
export type EpisodeHook = z.infer<typeof hookSchema>;

const episodeSchema = z.object({
  ideas: ideasSchema.nullable().default(null),
  /** The picked angle card, as "label: change". */
  angle: z.string().max(600).default(""),
  angleKind: z.enum(["client", "metaphor"]).nullable().default(null),
  /** Tom's details and comments on the picked angle (facts for the beats). */
  angleNotes: z.string().max(2000).default(""),
  /** Two-part episode: beats 1-4 are Part 1, 5-8 Part 2 (Tom switches it on the brain dump). */
  twoPart: z.boolean().default(false),
  arc: z.string().max(400).default(""),
  /** The episode's one-sentence teaser, like a streaming episode description (Tom, 2026-12-07). */
  logline: z.string().max(300).default(""),
  /** The whole episode's goal score and its one-sentence reason (provisional; the scorecard is the actual). */
  score: z.number().int().min(0).max(100).nullable().default(null),
  fit: z.string().max(300).default(""),
  beats: z.array(beatSchema).default([]),
  /** The overview (brain dump or notes) changed after the stages were written (Tom, 2026-12-07). */
  stale: z.boolean().default(false),
  hook: hookSchema.default({ options: [], picked: null }),
  /** Tom's filming notes for the whole video, as fact (Tom, 2026-12-07: "the interior is messy, use exterior shots"). */
  filmingNotes: z.string().max(2000).default(""),
});
export type Episode = z.infer<typeof episodeSchema>;

export function emptyEpisode(): Episode {
  return { ideas: null, angle: "", angleKind: null, angleNotes: "", twoPart: false, arc: "", logline: "", score: null, fit: "", beats: [], stale: false, hook: { options: [], picked: null }, filmingNotes: "" };
}

export function parseEpisode(value: unknown): Episode {
  const parsed = episodeSchema.safeParse(value ?? {});
  if (!parsed.success) return emptyEpisode();
  const beats = parsed.data.beats.length === STAGES.length ? parsed.data.beats : [];
  return { ...parsed.data, beats };
}

function beatTitle(value: unknown, index: number): string {
  const title = typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, 100) : "";
  return isStageName(title, index) ? "" : title;
}

/** The beats as plain text for the planner and the script (Plan this video). */
export function beatsText(episode: Episode, twoPart = episode.twoPart): string {
  return episode.beats
    .map((beat, at) => `${at + 1}. ${STAGES[at].name}${twoPart ? ` (Part ${at < 4 ? 1 : 2})` : ""}: ${beat.title}. ${beat.idea}${beat.input ? ` In Tom's words: ${beat.input}` : ""}${beat.viewer ? `\n   For the viewer: ${beat.viewer}` : ""}${beat.visual && beat.visual.kind !== "talk" ? `\n   Show (${beat.visual.kind}): ${beat.visual.what}` : ""}${beat.shot ? `\n   Shot: ${beat.shot}` : ""}${beat.script ? `\n   Script: ${beat.script}` : ""}`)
    .join("\n");
}

type Context = {
  /** Tom's brain dump: his own account, the facts. */
  concept: string;
  /** The storyline this video moves forward, when it has one. */
  story?: { title: string; question: string; destination: string; background: string } | null;
  twoPart: boolean;
};

const GOAL = `You are Johnny, the showrunner for Tom's YouTube channel The Real Estate Bookkeeper. The business goal: 100 speaking engagements to real estate investors; the viewer is a property owner (a real estate investor) who uses QuickBooks. Each video is told as a hero's journey of eight beats: ${STAGES.map((stage, at) => `${at + 1} ${stage.name} (${stage.plain})`).join(", ")}.`;

const FACTS = `"concept" is Tom's own account: treat it as fact, never contradict it, and never invent events, clients, names, numbers or outcomes. "storyline" (when given) is background for the series this video belongs to.`;

const VIEWER = `For each beat also give the viewer note: "viewer" (ONE or two plain sentences for a property owner who uses QuickBooks) with "role" and "visual". The viewer notes tell their OWN story beside the hero's journey: the books' story, problem to solution, one step per beat, in order, even where it does not match the beat's events exactly. Beat 1 is the "problem": the books as they typically are, with this topic handled wrong, and each issue called out plainly. The middle beats are "fix" steps, each showing the books change in QuickBooks. The last beats are the "result": the finished books in QuickBooks, then the client's report from Double (the close and reporting software), then the tax return (where it shows up on the return) and a client who is set. "visual" is what to show: "kind" ("quickbooks" = a QuickBooks screen, "double" = the Double report, "taxreturn" = the tax return, "diagram" = an animation, "chart" = a chart, "number" = one big number, "talk" = just Tom) and "what" (one plain sentence: exactly what is on screen and what to point at). Every beat has a viewer note. Use only what is true in bookkeeping and tax; no client names or amounts the concept does not give.`;

const ROLE_SCHEMA = { type: "string", enum: [...VIEW_ROLES] } as const;

const VISUAL_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["kind", "what"],
  properties: { kind: { type: "string", enum: [...VIEW_KINDS] }, what: { type: "string" } },
} as const;

function viewerPart(row: { viewer?: unknown; role?: unknown; visual?: { kind?: unknown; what?: unknown } } | undefined): Pick<Beat, "viewer" | "visual" | "role"> {
  const kind = (VIEW_KINDS as readonly string[]).includes(row?.visual?.kind as string) ? (row!.visual!.kind as ViewKind) : "talk";
  const role = (VIEW_ROLES as readonly string[]).includes(row?.role as string) ? (row!.role as ViewRole) : null;
  return { viewer: line(row?.viewer, 500), role, visual: { kind, what: line(row?.visual?.what, 300) } };
}

const BEAT_TITLE = `3 to 6 words naming what happens in THIS beat of this video, like a chapter title; never the stage's name (not "The Call", "Doubt", "The Ordeal")`;

const LOGLINE = `ONE sentence, like the episode description on a streaming service. Tom, a real estate bookkeeper, is the one in the story. Set up his situation and what is at stake, and end on the tension or open question that makes a property owner who uses QuickBooks want to watch; hint at what it means for their books, but never give away how it ends or spell out the lesson. Under 30 words, plain words, nothing beyond the concept's facts.`;

const SCORE = `an honest 0-100 for how much this video would move the goal: would a property owner who uses QuickBooks care and learn something for his own books, taxes or business, would an event organizer be more likely to book Tom, is there a real story with stakes, a clear question and a payoff. Most land 40-80.`;

function twoPartRule(twoPart: boolean): string {
  return twoPart
    ? ` This is a two-part episode: beats 1-4 are Part 1, filmed now, ending on the plan Tom will carry out; beats 5-8 are Part 2, filmed after he carries it out: say what to film and the open question, never the result.`
    : "";
}

function payload(input: Context, extra: Record<string, unknown> = {}): string {
  return JSON.stringify({
    concept: input.concept.slice(0, 8000),
    storyline: input.story ? { title: input.story.title, question: input.story.question, goingTo: input.story.destination, background: input.story.background.slice(0, 4000) } : null,
    ...extra,
  });
}

const line = (value: unknown, max: number) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "");
const score = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.min(100, Math.round(value))) : null);

/** Score the brain dump and roll six angle cards (client work or metaphor; Johnny picks the mix), best first. */
export async function rollIdeas(input: Context, fetcher: typeof fetch = fetch): Promise<EpisodeIdeas> {
  const answer = await askJson(
    {
      instructions: `${GOAL} Read Tom's brain dump ("concept") for a video. Give "score": ${SCORE} Give "fit": ONE sentence on how it serves the goal as it stands. Give "holdsBack": ONE plain sentence on the biggest thing keeping the score down. Then "cards": exactly 6 angles that would make it a stronger video, each with "kind", "label" (2 to 5 words), "change" (one or two plain sentences: the angle for the whole video) and "expected" (the score you expect with it, honest).
A "client" card makes the video directly about Tom's real work for real estate investors, grown out of what the concept describes (the client work inside or right beside it: onboarding, fixing books, taxes, a month-end close, catching a costly mistake). Say it as something for Tom to confirm or supply, never as something that happened; no comparisons.
A "metaphor" card keeps the concept's real events and uses them as a metaphor that lands on the viewer's BOOKS: his bookkeeping, accounting, financial records, tax filing, or working with a bookkeeper (Tom's firm). Not property upkeep, investing strategy or general money advice: the far side of every parallel is something he does, skips or gets wrong in his books, and the card names that bookkeeping lesson in its own words. Name the parallel in this story's own terms.
Choose the mix for THIS concept: when its events lend themselves to a metaphor, all 6 may be metaphors. ${FACTS} No money amounts. 5th-grade words. Return only the requested JSON.`,
      input: payload(input),
      schema: {
        type: "object",
        additionalProperties: false,
        required: ["score", "fit", "holdsBack", "cards"],
        properties: {
          score: { type: "integer" },
          fit: { type: "string" },
          holdsBack: { type: "string" },
          cards: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["kind", "label", "change", "expected"],
              properties: { kind: { type: "string", enum: ["client", "metaphor"] }, label: { type: "string" }, change: { type: "string" }, expected: { type: "integer" } },
            },
          },
        },
      },
      name: "episode_ideas",
      maxTokens: 1500,
    },
    fetcher,
  );
  try {
    const json = JSON.parse(answer.raw) as { score?: unknown; fit?: unknown; holdsBack?: unknown; cards?: unknown };
    const cards = (Array.isArray(json.cards) ? (json.cards as Record<string, unknown>[]) : [])
      .map((card): AngleCard => ({ kind: card?.kind === "client" ? "client" : "metaphor", label: line(card?.label, 60), change: line(card?.change, 400), expected: score(card?.expected) }))
      .filter((card) => card.label && card.change)
      .slice(0, 6)
      .sort((a, b) => (b.expected ?? -1) - (a.expected ?? -1));
    if (cards.length) return { for: input.concept.trim().slice(0, 8000), score: score(json.score), fit: line(json.fit, 300), holdsBack: line(json.holdsBack, 300), cards };
  } catch {
    // handled below
  }
  throw new Error("Johnny could not roll ideas. Try again.");
}

/** The picked angle becomes the eight beats, with the arc and the episode's goal score. */
export async function draftBeats(input: Context & { angle: string; kind: "client" | "metaphor" | null; notes?: string; keep?: (Beat | null)[] }, fetcher: typeof fetch = fetch): Promise<Pick<Episode, "arc" | "logline" | "score" | "fit" | "beats">> {
  const answer = await askJson(
    {
      instructions: `${GOAL} Write this video's eight beats from Tom's brain dump ("concept"), built around the chosen "angle" so its lesson for the viewer runs through the whole video, not just the end. "tomsNotes" (when given) are Tom's own details and comments on the angle: treat them as fact and work every one of them into the beats. "keptBeats" (when given) are beats Tom shaped himself: return them exactly as given, in their places, and write the other beats around them. Each beat: "title" (${BEAT_TITLE}) and "idea" (one or two plain sentences: what Tom does and what happens in the story). ${VIEWER} ${
        input.kind === "client"
          ? `The angle is real client work Tom must supply: where the concept does not give the client details, write "(Tom: say what really happened)" in that beat instead of inventing them.`
          : `The angle is a metaphor: name the parallel plainly where it lands, and keep its far side on the viewer's bookkeeping, accounting or taxes (not property upkeep or investing strategy).`
      }${twoPartRule(input.twoPart)} Also give "arc": ONE sentence for the whole video, "logline": ${LOGLINE} "score": ${SCORE} and "fit": ONE sentence on how the video serves the goal. Where the point lands, Tom turns to the viewer once or twice with "If you're a property owner who uses QuickBooks, ..."; never "Mr. Property Owner". ${FACTS} No money amounts the concept does not give. 5th-grade words. Return only the requested JSON.`,
      input: payload(input, {
        angle: input.angle,
        tomsNotes: (input.notes ?? "").slice(0, 2000),
        keptBeats: (input.keep ?? []).flatMap((beat, at) => (beat ? [{ beat: at + 1, stage: STAGES[at].name, title: beat.title, idea: beat.idea }] : [])),
      }),
      schema: {
        type: "object",
        additionalProperties: false,
        required: ["arc", "logline", "score", "fit", "beats"],
        properties: {
          arc: { type: "string" },
          logline: { type: "string" },
          score: { type: "integer" },
          fit: { type: "string" },
          beats: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["title", "idea", "viewer", "role", "visual"],
              properties: { title: { type: "string" }, idea: { type: "string" }, viewer: { type: "string" }, role: ROLE_SCHEMA, visual: VISUAL_SCHEMA },
            },
          },
        },
      },
      name: "episode_beats",
      maxTokens: 3000,
    },
    fetcher,
  );
  try {
    const json = JSON.parse(answer.raw) as {
      arc?: unknown;
      logline?: unknown;
      score?: unknown;
      fit?: unknown;
      beats?: { title?: unknown; idea?: unknown; viewer?: unknown; visual?: { kind?: unknown; what?: unknown } }[];
    };
    const drafted = Array.isArray(json.beats) ? json.beats : [];
    if (drafted.filter((beat) => line(beat?.idea, 500)).length >= 6) {
      return {
        arc: line(json.arc, 400),
        logline: line(json.logline, 300),
        score: score(json.score),
        fit: line(json.fit, 300),
        // Tom's own beats stay exactly as they were, whatever came back.
        beats: STAGES.map((_, at) => input.keep?.[at] ?? { title: beatTitle(drafted[at]?.title, at), idea: line(drafted[at]?.idea, 500), input: "", suggestion: null, script: "", shot: "", approved: false, ...viewerPart(drafted[at]) }),
      };
    }
  } catch {
    // handled below
  }
  throw new Error("Johnny could not write the beats. Try again.");
}

/** Re-roll one beat, or rewrite it from Tom's direction (his words are fact). */
export async function rewriteBeat(input: Context & { episode: Episode; index: number; note?: string }, fetcher: typeof fetch = fetch): Promise<Pick<Beat, "title" | "idea" | "viewer" | "visual" | "role">> {
  const stage = STAGES[input.index];
  const answer = await askJson(
    {
      instructions: `${GOAL} Write a NEW version of beat ${input.index + 1}, "${stage.name}" (${stage.plain}), that fits between the beats around it and keeps the video's "angle". If "tomsDirection" is given, the beat MUST follow it: it is Tom's own account, treat it as fact and build the beat from it.${twoPartRule(input.twoPart)} Give "title" (${BEAT_TITLE}) and "idea" (one or two plain sentences: what Tom does and what happens in the story), and for this beat the viewer note ("viewer", "role", "visual"): ${VIEWER.replace("For each beat also give the viewer note: ", "")} This beat's viewer note is step ${input.index + 1} of 8 in the books' story; keep it in step with "beats" (their viewer notes are given). ${FACTS} 5th-grade words. Return only the requested JSON.`,
      input: payload(input, {
        angle: input.episode.angle,
        tomsNotes: input.episode.angleNotes,
        beats: input.episode.beats.map((beat, at) => ({ beat: at + 1, stage: STAGES[at].name, title: beat.title, idea: beat.idea, viewerNote: beat.viewer, role: beat.role })),
        replacing: input.episode.beats[input.index]?.idea ?? "",
        tomsDirection: (input.note || input.episode.beats[input.index]?.input || "").slice(0, 2000),
      }),
      schema: {
        type: "object",
        additionalProperties: false,
        required: ["title", "idea", "viewer", "role", "visual"],
        properties: { title: { type: "string" }, idea: { type: "string" }, viewer: { type: "string" }, role: ROLE_SCHEMA, visual: VISUAL_SCHEMA },
      },
      name: "episode_beat",
      maxTokens: 500,
    },
    fetcher,
  );
  try {
    const json = JSON.parse(answer.raw) as { title?: unknown; idea?: unknown; viewer?: unknown; visual?: { kind?: unknown; what?: unknown } };
    const out = { title: beatTitle(json.title, input.index), idea: line(json.idea, 500), ...viewerPart(json) };
    if (out.idea) return out;
  } catch {
    // handled below
  }
  throw new Error("Johnny did not write a new beat. Try again.");
}

/** After a beat changed: which other beats should change so the video still flows (null = leave it). */
export async function beatCohesion(input: Context & { episode: Episode; changed: number }, fetcher: typeof fetch = fetch): Promise<(string | null)[]> {
  const answer = await askJson(
    {
      instructions: `${GOAL} Beat ${input.changed + 1} of this video just changed. For each OTHER beat, decide whether it still flows from the beats before it. If it does, return an empty string for it. If not, return a new "idea" for it (one or two plain sentences) that fits; if the change moved where the video starts or where it is heading, re-sequence the beats after it. Return exactly 8 entries; the changed beat's entry is an empty string. Keep the "angle".${twoPartRule(input.twoPart)} ${FACTS} 5th-grade words. Return only the requested JSON.`,
      input: payload(input, {
        angle: input.episode.angle,
        changed: input.changed + 1,
        beats: input.episode.beats.map((beat, at) => ({ beat: at + 1, stage: STAGES[at].name, title: beat.title, idea: beat.idea })),
      }),
      schema: { type: "object", additionalProperties: false, required: ["updates"], properties: { updates: { type: "array", items: { type: "string" } } } },
      name: "episode_cohesion",
      maxTokens: 1200,
    },
    fetcher,
  );
  try {
    const json = JSON.parse(answer.raw) as { updates?: unknown[] };
    return STAGES.map((_, at) => {
      if (at === input.changed) return null;
      const next = line(json.updates?.[at], 500);
      return next && next !== input.episode.beats[at]?.idea ? next : null;
    });
  } catch {
    return STAGES.map(() => null);
  }
}

/** The episode's goal score after its beats changed, with its one-sentence reason. */
export async function scoreEpisode(input: Context & { episode: Episode }, fetcher: typeof fetch = fetch): Promise<{ score: number | null; fit: string; logline: string }> {
  try {
    const answer = await askJson(
      {
        instructions: `${GOAL} Read this video's eight beats as they stand now. Give "score": ${SCORE} Give "fit": ONE honest sentence on how it serves the goal. Give "logline": ${LOGLINE} ${FACTS} Return only the requested JSON.`,
        input: payload(input, { angle: input.episode.angle, beats: input.episode.beats.map((beat, at) => ({ beat: at + 1, stage: STAGES[at].name, title: beat.title, idea: beat.idea })) }),
        schema: { type: "object", additionalProperties: false, required: ["score", "fit", "logline"], properties: { score: { type: "integer" }, fit: { type: "string" }, logline: { type: "string" } } },
        name: "episode_score",
        maxTokens: 500,
      },
      fetcher,
    );
    const json = JSON.parse(answer.raw) as { score?: unknown; fit?: unknown; logline?: unknown };
    return { score: score(json.score), fit: line(json.fit, 300), logline: line(json.logline, 300) || input.episode.logline };
  } catch {
    return { score: input.episode.score, fit: input.episode.fit, logline: input.episode.logline };
  }
}

/** The logline alone, for an episode written before loglines (Tom, 2026-12-07). */
export async function writeLogline(input: Context & { episode: Episode }, fetcher: typeof fetch = fetch): Promise<string> {
  const answer = await askJson(
    {
      instructions: `${GOAL} Write this video's "logline": ${LOGLINE} ${FACTS} Return only the requested JSON.`,
      input: payload(input, {
        angle: input.episode.angle,
        beats: input.episode.beats.map((beat, at) => ({ beat: at + 1, stage: STAGES[at].name, title: beat.title, idea: beat.idea })),
      }),
      schema: { type: "object", additionalProperties: false, required: ["logline"], properties: { logline: { type: "string" } } },
      name: "episode_logline",
      maxTokens: 200,
    },
    fetcher,
  );
  try {
    const out = line((JSON.parse(answer.raw) as { logline?: unknown }).logline, 300);
    if (out) return out;
  } catch {
    // handled below
  }
  throw new Error("Johnny did not write a logline. Try again.");
}

/** The picked hook, or null. */
export function pickedHook(episode: Episode): HookOption | null {
  return episode.hook.picked === null ? null : (episode.hook.options[episode.hook.picked] ?? null);
}

const HOOK_RULES = `PACKAGING (the three must line up): "title" under 50 characters, a strong specific position, honest, about the viewer's problem (not Tom's week). "thumbnail": 3 or 4 words on two short lines written "LINE ONE / LINE TWO" (line one 1-2 words); they add the emotional side of the SAME subject, never repeat the title, name a thing (a process, a mistake, a number) over a feeling, and they must appear, in order, inside "line" (Tom says them). "line": the first spoken words, under about 10 seconds; confirm the title's promise at once and go further, no warm-up. "coldOpen": what the viewer SEES in the first seconds (the reveal, the most striking moment the title and thumbnail promise), making sense with the sound off.
HOOK STRENGTH (is it hooky): score each part, "parts": ${HOOK_PARTS.map((part) => `"${part.id}" 0-${part.max} (${part.asks})`).join(", ")}. Be honest; most hooks land 50-80 in all. "type": one of ${HOOK_TYPES.map((type) => `"${type}"`).join(", ")}; the three hooks use three different types. "holdsBack": ONE plain sentence on the weakest part and how to raise it.`;

const PARTS_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: HOOK_PARTS.map((part) => part.id),
  properties: Object.fromEntries(HOOK_PARTS.map((part) => [part.id, { type: "integer" }])),
};

/** The code checks the packaging rules it can, so a hook that breaks them says so (Tom, 2026-12-07). */
function hookChecks(hook: { title: string; thumbnail: string; line: string }): string[] {
  const out: string[] = [];
  if (hook.title.length > 50) out.push(`Title is ${hook.title.length} characters; keep it under 50.`);
  const words = hook.thumbnail.split(/[\s/]+/).filter(Boolean);
  if (words.length < 3 || words.length > 4) out.push(`Thumbnail has ${words.length} words; use 3 or 4.`);
  const said = hook.line.toLowerCase().replace(/[^a-z0-9$ ]/g, " ");
  let from = 0;
  for (const word of words.map((one) => one.toLowerCase().replace(/[^a-z0-9$]/g, ""))) {
    const at = said.indexOf(word, from);
    if (!word || at < 0) {
      out.push("Say the thumbnail words, in order, in the first line.");
      break;
    }
    from = at + word.length;
  }
  return out;
}

/**
 * Three hooks for the video (Tom, 2026-12-07: "the first stage is where the hook needs to go"): each a matched title,
 * thumbnail words, first spoken line and cold open, built from the logline, the angle and beats 1 and 2. Scored on hook
 * strength (six parts) and checked against the packaging rules. note = Tom's direction (fact).
 */
export async function writeHooks(input: Context & { episode: Episode; note?: string }, fetcher: typeof fetch = fetch): Promise<HookOption[]> {
  const answer = await askJson(
    {
      instructions: `${GOAL} Write 3 different hooks for this video. Each is a set that makes ONE promise. ${HOOK_RULES} In "line", Tom may turn to the viewer with "If you're a property owner who uses QuickBooks, ..." if it does not slow the hook. If "tomsDirection" is given, every hook must follow it: it is Tom's own word. ${FACTS} No money amounts the concept does not give. 5th-grade words. Return only the requested JSON.`,
      input: payload(input, {
        logline: input.episode.logline,
        angle: input.episode.angle,
        tomsNotes: input.episode.angleNotes,
        beats: input.episode.beats.slice(0, 2).map((beat, at) => ({ beat: at + 1, stage: STAGES[at].name, title: beat.title, idea: beat.idea })),
        tomsDirection: (input.note ?? "").slice(0, 2000),
      }),
      schema: {
        type: "object",
        additionalProperties: false,
        required: ["hooks"],
        properties: {
          hooks: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["type", "title", "thumbnail", "line", "coldOpen", "parts", "holdsBack"],
              properties: {
                type: { type: "string", enum: [...HOOK_TYPES] },
                title: { type: "string" },
                thumbnail: { type: "string" },
                line: { type: "string" },
                coldOpen: { type: "string" },
                parts: PARTS_SCHEMA,
                holdsBack: { type: "string" },
              },
            },
          },
        },
      },
      name: "episode_hooks",
      maxTokens: 2000,
    },
    fetcher,
  );
  try {
    const json = JSON.parse(answer.raw) as { hooks?: Record<string, unknown>[] };
    const hooks = (Array.isArray(json.hooks) ? json.hooks : [])
      .map((hook): HookOption => {
        const raw = (hook?.parts ?? {}) as Record<string, unknown>;
        // Each part capped at its own maximum; the score is their sum.
        const parts = Object.fromEntries(HOOK_PARTS.map((part) => [part.id, Math.max(0, Math.min(part.max, Math.round(Number(raw[part.id]) || 0)))]));
        const base = { title: line(hook?.title, 100), thumbnail: line(hook?.thumbnail, 60), line: line(hook?.line, 400) };
        return {
          ...base,
          type: (HOOK_TYPES as readonly string[]).includes(hook?.type as string) ? (hook!.type as HookType) : null,
          coldOpen: line(hook?.coldOpen, 300),
          parts,
          score: Object.values(parts).reduce((sum, value) => sum + value, 0),
          holdsBack: line(hook?.holdsBack, 300),
          checks: hookChecks(base),
        };
      })
      .filter((hook) => hook.title && hook.line)
      .slice(0, 3)
      .sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
    if (hooks.length) return hooks;
  } catch {
    // handled below
  }
  throw new Error("Johnny could not write hooks. Try again.");
}

/**
 * The script and shot for the listed beats (Tom, 2026-12-07: "facilitate recording the video clips"). Written in one
 * call with every beat in view so the words flow; beat 1 opens with the picked hook's first line.
 */
export async function writeScripts(input: Context & { episode: Episode; indices: number[] }, fetcher: typeof fetch = fetch): Promise<Map<number, { script: string; shot: string }>> {
  const hook = pickedHook(input.episode);
  const answer = await askJson(
    {
      instructions: `${GOAL} Tom is about to film this video one beat at a time on his phone. For each listed beat give "script": the exact words Tom says, first person, spoken and natural, short sentences, about 20 to 45 seconds out loud (60 to 110 words), flowing from the beat before; and "shot": one or two plain sentences on where to film, how to frame it, and what is on screen (Tom talking to the phone, a close-up, B-roll of the truck, or a screen recording such as QuickBooks). Where a beat has "forTheViewer", the script makes that point to the viewer, and the shot says when to cut to its "show" (for quickbooks, exactly which screen or report Tom records). ${
        hook ? `Beat 1's script opens with the picked hook's first line, word for word: "${hook.line}".` : ""
      } Where the point lands, Tom turns to the viewer once or twice in the whole video with "If you're a property owner who uses QuickBooks, ..."; never "Mr. Property Owner". Where a beat needs a real detail the concept does not give, write "(say what really happened)" instead of inventing it. Every shot must respect "filmingNotes" (Tom's own word, fact). ${FACTS} No money amounts the concept does not give. Return one entry per listed beat, in order. Return only the requested JSON.`,
      input: payload(input, {
        logline: input.episode.logline,
        angle: input.episode.angle,
        tomsNotes: input.episode.angleNotes,
        beats: input.episode.beats.map((beat, at) => ({
          beat: at + 1,
          stage: STAGES[at].name,
          title: beat.title,
          idea: beat.idea,
          forTheViewer: beat.viewer,
          show: beat.visual,
          tomsWords: beat.input,
          script: beat.script,
        })),
        write: input.indices.map((at) => at + 1),
        filmingNotes: input.episode.filmingNotes,
      }),
      schema: {
        type: "object",
        additionalProperties: false,
        required: ["beats"],
        properties: {
          beats: {
            type: "array",
            items: { type: "object", additionalProperties: false, required: ["beat", "script", "shot"], properties: { beat: { type: "integer" }, script: { type: "string" }, shot: { type: "string" } } },
          },
        },
      },
      name: "episode_scripts",
      maxTokens: 4000,
    },
    fetcher,
  );
  const out = new Map<number, { script: string; shot: string }>();
  try {
    const json = JSON.parse(answer.raw) as { beats?: { beat?: unknown; script?: unknown; shot?: unknown }[] };
    (Array.isArray(json.beats) ? json.beats : []).forEach((row, at) => {
      const index = typeof row?.beat === "number" ? row.beat - 1 : input.indices[at];
      const script = typeof row?.script === "string" ? row.script.trim().slice(0, 2000) : "";
      if (input.indices.includes(index) && script) out.set(index, { script, shot: line(row?.shot, 500) });
    });
  } catch {
    // handled below
  }
  if (!out.size) throw new Error("Johnny could not write the scripts. Try again.");
  return out;
}

/** "For the viewer" and the visual for every beat of an episode written before them (Tom, 2026-12-07). */
export async function teachBeats(input: Context & { episode: Episode }, fetcher: typeof fetch = fetch): Promise<Pick<Beat, "viewer" | "visual" | "role">[]> {
  const answer = await askJson(
    {
      instructions: `${GOAL} This video's eight beats are written. ${VIEWER} Keep to what each beat says. ${FACTS} 5th-grade words. Return exactly 8 entries, in order. Return only the requested JSON.`,
      input: payload(input, {
        angle: input.episode.angle,
        tomsNotes: input.episode.angleNotes,
        beats: input.episode.beats.map((beat, at) => ({ beat: at + 1, stage: STAGES[at].name, title: beat.title, idea: beat.idea })),
      }),
      schema: {
        type: "object",
        additionalProperties: false,
        required: ["beats"],
        properties: {
          beats: {
            type: "array",
            items: { type: "object", additionalProperties: false, required: ["viewer", "role", "visual"], properties: { viewer: { type: "string" }, role: ROLE_SCHEMA, visual: VISUAL_SCHEMA } },
          },
        },
      },
      name: "episode_viewer",
      maxTokens: 1500,
    },
    fetcher,
  );
  try {
    const json = JSON.parse(answer.raw) as { beats?: { viewer?: unknown; visual?: { kind?: unknown; what?: unknown } }[] };
    if (Array.isArray(json.beats) && json.beats.length >= 6) return STAGES.map((_, at) => viewerPart(json.beats?.[at]));
  } catch {
    // handled below
  }
  throw new Error("Johnny could not write the viewer parts. Try again.");
}

/** Three different shots for one beat that respect what Tom says now and his filming notes (Tom, 2026-12-07). */
export async function shotOptions(input: Context & { episode: Episode; index: number; note: string }, fetcher: typeof fetch = fetch): Promise<string[]> {
  const beat = input.episode.beats[input.index];
  const answer = await askJson(
    {
      instructions: `${GOAL} Tom films on his phone, one beat at a time. Write 3 different shots for beat ${input.index + 1} ("${STAGES[input.index].name}"). Each is one or two plain sentences: where to film, how to frame it, and when to cut to what is shown ("show"). "tomSays" and "filmingNotes" are Tom's own word, fact: every shot must respect them (for example, if he says the inside of the truck is messy, no interior shots). Make the three genuinely different (a different place, angle or framing). Return only the requested JSON.`,
      input: payload(input, {
        beat: { stage: STAGES[input.index].name, title: beat?.title, idea: beat?.idea, script: beat?.script, show: beat?.visual, currentShot: beat?.shot },
        tomSays: input.note.slice(0, 1000),
        filmingNotes: input.episode.filmingNotes,
      }),
      schema: { type: "object", additionalProperties: false, required: ["shots"], properties: { shots: { type: "array", items: { type: "string" } } } },
      name: "episode_shots",
      maxTokens: 600,
    },
    fetcher,
  );
  try {
    const shots = ((JSON.parse(answer.raw) as { shots?: unknown[] }).shots ?? []).map((one) => line(one, 500)).filter(Boolean).slice(0, 3);
    if (shots.length) return shots;
  } catch {
    // handled below
  }
  throw new Error("Johnny could not write shot options. Try again.");
}

/** A new filming note for the whole video: the shots that break it, rewritten (null = the shot already fits). */
export async function refitShots(input: Context & { episode: Episode; note: string }, fetcher: typeof fetch = fetch): Promise<(string | null)[]> {
  const answer = await askJson(
    {
      instructions: `${GOAL} Tom gave a filming note for this whole video ("note"; his own word, fact). For each of the 8 beats, if its current shot breaks the note, return a new shot (one or two plain sentences: where, framing, and when to cut to what is shown) that respects it; if the shot already fits, return an empty string. Return exactly 8 entries, in order. Return only the requested JSON.`,
      input: payload(input, {
        note: input.note.slice(0, 1000),
        beats: input.episode.beats.map((beat, at) => ({ beat: at + 1, stage: STAGES[at].name, idea: beat.idea, show: beat.visual, shot: beat.shot })),
      }),
      schema: { type: "object", additionalProperties: false, required: ["shots"], properties: { shots: { type: "array", items: { type: "string" } } } },
      name: "episode_refit_shots",
      maxTokens: 1200,
    },
    fetcher,
  );
  try {
    const shots = (JSON.parse(answer.raw) as { shots?: unknown[] }).shots ?? [];
    return STAGES.map((_, at) => line(shots[at], 500) || null);
  } catch {
    return STAGES.map(() => null);
  }
}
