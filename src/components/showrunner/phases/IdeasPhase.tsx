import { CaptureForm } from "@/app/(app)/showrunner/moment/CaptureForm";
import { MomentTake } from "@/app/(app)/showrunner/moment/MomentTake";
import { requireAppBrand } from "@/lib/brands/staff";
import { showChannelBrand } from "@/lib/showrunner/channel-brand";
import { listStories, waitingMomentFor } from "@/lib/showrunner/moment-load";
import { createBrandDataContext } from "@/lib/tenancy/context";
import Link from "next/link";
import type { PhaseProps } from "./types";
import { PartTwo } from "./episode/PartTwo";
import { IdeaPhase } from "./IdeaPhase";

/**
 * Spark (Tom, 2026-12-06): What just happened?, right here. The button opens the capture box in place and starts the
 * mic (?capture=1, from the Videos page, opens it at once). After Submit, Johnny's take shows in this same step, not on
 * a page of its own ("we shouldn't be taken out of the stepper"): Make it fills this video and moves to Idea; Keep for
 * later and Drop go back to Videos. Give me ideas and I have my own idea were removed the same day; the idea
 * generator (lib/showrunner/idea-generator.ts, /api/showrunner/ideas) is kept with no screen. Typing an idea directly
 * is the Idea step.
 */
export async function IdeasPhase({ ctx }: PhaseProps) {
  return (
    <div className="space-y-4">
      {ctx.story ? (
        // The storyline this video moves forward, on top (Tom, 2026-12-06).
        <div className="rounded-xl border border-blue-200 bg-blue-50 p-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-blue-800">Storyline</p>
          <p className="mt-1 text-base font-semibold text-slate-900">{ctx.story.title}</p>
          {ctx.story.question ? <p className="mt-0.5 text-sm text-slate-700">{ctx.story.question}</p> : null}
          {ctx.story.destination ? <p className="mt-0.5 text-sm text-slate-700"><b>Going to:</b> {ctx.story.destination}</p> : null}
          <Link href={`/showrunner/storylines/${encodeURIComponent(ctx.story.id)}?back=${encodeURIComponent(`/showrunner/video/${ctx.planId}?phase=ideas`)}`} className="mt-1 inline-flex min-h-9 items-center text-sm font-semibold text-blue-900 underline underline-offset-2">
            Edit storyline
          </Link>
        </div>
      ) : null}
      <SparkBody ctx={ctx} />
    </div>
  );
}

async function SparkBody({ ctx }: PhaseProps) {
  // Part 2 of an episode: its Concept is the plan, the shots and "did it work?" (episode/PartTwo.tsx); once answered,
  // the brain dump written from it is planned right here (the Idea step folded into Concept, Tom 2026-12-06).
  if (ctx.episode?.part === 2 && ctx.episode.solution) {
    return (
      <div className="space-y-6">
        <PartTwo planId={ctx.planId} solution={ctx.episode.solution} />
        {ctx.episode.solution.result && ctx.concept.trim() ? (
          <div className="border-t border-slate-200 pt-4">
            <IdeaPhase ctx={ctx} />
          </div>
        ) : null}
      </div>
    );
  }
  const { brand: active, dataContext } = await requireAppBrand();
  const brand = await showChannelBrand(active);
  const context = createBrandDataContext({ brandId: brand.id, actorUserId: dataContext.actorUserId });
  const moment = ctx.startedAt ? null : await waitingMomentFor(context, ctx.planId);
  if (moment) return <MomentTake moment={moment} stories={await listStories(context)} />;
  // A concept made (or typed): the brain dump, its score, Improve idea and Plan it, here on Concept.
  if (ctx.concept.trim() || ctx.plan) return <IdeaPhase ctx={ctx} />;
  return <CaptureForm forPlan={ctx.planId} collapsed />;
}
