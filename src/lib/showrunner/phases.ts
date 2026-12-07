import { z } from "zod";

/**
 * The video page's 13 steps (Tom, 2026-12-05, approved prototype): one page walks a video from finding an idea to
 * its YouTube results. Ideas (the idea generator) came first later the same day; Map (a look at the channel before
 * picking an idea) went in front of it after that and was removed on 2026-12-06 (Tom: "it's not helping us"); the steps were grouped into Plan, Make and Ship (PHASE_GROUPS). Tom's choices on each phase live in ShowrunnerPlan.phases (this file's PhaseState) so ripley can
 * read them later; ripley's own progress stays in ShowrunnerVideoStatus.
 */
export const PHASES = [
  // Hero's journey (id "ideas", kept for links and saved state): the storyline wheel with this episode open and Plan this
  // video; for a video with no storyline, the What just happened? capture, the take and the brain dump. Was Spark, then
  // Concept; the Idea step folded in, then Concept became this tab (Tom, 2026-12-06).
  { id: "ideas", label: "Hero’s journey" },
  { id: "hook", label: "Hook" },
  { id: "script", label: "Script" },
  { id: "beats", label: "Beats" },
  { id: "broll", label: "B-roll" },
  { id: "screens", label: "Screens" },
  { id: "graphics", label: "Graphics" },
  { id: "animations", label: "Animations" },
  { id: "build", label: "Build" },
  { id: "review", label: "Review" },
  { id: "publish", label: "Publish" },
  { id: "results", label: "Results" },
] as const;

export type PhaseId = (typeof PHASES)[number]["id"];
export const PHASE_IDS = PHASES.map((phase) => phase.id) as PhaseId[];

export function isPhaseId(value: unknown): value is PhaseId {
  return typeof value === "string" && (PHASE_IDS as string[]).includes(value);
}

export function phaseLabel(id: PhaseId): string {
  return PHASES.find((phase) => phase.id === id)?.label ?? id;
}

/** 1-based position in the whole list of steps. The slider numbers steps within their group (stepNumber). */
export function phaseNumber(id: PhaseId): number {
  return PHASE_IDS.indexOf(id) + 1;
}

// ---------------------------------------------------------------------------------------------------------------
// The groups (Tom, 2026-12-05; YouTube and Hero’s journey added 2026-12-06): Hero’s journey, Plan, Make, Ship, YouTube. Every step is in exactly one group, in PHASES order.
// ---------------------------------------------------------------------------------------------------------------

export const PHASE_GROUPS = [
  { id: "journey", label: "Hero’s journey", steps: ["ideas"] },
  { id: "plan", label: "Plan", steps: ["hook", "script"] },
  { id: "make", label: "Make", steps: ["beats", "broll", "screens", "graphics", "animations"] },
  { id: "ship", label: "Ship", steps: ["build", "review"] },
  // YouTube (Tom, 2026-12-06): the upload and publishing status, thumbnail, details and when, then the results.
  { id: "youtube", label: "YouTube", steps: ["publish", "results"] },
] as const satisfies readonly { id: string; label: string; steps: readonly PhaseId[] }[];

export type PhaseGroup = (typeof PHASE_GROUPS)[number];
export type PhaseGroupId = PhaseGroup["id"];

/** The group a step belongs to. */
export function groupOf(step: PhaseId): PhaseGroup {
  return PHASE_GROUPS.find((group) => (group.steps as readonly PhaseId[]).includes(step)) ?? PHASE_GROUPS[0];
}

/** Whether every step of the group is done. */
export function groupDone(group: PhaseGroup | PhaseGroupId, done: readonly PhaseId[]): boolean {
  const g = typeof group === "string" ? PHASE_GROUPS.find((item) => item.id === group) : group;
  if (!g) return false;
  return (g.steps as readonly PhaseId[]).every((step) => done.includes(step));
}

/** 1-based position within its group, as the slider shows it ("2 B-roll"). */
export function stepNumber(step: PhaseId): number {
  return (groupOf(step).steps as readonly PhaseId[]).indexOf(step) + 1;
}

/**
 * Where tapping a group goes: the video's current step if it is in that group, else the group's first step not
 * done, else its first step.
 */
export function groupTarget(group: PhaseGroup, current: PhaseId, done: readonly PhaseId[]): PhaseId {
  const steps = group.steps as readonly PhaseId[];
  if (steps.includes(current)) return current;
  return steps.find((step) => !done.includes(step)) ?? steps[0];
}

