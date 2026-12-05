import { timingSafeEqual } from "node:crypto";

/** One autopilot step as ripley reports it. */
export type VideoStep = { label: string; state: "done" | "now" | "todo" | "stopped"; message?: string };

/**
 * The current step's numbers, shown as two bars under it. `pieceLabel` names the unit
 * ("Graphic" → "Graphic 12 of 50"; default "Piece") and `pieceName` the one in progress ("Lower third").
 */
export type VideoRender = {
  total?: number;
  piece?: number;
  pieces?: number;
  pieceShare?: number;
  minutesLeft?: number;
  pieceLabel?: string;
  pieceName?: string;
};

/** Facts about the episode, filled in as the autopilot learns them. */
export type VideoDetails = { lengthSeconds?: number; graphics?: number; quickbooksScreens?: number };

/** One clip the phone is sending (or still waiting to send). */
export const CLIP_STATES = ["sending", "paused", "received", "reused", "failed", "waiting"] as const;
export type ClipState = (typeof CLIP_STATES)[number];
export type VideoClip = { name: string | null; bytes: number; done: number; state: ClipState };
export type VideoClipFiles = { expected: number; clips: VideoClip[] };

/** A video file of the episode already on ripley (Clips on this video, Tom 2026-12-02). */
export type FootageFile = { name: string; bytes: number };

/** One AI editor's review of the cut (Editors tab, Tom 2026-12-04). */
export type EditorNote = { at: string; kind: string; text: string };
export type EditorReview = {
  name: string;
  model: string;
  state: "done" | "error" | "off";
  score: number | null;
  summary: string;
  message: string;
  notes: EditorNote[];
};
export type EditorChat = { at: string; from: string; text: string };
export type VideoEditors = { at: string; editors: EditorReview[]; chat: EditorChat[] };

/** One show graphic, numbered as on the Graphics tab (Tom, 2026-12-03); times are seconds in the finished video. */
/** `beat` (optional, from ripley): the 0-based plan beat the graphic was built for, so Tom's approval carries over. */
export type VideoGraphic = { n: number; kind: string; headline: string; start: number; end: number; picture: string; beat?: number };

/** Ripley's latest change request for a video and how it is going (Request changes, Tom 2026-12-02). */
export const CHANGE_STATES = ["queued", "planning", "rebuilding", "waiting", "uploading", "done", "error"] as const;
export type ChangeState = (typeof CHANGE_STATES)[number];
export type VideoChanges = {
  at: string | null;
  text: string;
  state: ChangeState;
  message: string;
  summary?: string;
  cannot?: string[];
  newUrl?: string;
  oldVideo?: string;
  oldVideoId?: string;
  newVideoId?: string;
};

/** One timed line of the talking-head transcript, for highlighting a teaser. */
export type TranscriptCue = { start: number; end: number; text: string };

/** Teaser before the title screen. `wanted` false means start on the title. */
export type Teaser = { wanted: boolean; start: number | null; end: number | null; text: string | null };

/** YouTube privacy as shown on the episode card. */
export const YOUTUBE_VISIBILITY = ["private", "unlisted", "public", "scheduled"] as const;
export type YoutubeVisibility = (typeof YOUTUBE_VISIBILITY)[number];

export function parseVisibility(value: unknown): YoutubeVisibility | null {
  return typeof value === "string" && (YOUTUBE_VISIBILITY as readonly string[]).includes(value)
    ? (value as YoutubeVisibility)
    : null;
}

export function youtubeVisibilityLabel(visibility: YoutubeVisibility | null, hasUrl: boolean): string | null {
  if (!hasUrl && !visibility) return null;
  if (visibility === "private") return "Private on YouTube";
  if (visibility === "unlisted") return "Unlisted on YouTube";
  if (visibility === "public") return "Public on YouTube";
  if (visibility === "scheduled") return "Scheduled on YouTube";
  return "On YouTube";
}

/** A JPEG thumbnail sent inline by ripley. */
export const THUMBNAIL_PREFIX = "data:image/jpeg;base64,";
const THUMBNAIL_MAX = 200 * 1024;

export type TitleScreenKind = "daily" | "series";

