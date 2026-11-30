import { HELD_LABEL, stoppedReason } from "./production";

/** Fields the Videos tab needs to decide what to show and in what order. */
export type VideoListRow = {
  batch: string;
  project: string | null;
  title: string | null;
  url: string | null;
  stage: string | null;
  updatedAt: Date;
};

/** "TREB 261121 New Video" → "Nov 21, 2026" (the project name carries the film date as YYMMDD). */
export function filmedOn(project: string | null): string | null {
  const match = project?.match(/\b(\d{2})(\d{2})(\d{2})\b/);
  if (!match) return null;
  const date = new Date(Date.UTC(2000 + Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return Number.isNaN(date.getTime()) ? null : date.toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" });
}

/** "TREB 261113 New Video 2" → "261113 2", for sorting by film date and order that day. */
export function filmKey(project: string | null): string {
  const match = project?.match(/\b(\d{6})\b(?:.*?(\d+)\s*$)?/);
  return match ? `${match[1]} ${match[2] ?? "1"}` : "";
}

/** Phone send still arriving: no episode name yet (Tom, 2026-11-30, paused batch on the Videos tab). */
export function isInProgressSend(row: Pick<VideoListRow, "title" | "project" | "url">): boolean {
  return !row.url && !row.title && !row.project;
}

export function videoListTitle(row: Pick<VideoListRow, "title" | "project">): string {
  return row.title ?? row.project ?? "New video";
}

/**
 * Status under the title. A live send uses ripley's stage line ("Paused 1 of 10 — 73%")
 * so the list matches the production bar.
 */
export function videoListStatus(
  row: Pick<VideoListRow, "title" | "project" | "url" | "stage"> & { held?: boolean },
  waiting: boolean,
): string {
  if (isInProgressSend(row)) {
    return row.stage?.trim() || "In progress";
  }
  const date = filmedOn(row.project);
  const state = row.url
    ? "Published"
    : stoppedReason(row.stage) !== null
      ? "Stopped"
      : row.held
        ? HELD_LABEL
        : waiting
          ? "Waiting on you"
          : "In production";
  return [date, state].filter(Boolean).join(" · ");
}

/** Episodes plus live phone sends, sends first, then newest film date. */
export function listedVideos<T extends VideoListRow>(rows: T[]): T[] {
  return rows
    .filter((row) => row.title || row.project || isInProgressSend(row))
    .sort((a, b) => {
      const aSend = isInProgressSend(a) ? 1 : 0;
      const bSend = isInProgressSend(b) ? 1 : 0;
      if (aSend !== bSend) return bSend - aSend;
      if (aSend) return b.updatedAt.getTime() - a.updatedAt.getTime();
      return filmKey(b.project).localeCompare(filmKey(a.project)) || b.updatedAt.getTime() - a.updatedAt.getTime();
    });
}
