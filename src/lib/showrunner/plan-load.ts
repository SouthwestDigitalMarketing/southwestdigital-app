import "server-only";

import type { BrandDataContext } from "@/lib/tenancy/context";
import { withBrandDataTransaction } from "@/lib/tenancy/context";
import { parseVersions, type PlanVersion } from "./plan";
import { parseScript, type Script } from "./script";
import { parsePhaseState, type PhaseState } from "./phases";

export type SavedPlan = {
  id: string;
  concept: string;
  versions: PlanVersion[];
  picked: number;
  startedAt: Date | null;
  script: Script | null;
  /** Tom's per-phase choices on the video page (phases.ts). */
  phases: PhaseState;
  createdAt: Date;
  updatedAt: Date;
};

const select = { id: true, concept: true, versions: true, picked: true, startedAt: true, script: true, phases: true, createdAt: true, updatedAt: true } as const;

function shape(row: { id: string; concept: string; versions: unknown; picked: number; startedAt: Date | null; script: unknown; phases: unknown; createdAt: Date; updatedAt: Date }): SavedPlan {
  return { ...row, versions: parseVersions(row.versions), script: parseScript(row.script), phases: parsePhaseState(row.phases) };
}

export async function loadPlan(context: BrandDataContext, id: string): Promise<SavedPlan | null> {
  if (!/^[a-z0-9]{20,40}$/.test(id)) return null;
  const row = await withBrandDataTransaction(context, (tx) =>
    tx.showrunnerPlan.findFirst({ where: { id, brandId: context.brandId }, select }),
  );
  return row ? shape(row) : null;
}

export async function listPlans(context: BrandDataContext, take = 30): Promise<SavedPlan[]> {
  const rows = await withBrandDataTransaction(context, (tx) =>
    tx.showrunnerPlan.findMany({ where: { brandId: context.brandId }, orderBy: { updatedAt: "desc" }, take, select }),
  );
  return rows.map(shape);
}
