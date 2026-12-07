import { requireAppBrand } from "@/lib/brands/staff";
import { showChannelBrand } from "@/lib/showrunner/channel-brand";
import { listStories } from "@/lib/showrunner/moment-load";
import { createBrandDataContext } from "@/lib/tenancy/context";
import { parseEpisode } from "@/lib/showrunner/beats";
import { scoresFor } from "@/lib/showrunner/scores";
import { EpisodeJourney } from "./journey/EpisodeJourney";
import { StoryPicker } from "./journey/StoryPicker";
import { IdeasPhase } from "./IdeasPhase";
import type { PhaseProps } from "./types";

/**
 * Hero's journey, the video page's first step (Tom, 2026-12-06): the video is built as a hero's journey. Brain dump
 * the concept, roll six angle cards and pick one, edit the eight beats on the wheel, then Plan this video. Part 2 of
 * an older two-part episode keeps its Did it work? screen.
 */
export async function JourneyPhase({ ctx }: PhaseProps) {
  if (ctx.episode?.part === 2) return <IdeasPhase ctx={ctx} />;
  const { brand: active, dataContext } = await requireAppBrand();
  const brand = await showChannelBrand(active);
  const stories = await listStories(createBrandDataContext({ brandId: brand.id, actorUserId: dataContext.actorUserId }));
  const total = scoresFor({ status: ctx.status, phases: ctx.phases }).total;
  return (
    <div className="space-y-3">
      <StoryPicker planId={ctx.planId} current={ctx.story?.id ?? null} stories={stories.map((story) => ({ id: story.id, title: story.title }))} />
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
