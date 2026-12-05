import "server-only";

import type { BrandDataContext } from "@/lib/tenancy/context";
import { withBrandDataTransaction } from "@/lib/tenancy/context";
import { EPISODE_SELECT, onePerEpisode, shapeEpisode, type EpisodeRow } from "./load";
import { planMarker } from "./plan";

/**
 * The video ripley is making from this plan, if Tom has filmed and sent it: the ShowrunnerVideoStatus row whose
 * instructions carry the plan marker (Start filming puts it there). One row per episode (an Add clips batch joins
 * the first one); the newest episode wins if the plan was filmed twice.
 */
export async function loadPlanStatus(context: BrandDataContext, planId: string): Promise<EpisodeRow | null> {
  if (!/^[a-z0-9]{20,40}$/.test(planId)) return null;
  const rows = await withBrandDataTransaction(context, (tx) =>
    tx.showrunnerVideoStatus.findMany({
      where: { brandId: context.brandId, instructions: { contains: planMarker(planId) } },
      orderBy: { batch: "desc" },
      take: 20,
      select: EPISODE_SELECT,
    }),
  );
  const first = onePerEpisode(rows)[0];
  return first ? shapeEpisode(first) : null;
}

/** Which of these plan ids still exist (a deleted plan's video keeps the old episode page). */
export async function existingPlanIds(context: BrandDataContext, ids: string[]): Promise<Set<string>> {
  const wanted = [...new Set(ids.filter((id) => /^[a-z0-9]{20,40}$/.test(id)))].slice(0, 200);
  if (wanted.length === 0) return new Set();
  const rows = await withBrandDataTransaction(context, (tx) =>
    tx.showrunnerPlan.findMany({ where: { brandId: context.brandId, id: { in: wanted } }, select: { id: true } }),
  );
  return new Set(rows.map((row) => row.id));
}

/** Videos still being planned (Tom, 2026-12-05): not sent to filming yet. Empty New videos fall off after a week. */
export function plansInPlanning<T extends { startedAt: Date | null; versions: unknown[]; createdAt: Date }>(plans: T[], now = Date.now()): T[] {
  const weekAgo = now - 7 * 24 * 60 * 60 * 1000;
  return plans.filter((plan) => !plan.startedAt && (plan.versions.length > 0 || plan.createdAt.getTime() > weekAgo)).slice(0, 10);
}
