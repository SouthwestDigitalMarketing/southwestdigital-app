import { CaptureForm } from "@/app/(app)/showrunner/moment/CaptureForm";
import { MomentTake } from "@/app/(app)/showrunner/moment/MomentTake";
import { requireAppBrand } from "@/lib/brands/staff";
import { showChannelBrand } from "@/lib/showrunner/channel-brand";
import { listStories, waitingMomentFor } from "@/lib/showrunner/moment-load";
import { createBrandDataContext } from "@/lib/tenancy/context";
import type { PhaseProps } from "./types";
import { PartTwo } from "./episode/PartTwo";

/**
 * Spark (Tom, 2026-12-06): What just happened?, right here. The button opens the capture box in place and starts the
 * mic (?capture=1, from the Videos page, opens it at once). After Submit, Johnny's take shows in this same step, not on
 * a page of its own ("we shouldn't be taken out of the stepper"): Make it fills this video and moves to Idea; Keep for
 * later and Drop go back to Videos. Give me ideas and I have my own idea were removed the same day; the idea
 * generator (lib/showrunner/idea-generator.ts, /api/showrunner/ideas) is kept with no screen. Typing an idea directly
 * is the Idea step.
 */
export async function IdeasPhase({ ctx }: PhaseProps) {
  // Part 2 of an episode: its Spark is the plan, the shots and "did it work?" (episode/PartTwo.tsx).
  if (ctx.episode?.part === 2 && ctx.episode.solution) return <PartTwo planId={ctx.planId} solution={ctx.episode.solution} />;
  const { brand: active, dataContext } = await requireAppBrand();
  const brand = await showChannelBrand(active);
  const context = createBrandDataContext({ brandId: brand.id, actorUserId: dataContext.actorUserId });
  const moment = ctx.startedAt ? null : await waitingMomentFor(context, ctx.planId);
  if (moment) return <MomentTake moment={moment} stories={await listStories(context)} />;
  return <CaptureForm forPlan={ctx.planId} collapsed />;
}
