import type { BrandDataContext } from "@/lib/tenancy/context";
import { parseVersions } from "@/lib/showrunner/plan";
import { parsePhaseState } from "@/lib/showrunner/phases";
import { loadPlanStatus } from "@/lib/showrunner/phase-load";
import { scoresFor } from "@/lib/showrunner/scores";
import { cardDate } from "../editor/VideoCard";

/** A slot's video on the wheel: real title (null until planned), status line, provisional and actual scores. */
export type WheelVideo = { title: string | null; line: string; score: number | null; actual: number | null; filming: boolean };

export const WHEEL_PLAN_SELECT = { id: true, versions: true, picked: true, createdAt: true, startedAt: true, phases: true } as const;

type WheelPlan = { id: string; versions: unknown; picked: number; createdAt: Date; startedAt: Date | null; phases: unknown };

/**
 * The videos in a storyline's slots (the storyline page and the video page's Hero's journey tab): their real title (none
 * until planned: the slot's title shows), status, provisional score (the plan's estimate), and actual score (the
 * scorecard's real total once the finished video is reviewed).
 */
export async function wheelVideos(context: BrandDataContext, plans: WheelPlan[]): Promise<Record<string, WheelVideo>> {
  const videos: Record<string, WheelVideo> = {};
  for (const plan of plans) {
    const latest = parseVersions(plan.versions).at(-1)?.plan;
    const title = latest?.options[Math.min(plan.picked, latest.options.length - 1)]?.title ?? null;
    const phases = parsePhaseState(plan.phases);
    const status = plan.startedAt ? await loadPlanStatus(context, plan.id).catch(() => null) : null;
    const total = scoresFor({ status, phases }).total;
    videos[plan.id] = {
      title,
      line: `${cardDate(plan.createdAt)} · ${status?.url ? "Published" : plan.startedAt ? "Filming" : latest ? "Planned" : "Draft"}`,
      score: typeof phases.estimate.total === "number" ? Math.round(phases.estimate.total) : null,
      actual: total.real ? total.value : null,
      filming: Boolean(plan.startedAt || status),
    };
  }
  return videos;
}
