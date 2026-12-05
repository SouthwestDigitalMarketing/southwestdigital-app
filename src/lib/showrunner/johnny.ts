import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { askJson } from "./llm";
import { phaseLabel, PHASE_IDS, type PhaseId, type PhasePublish } from "./phases";
import { planText, type Plan } from "./plan";
import type { Script } from "./script";

/**
 * Johnny on the video page (Tom, 2026-12-05): one floating button on every phase. Tom says what he wants; Johnny
 * reflects it back as a numbered list and acts only after "Do it". The understand step returns a signed token that
 * carries the one action Johnny will take, so the apply step cannot be forged or changed in the browser.
 * Replaces the old Change something, Talk to the editors and Request changes boxes.
 */

export const MESSAGE_MAX = 4000;
export const TOKEN_MINUTES = 30;

export const JOHNNY_KINDS = ["replan", "rescript", "change-request", "editors", "publish-details", "none"] as const;
export type JohnnyKind = (typeof JOHNNY_KINDS)[number];

const publishOut = z.object({
  description: z.string().max(5000),
  tags: z.array(z.string().trim().min(1).max(100)).max(50),
  category: z.string().trim().max(60),
  language: z.string().trim().max(20),
});

/** What the model must return. Empty publish fields mean "leave as is". */
export const understandingSchema = z.object({
  items: z.array(z.string().trim().min(1).max(400)).max(5),
  reply: z.string().trim().max(1000),
  action: z.object({
    kind: z.enum(JOHNNY_KINDS),
    ask: z.string().trim().max(MESSAGE_MAX),
    publish: publishOut,
  }),
});
export type Understanding = z.infer<typeof understandingSchema>;

/** Strict JSON Schema for askJson (every field required, no extras). */
export const understandingJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["items", "reply", "action"],
  properties: {
    items: { type: "array", items: { type: "string" }, description: "What you understood, 1 to 5 short steps. Empty when nothing should change." },
    reply: { type: "string", description: "One or two short sentences to Tom." },
    action: {
      type: "object",
      additionalProperties: false,
      required: ["kind", "ask", "publish"],
      properties: {
        kind: { type: "string", enum: [...JOHNNY_KINDS] },
        ask: { type: "string", description: "The instruction to carry out, written for the person who does it." },
        publish: {
          type: "object",
          additionalProperties: false,
          required: ["description", "tags", "category", "language"],
          properties: {
            description: { type: "string" },
            tags: { type: "array", items: { type: "string" } },
            category: { type: "string" },
            language: { type: "string" },
          },
        },
      },
    },
  },
} as const;

/** What Johnny can see about the video when he listens. */
export type JohnnyState = {
  phase: PhaseId;
  concept: string;
  plan: Plan | null;
  picked: number;
  script: Script | null;
  /** ripley's row for this video, if Tom has filmed and sent it. */
  video: { batch: string; stage: string | null; url: string | null; visibility: string | null; title: string | null } | null;
  publish: PhasePublish;
};

/** The actions that make sense right now. */
export function allowedKinds(state: Pick<JohnnyState, "concept" | "plan" | "video">): JohnnyKind[] {
  const kinds: JohnnyKind[] = [];
  if (state.plan || state.concept.trim().length >= 5) kinds.push("replan");
  if (state.plan) kinds.push("rescript");
  if (state.video) kinds.push("change-request", "editors");
  kinds.push("publish-details", "none");
  return kinds;
}

export const JOHNNY_GUIDANCE = `You are Johnny, the showrunner for Tom's YouTube channel The Real Estate Bookkeeper: producer and director in one. The AI editors on ripley (the build machine) work for you. Tom talks to you from the video page, often by voice on his phone, so his words may have dictation slips; read for what he means.

Your job in this turn: understand what Tom wants changed on this video and pick ONE action. You do not do the work now. Tom sees your list and taps "Do it" or "Not quite".

Write like you talk to a friend: short sentences, 5th-grade words, no jargon.
- items: 1 to 5 numbered steps of what you will do, each one short and concrete ("Make the title about the $500 mistake"). Use Tom's own facts; never invent numbers, clients or tools.
- reply: one short sentence, like "Here's what I heard:". If Tom only asked a question or said hello, answer it here, use kind "none", and leave items empty.
- action.kind, pick exactly one:
  - "replan": change the plan (title options, thumbnail words, first line, beats, b-roll list, graphics plan, last line, call to action).
  - "rescript": change the words of the script Tom will say.
  - "change-request": change the finished cut on ripley (cuts, order, graphics in the video, sound, thumbnail picture, end). Only after the video was filmed and sent.
  - "editors": ask the AI editors to look again at the cut or answer a question about their notes. Only after the video was filmed and sent.
  - "publish-details": YouTube description, tags, category or language. Fill action.publish with the new values; leave a field "" (or tags []) to keep it as is.
  - "none": nothing to change, or you are not sure. Ask one short question in reply instead.
- Only use a kind listed in allowedKinds. If what Tom wants needs a kind that is not allowed, use "none" and say plainly why in reply (for example, the video has not been filmed yet).
- action.ask: the full instruction for whoever does it (you for the plan and script, the ripley editors for the cut), with every detail Tom gave. Empty for "none".
- If Tom's message starts with what you understood earlier and says it was not quite right, fix the list with his new words.`;