export type VideoStatusInput = {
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
  transcript: string | null;
  thumbnailText: string | null;
  thumbnailOptions: string[] | null;
  thumbnailBusy: boolean;
  transcriptCues: TranscriptCue[] | null;
  teaser: Teaser | null;
  teaserBusy: boolean;
  visibility: YoutubeVisibility | null;
  visibilityBusy: boolean;
  titleScreen: string | null;
  titleScreenKind: TitleScreenKind | null;
  titleScreenDay: number | null;
  files: VideoClipFiles | null;
  sentAt: Date | null;
  /** What ripley has for the video; undefined when ripley did not say (the stored value stays). */
  instructions?: string;
  fullAuto?: boolean;
  originalAudio?: boolean;
  /** The phone holds the send app back in the background, so the send may stall. */
  phoneBlocked: boolean;
  changes: VideoChanges | null;
  footage: FootageFile[] | null;
  graphics: VideoGraphic[] | null;
  editors: VideoEditors | null;
};

const STEP_STATES = ["done", "now", "todo", "stopped"];
const BATCH = /^[A-Za-z0-9-]{1,60}$/;

function text(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed.slice(0, max) : null;
}

function share(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : undefined;
}

function count(value: unknown): number | undefined {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value < 100_000 ? value : undefined;
}

const CLIP_BYTES_MAX = 4 * 1024 * 1024 * 1024;
const REPORTED_CLIP_STATES = ["sending", "paused", "received", "reused", "failed"] as const;

function clipBytes(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= CLIP_BYTES_MAX ? value : null;
}

/**
 * Phone-batch clips from ripley (`files` array + `expected`) or the stored `{ expected, clips }` object.
 */
export function parseClipFiles(files: unknown, expectedRaw?: unknown): VideoClipFiles | null {
  let list: unknown = files;
  let expectedValue = expectedRaw;
  if (files && typeof files === "object" && !Array.isArray(files)) {
    const obj = files as Record<string, unknown>;
    if (Array.isArray(obj.clips)) {
      list = obj.clips;
      expectedValue = obj.expected ?? expectedRaw;
    }
  }
  const clips = Array.isArray(list)
    ? list.slice(0, 200).flatMap((item): VideoClip[] => {
        if (!item || typeof item !== "object") return [];
        const clip = item as Record<string, unknown>;
        const name = text(clip.name, 120);
        const bytes = clipBytes(clip.bytes);
        const done = clipBytes(clip.done) ?? 0;
        const state =
          typeof clip.state === "string" && (REPORTED_CLIP_STATES as readonly string[]).includes(clip.state)
            ? (clip.state as VideoClip["state"])
            : null;
        if (!name || bytes === null || !state) return [];
        return [{ name, bytes, done: Math.min(done, bytes), state }];
      })
    : [];
  const expected =
    typeof expectedValue === "number" && Number.isInteger(expectedValue) && expectedValue >= 1 && expectedValue <= 200
      ? expectedValue
      : clips.length;
  if (expected < 1 && clips.length === 0) return null;
  return { expected: Math.max(expected, clips.length), clips };
}

/** Fill unnamed slots so a 10-clip send shows all 10 before the later files start. */
export function displayClips(files: VideoClipFiles | null | undefined): VideoClip[] {
  if (!files) return [];
  const clips = files.clips.slice(0, files.expected);
  while (clips.length < files.expected) clips.push({ name: null, bytes: 0, done: 0, state: "waiting" });
  return clips;
}

export function clipShare(clip: VideoClip): number {
  if (clip.state === "received" || clip.state === "reused") return 1;
  if (clip.bytes < 1) return 0;
  return Math.min(1, Math.max(0, clip.done / clip.bytes));
}

export function clipStatusLabel(clip: VideoClip): string {
  if (clip.state === "waiting") return "Waiting";
  if (clip.state === "received" || clip.state === "reused") return "Arrived";
  if (clip.state === "failed") return "Did not arrive";
  const pct = Math.floor(100 * clipShare(clip));
  return `${clip.state === "paused" ? "Paused" : "Sending"} · ${pct}%`;
}

