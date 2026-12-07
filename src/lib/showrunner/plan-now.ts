import { revalidatePath } from "next/cache";
import { checkRateLimit } from "@/lib/simpleRateLimit";
import { withBrandDataTransaction, type BrandDataContext } from "@/lib/tenancy/context";
import { directPlan, parseVersions, type PlanVersion } from "./plan";

/** Plan a video from its brain dump, as Plan it does (video/actions.ts planVideo). False when it could not. */
export async function planNow(context: BrandDataContext, planId: string): Promise<boolean> {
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

