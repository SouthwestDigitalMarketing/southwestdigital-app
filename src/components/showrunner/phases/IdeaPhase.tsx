import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { PhaseProps } from "./types";
import { IdeaForm } from "./script/IdeaForm";
import { PendingButton } from "./PendingButton";
import { startFilming } from "@/app/(app)/showrunner/plan/actions";

/**
 * Phase 1: Idea (Tom, 2026-12-05). A brain dump, Improve idea, and Plan it, or skip planning and film without a script.
 * Plan it runs planVideo: the first plan, or a new version when planned again.
 */
export function IdeaPhase({ ctx }: PhaseProps) {
  const base = `/showrunner/video/${encodeURIComponent(ctx.planId)}`;
  return (
    <div className="space-y-3">
      <IdeaForm
        planId={ctx.planId}
        concept={ctx.concept}
        planned={ctx.plan !== null}
        title={ctx.title}
        canImprove={ctx.status === null}
        saved={{
          score: ctx.phases.estimate.idea,
          parts: ctx.phases.estimate.ideaParts,
          key: ctx.phases.estimate.ideaFor,
          reason: ctx.phases.estimate.notes?.idea,
        }}
      />
      {ctx.plan ? (
        <Link
          href={`${base}?phase=hook`}
          className="flex min-h-11 items-center justify-center gap-1 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800"
        >
          Keep this plan · Hook <ChevronRight size={16} aria-hidden="true" />
        </Link>
      ) : null}
      {/* Skip planning goes straight to sending clips: with no plan there are no beats to tick. Start filming marks
          the video started and opens the send step, which carries this video's plan marker to ripley. */}
      {ctx.batch || ctx.startedAt ? (
        <Link
          href={`${base}?phase=beats`}
          className="flex min-h-11 items-center justify-center text-sm font-semibold text-slate-600 underline underline-offset-2"
        >
          Skip planning → film without a script
        </Link>
      ) : (
        <form action={startFilming.bind(null, ctx.planId)}>
          <PendingButton
            pendingText="Opening…"
            className="flex min-h-11 w-full items-center justify-center text-sm font-semibold text-slate-600 underline underline-offset-2"
          >
            Skip planning → film without a script
          </PendingButton>
        </form>
      )}
    </div>
  );
}