/** Checks one row of ripley's queue.json. Returns null for a row that is not usable. */
export function parseVideoStatus(raw: unknown): VideoStatusInput | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  const batch = typeof row.batch === "string" && BATCH.test(row.batch) ? row.batch : null;
  const state = text(row.state, 40);
  if (!batch || !state) return null;
  const steps = Array.isArray(row.steps)
    ? row.steps.slice(0, 30).flatMap((step): VideoStep[] => {
        if (!step || typeof step !== "object") return [];
        const s = step as Record<string, unknown>;
        const label = text(s.label, 120);
        if (!label || typeof s.state !== "string" || !STEP_STATES.includes(s.state)) return [];
        const message = text(s.message, 500);
        return [{ label, state: s.state as VideoStep["state"], ...(message ? { message } : {}) }];
      })
    : null;
  let render: VideoRender | null = null;
  if (row.render && typeof row.render === "object") {
    const r = row.render as Record<string, unknown>;
    render = {
      total: share(r.total),
      piece: count(r.piece),
      pieces: count(r.pieces),
      pieceShare: share(r.pieceShare),
      minutesLeft: count(r.minutesLeft),
      pieceLabel: text(r.pieceLabel, 30) ?? undefined,
      pieceName: text(r.pieceName, 80) ?? undefined,
    };
    if (render.total === undefined) render = null;
  }
  const url = typeof row.url === "string" && row.url.startsWith("https://") ? row.url.slice(0, 300) : null;
  const thumbnail = jpeg(row.thumbnail);
  const titleScreen = jpeg(row.titleScreen);
  let details: VideoDetails | null = null;
  if (row.details && typeof row.details === "object") {
    const d = row.details as Record<string, unknown>;
    const picked = { lengthSeconds: count(d.lengthSeconds), graphics: count(d.graphics), quickbooksScreens: count(d.quickbooksScreens) };
    const kept = Object.fromEntries(Object.entries(picked).filter(([, value]) => value !== undefined)) as VideoDetails;
    details = Object.keys(kept).length > 0 ? kept : null;
  }
  const created = typeof row.created === "number" && row.created > 0 ? new Date(row.created * 1000) : null;
  const transcriptCues = Array.isArray(row.transcriptCues)
    ? row.transcriptCues.slice(0, 400).flatMap((cue): TranscriptCue[] => {
        if (!cue || typeof cue !== "object") return [];
        const item = cue as Record<string, unknown>;
        const start = typeof item.start === "number" && Number.isFinite(item.start) ? item.start : null;
        const end = typeof item.end === "number" && Number.isFinite(item.end) ? item.end : null;
        const cueText = text(item.text, 280);
        if (start === null || end === null || end <= start || !cueText) return [];
        return [{ start, end, text: cueText }];
      })
    : null;
  let teaser: Teaser | null = null;
  if (row.teaser && typeof row.teaser === "object") {
    const item = row.teaser as Record<string, unknown>;
    if (typeof item.wanted === "boolean") {
      teaser = {
        wanted: item.wanted,
        start: typeof item.start === "number" && Number.isFinite(item.start) ? item.start : null,
        end: typeof item.end === "number" && Number.isFinite(item.end) ? item.end : null,
        text: text(item.text, 2000),
      };
    }
  }
  const thumbnailOptions = Array.isArray(row.thumbnailOptions)
    ? row.thumbnailOptions
        .slice(0, 8)
        .flatMap((option) => {
          const value = text(option, 80);
          return value ? [value] : [];
        })
    : null;
  return {
    batch,
    project: text(row.project, 200),
    state,
    stage: text(row.stage ?? row.message, 1000),
    steps: steps && steps.length > 0 ? steps : null,
    render,
    url,
    title: text(row.title, 200),
    thumbnail,
    details,
    transcript: text(row.transcript, 80_000),
    thumbnailText: text(row.thumbnailText, 80),
    thumbnailOptions: thumbnailOptions && thumbnailOptions.length > 0 ? thumbnailOptions : null,
    thumbnailBusy: row.thumbnailBusy === true,
    transcriptCues: transcriptCues && transcriptCues.length > 0 ? transcriptCues : null,
    teaser,
    teaserBusy: row.teaserBusy === true,
    visibility: parseVisibility(row.visibility),
    visibilityBusy: row.visibilityBusy === true,
    titleScreen,
    titleScreenKind: row.titleScreenKind === "daily" || row.titleScreenKind === "series" ? row.titleScreenKind : null,
    titleScreenDay: count(row.titleScreenDay) ?? null,
    files: parseClipFiles(row.files, row.expected),
    sentAt: created && !Number.isNaN(created.getTime()) ? created : null,
    ...(typeof row.instructions === "string" ? { instructions: row.instructions.trim().slice(0, 50000) } : {}),
    ...(typeof row.fullAuto === "boolean" ? { fullAuto: row.fullAuto } : {}),
    ...(typeof row.originalAudio === "boolean" ? { originalAudio: row.originalAudio } : {}),
    phoneBlocked: row.phoneBlocked === true,
    changes: parseChanges(row.changes),
    footage: parseFootage(row.footage),
    graphics: parseGraphics(row.graphics),
    editors: parseEditors(row.editors),
  };
}

