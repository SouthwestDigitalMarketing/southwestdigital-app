import type { ReactNode } from "react";
import type { VideoCard } from "@/components/showrunner/VideosInProgress";
import type { EpisodeRow } from "@/lib/showrunner/load";
import type { Plan, PlanVersion } from "@/lib/showrunner/plan";
import type { PhaseId, PhaseState } from "@/lib/showrunner/phases";
import type { Script } from "@/lib/showrunner/script";
import type { Solution } from "@/lib/showrunner/episode";

/**
 * Everything a phase screen gets (the video phases page, Tom 2026-12-05). Built by video/[id]/page.tsx.
 * Plain data only (Dates included), so a phase component may be a server or a client component.
 */
export type VideoPhaseContext = {
  /** ShowrunnerPlan id: the video's id on this page (/showrunner/video/[planId]). */
  planId: string;
  /** The phase on screen (?phase=). */
  phase: PhaseId;
  /** The phase the video is at (first one not done). */
  current: PhaseId;
  /** Phases that are done (the slider's check marks). */
  done: PhaseId[];
  /** Tom's brain dump ("" for a new video not planned yet). */
  concept: string;
  /** The current plan version's plan; null until Plan it has run. */
  plan: Plan | null;
  /** Every plan version, oldest first; the last is current. */
  versions: PlanVersion[];
  /** The word-for-word script (ScriptPanel's type); null until written. */
  script: Script | null;
  /** Which title option is picked (0-based, ShowrunnerPlan.picked; pickOption in plan/actions.ts changes it). */
  picked: number;
  /** Start filming tapped (ISO), or null. */
  startedAt: string | null;
  /** Tom's per-phase choices (ShowrunnerPlan.phases). Change with savePhaseState in app/(app)/showrunner/video/actions.ts. */
  phases: PhaseState;
  /** ripley's row for this video (ShowrunnerVideoStatus with review, editors, graphics, footage, changes); null if not filmed/sent yet. */
  status: EpisodeRow | null;
  /** The same row as the VideosInProgress card (steps, render, files, visibility, thumbnail options); null if not filmed yet. */
  video: VideoCard | null;
  /** ripley batch id (status.batch), or null. Old episode page: /showrunner/editor/[batch]. */
  batch: string | null;
  /** The video's title: picked option's title, else ripley's title, else "New video". */
  title: string;
  /** Two-part episode (Tom, 2026-12-06): which part this is, its other half, and (Part 2) the plan. Null when alone. */
  episode: { part: 1 | 2; partOneId: string | null; partTwoId: string | null; solution: Solution | null } | null;
  /** The storyline this video moves forward (Tom, 2026-12-06: videos are driven by storylines), or null. */
  story: { id: string; title: string; question: string | null; destination: string | null } | null;
};

export type PhaseProps = { ctx: VideoPhaseContext };

/** A phase screen. May be async (a server component). */
export type PhaseComponent = (props: PhaseProps) => ReactNode | Promise<ReactNode>;
