"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireStaffBrandOrThrow } from "@/lib/brands/staff";
import { showChannelBrand } from "@/lib/showrunner/channel-brand";
import { checkRateLimit } from "@/lib/simpleRateLimit";
import { createBrandDataContext, withBrandDataTransaction, type BrandDataContext } from "@/lib/tenancy/context";
import {
  assessMoment,
  cleanMomentText,
  DECISIONS,
  isRowId,
  momentConcept,
  MOMENT_NOTE_MAX,
  parseAssessment,
  metaphorNote,
  sparkScore,
  type Assessment,
  type Decision,
} from "@/lib/showrunner/editorial";
import { listStories } from "@/lib/showrunner/moment-load";
import { directPlan, parseVersions, type PlanVersion } from "@/lib/showrunner/plan";
import { solutionFrom } from "@/lib/showrunner/episode";
import { parsePhaseState } from "@/lib/showrunner/phases";
import { listPlans } from "@/lib/showrunner/plan-load";
import { loadEpisodes } from "@/lib/showrunner/load";
import { listedVideos, videoListTitle } from "@/lib/showrunner/video-list";

/**
 * The editorial layer (Tom, 2026-12-06): Tom says what just happened, Johnny gives his take, Tom makes the call.
 * Moments live with the channel's videos (The Real Estate Bookkeeper for Lochside), like video/actions.ts.
 */
async function momentContext() {
  const { brand: active, dataContext } = await requireStaffBrandOrThrow();
  const brand = await showChannelBrand(active);
  return createBrandDataContext({ brandId: brand.id, actorUserId: dataContext.actorUserId });
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong. Try again.";
}

/** Titles of videos made or planned, so Johnny does not pitch one that exists. */
async function madeTitles(context: BrandDataContext): Promise<string[]> {
  const [plans, episodes] = await Promise.all([listPlans(context), loadEpisodes(context).catch(() => [])]);
  const planned = plans.flatMap((plan) => {
    const latest = plan.versions.at(-1)?.plan;
    return latest?.options[Math.min(plan.picked, latest.options.length - 1)]?.title ?? [];
  });
  return [...new Set([...listedVideos(episodes).map(videoListTitle), ...planned])].slice(0, 60);
}

async function takeFor(context: BrandDataContext, text: string, note: string | null, previous: Assessment | null, storyId: string | null = null): Promise<Assessment> {
  const [stories, made] = await Promise.all([listStories(context), madeTitles(context)]);
  const first = await assessMoment({ text, note, previous, stories, made, storyId });
  // A drop gets one more look through a metaphor or the investor bridge (Tom, 2026-12-06: frame what does not fit as
  // a metaphor, and keep the forest in view). Johnny may still drop it if there is no honest frame.
  if (first.outcome !== "drop") return first;
  return assessMoment({ text, note: metaphorNote(first.plan?.metaphor ?? ""), previous: first, stories, made, storyId }).catch(() => first);
}

