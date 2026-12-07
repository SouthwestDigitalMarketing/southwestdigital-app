"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireStaffBrandOrThrow } from "@/lib/brands/staff";
import { showChannelBrand } from "@/lib/showrunner/channel-brand";
import { checkRateLimit } from "@/lib/simpleRateLimit";
import { createBrandDataContext, withBrandDataTransaction } from "@/lib/tenancy/context";
import { directPlan, parseVersions, type PlanVersion } from "@/lib/showrunner/plan";
import { mergePhaseState, parsePhaseState, phasePatchSchema, type PhaseState, type PhaseStatePatch } from "@/lib/showrunner/phases";

/**
 * The video phases page (Tom, 2026-12-05). Plans live with the channel's videos (The Real Estate Bookkeeper for
 * Lochside), like plan/actions.ts.
 */
async function videoContext() {
  const { brand: active, dataContext } = await requireStaffBrandOrThrow();
  const brand = await showChannelBrand(active);
  return createBrandDataContext({ brandId: brand.id, actorUserId: dataContext.actorUserId });
}

const PLAN_ID = /^[a-z0-9]{20,40}$/;

function message(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong. Try again.";
}

export type SavePhaseResult = { ok: true; phases: PhaseState } | { ok: false; error: string };

/**
 * Merge Tom's choices on one phase into ShowrunnerPlan.phases (approvals, beat and shot tags, publish details, the
 * score estimate). null in the patch removes a key. Returns the whole new state.
 */
export async function savePhaseState(planId: string, patch: PhaseStatePatch): Promise<SavePhaseResult> {
  if (typeof planId !== "string" || !PLAN_ID.test(planId)) return { ok: false, error: "Not a video." };
  const parsed = phasePatchSchema.safeParse(patch);
  if (!parsed.success) return { ok: false, error: "That change did not make sense. Reload and try again." };
  const context = await videoContext();
  try {
    const result = await withBrandDataTransaction(context, async (tx): Promise<SavePhaseResult> => {
      await tx.$queryRaw`SELECT "id" FROM "ShowrunnerPlan" WHERE "id" = ${planId} FOR UPDATE`;
      const row = await tx.showrunnerPlan.findFirst({ where: { id: planId, brandId: context.brandId }, select: { phases: true } });
      if (!row) return { ok: false, error: "That video is gone." };
      const phases = parsePhaseState(mergePhaseState(parsePhaseState(row.phases), parsed.data));
      await tx.showrunnerPlan.update({ where: { id: planId }, data: { phases } });
      return { ok: true, phases };
    });
    if (!result.ok) return result;
    revalidatePath(`/showrunner/video/${planId}`);
    return result;
  } catch (error) {
    return { ok: false, error: message(error) };
  }
}

/** An empty plan for this user (a double tap or retry within 2 minutes reuses the one just made). */
async function emptyPlanId(storyId: string | null = null): Promise<string> {
  const context = await videoContext();
  if (!checkRateLimit(`showrunner-video-new:${context.actorUserId}`, 60, 60 * 60_000).allowed) {
    throw new Error("Too many new videos this hour. Try again later.");
  }
  const row = await withBrandDataTransaction(context, async (tx) => {
    // A double tap (or a retry) reuses the empty video this user just made instead of making a second one.
    const recent = await tx.showrunnerPlan.findFirst({
      where: {
        brandId: context.brandId,
        createdById: context.actorUserId,
        concept: "",
        startedAt: null,
        storyId,
        moments: { none: {} }, // not one that already holds a What just happened?
        createdAt: { gte: new Date(Date.now() - 2 * 60_000) },
      },
      orderBy: { createdAt: "desc" },
      select: { id: true, versions: true },
    });
    if (recent && Array.isArray(recent.versions) && recent.versions.length === 0) return { id: recent.id };
    return tx.showrunnerPlan.create({
      data: { brandId: context.brandId, concept: "", versions: [], storyId, createdById: context.actorUserId },
      select: { id: true },
    });
  });
  revalidatePath("/showrunner/editor");
  return row.id;
}

/** New video (Tom, 2026-12-05): an empty plan that opens on the Spark step. */
export async function startVideo() {
  const id = await emptyPlanId();
  redirect(`/showrunner/video/${encodeURIComponent(id)}?phase=ideas`);
}

/**
 * What just happened? on the Videos page (Tom, 2026-12-06): a new video, opened on its Spark step with the capture
 * box open and the mic on, so the take shows inside the video's steps.
 */
export async function startVideoFromMoment() {
  const id = await emptyPlanId();
  redirect(`/showrunner/video/${encodeURIComponent(id)}?phase=ideas&capture=1`);
}

