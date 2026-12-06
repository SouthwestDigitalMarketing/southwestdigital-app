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
  type Assessment,
  type Decision,
} from "@/lib/showrunner/editorial";
import { listStories } from "@/lib/showrunner/moment-load";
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

async function takeFor(context: BrandDataContext, text: string, note: string | null, previous: Assessment | null): Promise<Assessment> {
  const [stories, made] = await Promise.all([listStories(context), madeTitles(context)]);
  return assessMoment({ text, note, previous, stories, made });
}

export type MomentFormState = { error: string | null };

/**
 * What just happened? Saves Tom's words first (nothing is lost if Johnny is down), then asks Johnny for his take and
 * opens the moment. Form field: text.
 */
export async function captureMoment(_state: MomentFormState, data: FormData): Promise<MomentFormState> {
  const text = cleanMomentText(data.get("text"));
  if (text.length < 10) return { error: "Say a little more about what happened." };
  const context = await momentContext();
  if (!checkRateLimit(`showrunner-moment:${context.actorUserId}`, 40, 60 * 60_000).allowed) {
    return { error: "Too many this hour. Try again later." };
  }
  let id: string;
  try {
    const row = await withBrandDataTransaction(context, (tx) =>
      tx.showrunnerMoment.create({ data: { brandId: context.brandId, text, createdById: context.actorUserId }, select: { id: true } }),
    );
    id = row.id;
  } catch (error) {
    return { error: message(error) };
  }
  try {
    const assessment = await takeFor(context, text, null, null);
    await withBrandDataTransaction(context, (tx) => tx.showrunnerMoment.update({ where: { id }, data: { assessment } }));
  } catch {
    // Saved without a take: the moment page offers Ask Johnny again.
  }
  revalidatePath("/showrunner/editor");
  const forPlan = String(data.get("forPlan") ?? "");
  redirect(`/showrunner/moment/${encodeURIComponent(id)}${isRowId(forPlan) ? `?plan=${encodeURIComponent(forPlan)}` : ""}`);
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
  try {
    const row = await withBrandDataTransaction(context, (tx) =>
      tx.showrunnerMoment.findFirst({ where: { id, brandId: context.brandId }, select: { text: true, assessment: true, planId: true } }),
    );
    if (!row) return { error: "That moment is gone." };
    if (row.planId) return { error: "This one is already a video." };
    // Tom's note joins the record so the next take, and the video if he makes one, see it.
    const text = note ? `${row.text}\n\nLater (${new Date().toISOString().slice(0, 10)}): ${note}`.slice(0, 8000) : row.text;
    const assessment = await takeFor(context, text, note, parseAssessment(row.assessment));
    await withBrandDataTransaction(context, (tx) =>
      tx.showrunnerMoment.update({ where: { id }, data: { text, assessment, decision: null, decidedAt: null } }),
    );
  } catch (error) {
    return { error: message(error) };
  }
  revalidatePath(`/showrunner/moment/${id}`);
  revalidatePath("/showrunner/editor");
  return { error: null };
}

/**
 * Tom's call. Make it starts a new video with Johnny's angle and Tom's words in the brain dump and opens its Idea
 * phase. Keep for later and Make it put the moment on a storyline: an existing one ("story" = its id), Johnny's new
 * one ("story" = "new"), or none (""). Drop just closes it. forPlan: started from Spark inside a video; Make it fills that
 * video (if it is still empty and not filmed) instead of starting another.
 */
export async function decideMoment(id: string, decision: Decision, forPlan: string | null, data: FormData) {
  if (!isRowId(id) || !(DECISIONS as readonly string[]).includes(decision)) throw new Error("That did not make sense. Reload and try again.");
  const choice = String(data.get("story") ?? "");
  const context = await momentContext();
  const planId = await withBrandDataTransaction(context, async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "ShowrunnerMoment" WHERE "id" = ${id} FOR UPDATE`;
    const row = await tx.showrunnerMoment.findFirst({
      where: { id, brandId: context.brandId },
      select: { text: true, assessment: true, planId: true, storyId: true },
    });
    if (!row) throw new Error("That moment is gone.");
    if (row.planId) return row.planId; // a double tap on Make it opens the same video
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
    if (decision === "make" && forPlan && isRowId(forPlan)) {
      const { count } = await tx.showrunnerPlan.updateMany({
        where: { id: forPlan, brandId: context.brandId, startedAt: null, concept: "" },
        data: { concept: momentConcept(row.text, assessment) },
      });
      if (count) planId = forPlan;
    }
    if (decision === "make" && !planId) {
      const plan = await tx.showrunnerPlan.create({
        data: { brandId: context.brandId, concept: momentConcept(row.text, assessment), versions: [], createdById: context.actorUserId },
        select: { id: true },
      });
      planId = plan.id;
    }
    await tx.showrunnerMoment.update({ where: { id }, data: { decision, decidedAt: new Date(), storyId, planId } });
    return planId;
  });
  revalidatePath("/showrunner/editor");
  revalidatePath(`/showrunner/moment/${id}`);
  if (planId) redirect(`/showrunner/video/${encodeURIComponent(planId)}?phase=idea`);
  redirect("/showrunner/editor");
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
