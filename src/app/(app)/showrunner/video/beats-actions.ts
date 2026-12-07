"use server";

import { revalidatePath } from "next/cache";
import type { Prisma } from "@prisma/client";
import { requireStaffBrandOrThrow } from "@/lib/brands/staff";
import { showChannelBrand } from "@/lib/showrunner/channel-brand";
import { checkRateLimit } from "@/lib/simpleRateLimit";
import { createBrandDataContext, withBrandDataTransaction, type BrandDataContext } from "@/lib/tenancy/context";
import { beatCohesion, draftBeats, parseEpisode, pickedHook, refitShots, rewriteBeat, rollIdeas, scoreEpisode, shotOptions, teachBeats, writeHooks, writeLogline, writeScripts, type Beat, type Episode } from "@/lib/showrunner/beats";
import { parseVersions, planSchema, type Plan, type PlanVersion } from "@/lib/showrunner/plan";
import { DEFAULT_CTA, INTRO_LINE } from "@/lib/showrunner/plan-guidance";
import { scriptSchema, type Script } from "@/lib/showrunner/script";
import { isStageName, STAGES, VIEW_KINDS, VIEW_ROLES, type ViewKind, type ViewRole } from "@/lib/showrunner/journey";
import type { Json } from "@/lib/showrunner/phases";

/**
 * The video page's Hero's journey tab (Tom, 2026-12-06): brain dump, roll the angle cards, pick one, eight beats on the
 * wheel, then Plan this video. Everything is saved in ShowrunnerPlan.phases.journey; the brain dump in concept.
 */

const PLAN_ID = /^[a-z0-9]{20,40}$/;

export type BeatsState = { error: string | null; episode: Episode | null };

async function beatsContext() {
  const { brand: active, dataContext } = await requireStaffBrandOrThrow();
  const brand = await showChannelBrand(active);
  return createBrandDataContext({ brandId: brand.id, actorUserId: dataContext.actorUserId });
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong. Try again.";
}

/** The video's brain dump, episode and storyline. */
async function load(context: BrandDataContext, planId: string) {
  const row = await withBrandDataTransaction(context, (tx) =>
    tx.showrunnerPlan.findFirst({
      where: { id: planId, brandId: context.brandId },
      select: { concept: true, phases: true, story: { select: { title: true, question: true, destination: true, background: true } } },
    }),
  );
  if (!row) throw new Error("That video is gone.");
  const phases = row.phases && typeof row.phases === "object" && !Array.isArray(row.phases) ? (row.phases as Record<string, Json>) : {};
  const episode = parseEpisode(phases.journey);
  const story = row.story ? { title: row.story.title, question: row.story.question ?? "", destination: row.story.destination ?? "", background: row.story.background ?? "" } : null;
  return { concept: row.concept, episode, story, input: { concept: row.concept, story, twoPart: episode.twoPart } };
}

