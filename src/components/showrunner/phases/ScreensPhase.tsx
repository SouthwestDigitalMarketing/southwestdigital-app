import Link from "next/link";
import { ChevronRight, MonitorPlay } from "lucide-react";
import type { PhaseProps } from "./types";
import { ApprovalFrame, ApprovalsProvider, ApproveButton, ApprovedCount, RedoButton } from "./film/Approvals";
import { approvedCount, robotCheck, screenItems, storyboardFrames } from "./film/items";
import { NextPhase } from "./film/NextPhase";
import { RobotCheckBanner } from "./film/RobotCheck";

/** What ripley has said about its screen captures, in plain words. Never a made-up count. */
function captureLine(details: unknown, hasStatus: boolean): string {
  const count = details && typeof details === "object" ? (details as { quickbooksScreens?: unknown }).quickbooksScreens : undefined;
  if (typeof count === "number" && count > 0) return `ripley has captured ${count} QuickBooks screen${count === 1 ? "" : "s"} for this video.`;
  return hasStatus ? "ripley captures these when it builds. Nothing captured yet." : "ripley captures these when it builds. Nothing to film.";
}

/**
 * Phase 6: Screens (Tom, 2026-12-05). Screen recordings ripley captures on its own in its agent Chrome (QuickBooks
 * uses the sample company, never a client). Tom approves or asks for a redo; the robot-check banner shows when ripley
 * flags one; the QuickBooks zoom storyboard is a page inside this phase.
 */
export function ScreensPhase({ ctx }: PhaseProps) {
  const items = screenItems(ctx.plan);
  const frames = storyboardFrames(ctx.plan, ctx.script);
  const check = robotCheck(ctx.status?.details);
  const base = `/showrunner/video/${encodeURIComponent(ctx.planId)}`;
  const framesOk = approvedCount(frames.map((frame) => frame.key), ctx.phases.approvals.storyboard);
  return (
    <section className="flex flex-col gap-3">
      <p className="text-sm text-slate-600">
        Nothing to film. ripley opens each screen in its browser and records it. QuickBooks uses the sample company, never a real client.
      </p>

      <div className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-3 text-sm text-slate-700">
        <MonitorPlay size={20} className="mt-0.5 shrink-0 text-slate-500" aria-hidden="true" />
        <p>{captureLine(ctx.status?.details, Boolean(ctx.status))}</p>
      </div>

      {check ? <RobotCheckBanner planId={ctx.planId} phases={ctx.phases} check={check} /> : null}

      {frames.length ? (
        <Link
          href={`${base}/storyboard`}
          className="flex min-h-14 items-center gap-3 rounded-2xl border border-emerald-300 bg-emerald-50 p-3 hover:bg-emerald-100"
        >
          <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#2ca01c] text-sm font-extrabold text-white">QB</span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold text-slate-900">QuickBooks zoom storyboard</span>
            <span className="block text-xs text-slate-600">
              Zoom and red callouts, like our help pages · {framesOk} of {frames.length} frame{frames.length === 1 ? "" : "s"} approved
            </span>
          </span>
          <span className="inline-flex shrink-0 items-center text-sm font-semibold text-emerald-800">
            Review <ChevronRight size={16} aria-hidden="true" />
          </span>
        </Link>
      ) : null}

      {items.length ? (
        <ApprovalsProvider planId={ctx.planId} kind="screens" phases={ctx.phases}>
          <p className="text-sm font-semibold text-slate-900">
            <ApprovedCount keys={items.map((item) => item.key)} />
          </p>
          <ul className="mt-2 flex flex-col gap-2">
            {items.map((item) => (
              <li key={item.key}>
                <ApprovalFrame id={item.key} className="p-3">
                  <div className="flex items-start gap-3">
                    <span
                      aria-hidden="true"
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-xs font-extrabold text-white ${item.quickbooks ? "bg-[#2ca01c]" : "bg-slate-700"}`}
                    >
                      {item.quickbooks ? "QB" : <MonitorPlay size={18} />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className={`font-semibold ${item.quickbooks ? "text-emerald-800" : "text-slate-900"}`}>{item.what}</p>
                      <p className="text-xs text-slate-500">{item.beat} · waiting for ripley</p>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap items-start justify-end gap-2">
                    <RedoButton id={item.key} hint="Tap J and tell Johnny what to change on this screen." />
                    <ApproveButton id={item.key} />
                  </div>
                </ApprovalFrame>
              </li>
            ))}
          </ul>
        </ApprovalsProvider>
      ) : (
        <p className="rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-700">
          No screen recordings in the plan. Tell Johnny if a beat should show QuickBooks or another screen.
        </p>
      )}

      <NextPhase planId={ctx.planId} to="graphics" />
    </section>
  );
}
