import Link from "next/link";
import { ThumbnailCopy } from "@/components/showrunner/ThumbnailCopy";
import { YouTubeVisibility } from "@/components/showrunner/YouTubeVisibility";
import { youtubeVisibilityLabel } from "@/lib/showrunner/video-status";
import { PublishDetails } from "./ship/PublishDetails";
import { PublishWhen } from "./ship/PublishWhen";
import { buildView, publishForm } from "./ship/ship";
import { AutoRefresh, RefreshAfterSubmit, ShipTabs } from "./ship/ShipClient";
import { Card, GoLink, Thumb, phaseHref } from "./ship/ui";
import type { PhaseProps } from "./types";

/**
 * Phase: Publish, first step of the YouTube tab (Tom, 2026-12-05; tab 2026-12-06): the upload and publishing status, then Thumbnail, Details (title, description, tags, category, language) and When
 * (visibility + schedule, saved in SWapp before the upload; live changes once it is on YouTube). Uploads stay private
 * unless Tom picks otherwise. Details and When are saved in SWapp for ripley's upload.
 */
export function PublishPhase({ ctx }: PhaseProps) {
  const video = ctx.video;
  const option = ctx.plan?.options[ctx.picked] ?? null;
  const onYouTube = Boolean(video?.url);
  const busy = Boolean(video?.visibilityBusy || video?.thumbnailBusy);

  // Where the video stands on YouTube, at the top of the YouTube tab (Tom, 2026-12-06).
  const build = buildView(video);
  const saved = ctx.phases.publish;
  const upload = onYouTube
    ? "Uploaded"
    : build.kind === "building"
      ? `Building on ripley · ${build.percent}%`
      : ctx.startedAt
        ? "Waiting for your clips"
        : "Not filmed yet";
  const planned = saved.visibility
    ? `${saved.visibility[0].toUpperCase()}${saved.visibility.slice(1)}${saved.publishAt ? ` at ${new Date(saved.publishAt).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}` : ""}`
    : "Private (the default)";
  const status = (
    <Card>
      <dl className="grid grid-cols-2 gap-3 text-sm">
        <div>
          <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Upload</dt>
          <dd className="mt-0.5 font-semibold text-slate-900">
            {onYouTube && video?.url ? (
              <a href={video.url} target="_blank" rel="noopener" className="underline underline-offset-2">
                {upload}
              </a>
            ) : (
              upload
            )}
          </dd>
        </div>
        <div>
          <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Publishing</dt>
          <dd className="mt-0.5 font-semibold text-slate-900">
            {onYouTube ? youtubeVisibilityLabel(video?.visibility ?? null, true) : `Planned: ${planned}`}
          </dd>
        </div>
      </dl>
    </Card>
  );

  const thumbnail = (
    <Card>
      <Thumb src={video?.thumbnail} empty="ripley makes the thumbnail when it builds the video." />
      {video ? (
        <RefreshAfterSubmit>
          <ThumbnailCopy
            batch={video.batch}
            thumbnailText={video.thumbnailText ?? null}
            thumbnailOptions={video.thumbnailOptions ?? null}
            busy={Boolean(video.thumbnailBusy)}
            published={onYouTube}
          />
        </RefreshAfterSubmit>
      ) : null}
      {!video?.thumbnailText && option?.thumbnail ? (
        <p className="mt-3 text-sm text-slate-700">
          Planned words: <span className="font-semibold text-slate-900">{option.thumbnail}</span>
        </p>
      ) : null}
      <p className="mt-2 text-xs text-slate-500">Same subject as the title. To change the planned words, go to Hook or tell Johnny.</p>
    </Card>
  );

  const details = (
    <Card>
      <p className="text-sm font-semibold text-slate-700">Title</p>
      <p className="mt-1 text-base font-semibold text-slate-900">{video?.title ?? ctx.title}</p>
      <p className="mt-1 text-xs text-slate-500">
        {video?.title ? "The title on YouTube. " : ""}
        <Link href={phaseHref(ctx.planId, "hook")} className="font-semibold underline">
          Change it on Hook
        </Link>{" "}
        or tell Johnny.
      </p>
      <div className="mt-4">
        {/* Keyed on the saved details, so a change Johnny saved remounts the form instead of being overwritten. */}
        <PublishDetails key={JSON.stringify(publishForm(ctx.phases.publish))} planId={ctx.planId} saved={ctx.phases.publish} />
      </div>
      <p className="mt-3 text-xs text-slate-500">
        Saved in SWapp for the upload. ripley does not read these yet; until it does, it writes its own description and
        tags when it uploads.
      </p>
    </Card>
  );

  const when = (
    <Card>
      <h2 className="text-base font-semibold text-slate-900">When it goes out</h2>
      <p className="mt-1 text-sm text-slate-600">Pick how it should be on YouTube, now or before it is built.</p>
      <div className="mt-3">
        <PublishWhen
          key={`${ctx.phases.publish.visibility ?? ""}|${ctx.phases.publish.publishAt ?? ""}`}
          planId={ctx.planId}
          saved={ctx.phases.publish}
        />
      </div>
      <p className="mt-3 text-xs text-slate-500">
        Saved in SWapp. ripley does not read this yet: it still uploads every video as Private, and scheduling happens
        in YouTube Studio until it does.
      </p>
      {video && onYouTube ? (
        <div className="mt-4 border-t border-slate-200 pt-4">
          <h3 className="text-sm font-semibold text-slate-900">On YouTube now</h3>
          <p className="mt-1 text-sm text-slate-600">{youtubeVisibilityLabel(video.visibility ?? null, true)}.</p>
          {video.visibility === "scheduled" ? (
            <p className="mt-1 text-sm text-slate-600">Scheduled on YouTube. ripley has not sent the date and time to SWapp.</p>
          ) : null}
          <RefreshAfterSubmit>
            <YouTubeVisibility batch={video.batch} visibility={video.visibility ?? null} busy={Boolean(video.visibilityBusy)} />
          </RefreshAfterSubmit>
        </div>
      ) : null}
    </Card>
  );

  return (
    <div className="space-y-4">
      <AutoRefresh on={busy || build.kind === "building"} />
      {status}
      <ShipTabs
        tabs={[
          { id: "thumbnail", label: "Thumbnail", content: thumbnail },
          { id: "details", label: "Details", content: details },
          { id: "when", label: "When", content: when },
        ]}
      />
      {onYouTube && video?.visibility && video.visibility !== "private" ? (
        <GoLink href={phaseHref(ctx.planId, "results")}>See the results</GoLink>
      ) : null}
    </div>
  );
}
