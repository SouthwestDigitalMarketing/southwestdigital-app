import { z } from "zod";
import { DEFAULT_CTA, INTRO_LINE, PLAN_GUIDANCE, PLAYLISTS } from "./plan-guidance";

/**
 * Plan a video (Tom, 2026-12-03): a director before anything is filmed. Tom gives a rough concept, Johnny returns a
 * one-screen plan aimed at the video scorecard, Tom refines it by chat, then Start filming carries it into the New
 * video instructions (gate.json `instructions` on ripley, which Johnny's edit prompts follow).
 */

const text = (max: number) => z.string().trim().min(1).max(max);

/** On-screen visual per beat (Tom, 2026-12-03: graphs, diagrams and QuickBooks, not just text). */
export const VISUAL_KINDS = ["chart", "diagram", "number", "quickbooks", "talk"] as const;
export type VisualKind = (typeof VISUAL_KINDS)[number];
export const VISUAL_LABELS: Record<VisualKind, string> = {
  chart: "Chart",
  diagram: "Diagram",
  number: "Big number",
  quickbooks: "QuickBooks screen recording",
  talk: "Just you",
};
/** How ripley's graphics step draws each planned visual. */
const VISUAL_PANEL: Record<VisualKind, string> = {
  chart: "a chart panel (bar or line graph)",
  diagram: "a flow panel (boxes joined by arrows)",
  number: "a hero panel (one big number)",
  quickbooks: "a screen panel playing Tom's QuickBooks screen recording (or a qbo panel if there is no recording)",
  talk: "no panel; Tom on camera",
};

export const optionSchema = z.object({
  title: text(90),
  thumbnail: text(60),
  firstLine: text(300),
});

export const planSchema = z.object({
  viewer: z.enum(["landlord", "bookkeeper"]),
  playlist: z.enum(PLAYLISTS),
  length: text(40),
  options: z.array(optionSchema).min(1).max(3),
  beats: z
    .array(
      z.object({
        name: text(80),
        say: text(500),
        show: text(300),
        // What is on screen for this beat (Tom, 2026-12-03); plans made before this have none.
        visual: z
          .object({ kind: z.enum(VISUAL_KINDS), what: z.string().trim().max(300), record: z.string().trim().max(300) })
          .optional(),
      }),
    )
    .min(2)
    .max(6),
  broll: z.array(text(200)).min(1).max(10),
  lastLine: text(300),
  cta: text(300),
  why: z.array(text(240)).min(1).max(5),
  before: z.array(text(240)).max(4),
  changed: z.string().trim().max(300),
});
export type Plan = z.infer<typeof planSchema>;

const str = { type: "string" } as const;
const strings = { type: "array", items: str } as const;

/** Strict JSON schema for the OpenAI Responses API (every field required, no extras). */
export const planJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["viewer", "playlist", "length", "options", "beats", "broll", "lastLine", "cta", "why", "before", "changed"],
  properties: {
    viewer: { type: "string", enum: ["landlord", "bookkeeper"] },
    playlist: { type: "string", enum: [...PLAYLISTS] },
    length: str,
    options: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["title", "thumbnail", "firstLine"],
        properties: { title: str, thumbnail: str, firstLine: str },
      },
    },
    beats: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["name", "say", "show", "visual"],
        properties: {
          name: str,
          say: str,
          show: str,
          visual: {
            type: "object",
            additionalProperties: false,
            required: ["kind", "what", "record"],
            properties: { kind: { type: "string", enum: [...VISUAL_KINDS] }, what: str, record: str },
          },
        },
      },
    },
    broll: strings,
    lastLine: str,
    cta: str,
    why: strings,
    before: strings,
    changed: str,
  },
} as const;

/** One saved version of a plan: Tom's ask (null for the first) and Johnny's plan. */
export const versionSchema = z.object({
  at: z.string(),
  ask: z.string().nullable(),
  plan: planSchema,
  model: z.string(),
  ms: z.number(),
});
export type PlanVersion = z.infer<typeof versionSchema>;