/** The Spark score goes on the video the moment belongs to, so the score row shows it (Tom, 2026-12-06). */
async function saveSpark(context: BrandDataContext, planId: string | null, assessment: Assessment) {
  if (!planId) return;
  await withBrandDataTransaction(context, async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "ShowrunnerPlan" WHERE "id" = ${planId} FOR UPDATE`;
    const row = await tx.showrunnerPlan.findFirst({ where: { id: planId, brandId: context.brandId }, select: { phases: true } });
    if (!row) return;
    const phases = parsePhaseState(row.phases);
    phases.estimate = { ...phases.estimate, spark: sparkScore(assessment) };
    await tx.showrunnerPlan.update({ where: { id: planId }, data: { phases } });
  });
}

export type MomentFormState = { error: string | null };

/** The video's Spark step: where a moment captured inside a video shows Johnny's take (Tom, 2026-12-06). */
const sparkOf = (planId: string) => `/showrunner/video/${encodeURIComponent(planId)}?phase=ideas`;

/**
 * What just happened? Saves Tom's words first (nothing is lost if Johnny is down), then asks Johnny for his take.
 * Inside a video (forPlan, a plan not sent to filming) the moment is linked to that video and the page stays on its
 * Spark step, where the take shows (Tom, 2026-12-06: no leaving the stepper). Without one it opens the moment page.
 * Form fields: text, forPlan.
 */
export async function captureMoment(_state: MomentFormState, data: FormData): Promise<MomentFormState> {
  const text = cleanMomentText(data.get("text"));
  if (text.length < 10) return { error: "Say a little more about what happened." };
  const asked = String(data.get("forPlan") ?? "");
  const context = await momentContext();
  if (!checkRateLimit(`showrunner-moment:${context.actorUserId}`, 40, 60 * 60_000).allowed) {
    return { error: "Too many this hour. Try again later." };
  }
  let id: string;
  let planId: string | null = null;
  let storyId: string | null = null;
  try {
    const row = await withBrandDataTransaction(context, async (tx) => {
      const plan = isRowId(asked)
        ? await tx.showrunnerPlan.findFirst({ where: { id: asked, brandId: context.brandId, startedAt: null }, select: { id: true, storyId: true } })
        : null;
      planId = plan?.id ?? null;
      // The storyline the video was started on (New video, Pick a storyline) frames the take from the start.
      storyId = plan?.storyId ?? null;
      return tx.showrunnerMoment.create({
        data: { brandId: context.brandId, text, planId, storyId, createdById: context.actorUserId },
        select: { id: true },
      });
    });
    id = row.id;
  } catch (error) {
    return { error: message(error) };
  }
  try {
    const assessment = await takeFor(context, text, null, null, storyId);
    await withBrandDataTransaction(context, (tx) => tx.showrunnerMoment.update({ where: { id }, data: { assessment } }));
    await saveSpark(context, planId, assessment);
  } catch {
    // Saved without a take: the take screen offers Ask Johnny again.
  }
  revalidatePath("/showrunner/editor");
  if (planId) {
    revalidatePath(`/showrunner/video/${planId}`);
    redirect(sparkOf(planId));
  }
  redirect(`/showrunner/moment/${encodeURIComponent(id)}`);
}

/**
 * Ask Johnny again, with Tom's note (an answer to his question, "try another angle", or what happened since). A moment
 * kept for later comes back to Waiting on you. Form fields: id, note.
 */
export async function askAgain(_state: MomentFormState, data: FormData): Promise<MomentFormState> {
  const id = String(data.get("id") ?? "");
  const note = String(data.get("note") ?? "").trim().slice(0, MOMENT_NOTE_MAX) || null;
  if (!isRowId(id)) return { error: "That moment was not found." };
  const context = await momentContext();
  if (!checkRateLimit(`showrunner-moment:${context.actorUserId}`, 40, 60 * 60_000).allowed) {
    return { error: "Too many this hour. Try again later." };
  }
  let planId: string | null = null;
  try {
    const row = await withBrandDataTransaction(context, (tx) =>
      tx.showrunnerMoment.findFirst({ where: { id, brandId: context.brandId }, select: { text: true, assessment: true, planId: true, decision: true, storyId: true } }),
    );
    if (!row) return { error: "That moment is gone." };
    if (row.decision === "make") return { error: "This one is already a video." };
    planId = row.planId;
    // Tom's note joins the record so the next take, and the video if he makes one, see it. An Improve on one check
    // (kind=improve) is an instruction to Johnny, not part of what happened: it stays out of the record.
    const text = note && data.get("kind") !== "improve" ? `${row.text}\n\nLater (${new Date().toISOString().slice(0, 10)}): ${note}`.slice(0, 8000) : row.text;
    const assessment = await takeFor(context, text, note, parseAssessment(row.assessment), row.storyId);
    await withBrandDataTransaction(context, (tx) =>
      tx.showrunnerMoment.update({ where: { id }, data: { text, assessment, decision: null, decidedAt: null } }),
    );
    await saveSpark(context, planId, assessment);
  } catch (error) {
    return { error: message(error) };
  }
  revalidatePath(`/showrunner/moment/${id}`);
  if (planId) revalidatePath(`/showrunner/video/${planId}`);
  revalidatePath("/showrunner/editor");
  return { error: null };
}

/**
 * Tom's call. Make it puts Johnny's angle and Tom's words in a video's brain dump and opens its Idea step: the video
 * the moment was captured in, if it is still not planned and not filmed, else a new one. Keep for later and Make it put
 * the moment on a storyline: an existing one ("story" = its id), Johnny's new one ("story" = "new"), or none ("").
 * Keep for later and Drop go back to Videos; the video the moment was captured in is thrown away if it is still empty.
 */
export async function decideMoment(id: string, decision: Decision, data: FormData) {
  if (!isRowId(id) || !(DECISIONS as readonly string[]).includes(decision)) throw new Error("That did not make sense. Reload and try again.");
  const choice = String(data.get("story") ?? "");
  const context = await momentContext();
  const planId = await withBrandDataTransaction(context, async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "ShowrunnerMoment" WHERE "id" = ${id} FOR UPDATE`;
    const row = await tx.showrunnerMoment.findFirst({
      where: { id, brandId: context.brandId },
      select: { text: true, assessment: true, planId: true, storyId: true, decision: true },
    });
    if (!row) throw new Error("That moment is gone.");
    if (row.decision === "make" && row.planId) return row.planId; // a double tap on Make it opens the same video
    const assessment = parseAssessment(row.assessment);
    let storyId: string | null = row.storyId;
    if (decision !== "drop") {
      if (choice === "new" && assessment?.newStory.title) {
        const story = await tx.showrunnerStory.create({
          data: {
            brandId: context.brandId,
            title: assessment.newStory.title,
            question: assessment.newStory.question || null,
            threads: assessment.threads,
            state: "developing",
          },
          select: { id: true },
        });
        storyId = story.id;
      } else if (isRowId(choice)) {
        const story = await tx.showrunnerStory.findFirst({ where: { id: choice, brandId: context.brandId }, select: { id: true, state: true } });
        if (story) {
          storyId = story.id;
          if (story.state === "open") await tx.showrunnerStory.update({ where: { id: story.id }, data: { state: "developing" } });
        }
      } else if (choice === "") {
        storyId = null;
      }
    }
    let planId: string | null = null;
    if (decision === "make") {
      const concept = momentConcept(row.text, assessment, data.get("twoPart") === "1");
      if (row.planId) {
        // The video it was captured in, unless it has been planned or filmed since.
        const { count } = await tx.showrunnerPlan.updateMany({
          where: { id: row.planId, brandId: context.brandId, startedAt: null, versions: { equals: [] } },
          data: { concept },
        });
        if (count) planId = row.planId;
      }
      if (!planId) {
        const plan = await tx.showrunnerPlan.create({
          data: { brandId: context.brandId, concept, versions: [], createdById: context.actorUserId },
          select: { id: true },
        });
        planId = plan.id;
      }
      // Two-part episode (Tom, 2026-12-06), when Tom leaves Two-part ticked: Johnny's plan becomes the Part 2 video,
      // linked to this Part 1. Empty brain dump until Tom reports whether it worked; its Spark step is the plan, the
      // shots and "did it work?".
      if (assessment?.plan && data.get("twoPart") === "1") {
        const existing = await tx.showrunnerPlan.findFirst({ where: { brandId: context.brandId, partOneId: planId }, select: { id: true } });
        if (!existing) {
          await tx.showrunnerPlan.create({
            data: {
              brandId: context.brandId,
              concept: "",
              versions: [],
              partOneId: planId,
              storyId,
              solution: solutionFrom(assessment.plan),
              createdById: context.actorUserId,
            },
            select: { id: true },
          });
        }
      }
    } else if (row.planId) {
      // Not making it now: the empty video it was captured in goes (the moment keeps its words; planId clears).
      await tx.showrunnerPlan.deleteMany({
        where: { id: row.planId, brandId: context.brandId, startedAt: null, concept: "", versions: { equals: [] } },
      });
    }
    await tx.showrunnerMoment.update({
      where: { id },
      data: { decision, decidedAt: new Date(), storyId, ...(decision === "make" ? { planId } : {}) },
    });
    // The video carries the moment's storyline too (videos are driven by storylines, Tom 2026-12-06).
    if (planId) await tx.showrunnerPlan.updateMany({ where: { id: planId, brandId: context.brandId }, data: { storyId } });
    return planId;
  });
  revalidatePath("/showrunner/editor");
  revalidatePath(`/showrunner/moment/${id}`);
  if (planId) {
    const take = await withBrandDataTransaction(context, (tx) =>
      tx.showrunnerMoment.findFirst({ where: { id, brandId: context.brandId }, select: { assessment: true } }),
    );
    const assessment = parseAssessment(take?.assessment);
    if (assessment) await saveSpark(context, planId, assessment);
    // Plan it straight away (Tom, 2026-12-06: the Idea step is gone): Johnny writes the title options, first line and
    // beats, then Hook opens. If planning fails, Concept shows the brain dump with Plan it.
    const planned = await planNow(context, planId);
    redirect(`/showrunner/video/${encodeURIComponent(planId)}?phase=${planned ? "hook" : "ideas"}`);
  }
  redirect("/showrunner/editor");
}