/** Change the saved episode under a row lock (and the brain dump, when given). */
async function save(context: BrandDataContext, planId: string, change: (episode: Episode) => Episode, concept?: string): Promise<Episode> {
  const next = await withBrandDataTransaction(context, async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "ShowrunnerPlan" WHERE "id" = ${planId} FOR UPDATE`;
    const row = await tx.showrunnerPlan.findFirstOrThrow({ where: { id: planId, brandId: context.brandId }, select: { phases: true } });
    const phases = row.phases && typeof row.phases === "object" && !Array.isArray(row.phases) ? { ...(row.phases as Record<string, Json>) } : {};
    const episode = change(parseEpisode(phases.journey));
    phases.journey = episode as unknown as Json;
    await tx.showrunnerPlan.update({ where: { id: planId }, data: { phases, ...(concept === undefined ? {} : { concept }) } });
    return episode;
  });
  revalidatePath(`/showrunner/video/${planId}`);
  return next;
}

function allowed(context: BrandDataContext): boolean {
  return checkRateLimit(`showrunner-beats:${context.actorUserId}`, 80, 60 * 60_000).allowed;
}

/** Save the brain dump (and the two-part switch) without rolling. */
export async function saveBrainDump(planId: string, concept: string, twoPart: boolean): Promise<BeatsState> {
  if (!PLAN_ID.test(planId)) return { error: "That video was not found.", episode: null };
  try {
    const context = await beatsContext();
    const text = String(concept ?? "").replace(/\r\n/g, "\n").trim().slice(0, 8000);
    return { error: null, episode: await save(context, planId, (episode) => ({ ...episode, twoPart: Boolean(twoPart) }), text) };
  } catch (error) {
    return { error: message(error), episode: null };
  }
}

/** Save the brain dump, then Johnny scores it and rolls six angle cards. */
export async function rollEpisodeIdeas(planId: string, concept: string, twoPart: boolean): Promise<BeatsState> {
  if (!PLAN_ID.test(planId)) return { error: "That video was not found.", episode: null };
  const text = String(concept ?? "").replace(/\r\n/g, "\n").trim().slice(0, 8000);
  if (text.length < 10) return { error: "Say a bit more about the video first.", episode: null };
  try {
    const context = await beatsContext();
    if (!allowed(context)) return { error: "Too many this hour. Try again later.", episode: null };
    const { story } = await load(context, planId);
    const ideas = await rollIdeas({ concept: text, story, twoPart: Boolean(twoPart) });
    return { error: null, episode: await save(context, planId, (episode) => ({ ...episode, twoPart: Boolean(twoPart), ideas }), text) };
  } catch (error) {
    return { error: message(error), episode: null };
  }
}

/** Pick an angle card: Johnny writes the eight beats around it. */
export async function pickAngle(planId: string, card: number, notes = ""): Promise<BeatsState> {
  if (!PLAN_ID.test(planId) || !Number.isInteger(card) || card < 0 || card > 5) return { error: "That card was not found.", episode: null };
  try {
    const context = await beatsContext();
    if (!allowed(context)) return { error: "Too many this hour. Try again later.", episode: null };
    const { episode, input } = await load(context, planId);
    const picked = episode.ideas?.cards[card];
    if (!picked) return { error: "Roll the ideas again.", episode: null };
    const angle = `${picked.label}: ${picked.change}`;
    const angleNotes = String(notes ?? "").replace(/\r\n/g, "\n").trim().slice(0, 2000);
    const drafted = await draftBeats({ ...input, angle, kind: picked.kind, notes: angleNotes });
    return { error: null, episode: await save(context, planId, (now) => ({ ...now, ...drafted, angle, angleKind: picked.kind, angleNotes })) };
  } catch (error) {
    return { error: message(error), episode: null };
  }
}

/** A new version of one beat, as a preview (not saved). note = Tom's direction (fact). */
export async function rerollBeat(planId: string, index: number, note = ""): Promise<{ error: string | null; beat: Pick<Beat, "title" | "idea" | "viewer" | "visual" | "role"> | null }> {
  if (!PLAN_ID.test(planId) || !Number.isInteger(index) || index < 0 || index > 7) return { error: "That beat was not found.", beat: null };
  try {
    const context = await beatsContext();
    if (!allowed(context)) return { error: "Too many this hour. Try again later.", beat: null };
    const { episode, input } = await load(context, planId);
    if (!episode.beats.length) return { error: "Pick an angle first.", beat: null };
    return { error: null, beat: await rewriteBeat({ ...input, episode, index, note: String(note ?? "").trim().slice(0, 2000) }) };
  } catch (error) {
    return { error: message(error), beat: null };
  }
}

/** Accept a beat (with Tom's words, when he gave them): saved, then the other beats are checked and the video rescored. */
export async function acceptBeat(planId: string, index: number, beat: Pick<Beat, "title" | "idea"> & Partial<Pick<Beat, "viewer" | "visual" | "role">>, words = ""): Promise<BeatsState> {
  if (!PLAN_ID.test(planId) || !Number.isInteger(index) || index < 0 || index > 7) return { error: "That beat was not found.", episode: null };
  const kind = (VIEW_KINDS as readonly string[]).includes(beat?.visual?.kind as string) ? (beat!.visual!.kind as ViewKind) : null;
  const role = (VIEW_ROLES as readonly string[]).includes(beat?.role as string) ? (beat!.role as ViewRole) : null;
  const clean = {
    title: String(beat?.title ?? "").replace(/\s+/g, " ").trim().slice(0, 100),
    idea: String(beat?.idea ?? "").replace(/\s+/g, " ").trim().slice(0, 500),
    ...(kind
      ? {
          viewer: String(beat?.viewer ?? "").replace(/\s+/g, " ").trim().slice(0, 500),
          visual: { kind, what: String(beat?.visual?.what ?? "").replace(/\s+/g, " ").trim().slice(0, 300) },
          role,
        }
      : {}),
  };
  if (!clean.idea) return { error: "That beat is empty.", episode: null };
  const input = String(words ?? "").replace(/\r\n/g, "\n").trim().slice(0, 2000);
  try {
    const context = await beatsContext();
    let episode = await save(context, planId, (now) => ({
      ...now,
      // A changed beat's script and shot no longer fit: cleared, Write script and shot writes them again.
      beats: now.beats.map((one, at) => (at === index ? { ...one, ...clean, input: input || one.input, suggestion: null, script: "", shot: "", approved: false } : one)),
    }));
    const loaded = await load(context, planId);
    const [updates, scored] = await Promise.all([beatCohesion({ ...loaded.input, episode, changed: index }), scoreEpisode({ ...loaded.input, episode })]);
    // The overview follows the stages: score, reason and logline (Tom, 2026-12-07).
    episode = await save(context, planId, (now) => ({
      ...now,
      score: scored.score,
      fit: scored.fit || now.fit,
      logline: scored.logline || now.logline,
      beats: now.beats.map((one, at) => (updates[at] ? { ...one, suggestion: updates[at] } : one)),
    }));
    return { error: null, episode };
  } catch (error) {
    return { error: message(error), episode: null };
  }
}

/** Use or dismiss a suggested beat update (index null = all of them). Using them rescores the video. */
export async function settleBeats(planId: string, index: number | null, apply: boolean): Promise<BeatsState> {
  if (!PLAN_ID.test(planId)) return { error: "That video was not found.", episode: null };
  try {
    const context = await beatsContext();
    let episode = await save(context, planId, (now) => ({
      ...now,
      beats: now.beats.map((one, at) =>
        (index === null || index === at) && one.suggestion
          ? { ...one, idea: apply ? one.suggestion : one.idea, suggestion: null, ...(apply ? { script: "", shot: "", approved: false } : {}) }
          : one,
      ),
    }));
    if (apply) {
      const loaded = await load(context, planId);
      const scored = await scoreEpisode({ ...loaded.input, episode });
      episode = await save(context, planId, (now) => ({ ...now, score: scored.score, fit: scored.fit || now.fit, logline: scored.logline || now.logline }));
    }
    return { error: null, episode };
  } catch (error) {
    return { error: message(error), episode: null };
  }
}

/** Save the overview (brain dump and notes) once the stages exist: nothing is rewritten; the stages are marked as
 * behind the overview so Rewrite stages from overview shows (Tom, 2026-12-07). */
export async function saveOverview(planId: string, concept: string, notes: string): Promise<BeatsState> {
  if (!PLAN_ID.test(planId)) return { error: "That video was not found.", episode: null };
  const text = String(concept ?? "").replace(/\r\n/g, "\n").trim().slice(0, 8000);
  const angleNotes = String(notes ?? "").replace(/\r\n/g, "\n").trim().slice(0, 2000);
  if (text.length < 10) return { error: "Say a bit more about the video first.", episode: null };
  try {
    const context = await beatsContext();
    const { concept: before } = await load(context, planId);
    return {
      error: null,
      episode: await save(
        context,
        planId,
        (now) => ({ ...now, angleNotes, stale: now.beats.length > 0 && (now.stale || before.trim() !== text || now.angleNotes !== angleNotes) }),
        text,
      ),
    };
  } catch (error) {
    return { error: message(error), episode: null };
  }
}

export type StagesDraft = Pick<Episode, "angle" | "angleKind" | "angleNotes" | "arc" | "logline" | "score" | "fit" | "beats">;

/**
 * Rewrite the stages from the overview, as a preview (not saved): the current angle, or a newly picked card with its
 * notes. Beats Tom shaped himself (with his words) are kept as they are.
 */
export async function previewStages(planId: string, card: number | null = null, notes: string | null = null): Promise<{ error: string | null; draft: StagesDraft | null }> {
  if (!PLAN_ID.test(planId) || (card !== null && (!Number.isInteger(card) || card < 0 || card > 5))) return { error: "That was not found.", draft: null };
  try {
    const context = await beatsContext();
    if (!allowed(context)) return { error: "Too many this hour. Try again later.", draft: null };
    const { episode, input } = await load(context, planId);
    const picked = card === null ? null : episode.ideas?.cards[card];
    if (card !== null && !picked) return { error: "Roll the ideas again.", draft: null };
    const angle = picked ? `${picked.label}: ${picked.change}` : episode.angle;
    const angleKind = picked ? picked.kind : episode.angleKind;
    const angleNotes = notes === null ? episode.angleNotes : String(notes).replace(/\r\n/g, "\n").trim().slice(0, 2000);
    if (!angle) return { error: "Pick an angle first.", draft: null };
    const keep = episode.beats.map((beat) => (beat.input ? beat : null));
    const drafted = await draftBeats({ ...input, angle, kind: angleKind, notes: angleNotes, keep });
    return { error: null, draft: { angle, angleKind, angleNotes, ...drafted } };
  } catch (error) {
    return { error: message(error), draft: null };
  }
}

/** Accept a stages preview: saved as the episode (Tom's own beats re-checked and kept), the overview up to date again. */
export async function acceptStages(planId: string, draft: StagesDraft): Promise<BeatsState> {
  if (!PLAN_ID.test(planId)) return { error: "That video was not found.", episode: null };
  const parsed = parseEpisode({ ...draft, beats: draft?.beats });
  if (parsed.beats.length !== 8 || !parsed.angle) return { error: "That rewrite did not fit. Try again.", episode: null };
  try {
    const context = await beatsContext();
    return {
      error: null,
      episode: await save(context, planId, (now) => ({
        ...now,
        angle: parsed.angle,
        angleKind: parsed.angleKind,
        angleNotes: parsed.angleNotes,
        arc: parsed.arc,
        logline: parsed.logline,
        score: parsed.score,
        fit: parsed.fit,
        beats: parsed.beats.map((beat, at) => (now.beats[at]?.input ? now.beats[at] : { ...beat, input: "", suggestion: null, script: "", shot: "", approved: false })),
        stale: false,
      })),
    };
  } catch (error) {
    return { error: message(error), episode: null };
  }
}

/** Write the logline for an episode that has beats but none yet (opened once by the page). */
export async function fillLogline(planId: string): Promise<BeatsState> {
  if (!PLAN_ID.test(planId)) return { error: "That video was not found.", episode: null };
  try {
    const context = await beatsContext();
    if (!allowed(context)) return { error: "Too many this hour. Try again later.", episode: null };
    const { episode, input } = await load(context, planId);
    if (!episode.beats.length || episode.logline) return { error: null, episode };
    const logline = await writeLogline({ ...input, episode });
    return { error: null, episode: await save(context, planId, (now) => ({ ...now, logline })) };
  } catch (error) {
    return { error: message(error), episode: null };
  }
}

/** Three hook options for the video, written on stage 1 (note = Tom's direction). Replaces the options; none picked. */
export async function rollHooks(planId: string, note = ""): Promise<BeatsState> {
  if (!PLAN_ID.test(planId)) return { error: "That video was not found.", episode: null };
  try {
    const context = await beatsContext();
    if (!allowed(context)) return { error: "Too many this hour. Try again later.", episode: null };
    const { episode, input } = await load(context, planId);
    if (!episode.beats.length) return { error: "Write the stages first.", episode: null };
    const options = await writeHooks({ ...input, episode, note: String(note ?? "").trim().slice(0, 2000) });
    return { error: null, episode: await save(context, planId, (now) => ({ ...now, hook: { options, picked: null } })) };
  } catch (error) {
    return { error: message(error), episode: null };
  }
}

/** Pick a hook option (null un-picks). */
export async function pickHook(planId: string, index: number | null): Promise<BeatsState> {
  if (!PLAN_ID.test(planId) || (index !== null && (!Number.isInteger(index) || index < 0 || index > 2))) return { error: "That hook was not found.", episode: null };
  try {
    const context = await beatsContext();
    return {
      error: null,
      episode: await save(context, planId, (now) => ({ ...now, hook: { ...now.hook, picked: index !== null && now.hook.options[index] ? index : null } })),
    };
  } catch (error) {
    return { error: message(error), episode: null };
  }
}

/** "For the viewer" and the visual for an episode written before them (opened once by the page). */
export async function fillViewer(planId: string): Promise<BeatsState> {
  if (!PLAN_ID.test(planId)) return { error: "That video was not found.", episode: null };
  try {
    const context = await beatsContext();
    if (!allowed(context)) return { error: "Too many this hour. Try again later.", episode: null };
    const { episode, input } = await load(context, planId);
    if (!episode.beats.length || episode.beats.every((beat) => beat.visual)) return { error: null, episode };
    const parts = await teachBeats({ ...input, episode });
    return { error: null, episode: await save(context, planId, (now) => ({ ...now, beats: now.beats.map((beat, at) => (beat.visual ? beat : { ...beat, ...parts[at] })) })) };
  } catch (error) {
    return { error: message(error), episode: null };
  }
}

/** Approve (or un-approve) one stage for filming (Tom, 2026-12-07). Only a stage with a script can be approved. */
export async function approveBeat(planId: string, index: number, approved: boolean): Promise<BeatsState> {
  if (!PLAN_ID.test(planId) || !Number.isInteger(index) || index < 0 || index > 7) return { error: "That stage was not found.", episode: null };
  try {
    const context = await beatsContext();
    return {
      error: null,
      episode: await save(context, planId, (now) => ({
        ...now,
        beats: now.beats.map((beat, at) => (at === index ? { ...beat, approved: Boolean(approved) && Boolean(beat.script) } : beat)),
      })),
    };
  } catch (error) {
    return { error: message(error), episode: null };
  }
}

/** Tom's own edit of a stage's script or shot, saved as typed; the stage needs approving again. */
export async function saveBeatScript(planId: string, index: number, field: "script" | "shot", text: string): Promise<BeatsState> {
  if (!PLAN_ID.test(planId) || !Number.isInteger(index) || index < 0 || index > 7 || (field !== "script" && field !== "shot")) return { error: "That stage was not found.", episode: null };
  const value = String(text ?? "").replace(/\r\n/g, "\n").trim().slice(0, field === "script" ? 2000 : 500);
  if (field === "script" && !value) return { error: "The script is empty.", episode: null };
  try {
    const context = await beatsContext();
    return {
      error: null,
      episode: await save(context, planId, (now) => ({ ...now, beats: now.beats.map((beat, at) => (at === index ? { ...beat, [field]: value, approved: false } : beat)) })),
    };
  } catch (error) {
    return { error: message(error), episode: null };
  }
}

/** Three shot options for one stage, from what Tom says now (and his filming notes). Read only. */
export async function getShotOptions(planId: string, index: number, note: string): Promise<{ error: string | null; shots: string[] }> {
  if (!PLAN_ID.test(planId) || !Number.isInteger(index) || index < 0 || index > 7) return { error: "That stage was not found.", shots: [] };
  try {
    const context = await beatsContext();
    if (!allowed(context)) return { error: "Too many this hour. Try again later.", shots: [] };
    const { episode, input } = await load(context, planId);
    return { error: null, shots: await shotOptions({ ...input, episode, index, note: String(note ?? "").trim().slice(0, 1000) }) };
  } catch (error) {
    return { error: message(error), shots: [] };
  }
}

/**
 * A filming note for the whole video (Tom's word, fact): saved with the episode, and every other shot that breaks it is
 * rewritten (those stages need approving again). Johnny follows the notes in every shot after this.
 */
export async function addFilmingNote(planId: string, note: string): Promise<BeatsState> {
  const text = String(note ?? "").replace(/\s+/g, " ").trim().slice(0, 600);
  if (!PLAN_ID.test(planId) || text.length < 3) return { error: "Say what the note is.", episode: null };
  try {
    const context = await beatsContext();
    if (!allowed(context)) return { error: "Too many this hour. Try again later.", episode: null };
    let episode = await save(context, planId, (now) => ({ ...now, filmingNotes: [now.filmingNotes, text].filter(Boolean).join("\n").slice(-2000) }));
    const { input } = await load(context, planId);
    const refit = await refitShots({ ...input, episode, note: text });
    episode = await save(context, planId, (now) => ({
      ...now,
      beats: now.beats.map((beat, at) => (refit[at] && refit[at] !== beat.shot ? { ...beat, shot: refit[at]!, approved: false } : beat)),
    }));
    return { error: null, episode };
  } catch (error) {
    return { error: message(error), episode: null };
  }
}

/** Write the script and shot for every beat that has none (one call, so the words flow). */
export async function writeBeatScripts(planId: string): Promise<BeatsState> {
  if (!PLAN_ID.test(planId)) return { error: "That video was not found.", episode: null };
  try {
    const context = await beatsContext();
    if (!allowed(context)) return { error: "Too many this hour. Try again later.", episode: null };
    const { episode, input } = await load(context, planId);
    const indices = episode.beats.flatMap((beat, at) => (beat.script ? [] : [at]));
    if (!indices.length) return { error: null, episode };
    const written = await writeScripts({ ...input, episode, indices });
    return {
      error: null,
      episode: await save(context, planId, (now) => ({ ...now, beats: now.beats.map((beat, at) => (written.has(at) && !beat.script ? { ...beat, ...written.get(at) } : beat)) })),
    };
  } catch (error) {
    return { error: message(error), episode: null };
  }
}

/**
 * Ready to film (Tom, 2026-12-07): the hero's journey becomes the plan and the script directly, no second planner
 * pass. Missing pieces are filled first: scripts for every stage, and a hook (the best one when none is picked). The
 * plan: the picked hook as option 1 (the other hooks after it), the eight stages as beats (script, shot), the stage
 * scripts as the filming script (open = stage 1, the fixed intro, stages 2-7, end = stage 8).
 */
export async function readyToFilm(planId: string): Promise<{ error: string | null }> {
  if (!PLAN_ID.test(planId)) return { error: "That video was not found." };
  try {
    const context = await beatsContext();
    if (!allowed(context)) return { error: "Too many this hour. Try again later." };
    let { episode } = await load(context, planId);
    const { input } = await load(context, planId);
    if (!episode.beats.length) return { error: "Write the stages first." };
    if (!pickedHook(episode)) {
      const options = episode.hook.options.length ? episode.hook.options : await writeHooks({ ...input, episode });
      episode = await save(context, planId, (now) => ({ ...now, hook: { options, picked: 0 } }));
    }
    const missing = episode.beats.flatMap((beat, at) => (beat.script ? [] : [at]));
    if (missing.length) {
      const written = await writeScripts({ ...input, episode, indices: missing });
      episode = await save(context, planId, (now) => ({ ...now, beats: now.beats.map((beat, at) => (written.has(at) && !beat.script ? { ...beat, ...written.get(at) } : beat)) }));
      if (episode.beats.some((beat) => !beat.script)) return { error: "Johnny could not write every stage's script. Try again." };
    }
    const hook = pickedHook(episode)!;
    const cut = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);
    const name = (at: number) => cut((isStageName(episode.beats[at].title, at) ? "" : episode.beats[at].title) || STAGES[at].name, 80);
    const words = episode.beats.reduce((sum, beat) => sum + beat.script.split(/\s+/).length, 0);
    const lastSentence = episode.beats[7].script.match(/[^.!?]+[.!?]+["”]?\s*$/)?.[0]?.trim() || episode.beats[7].script;
    const plan: Plan = planSchema.parse({
      viewer: "landlord",
      playlist: "Lessons",
      length: `about ${Math.max(1, Math.round(words / 150))} minutes`,
      options: [hook, ...episode.hook.options.filter((one) => one !== hook)]
        .slice(0, 3)
        .map((one) => ({ title: cut(one.title, 90), thumbnail: cut(one.thumbnail || one.title, 60), firstLine: cut(one.line, 300) })),
      beats: episode.beats.map((beat, at) => ({
        name: name(at),
        say: cut(beat.script, 500),
        show: cut(beat.shot || beat.idea, 300),
        // What the viewer is shown: ripley draws these panels (plan.ts VISUAL_KINDS share the kinds).
        // ripley's panel kinds have no Double report or tax return: those show as a screen panel described in "what".
        ...(beat.visual
          ? {
              visual: {
                kind: beat.visual.kind === "double" || beat.visual.kind === "taxreturn" ? "quickbooks" : beat.visual.kind,
                what: cut(`${beat.visual.kind === "double" ? "Double report: " : beat.visual.kind === "taxreturn" ? "Tax return: " : ""}${beat.visual.what || beat.viewer}`, 300),
                record: beat.visual.kind === "talk" || beat.visual.kind === "diagram" || beat.visual.kind === "chart" || beat.visual.kind === "number" ? "" : cut(beat.visual.what, 300),
              },
            }
          : {}),
      })),
      broll: episode.beats.flatMap((beat) => (beat.shot ? [cut(beat.shot, 200)] : [])).slice(0, 10).concat(episode.beats.some((beat) => beat.shot) ? [] : ["Tom on camera"]),
      lastLine: cut(lastSentence, 300),
      cta: DEFAULT_CTA,
      why: [cut(episode.fit || episode.logline || "Built from the hero's journey.", 240)],
      before: [],
      changed: "",
    });
    const script: Script = scriptSchema.parse({
      parts: [
        { kind: "open", name: name(0), say: episode.beats[0].script, tip: cut(episode.beats[0].shot, 240) },
        { kind: "intro", name: "Your intro", say: INTRO_LINE, tip: "Same words every video." },
        ...episode.beats.slice(1, 7).map((beat, i) => ({ kind: "beat", name: name(i + 1), say: beat.script, tip: cut(beat.shot, 240) })),
        { kind: "end", name: name(7), say: episode.beats[7].script, tip: cut(episode.beats[7].shot, 240) },
      ],
      at: new Date().toISOString(),
      model: "hero's journey",
      ask: null,
    });
    const version: PlanVersion = { at: new Date().toISOString(), ask: "Ready to film from the hero's journey", plan, model: "hero's journey", ms: 0 };
    await withBrandDataTransaction(context, async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "ShowrunnerPlan" WHERE "id" = ${planId} FOR UPDATE`;
      const fresh = await tx.showrunnerPlan.findFirstOrThrow({ where: { id: planId, brandId: context.brandId }, select: { versions: true, phases: true } });
      const phases = fresh.phases && typeof fresh.phases === "object" && !Array.isArray(fresh.phases) ? { ...(fresh.phases as Record<string, Json>) } : {};
      // The hook is picked (option 1), so the Hook step counts as done.
      phases.hook = { ...(phases.hook && typeof phases.hook === "object" && !Array.isArray(phases.hook) ? (phases.hook as Record<string, Json>) : {}), picked: 0 };
      await tx.showrunnerPlan.update({
        where: { id: planId },
        data: { versions: [...parseVersions(fresh.versions), version].slice(-30), picked: 0, script: script as unknown as Prisma.InputJsonValue, phases },
      });
    });
    revalidatePath(`/showrunner/video/${planId}`);
    return { error: null };
  } catch (error) {
    return { error: message(error) };
  }
}
