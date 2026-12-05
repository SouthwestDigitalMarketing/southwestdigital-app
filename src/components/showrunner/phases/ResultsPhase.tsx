import Link from "next/link";
import { startVideo } from "@/app/(app)/showrunner/video/actions";
import { PendingButton } from "./PendingButton";
import { resultTiles } from "./ship/ship";
import { Card, Empty, SoftLink, phaseHref } from "./ship/ui";
import type { PhaseProps } from "./types";

/**
 * Phase: Results (Tom, 2026-12-05). Only real numbers: views, retention and the 30-second hold come from ripley's
 * review of the video (YouTube Analytics). Click rate, watch-next clicks and site visits per video are not collected
 * yet, so they say "Not tracked yet" instead of a number.
 */
export function ResultsPhase({ ctx }: PhaseProps) {
  const video = ctx.video;
  if (!video?.url) {
    return (
      <Empty title="No results yet" action={<SoftLink href={phaseHref(ctx.planId, "publish")}>Go to Publish</SoftLink>}>
        <p>Results show here after the video is on YouTube and people have watched it.</p>
      </Empty>
    );
  }

  const review = ctx.status?.review ?? null;
  const results = review?.results ?? null;
  const waiting = results && "waiting" in results ? results.waiting : null;
  const real = results && !("waiting" in results) ? results : null;
  const tiles = resultTiles(results);

  return (
    <div className="space-y-4">
      <Card>
        <p className="text-sm text-slate-600">
          {video.visibility === "public"
            ? "Public on YouTube."
            : video.visibility === "private"
              ? "Still private on YouTube, so few people can see it."
              : video.visibility === "unlisted"
                ? "Unlisted on YouTube."
                : video.visibility === "scheduled"
                  ? "Scheduled on YouTube."
                  : "On YouTube."}
          {review ? ` Numbers as of ${new Date(review.reviewedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}.` : ""}
        </p>
        {waiting ? <p className="mt-1 text-sm text-slate-600">YouTube numbers: {waiting}</p> : null}
        {!review ? <p className="mt-1 text-sm text-slate-600">Waiting for ripley&rsquo;s review of the video. It reads YouTube&rsquo;s numbers then.</p> : null}
        <dl className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
          {tiles.map((tile) => (
            <div key={tile.label} className="rounded-xl bg-slate-50 p-3">
              <dt className="text-xs font-semibold text-slate-500">{tile.label}</dt>
              <dd className={`mt-0.5 text-xl font-bold tabular-nums ${tile.value === null ? "text-slate-300" : "text-slate-900"}`}>
                {tile.value ?? "–"}
              </dd>
              <dd className="text-xs text-slate-500">{tile.note}</dd>
            </div>
          ))}
          <div className="rounded-xl bg-slate-50 p-3">
            <dt className="text-xs font-semibold text-slate-500">Site visits from the pitch</dt>
            <dd className="mt-0.5 text-xl font-bold text-slate-300">–</dd>
            <dd className="text-xs text-slate-500">
              Not tracked per video yet.{" "}
              <Link href="/showrunner/reports" className="inline-flex min-h-10 items-center font-semibold underline">
                Link clicks in Reports
              </Link>
            </dd>
          </div>
        </dl>
        {real?.dropOffs.length ? (
          <div className="mt-4">
            <h3 className="text-sm font-semibold text-slate-900">Where people left</h3>
            <ul className="mt-1 space-y-1 text-sm text-slate-700">
              {real.dropOffs.map((drop) => (
                <li key={drop.at}>
                  <span className="font-semibold tabular-nums">{drop.at}</span> lost {drop.fall}% of viewers
                  {drop.said ? `: “${drop.said}”` : ""}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </Card>

      <Card>
        <h2 className="text-base font-semibold text-slate-900">Johnny&rsquo;s takeaway</h2>
        <p className="mt-1 text-sm text-slate-700">
          {review?.nextTime ? review.nextTime : "Johnny writes this after ripley reviews the video."}
        </p>
        {review?.nextTime ? <p className="mt-1 text-xs text-slate-500">The &ldquo;next video&rdquo; line from ripley&rsquo;s scorecard.</p> : null}
      </Card>

      <form action={startVideo}>
        <PendingButton className="min-h-11 w-full rounded-full bg-[#ff0000] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#e00000]">
          Start the next video
        </PendingButton>
      </form>
    </div>
  );
}