/**
 * Discard a What just happened? from the Videos page (Tom, 2026-12-06): one still waiting or kept for later. Its words
 * go, and the video it was captured in goes too while that video is still unplanned and unfilmed. A moment already
 * made into a video stays (discard the video instead).
 */
export async function discardMoment(id: string): Promise<{ ok: boolean; error?: string }> {
  if (!isRowId(id)) return { ok: false, error: "That was not found." };
  try {
    const context = await momentContext();
    const gone = await withBrandDataTransaction(context, async (tx) => {
      const row = await tx.showrunnerMoment.findFirst({ where: { id, brandId: context.brandId }, select: { planId: true, decision: true } });
      if (!row || row.decision === "make") return false;
      await tx.showrunnerMoment.delete({ where: { id } });
      if (row.planId) {
        await tx.showrunnerPlan.deleteMany({ where: { id: row.planId, brandId: context.brandId, startedAt: null, versions: { equals: [] } } });
      }
      return true;
    });
    if (!gone) return { ok: false, error: "This one is already a video, so it stays." };
  } catch (error) {
    return { ok: false, error: message(error) };
  }
  revalidatePath("/showrunner/editor");
  return { ok: true };
}

/** Plan a video from its brain dump, as Plan it does (video/actions.ts planVideo). False when it could not. */
async function planNow(context: BrandDataContext, planId: string): Promise<boolean> {
  try {
    if (!checkRateLimit(`showrunner-plan:${context.actorUserId}`, 40, 60 * 60_000).allowed) return false;
    const row = await withBrandDataTransaction(context, (tx) =>
      tx.showrunnerPlan.findFirst({ where: { id: planId, brandId: context.brandId }, select: { concept: true, versions: true } }),
    );
    if (!row || row.concept.trim().length < 5 || parseVersions(row.versions).length) return Boolean(row && parseVersions(row.versions).length);
    const result = await directPlan({ concept: row.concept });
    const version: PlanVersion = { at: new Date().toISOString(), ask: null, ...result };
    await withBrandDataTransaction(context, async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "ShowrunnerPlan" WHERE "id" = ${planId} FOR UPDATE`;
      const fresh = await tx.showrunnerPlan.findFirstOrThrow({ where: { id: planId, brandId: context.brandId }, select: { versions: true } });
      await tx.showrunnerPlan.update({ where: { id: planId }, data: { versions: [...parseVersions(fresh.versions), version].slice(-30), picked: 0 } });
    });
    revalidatePath(`/showrunner/video/${planId}`);
    return true;
  } catch {
    return false;
  }
}

/** A storyline's state (open, developing, resolved, archived), from the storyline list. */
export async function setStoryState(storyId: string, state: string) {
  if (!isRowId(storyId) || !["open", "developing", "resolved", "archived"].includes(state)) return;
  const context = await momentContext();
  await withBrandDataTransaction(context, (tx) =>
    tx.showrunnerStory.updateMany({ where: { id: storyId, brandId: context.brandId }, data: { state } }),
  );
  revalidatePath("/showrunner/editor");
}