function stateText(state: JohnnyState): string {
  const option = state.plan?.options[Math.min(Math.max(state.picked, 0), state.plan.options.length - 1)];
  return JSON.stringify({
    phase: `${phaseLabel(state.phase)} (${state.phase})`,
    allowedKinds: allowedKinds(state),
    concept: state.concept.slice(0, 6000),
    plan: state.plan ? planText(state.plan).slice(0, 12000) : null,
    pickedOption: option ?? null,
    script: state.script ? state.script.parts.map((part) => `${part.name}: ${part.say}`).join("\n").slice(0, 12000) : null,
    video: state.video ?? "not filmed yet",
    publishDetails: state.publish,
  });
}

export type JohnnyAction = {
  kind: JohnnyKind;
  ask: string;
  publish?: PhasePublish;
};

/** Keeps only what is allowed and well formed; anything off becomes "none". */
export function normalizeAction(raw: Understanding["action"], state: Pick<JohnnyState, "concept" | "plan" | "video">): JohnnyAction {
  const allowed = allowedKinds(state);
  const ask = raw.ask.trim().slice(0, MESSAGE_MAX);
  if (!allowed.includes(raw.kind) || raw.kind === "none") return { kind: "none", ask: "" };
  if (raw.kind === "publish-details") {
    const publish: PhasePublish = {};
    if (raw.publish.description.trim()) publish.description = raw.publish.description.trim();
    const tags = [...new Set(raw.publish.tags.map((tag) => tag.trim()).filter(Boolean))];
    if (tags.length) publish.tags = tags;
    if (raw.publish.category.trim()) publish.category = raw.publish.category.trim();
    if (raw.publish.language.trim()) publish.language = raw.publish.language.trim();
    if (Object.keys(publish).length === 0) return { kind: "none", ask: "" };
    return { kind: "publish-details", ask, publish };
  }
  if (!ask) return { kind: "none", ask: "" };
  return { kind: raw.kind, ask };
}

export type Understood = { items: string[]; reply: string; action: JohnnyAction };

/** Johnny listens: one model call, validated. Throws a plain message on failure. */
export async function understand(message: string, state: JohnnyState, fetcher: typeof fetch = fetch): Promise<Understood> {
  const { raw } = await askJson(
    {
      instructions: JOHNNY_GUIDANCE,
      input: `VIDEO:\n${stateText(state)}\n\nTOM SAYS:\n${message.slice(0, MESSAGE_MAX)}`,
      schema: understandingJsonSchema,
      name: "johnny_understand",
      maxTokens: 2500,
    },
    fetcher,
  );
  let parsed: Understanding;
  try {
    parsed = understandingSchema.parse(JSON.parse(raw));
  } catch {
    throw new Error("Johnny's answer did not make sense. Try again.");
  }
  const action = normalizeAction(parsed.action, state);
  const items = action.kind === "none" ? [] : parsed.items;
  if (action.kind !== "none" && items.length === 0) {
    return { items: [], reply: parsed.reply || "I'm not sure what to change. Say it another way?", action: { kind: "none", ask: "" } };
  }
  return { items, reply: parsed.reply, action };
}

// ---------------------------------------------------------------------------------------------------------------
// The signed token: the action, who asked, for which video and phase, and a guard that goes stale once the thing it
// changes has changed (so a token goes stale after someone else edited the video), and a random id (jti) the apply
// step records in ShowrunnerPlan.phases.johnnyUsed, so each token acts at most once even when the guard repeats
// (ripley clears changeRequestedAt / editorsRequestedAt back to null after it picks a request up).
// ---------------------------------------------------------------------------------------------------------------

