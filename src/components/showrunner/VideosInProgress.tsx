"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { AudioOptions } from "@/components/showrunner/AudioOptions";
import { ThumbnailCopy, TranscriptAccordion } from "@/components/showrunner/ThumbnailCopy";
import { TitleScreen } from "@/components/showrunner/TitleScreen";
import { WaitingActions } from "@/components/showrunner/WaitingActions";
import { YouTubeVisibility } from "@/components/showrunner/YouTubeVisibility";
import { HELD_LABEL, isWaitingForYou, stoppedReason } from "@/lib/showrunner/production";
import type { Teaser, TranscriptCue, VideoClipFiles, VideoDetails, VideoRender, VideoStep, YoutubeVisibility } from "@/lib/showrunner/video-status";
import { youtubeVisibilityLabel } from "@/lib/showrunner/video-status";
import { ClipTransfers } from "@/components/showrunner/ClipTransfers";
import { PhoneBlockedLink } from "@/components/showrunner/PhoneBlockedLink";
import { StopSendingLink } from "@/components/showrunner/StopSendingLink";
import { VideoSettings } from "@/components/showrunner/VideoSettings";
import { OriginalAudio } from "@/components/showrunner/OriginalAudio";

export type VideoCard = {
  batch: string;
  project: string | null;
  state: string;
  stage: string | null;
  steps: VideoStep[] | null;
  render: VideoRender | null;
  url: string | null;
  title: string | null;
  thumbnail: string | null;
  details: VideoDetails | null;
  finishRequestedAt?: Date | string | null;
  transcript?: string | null;
  thumbnailText?: string | null;
  thumbnailOptions?: string[] | null;
  thumbnailBusy?: boolean;
  transcriptCues?: TranscriptCue[] | null;
  teaser?: Teaser | null;
  teaserBusy?: boolean;
  visibility?: YoutubeVisibility | null;
  visibilityBusy?: boolean;
  titleScreen?: string | null;
  titleScreenKind?: "daily" | "series" | null;
  titleScreenDay?: number | null;
  titleScreenApprovedAt?: Date | string | null;
  titleScreenBusy?: boolean;
  files?: VideoClipFiles | null;
  /** More coming: ripley waits before the render for more clips (Tom, 2026-11-30). */
  held?: boolean;
  /** Instructions for this video and Full auto (Tom, 2026-12-02), editable on the episode page. */
  instructions?: string;
  fullAuto?: boolean;
  /** Original audio (Tom, 2026-12-02): the camera sound as recorded, no voice clean-up. */
  originalAudio?: boolean;
  /** Saved in SWapp; ripley has not applied it yet. */
  settingsSaving?: boolean;
  /** The phone holds the send app back in the background (Tom, 2026-12-02). */
  phoneBlocked?: boolean;
};

const MARK: Record<VideoStep["state"], string> = { done: "✓", now: "●", todo: "○", stopped: "✕" };
const TONE: Record<VideoStep["state"], string> = {
  done: "text-slate-500",
  now: "font-semibold text-slate-900",
  todo: "text-slate-400",
  stopped: "font-semibold text-rose-700",
};