/**
 * New video on a storyline (Tom, 2026-12-06: "this whole process of creating videos needs to be driven by
 * storylines"): from the Pick a storyline screen. The video remembers the storyline; its Spark step opens with the
 * capture box and the mic on, and Johnny's take works inside the storyline. No storyline: storyId "".
 */
export async function startVideoOnStory(storyId: string) {
  const context = await videoContext();
  let story: string | null = null;
  if (PLAN_ID.test(storyId)) {
    const found = await withBrandDataTransaction(context, (tx) =>
      tx.showrunnerStory.findFirst({ where: { id: storyId, brandId: context.brandId }, select: { id: true } }),
    );
    story = found?.id ?? null;
  }
  const id = await emptyPlanId(story);
  // New episode: its Hero's journey tab opens on the brain dump (Tom, 2026-12-06).
  redirect(`/showrunner/video/${encodeURIComponent(id)}?phase=ideas`);
}

/**
 * Discard (Tom, 2026-12-05): a video still in Planning can be thrown away. The line is Start filming: once a plan has
 * gone to ripley (startedAt set) it is a real video and stays. Ideas that pointed at it keep their text (SetNull).
 */
export async function discardVideo(planId: string): Promise<{ ok: boolean; error?: string }> {
  if (!PLAN_ID.test(planId)) return { ok: false, error: "That video was not found." };
  try {
    const context = await videoContext();
    const { count } = await withBrandDataTransaction(context, (tx) =>
      tx.showrunnerPlan.deleteMany({ where: { id: planId, brandId: context.brandId, startedAt: null } }),
    );
    if (!count) return { ok: false, error: "This video is already filmed, so it stays." };
  } catch (error) {
    return { ok: false, error: message(error) };
  }
  revalidatePath("/showrunner/editor");
  return { ok: true };
}

export type PlanVideoState = { error: string | null };

/**
 * Plan it (Idea phase): Johnny turns Tom's brain dump into the plan for this video. The first plan is saved as
 * version 1; planning again with a new brain dump adds a version. Lands on the Hook phase.
 * Form fields: id (the plan id), concept.
 */
export async function planVideo(_state: PlanVideoState, data: FormData): Promise<PlanVideoState> {
  const id = String(data.get("id") ?? "");
  const concept = String(data.get("concept") ?? "").trim().slice(0, 50000);
  if (!PLAN_ID.test(id)) return { error: "Not a video." };
  if (concept.length < 5) return { error: "Say a little about the video first." };
  const context = await videoContext();
  try {
    if (!checkRateLimit(`showrunner-plan:${context.actorUserId}`, 40, 60 * 60_000).allowed) {
      return { error: "Too many plans this hour. Try again later." };
    }
    const exists = await withBrandDataTransaction(context, (tx) =>
      tx.showrunnerPlan.findFirst({ where: { id, brandId: context.brandId }, select: { id: true } }),
    );
    if (!exists) return { error: "That video is gone." };
    const result = await directPlan({ concept });
    const version: PlanVersion = { at: new Date().toISOString(), ask: null, ...result };
    await withBrandDataTransaction(context, async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "ShowrunnerPlan" WHERE "id" = ${id} FOR UPDATE`;
      const fresh = await tx.showrunnerPlan.findFirstOrThrow({ where: { id, brandId: context.brandId }, select: { versions: true } });
      await tx.showrunnerPlan.update({
        where: { id },
        data: { concept, versions: [...parseVersions(fresh.versions), version].slice(-30), picked: 0 },
      });
    });
  } catch (error) {
    return { error: message(error) };
  }
  revalidatePath(`/showrunner/video/${id}`);
  redirect(`/showrunner/video/${encodeURIComponent(id)}?phase=hook`);
}

/** Put the video on a storyline, or none (the Hero's journey tab's picker; Tom, 2026-12-06). */
export async function setPlanStory(planId: string, storyId: string | null): Promise<{ error: string | null }> {
  if (!PLAN_ID.test(planId) || (storyId !== null && !PLAN_ID.test(storyId))) return { error: "That was not found." };
  try {
    const context = await videoContext();
    await withBrandDataTransaction(context, async (tx) => {
      if (storyId) {
        const story = await tx.showrunnerStory.findFirst({ where: { id: storyId, brandId: context.brandId }, select: { id: true } });
        if (!story) throw new Error("That storyline is gone.");
      }
      await tx.showrunnerPlan.updateMany({ where: { id: planId, brandId: context.brandId }, data: { storyId } });
    });
  } catch (error) {
    return { error: message(error) };
  }
  revalidatePath(`/showrunner/video/${planId}`);
  return { error: null };
}
