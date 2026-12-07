import Link from "next/link";
import { requireAppBrand } from "@/lib/brands/staff";
import { showChannelBrand } from "@/lib/showrunner/channel-brand";
import { parseJourney } from "@/lib/showrunner/journey";
import { createBrandDataContext, withBrandDataTransaction } from "@/lib/tenancy/context";
import { JourneyWheel } from "@/app/(app)/showrunner/storylines/JourneyWheel";
import { WHEEL_PLAN_SELECT, wheelVideos } from "@/app/(app)/showrunner/storylines/wheel-data";
import { planSlotVideo } from "@/app/(app)/showrunner/storylines/actions";
import { IdeasPhase } from "./IdeasPhase";
import { PendingButton } from "./PendingButton";
import type { PhaseProps } from "./types";

/**
 * Hero's journey, the video page's first step (Tom, 2026-12-06; replaced Concept): the video's storyline wheel with
 * this video's episode open (Improve and Change this episode work here), and Plan this video until it is planned. A
 * video with no storyline gets the old Concept screen (capture, take, brain dump, Plan it).
 */
export async function JourneyPhase({ ctx }: PhaseProps) {
  // No storyline (a What just happened? video) or Part 2 of an episode: the capture, take and brain dump, as before.
  if (!ctx.story || ctx.episode?.part === 2) return <IdeasPhase ctx={ctx} />;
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
      {ctx.plan ? null : (
        <form action={planSlotVideo.bind(null, ctx.planId)}>
          <PendingButton pendingText="Planning… about 20 seconds" className="flex min-h-12 w-full items-center justify-center rounded-xl bg-[#ff0000] px-4 text-base font-semibold text-white hover:bg-red-700">
            Plan this video
          </PendingButton>
        </form>
      )}
    </div>
  );
}
