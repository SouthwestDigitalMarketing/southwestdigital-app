import type { Plan, VisualKind } from "@/lib/showrunner/plan";
import type { PhaseState, UploadTag } from "@/lib/showrunner/phases";
import type { Script } from "@/lib/showrunner/script";
import type { VideoGraphic } from "@/lib/showrunner/video-status";

/**
 * What the film phases list (Beats, B-roll, Screens, Graphics, Animations; Tom 2026-12-05), worked out from the plan,
 * the script and ripley's row. Pure, so it is tested without a page. Nothing here invents a number or a capture:
 * every item comes from Tom's plan or from what ripley reported.
 */

/** The first sentence of a line (what Tom memorizes first), whole when it has no clear end. */
export function firstSentence(text: string, most = 160): string {
  const clean = text.replace(/\s+/g, " ").trim();
  const match = /^(.+?[.!?])(\s|$)/.exec(clean);
  const sentence = match ? match[1] : clean;
  return sentence.length > most ? `${sentence.slice(0, most - 1).trimEnd()}…` : sentence;
}

/**
 * A short, stable hash of an item's content (FNV-1a, base 36). Keys carry it so a choice Tom made on one version of
 * the plan or script never sticks to a different item after a replan or rescript (the changed item comes back
 * unapproved / not filmed). Key contract for ripley: see PhaseState in src/lib/showrunner/phases.ts.
 */
export function shortHash(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(36);
}

type PlanBeat = Plan["beats"][number];

/** The approvals key of a planned visual: `beat-<index>-<hash of its kind, what and record>`. */
export function visualKey(beat: PlanBeat, at: number): string {
  const visual = beat.visual;
  return `beat-${at}-${shortHash(`${visual?.kind ?? ""}|${visual?.what ?? ""}|${visual?.record ?? ""}|${beat.show}`)}`;
}

// ---------------------------------------------------------------------------------------------------------------
// Beats and b-roll: the upload lists
// ---------------------------------------------------------------------------------------------------------------

export type FilmItem = {
  /** The PhaseState key: the 0-based index and a hash of the item's text ("2-1k3f9x"). */
  key: string;
  title: string;
  /** The line to memorize (beats) or the shot (b-roll), short. */
  line: string;
  /** The whole text when it is longer than the line, else null. */
  full: string | null;
  /** A small note: the filming tip, or which beat a shot belongs to. */
  note: string | null;
};

/** Beats: the script's parts when there is a script (open, intro, beats, end), else the plan's beats. */
export function beatItems(script: Script | null, plan: Plan | null): FilmItem[] {
  const source = script?.parts.length
    ? script.parts.map((part) => ({ name: part.name, say: part.say, tip: part.tip }))
    : (plan?.beats ?? []).map((beat) => ({ name: beat.name, say: beat.say, tip: beat.show }));
  return source.slice(0, 100).map((part, at) => {
    const line = firstSentence(part.say);
    const whole = part.say.replace(/\s+/g, " ").trim();
    return { key: `${at}-${shortHash(`${part.name}|${part.say}`)}`, title: part.name, line, full: whole !== line ? whole : null, note: part.tip.trim() || null };
  });
}

/** B-roll: the plan's shot list. */
export function brollItems(plan: Plan | null): FilmItem[] {
  return (plan?.broll ?? []).slice(0, 100).map((shot, at) => ({ key: `${at}-${shortHash(shot)}`, title: `Shot ${at + 1}`, line: shot, full: null, note: null }));
}

export type UploadCounts = { done: number; total: number };

/** "N of M filmed": items whose clip ripley has (state received). */
export function uploadCounts(items: readonly { key: string }[], tags: Record<string, UploadTag>): UploadCounts {
  return { done: items.filter((item) => tags[item.key]?.state === "received").length, total: items.length };
}

// ---------------------------------------------------------------------------------------------------------------
// Screens and the QuickBooks storyboard
// ---------------------------------------------------------------------------------------------------------------