// ---------------------------------------------------------------------------------------------------------------
// PhaseState: the ShowrunnerPlan.phases JSON
// ---------------------------------------------------------------------------------------------------------------

export const UPLOAD_STATES = ["todo", "sent", "received"] as const;
export type UploadState = (typeof UPLOAD_STATES)[number];

/** One beat's or one b-roll shot's clip: todo, sent from the phone, received on ripley. A retake replaces it. */
export const uploadTagSchema = z.object({
  state: z.enum(UPLOAD_STATES),
  clipName: z.string().trim().max(300).optional(),
  at: z.string().max(40).optional(),
});
export type UploadTag = z.infer<typeof uploadTagSchema>;

/**
 * Key contract (for ripley, which reads these later; built in components/showrunner/phases/film/items.ts):
 * - approvals.graphics/animations/screens/storyboard: `beat-<plan beat index>-<hash>`, the hash taken over the beat's
 *   visual (kind, what, record) and show, so a replan that changes the visual comes back unapproved. A graphic ripley
 *   built without naming its plan beat (VideoGraphic.beat) is `g-<n>`. `robot-done:<id>` in screens = Tom did that
 *   robot check.
 * - beats / broll: `<0-based index>-<hash of the item's text>` (a script part's name and words, or the shot).
 */
const approvalKey = z.string().trim().min(1).max(80);
const indexKey = z.string().regex(/^\d{1,2}(-[a-z0-9]{1,10})?$/);
const score = z.number().min(0).max(100);

export const APPROVAL_KINDS = ["graphics", "animations", "screens", "storyboard"] as const;
export type ApprovalKind = (typeof APPROVAL_KINDS)[number];

const hookSchema = z.object({ picked: z.number().int().min(0).max(9).optional() });
const approvalMapSchema = z.record(approvalKey, z.boolean());
const uploadMapSchema = z.record(indexKey, uploadTagSchema);
const publishSchema = z.object({
  description: z.string().max(5000).optional(),
  tags: z.array(z.string().trim().min(1).max(100)).max(50).optional(),
  category: z.string().trim().max(60).optional(),
  language: z.string().trim().max(20).optional(),
  /** When tab: what Tom wants the video to be on YouTube. ripley does not read these yet. */
  visibility: z.enum(["private", "unlisted", "public"]).optional(),
  /** Go public at this time (ISO, with offset), only with visibility public. */
  publishAt: z.string().datetime({ offset: true }).optional(),
});
/** Johnny tokens already used (their ids, newest last, capped), so one "Do it" acts once. Server-only. */
const johnnyUsedSchema = z.array(z.string().regex(/^[A-Za-z0-9_-]{8,40}$/)).max(50);
export const JOHNNY_USED_MAX = 50;
const part20 = z.number().min(0).max(20);
const estimateSchema = z.object({
  /** The idea's strength (Tom, 2026-12-06): five parts of 20 (improve.ts IDEA_PARTS), saved with the text they scored. */
  /** The Spark score: the six checks of Johnny's take on the moment this video came from (editorial.ts sparkScore). */
  spark: score.optional(),
  idea: score.optional(),
  ideaParts: z.object({ fit: part20, angle: part20, question: part20, story: part20, payoff: part20 }).partial().optional(),
  /** ideaKey() of the brain dump the idea score is for; a changed brain dump needs scoring again. */
  ideaFor: z.string().max(40).optional(),
  hook: score.optional(),
  open: score.optional(),
  body: score.optional(),
  total: score.optional(),
  at: z.string().max(40).optional(),
  /** One line per part for the Score page ("Beat 1 starts slow."). */
  notes: z
    .object({ idea: z.string().max(300).optional(), hook: z.string().max(300).optional(), open: z.string().max(300).optional(), body: z.string().max(300).optional() })
    .optional(),
});

/** Plain JSON, as stored in ShowrunnerPlan.phases. */
export type Json = string | number | boolean | null | Json[] | { [key: string]: Json };

export const phaseStateSchema = z.object({
  hook: hookSchema,
  approvals: z.object({
    graphics: approvalMapSchema,
    animations: approvalMapSchema,
    screens: approvalMapSchema,
    storyboard: approvalMapSchema,
  }),
  beats: uploadMapSchema,
  broll: uploadMapSchema,
  publish: publishSchema,
  estimate: estimateSchema,
  johnnyUsed: johnnyUsedSchema,
  /** The video's hero's journey: brain dump ideas, the angle and its eight beats (beats.ts parseEpisode reads it). */
  journey: z.custom<Json>(),
});
export type PhaseState = z.infer<typeof phaseStateSchema>;
export type PhaseEstimate = PhaseState["estimate"];
export type PhasePublish = PhaseState["publish"];

