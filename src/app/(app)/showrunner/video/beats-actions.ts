"use server";

import { revalidatePath } from "next/cache";
import { requireStaffBrandOrThrow } from "@/lib/brands/staff";
import { showChannelBrand } from "@/lib/showrunner/channel-brand";
import { checkRateLimit } from "@/lib/simpleRateLimit";
import { createBrandDataContext, withBrandDataTransaction, type BrandDataContext } from "@/lib/tenancy/context";
import { beatCohesion, beatsText, draftBeats, parseEpisode, rewriteBeat, rollIdeas, scoreEpisode, writeLogline, type Beat, type Episode } from "@/lib/showrunner/beats";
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
      beats: now.beats.map((one, at) => (at === index ? { ...one, ...clean, input: input || one.input, suggestion: null } : one)),
    }));
    const loaded = await load(context, planId);
    const [updates, scored] = await Promise.all([beatCohesion({ ...loaded.input, episode, changed: index }), scoreEpisode({ ...loaded.input, episode })]);
    episode = await save(context, planId, (now) => ({
      ...now,
      score: scored.score,
      fit: scored.fit || now.fit,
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
        (index === null || index === at) && one.suggestion ? { ...one, idea: apply ? one.suggestion : one.idea, suggestion: null } : one,
      ),
    }));
    if (apply) {
      const loaded = await load(context, planId);
      const scored = await scoreEpisode({ ...loaded.input, episode });
      episode = await save(context, planId, (now) => ({ ...now, score: scored.score, fit: scored.fit || now.fit }));
    }
    return { error: null, episode };
  } catch (error) {
    return { error: message(error), episode: null };
  }
}

/** Back to the cards: clears the beats (the brain dump and the rolled cards stay). */
export async function clearBeats(planId: string): Promise<BeatsState> {
  if (!PLAN_ID.test(planId)) return { error: "That video was not found.", episode: null };
  try {
    const context = await beatsContext();
    return { error: null, episode: await save(context, planId, (now) => ({ ...now, beats: [], angle: "", angleKind: null, angleNotes: "", arc: "", logline: "", score: null, fit: "" })) };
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