/** Ripley's change-request status, or null. */
export function parseChanges(value: unknown): VideoChanges | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const item = value as Record<string, unknown>;
  const state =
    typeof item.state === "string" && (CHANGE_STATES as readonly string[]).includes(item.state) ? (item.state as ChangeState) : null;
  const words = text(item.text, 4000);
  if (!state || !words) return null;
  const cannot = Array.isArray(item.cannot)
    ? item.cannot.slice(0, 6).flatMap((entry) => {
        const line = text(entry, 300);
        return line ? [line] : [];
      })
    : [];
  const newUrl = typeof item.newUrl === "string" && item.newUrl.startsWith("https://") ? item.newUrl.slice(0, 300) : null;
  const optional = {
    summary: text(item.summary, 600),
    oldVideo: text(item.oldVideo, 600),
    oldVideoId: text(item.oldVideoId, 40),
    newVideoId: text(item.newVideoId, 40),
  };
  return {
    at: text(item.at, 60),
    text: words,
    state,
    message: text(item.message, 500) ?? (state === "error" ? "Stopped" : ""),
    ...Object.fromEntries(Object.entries(optional).filter(([, v]) => v !== null)),
    ...(cannot.length ? { cannot } : {}),
    ...(newUrl ? { newUrl } : {}),
  };
}

/** The episode's files on ripley, or null. */
export function parseFootage(value: unknown): FootageFile[] | null {
  if (!Array.isArray(value)) return null;
  const files = value.slice(0, 200).flatMap((entry): FootageFile[] => {
    if (!entry || typeof entry !== "object") return [];
    const item = entry as Record<string, unknown>;
    const name = text(item.name, 200);
    const bytes = typeof item.bytes === "number" && Number.isInteger(item.bytes) && item.bytes >= 0 ? item.bytes : null;
    return name && bytes !== null ? [{ name, bytes }] : [];
  });
  return files.length ? files : null;
}

/** The numbered show graphics with their stills, or null. Pictures must be small JPEG data URLs from ripley. */
export function parseGraphics(value: unknown): VideoGraphic[] | null {
  if (!Array.isArray(value)) return null;
  const seconds = (raw: unknown) => (typeof raw === "number" && Number.isFinite(raw) && raw >= 0 ? raw : null);
  const graphics = value.slice(0, 60).flatMap((entry): VideoGraphic[] => {
    if (!entry || typeof entry !== "object") return [];
    const item = entry as Record<string, unknown>;
    const n = typeof item.n === "number" && Number.isInteger(item.n) && item.n > 0 ? item.n : null;
    const start = seconds(item.start);
    const end = seconds(item.end);
    const picture = typeof item.picture === "string" && item.picture.startsWith("data:image/jpeg;base64,") && item.picture.length < 200_000 ? item.picture : "";
    if (n === null || start === null || end === null) return [];
    const beat = typeof item.beat === "number" && Number.isInteger(item.beat) && item.beat >= 0 && item.beat < 100 ? item.beat : undefined;
    return [{ n, kind: text(item.kind, 40) ?? "Graphic", headline: text(item.headline, 200) ?? "", start, end, picture, ...(beat !== undefined ? { beat } : {}) }];
  });
  return graphics.length ? graphics : null;
}

