"use server";

import { revalidatePath } from "next/cache";
import { editOption } from "@/app/(app)/showrunner/plan/actions";
import { mergePhaseState, parsePhaseState, type PhaseEstimate } from "@/lib/showrunner/phases";
import { withBrandDataTransaction } from "@/lib/tenancy/context";
import { PLAN_ID, scriptContext } from "../script/server";

/**
 * Apply in Improve hook (Tom, 2026-12-05). The estimate is merged into phases.estimate under a row
 * lock, so the other parts' scores stay as they are.
 */

export type ImproveApplyResult = { ok: true } | { ok: false; error: string };

function message(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong. Try again.";
}

const score = (value: unknown) => typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100;

async function mergeEstimate(planId: string, change: (estimate: PhaseEstimate) => PhaseEstimate): Promise<ImproveApplyResult> {
  const context = await scriptContext();
  return withBrandDataTransaction(context, async (tx): Promise<ImproveApplyResult> => {
    await tx.$queryRaw`SELECT "id" FROM "ShowrunnerPlan" WHERE "id" = ${planId} FOR UPDATE`;
    const row = await tx.showrunnerPlan.findFirst({ where: { id: planId, brandId: context.brandId }, select: { phases: true } });
    if (!row) return { ok: false, error: "That video is gone." };
    const state = parsePhaseState(row.phases);
    const phases = parsePhaseState(mergePhaseState(state, { estimate: change(state.estimate) }));
    await tx.showrunnerPlan.update({ where: { id: planId }, data: { phases } });
    return { ok: true };
  });
}

/**
 * Improve hook: the taken cards' words become an edit of the picked option (editOption: a new plan version, picked),
 * then the live hook score is saved as the estimate. The total moves by 30% of the gain (Hook is 30 of 100 points).
 * [option] null = no changes, only the score.
 */
export async function applyHookImprove(
  planId: string,
  index: number,
  option: { title: string; thumbnail: string; firstLine: string } | null,
  hook: number,
  base: number,
  note: string,
): Promise<ImproveApplyResult> {
  if (typeof planId !== "string" || !PLAN_ID.test(planId) || !Number.isInteger(index) || !score(hook) || !score(base) || typeof note !== "string") {
    return { ok: false, error: "That did not make sense. Reload and try again." };
  }
  try {
    if (option) {
      const data = new FormData();
      data.set("id", planId);
      data.set("index", String(index));
      data.set("title", String(option.title ?? ""));
      data.set("thumbnail", String(option.thumbnail ?? ""));
      data.set("firstLine", String(option.firstLine ?? ""));
      const edited = await editOption({ error: null }, data);
      if (edited.error) return { ok: false, error: edited.error };
    }
    const gain = Math.round(hook) - Math.round(base);
    const saved = await mergeEstimate(planId, (e) => ({
      ...e,
      hook: Math.round(hook),
      ...(typeof e.total === "number" ? { total: Math.max(0, Math.min(100, Math.round(e.total + gain * 0.3))) } : {}),
      at: new Date().toISOString(),
      // New words make the old reason stale; with no new words, keep it unless a new one came.
      notes: { ...e.notes, hook: note.trim().slice(0, 300) || (option ? undefined : e.notes?.hook) },
    }));
    if (!saved.ok) return option ? { ok: false, error: `The new title was saved, but the score was not: ${saved.error}` } : saved;
  } catch (error) {
    return { ok: false, error: message(error) };
  }
  revalidatePath(`/showrunner/video/${planId}`);
  return { ok: true };
}