export type ScreenItem = {
  /** approvals.screens key. */
  key: string;
  /** What ripley records. */
  what: string;
  /** Which beat it plays under ("Beat 3 · The 23rd reminder"). */
  beat: string;
  quickbooks: boolean;
};

/** Screen recordings: plan beats whose visual is QuickBooks or that name something to record. */
export function screenItems(plan: Plan | null): ScreenItem[] {
  return (plan?.beats ?? []).flatMap((beat, at) => {
    const visual = beat.visual;
    if (!visual) return [];
    const quickbooks = visual.kind === "quickbooks";
    const record = visual.record.trim();
    if (!quickbooks && !record) return [];
    const what = record || visual.what.trim() || beat.show;
    return [{ key: visualKey(beat, at), what: quickbooks && !/quickbooks/i.test(what) ? `QuickBooks: ${what}` : what, beat: `Beat ${at + 1} · ${beat.name}`, quickbooks }];
  });
}

export type StoryboardFrame = {
  /** approvals.storyboard key. */
  key: string;
  n: number;
  /** The red callout's label. */
  label: string;
  /** The screen it zooms on. */
  shot: string;
  /** How the camera moves. */
  move: string;
  /** What Tom says over it. */
  says: string;
  beat: string;
  /** Where the preview zooms (percent of the screen) and how far. */
  zoom: { scale: number; x: number; y: number };
};

/** Preview zoom spots, cycled: a believable path around a QuickBooks page, not a real capture. */
const ZOOM_SPOTS = [
  { scale: 1, x: 50, y: 50 },
  { scale: 2, x: 30, y: 30 },
  { scale: 2, x: 75, y: 30 },
  { scale: 1.6, x: 50, y: 65 },
] as const;

/**
 * One frame per QuickBooks moment in the plan: the callout is what the beat shows, the shot is what ripley records,
 * and the line is the first sentence Tom says in that beat (from the script when there is one). ripley may split a
 * moment into more frames once it captures the real screens.
 */
export function storyboardFrames(plan: Plan | null, script: Script | null): StoryboardFrame[] {
  // The script may add beats the plan does not have (the Pitch), so match its part to the plan beat by name.
  const scriptBeats = script?.parts.filter((part) => part.kind === "beat") ?? [];
  const norm = (name: string) => name.replace(/\s+/g, " ").trim().toLowerCase();
  const frames: StoryboardFrame[] = [];
  (plan?.beats ?? []).forEach((beat, at) => {
    if (beat.visual?.kind !== "quickbooks") return;
    const n = frames.length + 1;
    const spot = ZOOM_SPOTS[(n - 1) % ZOOM_SPOTS.length];
    const label = beat.visual.what.trim() || beat.name;
    const shot = beat.visual.record.trim() || beat.show;
    frames.push({
      key: visualKey(beat, at),
      n,
      label,
      shot,
      move: spot.scale > 1 ? `Zoom ${spot.scale}× to the red box.` : "Open on the whole page, then the red box.",
      says: firstSentence(scriptBeats.find((part) => norm(part.name) === norm(beat.name))?.say ?? beat.say),
      beat: `Beat ${at + 1} · ${beat.name}`,
      zoom: { ...spot },
    });
  });
  return frames;
}

/**
 * ripley's robot-check flag. ripley has no field for this yet: when QuickBooks asks for a robot check it must set
 * `details.robotCheck` on the ShowrunnerVideoStatus row (true, or an ISO time so a later check shows again), and may
 * set `details.robotCheckUrl` (https) to open its screen. Returns null when there is no check waiting.
 */
export function robotCheck(details: unknown): { id: string; url: string | null } | null {
  if (!details || typeof details !== "object" || Array.isArray(details)) return null;
  const raw = details as Record<string, unknown>;
  const flag = raw.robotCheck;
  if (flag !== true && !(typeof flag === "string" && flag.trim())) return null;
  const url = typeof raw.robotCheckUrl === "string" && /^https:\/\/[^\s]+$/.test(raw.robotCheckUrl) ? raw.robotCheckUrl : null;
  return { id: flag === true ? "true" : flag.trim().slice(0, 50), url };
}

