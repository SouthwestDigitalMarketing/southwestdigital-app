import Link from "next/link";
import { parseEpisode } from "@/lib/showrunner/beats";
import { scoresFor } from "@/lib/showrunner/scores";
import { EpisodeJourney } from "./journey/EpisodeJourney";
import { IdeasPhase } from "./IdeasPhase";
import type { PhaseProps } from "./types";

/**
 * Hero's journey, the video page's first step (Tom, 2026-12-06): the video is built as a hero's journey. Brain dump
 * the concept, roll six angle cards and pick one, edit the eight beats on the wheel, then Plan this video. Part 2 of
 * an older two-part episode keeps its Did it work? screen.
 */
export function JourneyPhase({ ctx }: PhaseProps) {
  if (ctx.episode?.part === 2) return <IdeasPhase ctx={ctx} />;
  const total = scoresFor({ status: ctx.status, phases: ctx.phases }).total;
  return (
    <div className="space-y-3">
      {ctx.story ? (
        <p className="text-sm text-slate-600">
          Storyline:{" "}
          <Link href={`/showrunner/storylines/${encodeURIComponent(ctx.story.id)}`} className="font-semibold text-slate-900 underline-offset-2 hover:underline">
            {ctx.story.title}
          </Link>
        </p>
      ) : null}
      <EpisodeJourney
        planId={ctx.planId}
        concept={ctx.concept}
        initial={parseEpisode(ctx.phases.journey)}
        planned={Boolean(ctx.plan)}
        actual={total.real ? total.value : null}
      />
    </div>
  );
}
