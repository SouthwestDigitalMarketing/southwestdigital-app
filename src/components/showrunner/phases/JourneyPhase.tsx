import Link from "next/link";
import { requireAppBrand } from "@/lib/brands/staff";
import { showChannelBrand } from "@/lib/showrunner/channel-brand";
import { parseJourney } from "@/lib/showrunner/journey";
import { createBrandDataContext, withBrandDataTransaction } from "@/lib/tenancy/context";
import { JourneyWheel } from "@/app/(app)/showrunner/storylines/JourneyWheel";
import { WHEEL_PLAN_SELECT, wheelVideos } from "@/app/(app)/showrunner/storylines/wheel-data";
import type { PhaseProps } from "./types";

/**
 * Hero's journey (Tom, 2026-12-06): the video's storyline wheel on the video page, with this video's episode open.
 * Improve and Change this episode work here as on the storyline page.
 */
export async function JourneyPhase({ ctx }: PhaseProps) {
  if (!ctx.story) {
    return (
      <p className="text-sm text-slate-600">
        This video is not on a storyline yet.{" "}
        <Link href="/showrunner/journeys" className="font-semibold underline underline-offset-2">
          See the storylines
        </Link>
      </p>
    );
  }
  const { brand: active, dataContext } = await requireAppBrand();
  const brand = await showChannelBrand(active);
  const context = createBrandDataContext({ brandId: brand.id, actorUserId: dataContext.actorUserId });
  const storyId = ctx.story.id;
  const story = await withBrandDataTransaction(context, (tx) =>
    tx.showrunnerStory.findFirst({
      where: { id: storyId, brandId: context.brandId },
      select: { title: true, question: true, journey: true, plans: { select: WHEEL_PLAN_SELECT } },
    }),
  );
  if (!story) return <p className="text-sm text-slate-600">That storyline is gone.</p>;
  const journey = parseJourney(story.journey);
  const videos = await wheelVideos(context, story.plans);
  const at = journey.slots.findIndex((slot) => slot.planId === ctx.planId);
  return (
    <div className="space-y-3">
      <Link href={`/showrunner/storylines/${encodeURIComponent(storyId)}?tab=journey`} className="text-base font-semibold text-slate-900 underline-offset-2 hover:underline">
        {story.title}
      </Link>
      <JourneyWheel storyId={storyId} journey={journey} videos={videos} question={story.question ?? ""} initial={at >= 0 ? at : undefined} />
    </div>
  );
}
