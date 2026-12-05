import "server-only";

import { requireStaffBrandOrThrow } from "@/lib/brands/staff";
import { showChannelBrand } from "@/lib/showrunner/channel-brand";
import { parseVersions } from "@/lib/showrunner/plan";
import { parseStoredScript, storedScriptJson, type StoredScript } from "@/lib/showrunner/script-analyze";
import { createBrandDataContext, withBrandDataTransaction, type BrandDataContext } from "@/lib/tenancy/context";

/** Scripts live with the channel's videos (The Real Estate Bookkeeper for Lochside), like plan/actions.ts. */
export async function scriptContext(): Promise<BrandDataContext> {
  const { brand: active, dataContext } = await requireStaffBrandOrThrow();
  const brand = await showChannelBrand(active);
  return createBrandDataContext({ brandId: brand.id, actorUserId: dataContext.actorUserId });
}

export const PLAN_ID = /^[a-z0-9]{20,40}$/;

/** The script with its history and last analysis (ctx.script drops both). */
export async function loadStoredScript(context: BrandDataContext, planId: string): Promise<StoredScript | null> {
  if (!PLAN_ID.test(planId)) return null;
  const row = await withBrandDataTransaction(context, (tx) =>
    tx.showrunnerPlan.findFirst({ where: { id: planId, brandId: context.brandId }, select: { script: true } }),
  );
  return row ? parseStoredScript(row.script) : null;
}

/** What Analyze needs besides the script: the brain dump, the picked option and the viewer. */
export async function loadAnalyzeInputs(context: BrandDataContext, planId: string) {
  if (!PLAN_ID.test(planId)) return null;
  const row = await withBrandDataTransaction(context, (tx) =>
    tx.showrunnerPlan.findFirst({ where: { id: planId, brandId: context.brandId }, select: { concept: true, versions: true, picked: true, script: true } }),
  );
  if (!row) return null;
  const plan = parseVersions(row.versions).at(-1)?.plan ?? null;
  const option = plan ? plan.options[Math.min(Math.max(row.picked, 0), plan.options.length - 1)] ?? null : null;
  return { concept: row.concept, option, viewer: plan?.viewer ?? null, stored: parseStoredScript(row.script) };
}

/**
 * Locks the plan row, reads the stored script, lets [change] return the new one (or an error), and saves it.
 * [change] gets null when there is no script yet.
 */
export async function updateStoredScript(
  context: BrandDataContext,
  planId: string,
  change: (stored: StoredScript | null) => { stored: StoredScript } | { error: string },
): Promise<{ stored: StoredScript } | { error: string }> {
  if (!PLAN_ID.test(planId)) return { error: "Not a video." };
  return withBrandDataTransaction(context, async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "ShowrunnerPlan" WHERE "id" = ${planId} FOR UPDATE`;
    const row = await tx.showrunnerPlan.findFirst({ where: { id: planId, brandId: context.brandId }, select: { script: true } });
    if (!row) return { error: "That video is gone." };
    const result = change(parseStoredScript(row.script));
    if ("error" in result) return result;
    await tx.showrunnerPlan.update({ where: { id: planId }, data: { script: storedScriptJson(result.stored) } });
    return result;
  });
}