/** An idea score saved before it carried ideaFor (2026-12-05's "idea strength") is not tied to any words: drop it. */
function currentIdea(estimate: PhaseEstimate): PhaseEstimate {
  if (estimate.ideaFor) return estimate;
  const rest = { ...estimate };
  delete rest.idea;
  delete rest.ideaParts;
  return rest;
}

export function emptyPhaseState(): PhaseState {
  return {
    hook: {},
    approvals: { graphics: {}, animations: {}, screens: {}, storyboard: {} },
    beats: {},
    broll: {},
    publish: {},
    estimate: {},
    johnnyUsed: [],
    journey: null,
  };
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

/** Keeps the good entries of a map and drops the bad ones. */
function goodEntries<T>(value: unknown, key: z.ZodType<string>, entry: z.ZodType<T>, most = 200): Record<string, T> {
  const out: Record<string, T> = {};
  for (const [k, v] of Object.entries(record(value)).slice(0, most)) {
    const parsedKey = key.safeParse(k);
    const parsed = entry.safeParse(v);
    if (parsedKey.success && parsed.success) out[parsedKey.data] = parsed.data;
  }
  return out;
}

function section<T>(schema: z.ZodType<T>, value: unknown, fallback: T): T {
  const parsed = schema.safeParse(value);
  return parsed.success ? parsed.data : fallback;
}

/** Reads ShowrunnerPlan.phases. Never throws: bad sections or entries fall back to the defaults, good ones stay. */
export function parsePhaseState(json: unknown): PhaseState {
  const raw = record(json);
  const approvals = record(raw.approvals);
  return {
    hook: section(hookSchema, raw.hook, {}),
    approvals: {
      graphics: goodEntries(approvals.graphics, approvalKey, z.boolean()),
      animations: goodEntries(approvals.animations, approvalKey, z.boolean()),
      screens: goodEntries(approvals.screens, approvalKey, z.boolean()),
      storyboard: goodEntries(approvals.storyboard, approvalKey, z.boolean()),
    },
    beats: goodEntries(raw.beats, indexKey, uploadTagSchema),
    broll: goodEntries(raw.broll, indexKey, uploadTagSchema),
    publish: section(publishSchema, raw.publish, {}),
    estimate: currentIdea(section(estimateSchema, raw.estimate, {})),
    johnnyUsed: section(johnnyUsedSchema, raw.johnnyUsed, []),
    journey: (raw.journey ?? null) as Json, // kept as is; beats.ts parses it
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Patches: savePhaseState(planId, patch) merges one of these. null removes a key.
// ---------------------------------------------------------------------------------------------------------------

const nullable = <T extends z.ZodType>(schema: T) => schema.nullable().optional();

export const phasePatchSchema = z
  .object({
    hook: z.object({ picked: nullable(z.number().int().min(0).max(9)) }).strict().optional(),
    approvals: z
      .object({
        graphics: z.record(approvalKey, z.boolean().nullable()).optional(),
        animations: z.record(approvalKey, z.boolean().nullable()).optional(),
        screens: z.record(approvalKey, z.boolean().nullable()).optional(),
        storyboard: z.record(approvalKey, z.boolean().nullable()).optional(),
      })
      .strict()
      .optional(),
    beats: z.record(indexKey, uploadTagSchema.nullable()).optional(),
    broll: z.record(indexKey, uploadTagSchema.nullable()).optional(),
    publish: z
      .object({
        description: nullable(publishSchema.shape.description.unwrap()),
        tags: nullable(publishSchema.shape.tags.unwrap()),
        category: nullable(publishSchema.shape.category.unwrap()),
        language: nullable(publishSchema.shape.language.unwrap()),
        visibility: nullable(publishSchema.shape.visibility.unwrap()),
        publishAt: nullable(publishSchema.shape.publishAt.unwrap()),
      })
      .strict()
      .optional(),
    /** A whole new estimate replaces the old one; null clears it. */
    estimate: estimateSchema.nullable().optional(),
  })
  .strict();
export type PhaseStatePatch = z.infer<typeof phasePatchSchema>;

function mergeMap<T>(base: Record<string, T>, patch: Record<string, T | null> | undefined): Record<string, T> {
  if (!patch) return base;
  const out = { ...base };
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) delete out[key];
    else out[key] = value;
  }
  return out;
}

function mergeFields<T extends object>(base: T, patch: { [K in keyof T]?: T[K] | null } | undefined): T {
  if (!patch) return base;
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue;
    if (value === null) delete out[key];
    else out[key] = value;
  }
  return out as T;
}

