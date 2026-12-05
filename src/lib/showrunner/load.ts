import "server-only";

import type { BrandDataContext } from "@/lib/tenancy/context";
import { withBrandDataTransaction } from "@/lib/tenancy/context";
import type { VideoCard } from "@/components/showrunner/VideosInProgress";
import { latestByTarget, type LatestFeedback } from "./feedback";
import type { Teaser, TitleScreenKind, TranscriptCue, VideoDetails, VideoRender, VideoStep } from "./video-status";
import { parseChanges, parseClipFiles, parseFootage, parseEditors, parseGraphics, parseVisibility, type FootageFile, type VideoChanges, type VideoEditors, type VideoGraphic } from "./video-status";
import { parseWeek, type Week } from "./weekly";
import { parseReview, type VideoReview } from "./review";

export async function loadFeedback(
  context: BrandDataContext,
  seriesSlug: string,
): Promise<Record<string, LatestFeedback>> {
  const rows = await withBrandDataTransaction(context, (tx) =>
    tx.showrunnerFeedback.findMany({
      where: { brandId: context.brandId, seriesSlug },
      orderBy: { createdAt: "desc" },
      take: 500,
      select: { episodeIndex: true, reaction: true, note: true, createdAt: true },
    }),
  );
  return latestByTarget(rows);
}

export type VideoStatusRow = {
  batch: string;
  project: string | null;
  state: string;
  stage: string | null;
  steps: unknown;
  render: unknown;
  url: string | null;
  title: string | null;
  thumbnail: string | null;
  details: unknown;
  updatedAt: Date;
  finishRequestedAt: Date | null;
  transcript: string | null;
  thumbnailText: string | null;
  thumbnailOptions: unknown;
  thumbnailBusy: boolean;
  thumbnailRequestedAt: Date | null;
  transcriptCues: unknown;
  teaser: unknown;
  teaserBusy: boolean;
  teaserRequestedAt: Date | null;
  visibility: string | null;
  visibilityBusy: boolean;
  visibilityRequestedAt: Date | null;
  titleScreen: string | null;
  titleScreenKind: string | null;
  titleScreenDay: number | null;
  titleScreenApprovedAt: Date | null;
  titleScreenBusy: boolean;
  titleScreenRecutRequestedAt: Date | null;
  files: unknown;
  held: boolean;
  instructions: string | null;
  fullAuto: boolean | null;
  originalAudio: boolean | null;
  settingsRequestedAt: Date | null;
  phoneBlocked: boolean;
};

const VIDEO_STATUS_SELECT = {
  batch: true,
  project: true,
  state: true,
  stage: true,
  steps: true,
  render: true,
  url: true,
  title: true,
  thumbnail: true,
  details: true,
  updatedAt: true,
  finishRequestedAt: true,
  transcript: true,
  thumbnailText: true,
  thumbnailOptions: true,
  thumbnailBusy: true,
  thumbnailRequestedAt: true,
  transcriptCues: true,
  teaser: true,
  teaserBusy: true,
  teaserRequestedAt: true,
  visibility: true,
  visibilityBusy: true,
  visibilityRequestedAt: true,
  titleScreen: true,
  titleScreenKind: true,
  titleScreenDay: true,
  titleScreenApprovedAt: true,
  titleScreenBusy: true,
  titleScreenRecutRequestedAt: true,
  files: true,
  held: true,
  instructions: true,
  fullAuto: true,
  originalAudio: true,
  settingsRequestedAt: true,
  phoneBlocked: true,
} as const;

/**
 * Videos ripley is still making, then ones published in the last day.
 * Unpublished rows are loaded on their own: ripley upserts the live send first, then every published
 * row, so a mixed take:12 by updatedAt drops the send (Tom, 2026-11-27, batch mwzglzlj-5643aa).
 */
export async function loadVideoStatus(context: BrandDataContext): Promise<VideoStatusRow[]> {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  return withBrandDataTransaction(context, async (tx) => {
    const unpublished = await tx.showrunnerVideoStatus.findMany({
      where: { brandId: context.brandId, url: null },
      orderBy: { updatedAt: "desc" },
      take: 50,
      select: VIDEO_STATUS_SELECT,
    });
    const published = await tx.showrunnerVideoStatus.findMany({
      where: { brandId: context.brandId, url: { not: null }, updatedAt: { gte: since } },
      orderBy: { updatedAt: "desc" },
      take: 12,
      select: VIDEO_STATUS_SELECT,
    });
    return [...unpublished, ...published];
  });
}

