"use server";

import { revalidatePath } from "next/cache";
import { requireStaffBrandOrThrow } from "@/lib/brands/staff";
import { showChannelBrand } from "@/lib/showrunner/channel-brand";
import { generatedIdeaSchema, ideaBrainDump } from "@/lib/showrunner/idea-generator";
import { createBrandDataContext, withBrandDataTransaction } from "@/lib/tenancy/context";

const PLAN_ID = /^[a-z0-9]{20,40}$/;

export type PickIdeaResult = { ok: true; href: string } | { ok: false; error: string };

/**
 * Use this (Spark phase, Tom 2026-12-05): the picked idea card becomes the video's brain dump
 * (ShowrunnerPlan.concept), and the page moves on to Idea, where Plan it works from it. Plans live with the channel's
 * videos, like video/actions.ts. A filmed video (startedAt set) is refused; a planned one keeps its plan until Plan it
 * runs again (IdeaCards says so).
 */
export async function pickIdea(planId: string, idea: unknown): Promise<PickIdeaResult> {
  if (typeof planId !== "string" || !PLAN_ID.test(planId)) return { ok: false, error: "Not a video." };
  const parsed = generatedIdeaSchema.safeParse(idea);
  if (!parsed.success) return { ok: false, error: "That idea did not make sense. Ask for ideas again." };
  const { brand: active, dataContext } = await requireStaffBrandOrThrow();
  const brand = await showChannelBrand(active);
  const context = createBrandDataContext({ brandId: brand.id, actorUserId: dataContext.actorUserId });
  try {
    const saved = await withBrandDataTransaction(context, async (tx): Promise<PickIdeaResult | null> => {
      const row = await tx.showrunnerPlan.findFirst({
        where: { id: planId, brandId: context.brandId },
        select: { id: true, startedAt: true },
      });
      if (!row) return { ok: false, error: "That video is gone." };
      // A filmed video keeps its idea: the footage was shot for it.
      if (row.startedAt) return { ok: false, error: "This video is already filmed. Start a new video for a new idea." };
      await tx.showrunnerPlan.update({ where: { id: planId }, data: { concept: ideaBrainDump(parsed.data) } });
      return null;
    });
    if (saved) return saved;
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Something went wrong. Try again." };
  }
  revalidatePath(`/showrunner/video/${planId}`);
  return { ok: true, href: `/showrunner/video/${encodeURIComponent(planId)}?phase=ideas` };
}