/** The transcript as plain text with times, for pasting into any AI (Tom, 2026-12-04). */
export function transcriptText(transcript: string | null, cues: TranscriptCue[] | null): string {
  const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds) % 60).padStart(2, "0")}`;
  if (cues?.length) return cues.map((cue) => `[${clock(cue.start)}] ${cue.text}`).join("\n");
  return transcript ?? "";
}

/** The editors' reviews from ripley, or null. */
export function parseEditors(value: unknown): VideoEditors | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  if (!Array.isArray(raw.editors)) return null;
  const editors = raw.editors.slice(0, 6).flatMap((entry): EditorReview[] => {
    if (!entry || typeof entry !== "object") return [];
    const item = entry as Record<string, unknown>;
    const name = text(item.name, 40);
    if (!name) return [];
    const state = item.state === "done" || item.state === "error" || item.state === "off" ? item.state : "error";
    const notes = (Array.isArray(item.notes) ? item.notes : []).slice(0, 20).flatMap((note): EditorNote[] => {
      if (!note || typeof note !== "object") return [];
      const n = note as Record<string, unknown>;
      const body = text(n.text, 600);
      return body ? [{ at: text(n.at, 8) ?? "", kind: text(n.kind, 20) ?? "problem", text: body }] : [];
    });
    const score = typeof item.score === "number" && item.score >= 0 && item.score <= 100 ? Math.round(item.score) : null;
    return [{ name, model: text(item.model, 40) ?? "", state, score, summary: text(item.summary, 500) ?? "", message: text(item.message, 300) ?? "", notes }];
  });
  const chat = (Array.isArray(raw.chat) ? raw.chat : []).slice(-60).flatMap((line): EditorChat[] => {
    if (!line || typeof line !== "object") return [];
    const item = line as Record<string, unknown>;
    const from = text(item.from, 40);
    const said = text(item.text, 20000);
    return from && said ? [{ at: text(item.at, 40) ?? "", from, text: said }] : [];
  });
  return editors.length ? { at: text(raw.at, 40) ?? "", editors, chat } : null;
}

/** Plain words for Tom: where his change request is. */
export function changeStatusLabel(changes: VideoChanges | null, pending: boolean): string | null {
  if (pending) return "Sent to ripley. Johnny starts on it within a minute.";
  if (!changes) return null;
  if (changes.state === "error") return changes.message || "Stopped";
  if (changes.state === "done") return "Done — new video is up";
  if (changes.state === "uploading") return "Re-uploading";
  if (changes.state === "waiting") return "Changes ready; waiting for your go-ahead (More coming or Full auto off)";
  return "Working on your changes";
}

export type EpisodeClip = { name: string; bytes: number; label: string; tone: "done" | "live" | "waiting" | "failed" };

/**
 * Clips on this video (Tom, 2026-12-02): the episode's files on ripley, then clips still coming from the phone
 * (its own send or Add clips), each with size and state. A sent clip already in the episode shows once.
 */
export function episodeClips(footage: FootageFile[] | null, files: VideoClipFiles | null): EpisodeClip[] {
  const clips: EpisodeClip[] = (footage ?? []).map((file) => ({ ...file, label: "On ripley", tone: "done" }));
  const onRipley = new Set((footage ?? []).map((file) => file.name.split("/").pop()));
  for (const clip of displayClips(files)) {
    if (clip.name && onRipley.has(clip.name)) continue;
    const arrived = clip.state === "received" || clip.state === "reused";
    clips.push({
      name: clip.name ?? "Clip still to send",
      bytes: clip.bytes,
      label: arrived ? "On ripley" : clip.state === "waiting" ? "Waiting" : clipStatusLabel(clip),
      tone: arrived ? "done" : clip.state === "failed" ? "failed" : clip.state === "waiting" ? "waiting" : "live",
    });
  }
  return clips;
}

function jpeg(value: unknown): string | null {
  return typeof value === "string" &&
    value.startsWith(THUMBNAIL_PREFIX) &&
    value.length <= THUMBNAIL_MAX &&
    /^[A-Za-z0-9+/=]+$/.test(value.slice(THUMBNAIL_PREFIX.length))
    ? value
    : null;
}

/** The push token from ripley, compared in constant time. 503 when this SWapp has no token set. */
export function checkStatusToken(
  header: string | null,
  env: Record<string, string | undefined> = process.env,
): { ok: true; actorUserId: string } | { ok: false; status: 401 | 503 } {
  const token = env.SHOWRUNNER_STATUS_TOKEN ?? "";
  // No database policy reads the actor; it only names who wrote the row.
  const actorUserId = env.SHOWRUNNER_STATUS_ACTOR_USER_ID || "showrunner-ripley";
  if (token.length < 32) return { ok: false, status: 503 };
  const given = header?.startsWith("Bearer ") ? header.slice(7) : "";
  const a = Buffer.from(given);
  const b = Buffer.from(token);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return { ok: false, status: 401 };
  return { ok: true, actorUserId };
}