/** One ShowrunnerVideoStatus row as a VideosInProgress card. */
export function videoCardFromStatus(row: VideoStatusRow): VideoCard {
  return {
    batch: row.batch,
    project: row.project,
    state: row.state,
    stage: row.stage,
    steps: Array.isArray(row.steps) ? (row.steps as VideoStep[]) : null,
    render: row.render && typeof row.render === "object" ? (row.render as VideoRender) : null,
    url: row.url,
    title: row.title,
    thumbnail: row.thumbnail,
    details: row.details && typeof row.details === "object" ? (row.details as VideoDetails) : null,
    finishRequestedAt: row.finishRequestedAt,
    transcript: row.transcript,
    thumbnailText: row.thumbnailText,
    thumbnailOptions: Array.isArray(row.thumbnailOptions) ? (row.thumbnailOptions as string[]) : null,
    thumbnailBusy: row.thumbnailBusy || Boolean(row.thumbnailRequestedAt),
    transcriptCues: Array.isArray(row.transcriptCues) ? (row.transcriptCues as TranscriptCue[]) : null,
    teaser: row.teaser && typeof row.teaser === "object" ? (row.teaser as Teaser) : null,
    teaserBusy: row.teaserBusy || Boolean(row.teaserRequestedAt),
    visibility: parseVisibility(row.visibility),
    visibilityBusy: row.visibilityBusy || Boolean(row.visibilityRequestedAt),
    titleScreen: row.titleScreen,
    titleScreenKind: row.titleScreenKind === "daily" || row.titleScreenKind === "series" ? (row.titleScreenKind as TitleScreenKind) : null,
    titleScreenDay: row.titleScreenDay,
    titleScreenApprovedAt: row.titleScreenApprovedAt,
    titleScreenBusy: row.titleScreenBusy || Boolean(row.titleScreenRecutRequestedAt),
    files: parseClipFiles(row.files),
    held: row.held,
    instructions: row.instructions ?? "",
    fullAuto: row.fullAuto ?? true,
    originalAudio: row.originalAudio ?? false,
    settingsSaving: Boolean(row.settingsRequestedAt),
    phoneBlocked: row.phoneBlocked,
  };
}

/**
 * One row per episode (Tom, 2026-12-02: the bar showed TREB 261202 twice). An Add clips batch that joined an
 * episode is reported under the same project; keep the episode's first batch, whose page Tom uses. Batch ids
 * start with the send time in base 36, so the smallest is the first.
 */
export function onePerEpisode<T extends { batch: string; project: string | null }>(rows: T[]): T[] {
  const first = new Map<string, string>();
  for (const row of rows) {
    if (!row.project) continue;
    const seen = first.get(row.project);
    if (seen === undefined || row.batch < seen) first.set(row.project, row.batch);
  }
  return rows.filter((row) => !row.project || first.get(row.project) === row.batch);
}

/** loadVideoStatus shaped for the VideosInProgress cards (Showrunner and YouTube pages). */
export async function loadVideoCards(context: BrandDataContext): Promise<VideoCard[]> {
  return onePerEpisode(await loadVideoStatus(context)).map(videoCardFromStatus);
}

export type EpisodeRow = VideoStatusRow & {
  review: VideoReview | null;
  reviewRequestedAt: Date | null;
  finishRequestedAt: Date | null;
  finishNote: string | null;
  /** Request changes (Tom, 2026-12-02): Tom's last request while ripley has not picked it up, and ripley's status. */
  changeRequest: string | null;
  changeRequestedAt: Date | null;
  changes: VideoChanges | null;
  /** The episode's files on ripley (Clips on this video). */
  footage: FootageFile[] | null;
  /** The numbered show graphics (Graphics tab). */
  graphics: VideoGraphic[] | null;
  /** The editors' room: AI editors' reviews, and when Tom asked for a new run. */
  editors: VideoEditors | null;
  editorsRequestedAt: Date | null;
  editorsAsk: string | null;
};

/** The columns an EpisodeRow needs (shared with phase-load.ts, the video phases page). */
export const EPISODE_SELECT = {
  batch: true, project: true, state: true, stage: true, steps: true, render: true, url: true, title: true,
  thumbnail: true, details: true, updatedAt: true, review: true, reviewRequestedAt: true,
  finishRequestedAt: true, finishNote: true, transcript: true, thumbnailText: true,
  thumbnailOptions: true, thumbnailBusy: true, thumbnailRequestedAt: true,
  transcriptCues: true, teaser: true, teaserBusy: true, teaserRequestedAt: true,
  visibility: true, visibilityBusy: true, visibilityRequestedAt: true,
  titleScreen: true, titleScreenKind: true, titleScreenDay: true, titleScreenApprovedAt: true,
  titleScreenBusy: true, titleScreenRecutRequestedAt: true, files: true, held: true,
  instructions: true, fullAuto: true, originalAudio: true, settingsRequestedAt: true, phoneBlocked: true,
  changeRequest: true, changeRequestedAt: true, changes: true, footage: true, graphics: true, editors: true, editorsRequestedAt: true, editorsAsk: true,
} as const;

type EpisodeSelected = Omit<EpisodeRow, "review" | "changes" | "footage" | "graphics" | "editors"> & {
  review: unknown;
  changes: unknown;
  footage: unknown;
  graphics: unknown;
  editors: unknown;
};

/** Parses the JSON columns of a row selected with EPISODE_SELECT. */
export function shapeEpisode(row: EpisodeSelected): EpisodeRow {
  return {
    ...row,
    review: parseReview(row.review),
    changes: parseChanges(row.changes),
    footage: parseFootage(row.footage),
    graphics: parseGraphics(row.graphics),
    editors: parseEditors(row.editors),
  };
}

/** Every episode ripley has reported, newest first, for the Videos tab, with its scorecard (Tom, 2026-11-25). */
export async function loadEpisodes(context: BrandDataContext): Promise<EpisodeRow[]> {
  const rows = await withBrandDataTransaction(context, (tx) =>
    tx.showrunnerVideoStatus.findMany({
      where: { brandId: context.brandId },
      orderBy: { batch: "desc" },
      take: 100,
      select: EPISODE_SELECT,
    }),
  );
  return rows.map(shapeEpisode);
}

/** This Sunday's wrap-up week from ripley, or null before the first push. */
export async function loadWeek(context: BrandDataContext): Promise<Week | null> {
  const row = await withBrandDataTransaction(context, (tx) =>
    tx.showrunnerStudio.findUnique({ where: { brandId: context.brandId }, select: { weekly: true } }),
  );
  return parseWeek(row?.weekly ?? null);
}