/** Pure merge of a patch into the state (the server action re-parses the result). */
export function mergePhaseState(state: PhaseState, patch: PhaseStatePatch): PhaseState {
  return {
    hook: mergeFields(state.hook, patch.hook),
    approvals: {
      graphics: mergeMap(state.approvals.graphics, patch.approvals?.graphics),
      animations: mergeMap(state.approvals.animations, patch.approvals?.animations),
      screens: mergeMap(state.approvals.screens, patch.approvals?.screens),
      storyboard: mergeMap(state.approvals.storyboard, patch.approvals?.storyboard),
    },
    beats: mergeMap(state.beats, patch.beats),
    broll: mergeMap(state.broll, patch.broll),
    publish: mergeFields(state.publish, patch.publish),
    estimate: patch.estimate === null ? {} : patch.estimate ?? state.estimate,
    // Never patchable from the page: only the Johnny route adds to it (markJohnnyUsed).
    johnnyUsed: state.johnnyUsed,
    // Never patchable from the page either: the beats actions write it.
    journey: state.journey,
  };
}

/** The state with this Johnny token id recorded as used (newest last, capped). */
export function markJohnnyUsed(state: PhaseState, id: string): PhaseState {
  return { ...state, johnnyUsed: [...state.johnnyUsed.filter((used) => used !== id), id].slice(-JOHNNY_USED_MAX) };
}

// ---------------------------------------------------------------------------------------------------------------
// Where the video is
// ---------------------------------------------------------------------------------------------------------------

/** What currentPhase needs from the plan (a SavedPlan fits) plus the parsed phases. */
export type PhasePlanInput = {
  /** Tom's brain dump; Ideas is done once there is one (Use this on an idea card saves it). */
  concept?: string;
  versions: readonly unknown[];
  script: unknown | null;
  startedAt: Date | string | null;
  phases: PhaseState;
} | null;

/** What currentPhase needs from ripley's ShowrunnerVideoStatus row (an EpisodeRow fits). Null = not filmed yet. */
export type PhaseStatusInput = { url: string | null; visibility: string | null } | null;

/**
 * Whether a phase is done. Before ripley has the video, Tom's steps decide (an idea picked, planned, hook picked,
 * script written);
 * once ripley has it, the pre-build phases count as done (ripley does not wait for approvals yet) and ripley's
 * state decides the rest: building until it is on YouTube, then Review and Publish until it is public or scheduled.
 */
export function phaseDone(id: PhaseId, plan: PhasePlanInput, status: PhaseStatusInput): boolean {
  const planned = Boolean(plan && plan.versions.length > 0);
  const scripted = Boolean(plan?.script);
  const started = Boolean(plan?.startedAt);
  const filmed = status !== null;
  const online = Boolean(status?.url);
  const out = online && (status?.visibility === "public" || status?.visibility === "scheduled");
  switch (id) {
    // Concept (id "ideas"; Tom, 2026-12-06: Spark renamed Concept, the Idea step folded into it): done once planned.
    case "ideas":
      return planned || filmed;
    case "hook":
      return (planned && (plan?.phases.hook.picked !== undefined || scripted || started)) || filmed;
    case "script":
      return scripted || filmed;
    case "beats":
    case "broll":
    case "screens":
    case "graphics":
    case "animations":
      return filmed;
    case "build":
      return online;
    case "review":
    case "publish":
      return out;
    case "results":
      return false;
  }
}

/** The first phase that is not done (Map for a new video; Results once everything else is). */
export function currentPhase(plan: PhasePlanInput, status: PhaseStatusInput): PhaseId {
  return PHASE_IDS.find((id) => !phaseDone(id, plan, status)) ?? "results";
}

/** Every phase that is done, for the slider's check marks. */
export function donePhases(plan: PhasePlanInput, status: PhaseStatusInput): PhaseId[] {
  return PHASE_IDS.filter((id) => phaseDone(id, plan, status));
}
