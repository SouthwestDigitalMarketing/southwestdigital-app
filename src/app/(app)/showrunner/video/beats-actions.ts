"use server";

import { revalidatePath } from "next/cache";
import { requireStaffBrandOrThrow } from "@/lib/brands/staff";
import { showChannelBrand } from "@/lib/showrunner/channel-brand";
import { checkRateLimit } from "@/lib/simpleRateLimit";
import { createBrandDataContext, withBrandDataTransaction, type BrandDataContext } from "@/lib/tenancy/context";
import { beatCohesion, beatsText, draftBeats, parseEpisode, pickedHook, rewriteBeat, rollIdeas, scoreEpisode, writeHooks, writeLogline, writeScripts, type Beat, type Episode } from "@/lib/showrunner/beats";
import { directPlan, parseVersions, type PlanVersion } from "@/lib/showrunner/plan";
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
export async function rerollBeat(planId: string, index: number, note = ""): Promise<{ error: string | null; beat: Pick<Beat, "title" | "idea"> | null }> {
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
export async function acceptBeat(planId: string, index: number, beat: Pick<Beat, "title" | "idea">, words = ""): Promise<BeatsState> {
  if (!PLAN_ID.test(planId) || !Number.isInteger(index) || index < 0 || index > 7) return { error: "That beat was not found.", episode: null };
  const clean = { title: String(beat?.title ?? "").replace(/\s+/g, " ").trim().slice(0, 100), idea: String(beat?.idea ?? "").replace(/\s+/g, " ").trim().slice(0, 500) };
  if (!clean.idea) return { error: "That beat is empty.", episode: null };
  const input = String(words ?? "").replace(/\r\n/g, "\n").trim().slice(0, 2000);
  try {
    const context = await beatsContext();
    let episode = await save(context, planId, (now) => ({
      ...now,
      // A changed beat's script and shot no longer fit: cleared, Write script and shot writes them again.
      beats: now.beats.map((one, at) => (at === index ? { ...one, ...clean, input: input || one.input, suggestion: null, script: "", shot: "" } : one)),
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
          ? { ...one, idea: apply ? one.suggestion : one.idea, suggestion: null, ...(apply ? { script: "", shot: "" } : {}) }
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
        beats: parsed.beats.map((beat, at) => (now.beats[at]?.input ? now.beats[at] : { ...beat, input: "", suggestion: null, script: "", shot: "" })),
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

/** Plan this video from its beats: the planner gets the brain dump, the angle and the eight beats, in order. */
export async function planFromBeats(planId: string): Promise<{ error: string | null }> {
  if (!PLAN_ID.test(planId)) return { error: "That video was not found." };
  try {
    const context = await beatsContext();
    if (!checkRateLimit(`showrunner-plan:${context.actorUserId}`, 40, 60 * 60_000).allowed) return { error: "Too many plans this hour. Try again later." };
    const { concept, episode } = await load(context, planId);
    if (!episode.beats.length) return { error: "Pick an angle first." };
    const brief = [
      concept.trim(),
      ...(episode.logline ? [`LOGLINE (the episode's teaser): ${episode.logline}`] : []),
      ...(pickedHook(episode)
        ? [
            `TOM'S PICKED HOOK (make it the first title option word for word, with these thumbnail words, and open the video with this first line): title "${pickedHook(episode)?.title}"; thumbnail "${pickedHook(episode)?.thumbnail}"; first line "${pickedHook(episode)?.line}"`,
          ]
        : []),
      `ANGLE: ${episode.angle}${episode.angleNotes ? `\nTOM'S NOTES ON THE ANGLE (fact): ${episode.angleNotes}` : ""}`,
      `BEATS (the video's hero's journey; keep these eight beats, in this order${episode.twoPart ? "; beats 1-4 are Part 1, 5-8 are Part 2" : ""}):\n${beatsText(episode)}`,
    ].join("\n\n");
    const result = await directPlan({ concept: brief });
    const version: PlanVersion = { at: new Date().toISOString(), ask: null, ...result };
    await withBrandDataTransaction(context, async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "ShowrunnerPlan" WHERE "id" = ${planId} FOR UPDATE`;
      const fresh = await tx.showrunnerPlan.findFirstOrThrow({ where: { id: planId, brandId: context.brandId }, select: { versions: true } });
      await tx.showrunnerPlan.update({ where: { id: planId }, data: { versions: [...parseVersions(fresh.versions), version].slice(-30), picked: 0 } });
    });
    revalidatePath(`/showrunner/video/${planId}`);
    return { error: null };
  } catch (error) {
    return { error: message(error) };
  }
}