function Bar({ label, share }: { label: string; share: number }) {
  const pct = Math.floor(100 * Math.min(1, Math.max(0, share)));
  return (
    <div className="mt-2">
      <div className="flex items-center justify-between gap-3 text-sm text-slate-600">
        <span className="min-w-0 truncate">{label}</span>
        <span className="shrink-0 font-semibold tabular-nums text-slate-900">{pct}%</span>
      </div>
      <div className="progress-track mt-1 h-2.5 rounded-full bg-slate-200">
        <div className="progress-fill h-2.5 rounded-full bg-slate-900" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function plural(n: number, one: string, many: string) {
  return `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
}

/** "21:39 long · 22 graphics · 0 QuickBooks screens", leaving out what is not known yet. */
function detailLine(details: VideoDetails | null): string | null {
  if (!details) return null;
  const parts: string[] = [];
  if (details.lengthSeconds !== undefined) {
    const m = Math.floor(details.lengthSeconds / 60);
    const sec = String(details.lengthSeconds % 60).padStart(2, "0");
    parts.push(`${m}:${sec} long`);
  }
  if (details.graphics !== undefined) parts.push(plural(details.graphics, "graphic", "graphics"));
  if (details.quickbooksScreens !== undefined) parts.push(plural(details.quickbooksScreens, "QuickBooks screen", "QuickBooks screens"));
  return parts.length > 0 ? parts.join(" · ") : null;
}

function Steps({ video }: { video: VideoCard }) {
  const stopped = stoppedReason(video.stage);
  const banner = stopped ? (
    <p className="mt-1 font-semibold text-rose-700">Stopped: {stopped}</p>
  ) : video.held ? (
    <p className="mt-1 font-semibold text-amber-800">{HELD_LABEL}</p>
  ) : null;
  if (!video.steps) return banner ?? <p className="mt-1 text-slate-600">{video.stage ?? "On its way to ripley"}</p>;
  return (
    <>
    {banner}
    <ol className="mt-2 space-y-1">
      {video.steps.map((step) => (
        <li key={step.label} className={TONE[step.state]}>
          <span className="mr-2 inline-block w-4">{MARK[step.state]}</span>
          {step.label}
          {step.state === "stopped" && step.message ? <p className="ml-6 text-sm">{step.message}</p> : null}
          {step.state === "now" && (video.render?.total !== undefined || video.render?.piece) ? (
            <div className="ml-6 font-normal">
              {video.render.piece && video.render.pieces ? (
                <Bar
                  label={`${video.render.pieceLabel ?? "Cut"} ${video.render.piece} of ${video.render.pieces}`}
                  share={video.render.pieceShare ?? 0}
                />
              ) : null}
              {video.render.pieceName ? <p className="mt-1 text-sm text-slate-500">Now: {video.render.pieceName}</p> : null}
              {video.render.total !== undefined ? <Bar label="Whole video" share={video.render.total} /> : null}
              {video.render.minutesLeft ? (
                <p className="mt-1 text-sm text-slate-500">About {video.render.minutesLeft} min left</p>
              ) : null}
            </div>
          ) : null}
        </li>
      ))}
    </ol>
    </>
  );
}

/**
 * Every video ripley is making, full width: the YouTube title once written, the steps and render
 * bars on the left, the thumbnail and details on the right (stacked on a phone). Refreshes itself.
 */
export function VideosInProgress({
  videos,
  copyBatch,
  heading = true,
}: {
  videos: VideoCard[];
  copyBatch?: string;
  heading?: boolean;
}) {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => router.refresh(), 4_000);
    return () => clearInterval(timer);
  }, [router]);

  if (videos.length === 0) return null;
  return (
    <section className="mt-6 flex flex-col gap-4">
      {heading ? <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Videos in progress</h2> : null}
      {videos.map((video) => {
        const details = detailLine(video.details);
        const copy = copyBatch === video.batch;
        return (
          <div key={video.batch} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,20rem)]">
              <div className={video.thumbnail || details || video.url || copy ? "min-w-0 md:order-2" : "hidden md:order-2 md:block"}>
                {video.thumbnail ? (
                  // eslint-disable-next-line @next/next/no-img-element -- inline data: JPEG from ripley
                  <img src={video.thumbnail} alt="" className="aspect-video w-full rounded-xl object-cover" />
                ) : (
                  <div className="flex aspect-video w-full items-center justify-center rounded-xl border border-dashed border-slate-300 text-sm text-slate-400">
                    Thumbnail not made yet
                  </div>
                )}
                {details ? <p className="mt-2 text-sm text-slate-600">{details}</p> : null}
                {video.url ? (
                  <a
                    href={video.url}
                    target="_blank"
                    rel="noopener"
                    className="mt-3 flex w-full items-center justify-center rounded-full bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white"
                  >
                    Watch on YouTube
                  </a>
                ) : null}
                {copy && video.url ? (
                  <YouTubeVisibility
                    batch={video.batch}
                    visibility={video.visibility ?? null}
                    busy={Boolean(video.visibilityBusy)}
                  />
                ) : null}
                {copy ? (
                  <TitleScreen
                    batch={video.batch}
                    image={video.titleScreen ?? null}
                    kind={video.titleScreenKind ?? null}
                    day={video.titleScreenDay ?? null}
                    approvedAt={video.titleScreenApprovedAt ?? null}
                    busy={Boolean(video.titleScreenBusy)}
                  />
                ) : null}
                {copy ? <AudioOptions batch={video.batch} /> : null}
                {copy ? (
                  <ThumbnailCopy
                    batch={video.batch}
                    thumbnailText={video.thumbnailText ?? null}
                    thumbnailOptions={video.thumbnailOptions ?? null}
                    busy={Boolean(video.thumbnailBusy)}
                    published={Boolean(video.url)}
                  />
                ) : null}
              </div>
              <div className="min-w-0 md:order-1">
                <p className="text-lg font-semibold leading-snug text-slate-900">{video.title ?? video.project ?? "New video"}</p>
                {video.title && video.project ? <p className="mt-0.5 text-xs text-slate-500">{video.project}</p> : null}
                {video.url ? (
                  <p
                    className={
                      video.visibility === "public"
                        ? "mt-2 font-semibold text-green-700"
                        : video.visibility === "private"
                          ? "mt-2 font-semibold text-amber-800"
                          : "mt-2 font-semibold text-slate-800"
                    }
                  >
                    {youtubeVisibilityLabel(video.visibility ?? null, true)}
                  </p>
                ) : (
                  <Steps video={video} />
                )}
                {!video.url && video.phoneBlocked && stillSending(video.files) ? <PhoneBlockedLink /> : null}
                {!video.url ? <ClipTransfers files={video.files} /> : null}
                {copy && !video.url && stillSending(video.files) ? <StopSendingLink batch={video.batch} /> : null}
                {copy && !video.url ? (
                  <VideoSettings
                    batch={video.batch}
                    instructions={video.instructions ?? ""}
                    fullAuto={video.fullAuto ?? true}
                    saving={Boolean(video.settingsSaving)}
                    steps={video.steps}
                  />
                ) : null}
                {copy ? (
                  <OriginalAudio
                    batch={video.batch}
                    on={Boolean(video.originalAudio)}
                    saving={Boolean(video.settingsSaving)}
                    published={Boolean(video.url)}
                  />
                ) : null}
                {copy ? (
                  <WaitingActions
                    batch={video.batch}
                    finishing={Boolean(video.finishRequestedAt)}
                    waiting={isWaitingForYou(video.steps, video.stage)}
                    published={Boolean(video.url)}
                    held={Boolean(video.held)}
                  />
                ) : null}
              </div>
            </div>
            {copy ? (
              <TranscriptAccordion
                batch={video.batch}
                transcript={video.transcript ?? null}
                cues={video.transcriptCues ?? null}
                teaser={video.teaser ?? null}
                busy={Boolean(video.teaserBusy)}
                published={Boolean(video.url)}
              />
            ) : null}
          </div>
        );
      })}
    </section>
  );
}

/** Some clip is not on ripley yet, so the phone is still sending (or waiting to). */
function stillSending(files: VideoCard["files"]): boolean {
  return Boolean(files?.clips.some((clip) => clip.state === "sending" || clip.state === "paused" || clip.state === "waiting"));
}
