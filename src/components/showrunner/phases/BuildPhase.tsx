import { ClipTransfers } from "@/components/showrunner/ClipTransfers";
import { WaitingActions } from "@/components/showrunner/WaitingActions";
import { isWaitingForYou } from "@/lib/showrunner/production";
import { AutoRefresh } from "./ship/ShipClient";
import { buildView } from "./ship/ship";
import { BuildSteps, Card, Empty, GoLink, Meter, SoftLink, phaseHref } from "./ship/ui";
import type { PhaseProps } from "./types";

/**
 * Phase: Build (Tom, 2026-12-05). ripley's real progress from its status row: the same steps and numbers as the
 * production bar. Before filming, an empty state. Tom can leave; the page and the bar keep up.
 */
export function BuildPhase({ ctx }: PhaseProps) {
  const video = ctx.video;
  const view = buildView(video);

  if (view.kind === "none") {
    if (ctx.startedAt) {
      return (
        <>
          <AutoRefresh on every={6_000} />
          <Empty
            title="Waiting for your clips"
            action={<SoftLink href={phaseHref(ctx.planId, "beats")}>Go to Beats</SoftLink>}
          >
            <p>ripley starts the build when the first clip from your phone reaches it. This page checks by itself.</p>
          </Empty>
        </>
      );
    }
    return (
      <Empty title="Nothing to build yet" action={<SoftLink href={phaseHref(ctx.planId, "beats")}>Go to Beats</SoftLink>}>
        <p>ripley builds the video after you film the beats and send the clips from your phone.</p>
      </Empty>
    );
  }

  if (view.kind === "built" || !video) {
    return (
      <Card>
        <h2 className="text-base font-semibold text-slate-900">Built</h2>
        <p className="mt-1 text-sm text-slate-600">ripley finished the build and put the video on YouTube.</p>
        <div className="mt-4">
          <GoLink href={phaseHref(ctx.planId, "review")}>Review the cut</GoLink>
        </div>
      </Card>
    );
  }

  const tone = view.stopped ? "bg-rose-600" : view.waiting ? "bg-amber-500" : "bg-slate-900";
  const steps = video.steps ?? [];
  return (
    <div className="space-y-4">
      <AutoRefresh on />
      <Card>
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-base font-semibold text-slate-900">Building on ripley</h2>
          <span className="text-lg font-bold tabular-nums text-slate-900">{view.percent}%</span>
        </div>
        <div className="mt-2">
          <Meter percent={view.percent} tone={tone} />
        </div>
        <p className={`mt-2 text-sm ${view.stopped ? "font-semibold text-rose-700" : view.waiting ? "font-semibold text-amber-800" : "text-slate-600"}`}>
          {view.stopped ? "Stopped: " : ""}
          {view.label}
          {view.step && view.steps ? ` · step ${view.step} of ${view.steps}` : ""}
        </p>
        <p className="mt-1 text-sm text-slate-600">
          {view.minutesLeft ? `About ${view.minutesLeft} min left · ` : ""}You can leave this page. The bar at the top keeps up.
        </p>
        {steps.length ? (
          <div className="mt-4">
            <BuildSteps steps={steps} render={video.render} />
          </div>
        ) : null}
        <ClipTransfers files={video.files} />
        <WaitingActions
          batch={video.batch}
          finishing={Boolean(video.finishRequestedAt)}
          waiting={isWaitingForYou(video.steps, video.stage)}
          published={false}
          held={Boolean(video.held)}
        />
      </Card>
      <p className="px-1 text-xs text-slate-500">
        ripley builds from the plan and your clips. It does not read the approvals on the earlier steps yet, so it makes
        everything planned. When it is done, this page shows Review the cut.
      </p>
    </div>
  );
}
