import { Play } from "lucide-react";
import type { PhaseProps } from "./types";
import { ApprovalFrame, ApprovalsProvider, ApproveButton, ApprovedCount } from "./film/Approvals";
import { animationItems } from "./film/items";
import { NextPhase } from "./film/NextPhase";
import { VisualPreview } from "./film/Previews";

/**
 * Phase 8: Animations (Tom, 2026-12-05). Blender-style 3D and moving charts: a thumbnail and one line each, approved
 * before anything is rendered. The plan names charts and big numbers today, so those become moving charts; it has
 * no 3D objects yet.
 */
export function AnimationsPhase({ ctx }: PhaseProps) {
  const items = animationItems(ctx.plan);
  return (
    <section className="flex flex-col gap-3">
      <p className="text-sm text-slate-600">3D objects and moving charts. QuickBooks is in Screens.</p>
      {items.length ? (
        <ApprovalsProvider planId={ctx.planId} kind="animations" phases={ctx.phases}>
          <p className="text-base font-semibold text-slate-900">
            <ApprovedCount keys={items.map((item) => item.key)} />
          </p>
          <ul className="mt-3 flex flex-col gap-3">
            {items.map((item) => (
              <li key={item.key}>
                <ApprovalFrame id={item.key} className="flex gap-3 overflow-hidden p-2.5">
                  <div className="relative w-28 shrink-0 overflow-hidden rounded-xl [&>div]:rounded-xl">
                    <VisualPreview kind={item.visual} headline="" />
                    <Play size={18} className="absolute left-2 top-2 text-white/80" aria-hidden="true" />
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <p className="font-semibold text-slate-900">{item.name}</p>
                    <p className="text-sm text-slate-600">{item.description}</p>
                    <div className="mt-auto flex justify-end pt-1">
                      <ApproveButton id={item.key} />
                    </div>
                  </div>
                </ApprovalFrame>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-slate-500">ripley renders these when it builds, after you approve.</p>
        </ApprovalsProvider>
      ) : (
        <p className="rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-700">
          No animations planned. Moving charts come from the plan&apos;s charts and big numbers. Tell Johnny if you want a 3D object.
        </p>
      )}
      <NextPhase planId={ctx.planId} to="build" label="Build the video" />
    </section>
  );
}
