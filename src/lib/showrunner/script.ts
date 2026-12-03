import { z } from "zod";
import { INTRO_LINE, PLAN_GUIDANCE } from "./plan-guidance";
import { outputText, type Plan } from "./plan";

/**
 * The script, beat by beat (Tom, 2026-12-03: no teleprompter budget, so he films one beat at a time). Johnny writes
 * the words Tom says for each part of the plan; Tom reads a card, looks up, says it, and records it as its own clip.
 * The intro line is fixed text, never written by the model.
 */

const text = (max: number) => z.string().trim().min(1).max(max);

export const PART_KINDS = ["open", "intro", "beat", "end"] as const;

export const partSchema = z.object({
  kind: z.enum(PART_KINDS),
  name: text(80),
  say: text(2000),
  tip: z.string().trim().max(240),
});
export type ScriptPart = z.infer<typeof partSchema>;

export const scriptSchema = z.object({
  parts: z.array(partSchema).min(3).max(12),
  at: z.string(),
  model: z.string(),
  ask: z.string().nullable(),
});
export type Script = z.infer<typeof scriptSchema>;

export function parseScript(value: unknown): Script | null {
  const parsed = scriptSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** What the model returns: the open, the beats and the end (the intro is added here). */
const draftSchema = z.object({
  open: z.object({ say: text(2000), tip: z.string().max(240) }),
  beats: z.array(z.object({ name: text(80), say: text(2000), tip: z.string().max(240) })).min(1).max(8),
  end: z.object({ say: text(2000), tip: z.string().max(240) }),
});

const str = { type: "string" } as const;
const piece = { type: "object", additionalProperties: false, required: ["say", "tip"], properties: { say: str, tip: str } } as const;
const draftJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["open", "beats", "end"],
  properties: {
    open: piece,
    beats: {
      type: "array",
      items: { type: "object", additionalProperties: false, required: ["name", "say", "tip"], properties: { name: str, say: str, tip: str } },
    },
    end: piece,
  },
} as const;

export const SCRIPT_GUIDANCE = `${PLAN_GUIDANCE.replace(" You plan; you never write a full script.", "")}

NOW WRITE THE SCRIPT. Tom has approved the plan in the input. Write the exact words he says, beat by beat. He has no teleprompter: he reads one beat on his phone, looks at the lens, and says it in one take, so every beat must be easy to say from short-term memory.
- open: the cold open. Start with the picked option's first line word for word (it carries the thumbnail words), then at most one more sentence that makes them want the rest. 15-35 words.
- beats: one per beat in the plan, same order and names. 50-120 words each. Short spoken sentences, contractions, Tom's voice, 5th-grade words. Only facts from Tom's concept or the plan; never invent numbers, clients or tools. Where a beat needs a number Tom must supply, write [NUMBER] for him to fill in.
- end: the plan's last line, then the call to action in one sentence. 20-45 words.
- Each beat's words set up its planned visual so the graphic lands when Tom says it: say the chart's or the big number's values out loud, walk the diagram's boxes in order, and for a "quickbooks" beat talk the viewer through the screen ("here's the invoice list in QuickBooks...").
- tip: one short filming note per part (where to look, what to hold up, what b-roll to grab right after). For a "quickbooks" beat the tip is what to screen-record, from the plan. Empty if none.
- Never write Tom's intro line; it is added separately.
- When the input has tomAsks, rewrite the current script to do what he asks and keep the rest.`;

export type ScriptInput = {
  concept: string;
  plan: Plan;
  picked: number;
  current?: Script | null;
  ask?: string;
};

/** Johnny writes (or rewrites) the script for the picked option. Throws with a plain message on failure. */
export async function writeScript(input: ScriptInput, fetcher: typeof fetch = fetch): Promise<Script> {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new Error("Johnny is not set up here (no AI key). Nothing was saved.");
  const model = process.env.SHOWRUNNER_PLAN_MODEL || "gpt-5.5";
  const option = input.plan.options[Math.min(Math.max(input.picked, 0), input.plan.options.length - 1)];
  const payload = {
    concept: input.concept.slice(0, 50000),
    plan: { ...input.plan, options: [option] },
    ...(input.current ? { currentScript: input.current.parts } : {}),
    ...(input.ask ? { tomAsks: input.ask.trim().slice(0, 50000) } : {}),
  };
  let response: Response;
  try {
    response = await fetcher("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        store: false,
        max_output_tokens: 8000,
        ...(model.startsWith("gpt-5") ? { reasoning: { effort: process.env.SHOWRUNNER_PLAN_EFFORT || "none" } } : {}),
        instructions: SCRIPT_GUIDANCE,
        input: JSON.stringify(payload),
        text: { format: { type: "json_schema", name: "video_script", strict: true, schema: draftJsonSchema } },
      }),
      signal: AbortSignal.timeout(55_000),
    });
  } catch {
    throw new Error("Johnny could not be reached. Try again.");
  }
  if (!response.ok) throw new Error(`Johnny could not be reached (${response.status}). Try again.`);
  const raw = outputText(await response.json());
  if (!raw) throw new Error("Johnny returned no script. Try again.");
  let draft: z.infer<typeof draftSchema>;
  try {
    draft = draftSchema.parse(JSON.parse(raw));
  } catch {
    throw new Error("Johnny returned a script that did not fit. Try again.");
  }
  return {
    parts: [
      { kind: "open", name: "Cold open", say: draft.open.say, tip: draft.open.tip },
      { kind: "intro", name: "Your intro", say: INTRO_LINE, tip: "Same words every video." },
      ...draft.beats.map((beat) => ({ kind: "beat" as const, name: beat.name, say: beat.say, tip: beat.tip })),
      { kind: "end", name: "Ending", say: draft.end.say, tip: draft.end.tip },
    ],
    at: new Date().toISOString(),
    model,
    ask: input.ask?.trim() || null,
  };
}

/** Tom's own words for one part; the intro stays fixed. */
export function withEditedPart(script: Script, index: number, say: string): { script: Script } | { error: string } {
  const part = script.parts[index];
  if (!part) return { error: "That part is gone." };
  if (part.kind === "intro") return { error: "The intro line is the same every video." };
  const words = say.trim();
  if (!words || words.length > 2000) return { error: "Write up to 2,000 characters." };
  return { script: { ...script, parts: script.parts.map((p, at) => (at === index ? { ...p, say: words } : p)) } };
}

/** The script as lines for the video's instructions, so ripley's cut and checks know what Tom meant to say. */
export function scriptInstructions(script: Script): string {
  return [
    "Script Tom filmed from, one clip per part, in this order:",
    ...script.parts.map((part, index) => `${index + 1}. ${part.name}: "${part.say}"`),
  ].join("\n");
}