const tokenSchema = z.object({
  v: z.literal(1),
  planId: z.string().min(1).max(60),
  phase: z.enum(PHASE_IDS as [PhaseId, ...PhaseId[]]),
  userId: z.string().min(1).max(100),
  guard: z.string().max(100),
  exp: z.number(),
  jti: z.string().regex(/^[A-Za-z0-9_-]{8,40}$/),
  action: z.object({
    kind: z.enum(JOHNNY_KINDS),
    ask: z.string().max(MESSAGE_MAX),
    publish: z
      .object({
        description: z.string().max(5000).optional(),
        tags: z.array(z.string().max(100)).max(50).optional(),
        category: z.string().max(60).optional(),
        language: z.string().max(20).optional(),
      })
      .optional(),
  }),
});
export type JohnnyToken = z.infer<typeof tokenSchema>;

function mac(payload: string, secret: string): string {
  return createHmac("sha256", `showrunner-johnny:${secret}`).update(payload).digest("base64url");
}

export function signJohnnyToken(data: Omit<JohnnyToken, "v" | "exp" | "jti">, now: number, secret: string): string {
  if (!secret) throw new Error("No secret to sign with.");
  const jti = randomBytes(12).toString("base64url");
  const payload = Buffer.from(JSON.stringify({ ...data, v: 1, exp: now + TOKEN_MINUTES * 60_000, jti })).toString("base64url");
  return `${payload}.${mac(payload, secret)}`;
}

export type TokenCheck = { ok: true; token: JohnnyToken } | { ok: false; error: string };

/** The token's contents when it is genuine, unexpired, and for this user, video and phase. */
export function readJohnnyToken(
  value: string,
  expect: { planId: string; phase: string; userId: string },
  now: number,
  secret: string,
): TokenCheck {
  const bad: TokenCheck = { ok: false, error: "That answer from Johnny is not valid. Ask him again." };
  if (!secret || typeof value !== "string") return bad;
  const cut = value.lastIndexOf(".");
  if (cut <= 0) return bad;
  const payload = value.slice(0, cut);
  const given = Buffer.from(value.slice(cut + 1));
  const wanted = Buffer.from(mac(payload, secret));
  if (given.length !== wanted.length || !timingSafeEqual(given, wanted)) return bad;
  let parsed: JohnnyToken;
  try {
    parsed = tokenSchema.parse(JSON.parse(Buffer.from(payload, "base64url").toString("utf8")));
  } catch {
    return bad;
  }
  if (parsed.exp <= now) return { ok: false, error: "That was a while ago. Tell Johnny again." };
  if (parsed.planId !== expect.planId || parsed.phase !== expect.phase || parsed.userId !== expect.userId) return bad;
  return { ok: true, token: parsed };
}

/** What must not have changed between "understand" and "Do it" for each kind. */
export function guardFor(
  kind: JohnnyKind,
  facts: { planUpdatedAt: Date | null; changeRequestedAt: Date | null; editorsRequestedAt: Date | null },
): string {
  const ms = (date: Date | null) => (date ? String(date.getTime()) : "-");
  switch (kind) {
    case "replan":
    case "rescript":
    case "publish-details":
      return `plan:${ms(facts.planUpdatedAt)}`;
    case "change-request":
      return `change:${ms(facts.changeRequestedAt)}`;
    case "editors":
      return `editors:${ms(facts.editorsRequestedAt)}`;
    default:
      return "";
  }
}

/** Where Tom sees the result. */
export function hrefFor(kind: JohnnyKind, planId: string): string | undefined {
  const base = `/showrunner/video/${encodeURIComponent(planId)}`;
  switch (kind) {
    case "replan":
      return `${base}?phase=hook`;
    case "rescript":
      return `${base}?phase=script`;
    case "change-request":
    case "editors":
      return `${base}?phase=review`;
    case "publish-details":
      return `${base}?phase=publish`;
    default:
      return undefined;
  }
}

export function doneMessage(kind: JohnnyKind): string {
  switch (kind) {
    case "replan":
      return "Done. I changed the plan. The old version is kept.";
    case "rescript":
      return "Done. I rewrote the script. The old version is kept.";
    case "change-request":
      return "Sent to ripley. It picks this up within a minute and makes a new private cut.";
    case "editors":
      return "Sent to the editors on ripley. Their new notes show up on Review.";
    case "publish-details":
      return "Saved the YouTube details.";
    default:
      return "Nothing to change.";
  }
}

/** The server secret the token is signed with (AUTH_SECRET, as the app lock uses). Empty when not set. */
export function johnnySecret(): string {
  return process.env.AUTH_SECRET?.trim() || process.env.NEXTAUTH_SECRET?.trim() || "";
}