/**
 * Tom's own wording for one title option (Tom, 2026-12-03: title, thumbnail and content lined up from the start).
 * Returns the plan with that option replaced and picked, or an error in plain words.
 */
export function withEditedOption(
  plan: Plan,
  index: number,
  edit: { title: string; thumbnail: string; firstLine: string },
): { plan: Plan } | { error: string } {
  if (!Number.isInteger(index) || index < 0 || index >= plan.options.length) return { error: "That title option is gone." };
  const option = optionSchema.safeParse(edit);
  if (!option.success) {
    return { error: "Fill in all three: title (up to 90 characters), thumbnail words (up to 60) and first line (up to 300)." };
  }
  const options = plan.options.map((current, at) => (at === index ? option.data : current));
  return { plan: { ...plan, options, changed: `You edited option ${index + 1}.` } };
}

export function parseVersions(value: unknown): PlanVersion[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((row) => {
    const parsed = versionSchema.safeParse(row);
    return parsed.success ? [parsed.data] : [];
  });
}

function words(value: string): string[] {
  return value.toLowerCase().replace(/’/g, "'").match(/[a-z0-9$']+/g) ?? [];
}

/** True when the thumbnail words are said, in order, in the first line (deletions only; THUMBNAIL-PIPELINE.md). */
export function saysThumbnail(option: { thumbnail: string; firstLine: string }): boolean {
  const wanted = words(option.thumbnail);
  const remaining = words(option.firstLine)[Symbol.iterator]();
  return wanted.length > 0 && wanted.every((word) => {
    for (let next = remaining.next(); !next.done; next = remaining.next()) if (next.value === word) return true;
    return false;
  });
}

/** Title under 50 characters (scorecard item 2). */
export function titleTooLong(title: string): boolean {
  return title.length >= 50;
}

/** The marker that ties a video's instructions back to its plan (episode page shows the plan). */
export function planMarker(id: string): string {
  return `[Video plan ${id}]`;
}

export function planIdFromInstructions(instructions: string | null | undefined): string | null {
  const match = /\[Video plan ([a-z0-9]{20,40})\]/.exec(instructions ?? "");
  return match ? match[1] : null;
}

/**
 * The plan as instructions for this video (at most 50000 characters, the gate's limit): the picked title and
 * thumbnail, the cold open, the running order and beats, the ending. Johnny's edit prompts read these lines.
 */
export function planInstructions(id: string, plan: Plan, picked = 0): string {
  const option = plan.options[Math.min(Math.max(picked, 0), plan.options.length - 1)];
  const lines = [
    `${planMarker(id)} Tom planned this video in SWapp before filming. Follow it.`,
    `Working title: ${option.title}`,
    `Thumbnail words: ${option.thumbnail}`,
    `Playlist: ${plan.playlist}`,
    `Cold open (the reveal): "${option.firstLine}"`,
    "Then the title screen, then Tom's intro line.",
    ...plan.beats.flatMap((beat, index) => [
      `Beat ${index + 1}, ${beat.name}: ${beat.say} Show: ${beat.show}`,
      ...(beat.visual && beat.visual.kind !== "talk"
        ? [`Beat ${index + 1} visual: ${VISUAL_PANEL[beat.visual.kind]}. ${beat.visual.what}${beat.visual.record ? ` Screen recording: ${beat.visual.record}` : ""}`]
        : []),
    ]),
    `B-roll Tom planned: ${plan.broll.join("; ")}`,
    `Last line: "${plan.lastLine}"`,
    `Call to action: ${plan.cta}`,
  ];
  let out = "";
  for (const line of lines) {
    const next = out ? `${out}\n${line}` : line;
    if (next.length > 50000) break;
    out = next;
  }
  return out;
}

/** The whole plan as plain text, for copying and for the model's refine turns. */
export function planText(plan: Plan): string {
  return [
    ...plan.options.map((o, i) => `Option ${i + 1}: ${o.title} | Thumbnail: ${o.thumbnail} | First line: ${o.firstLine}`),
    `Intro line: ${INTRO_LINE}`,
    ...plan.beats.map((b, i) => `Beat ${i + 1} ${b.name}: ${b.say} | Show: ${b.show}`),
    `B-roll: ${plan.broll.join("; ")}`,
    `Last line: ${plan.lastLine}`,
    `CTA: ${plan.cta}`,
    `Viewer: ${plan.viewer} | Playlist: ${plan.playlist} | Length: ${plan.length}`,
    `Why: ${plan.why.join(" / ")}`,
    plan.before.length ? `Before you film: ${plan.before.join(" / ")}` : "",
  ].filter(Boolean).join("\n");
}

/** gpt-5.5 without reasoning: about 15 seconds a plan on 2026-12-03 (gpt-5.5 low took ~21 s, gpt-5.4 low ~28 s). */
export const PLAN_MODEL_DEFAULT = "gpt-5.5";

export function outputText(response: unknown): string | null {
  if (!response || typeof response !== "object") return null;
  const value = response as { status?: unknown; output_text?: unknown; output?: unknown };
  if (value.status !== "completed") return null;
  if (typeof value.output_text === "string") return value.output_text;
  if (!Array.isArray(value.output)) return null;
  for (const item of value.output) {
    if (!item || typeof item !== "object" || !("content" in item) || !Array.isArray(item.content)) continue;
    for (const content of item.content) {
      if (content && typeof content === "object" && "type" in content && content.type === "output_text" && "text" in content && typeof content.text === "string") return content.text;
    }
  }
  return null;
}

export type DirectInput = {
  concept: string;
  /** The current plan and Tom's earlier asks, when refining. */
  current?: Plan;
  asks?: string[];
  ask?: string;
};

export type DirectResult = { plan: Plan; model: string; ms: number };

/** Johnny directs: a new plan from the concept, or the current plan rewritten with Tom's ask. Throws on failure. */
export async function directPlan(input: DirectInput, fetcher: typeof fetch = fetch): Promise<DirectResult> {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new Error("Johnny is not set up here (no AI key). Nothing was saved.");
  const model = process.env.SHOWRUNNER_PLAN_MODEL || PLAN_MODEL_DEFAULT;
  const payload = {
    concept: input.concept.trim().slice(0, 50000),
    introLine: INTRO_LINE,
    defaultCta: DEFAULT_CTA,
    ...(input.current ? { currentPlan: input.current, earlierAsks: (input.asks ?? []).slice(-10) } : {}),
    ...(input.ask ? { tomAsks: input.ask.trim().slice(0, 50000) } : {}),
  };
  const started = Date.now();
  let response: Response;
  try {
    response = await fetcher("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        store: false,
        max_output_tokens: 6000,
        ...(model.startsWith("gpt-5") ? { reasoning: { effort: process.env.SHOWRUNNER_PLAN_EFFORT || "none" } } : {}),
        instructions: PLAN_GUIDANCE,
        input: JSON.stringify(payload),
        text: { format: { type: "json_schema", name: "video_plan", strict: true, schema: planJsonSchema } },
      }),
      signal: AbortSignal.timeout(55_000),
    });
  } catch {
    throw new Error("Johnny could not be reached. Try again.");
  }
  if (!response.ok) throw new Error(`Johnny could not be reached (${response.status}). Try again.`);
  const raw = outputText(await response.json());
  if (!raw) throw new Error("Johnny returned no plan. Try again.");
  let plan: Plan;
  try {
    plan = planSchema.parse(JSON.parse(raw));
  } catch {
    throw new Error("Johnny returned a plan that did not fit. Try again.");
  }
  if (!input.ask) plan.changed = "";
  return { plan, model, ms: Date.now() - started };
}