/**
 * The approvals.screens key that says Tom did this robot check. PhaseState has no screens.robotDoneAt, so "I did it"
 * is stored as an approval under this key (never counted as a screen).
 */
export function robotDoneKey(id: string): string {
  return `robot-done:${id}`.slice(0, 80);
}

export function isRobotKey(key: string): boolean {
  return key.startsWith("robot-done:");
}

// ---------------------------------------------------------------------------------------------------------------
// Graphics and animations
// ---------------------------------------------------------------------------------------------------------------

export type GraphicTile = {
  /** approvals.graphics key. */
  key: string;
  n: number;
  kind: string;
  /** The planned visual's kind, for the preview drawing (null for a built graphic). */
  visual: VisualKind | null;
  headline: string;
  /** Where it plays: "0:42–0:50 in the video" for a built one, the beat for a planned one. */
  where: string;
  /** ripley's still (data URL) of a built graphic. */
  picture: string | null;
};

function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

const GRAPHIC_KINDS: readonly VisualKind[] = ["chart", "diagram", "number"];
const VISUAL_NAMES: Record<VisualKind, string> = {
  chart: "Chart",
  diagram: "Diagram",
  number: "Big number",
  quickbooks: "QuickBooks",
  talk: "Just you",
};

/**
 * Graphics: ripley's built ones once it has made them, else the plan's charts, diagrams and big numbers. A built
 * graphic that names its planned beat (VideoGraphic.beat) keeps that planned tile's key, so Tom's approval carries
 * over; one without it is keyed `g-<n>`.
 */
export function graphicTiles(built: VideoGraphic[] | null, plan: Plan | null): { built: boolean; tiles: GraphicTile[] } {
  if (built?.length) {
    const beats = plan?.beats ?? [];
    return {
      built: true,
      tiles: built.map((graphic) => ({
        key: graphic.beat !== undefined && beats[graphic.beat] ? visualKey(beats[graphic.beat], graphic.beat) : `g-${graphic.n}`,
        n: graphic.n,
        kind: graphic.kind,
        visual: null,
        headline: graphic.headline,
        where: `${clock(graphic.start)}–${clock(graphic.end)} in the video`,
        picture: graphic.picture || null,
      })),
    };
  }
  const tiles: GraphicTile[] = [];
  (plan?.beats ?? []).forEach((beat, at) => {
    const kind = beat.visual?.kind;
    if (!kind || !GRAPHIC_KINDS.includes(kind)) return;
    tiles.push({
      key: visualKey(beat, at),
      n: tiles.length + 1,
      kind: VISUAL_NAMES[kind],
      visual: kind,
      headline: beat.visual?.what.trim() || beat.show,
      where: `Beat ${at + 1} · ${beat.name}`,
      picture: null,
    });
  });
  return { built: false, tiles };
}

export type AnimationItem = {
  /** approvals.animations key. */
  key: string;
  name: string;
  /** One line: what moves and when. */
  description: string;
  visual: VisualKind;
};

/** Animations: the plan's charts and big numbers, as moving charts. The plan has no 3D objects yet. */
export function animationItems(plan: Plan | null): AnimationItem[] {
  return (plan?.beats ?? []).flatMap((beat, at) => {
    const visual = beat.visual;
    if (!visual || (visual.kind !== "chart" && visual.kind !== "number")) return [];
    const what = visual.what.trim() || beat.show;
    return [
      {
        key: visualKey(beat, at),
        name: visual.kind === "chart" ? "Moving chart" : "Number counts up",
        description:
          visual.kind === "chart"
            ? `${what}: the bars grow one by one while you say beat ${at + 1}.`
            : `${what}: the number counts up when you say it in beat ${at + 1}.`,
        visual: visual.kind,
      },
    ];
  });
}

/** How many of these keys are approved. */
export function approvedCount(keys: readonly string[], approvals: Record<string, boolean>): number {
  return keys.filter((key) => approvals[key] === true).length;
}

/** The phases' approvals for one kind (a convenience for the client lists). */
export type Approvals = PhaseState["approvals"];
