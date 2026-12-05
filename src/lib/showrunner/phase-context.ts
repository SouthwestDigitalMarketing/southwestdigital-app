import "server-only";

import type { VideoPhaseContext } from "@/components/showrunner/phases/types";
import type { BrandDataContext } from "@/lib/tenancy/context";
import { videoCardFromStatus } from "./load";
import { currentPhase, donePhases, isPhaseId, type PhaseId } from "./phases";
import { loadPlanStatus } from "./phase-load";
import { loadPlan } from "./plan-load";

/** Loads one video (plan + ripley's row) as the context every phase screen gets. Null when the plan is not there. */
export async function loadVideoPhaseContext(
  context: BrandDataContext,
  planId: string,
  phaseParam?: string | null,
): Promise<VideoPhaseContext | null> {
  const saved = await loadPlan(context, planId);
  if (!saved) return null;
  // Only a plan that went to filming can have a video on ripley.
  const status = saved.startedAt ? await loadPlanStatus(context, saved.id) : null;
  const current = currentPhase(saved, status);
  const phase: PhaseId = isPhaseId(phaseParam) ? phaseParam : current;
  const plan = saved.versions.at(-1)?.plan ?? null;
  const picked = plan ? Math.min(Math.max(saved.picked, 0), plan.options.length - 1) : 0;
  return {
    planId: saved.id,
    phase,
    current,
    done: donePhases(saved, status),
    concept: saved.concept,
    plan,
    versions: saved.versions,
    script: saved.script,
    picked,
    startedAt: saved.startedAt ? saved.startedAt.toISOString() : null,
    phases: saved.phases,
    status,
    video: status ? videoCardFromStatus(status) : null,
    batch: status?.batch ?? null,
    title: plan?.options[picked]?.title ?? status?.title ?? status?.project ?? "New video",
  };
}
