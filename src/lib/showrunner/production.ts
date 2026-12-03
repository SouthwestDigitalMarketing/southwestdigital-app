import type { VideoCard } from "@/components/showrunner/VideosInProgress";

/** One row of the production bar: the video, the step it is on, and how far along the whole job is. */
export type ProductionItem = {
  batch: string;
  name: string;
  label: string;
  step: number | null;
  steps: number | null;
  progress: number;
  stopped: boolean;
  /** Full auto off and the prep done: ripley waits for more clips or Finish (Tom, 2026-11-25). */
  waiting: boolean;
  /** Tom already tapped Finish; ripley has not started the build yet. */
  finishing: boolean;
};

/** The one episode screen: status bar and the Videos card both go here (Tom, 2026-11-27). */
export function episodeHref(batch: string): string {
  return `/showrunner/editor/${encodeURIComponent(batch)}`;
}

const APP_INTENT = "#Intent;scheme=swappsend;package=com.southwestdigital.send";

/** A swappsend:// link Chrome hands to the SWapp app; [fallback] opens when the app is missing or too old. */
function appHref(host: string, params: Record<string, string>, fallback?: string): string {
  const query = new URLSearchParams(params).toString();
  const tail = fallback ? `;S.browser_fallback_url=${encodeURIComponent(fallback)}` : "";
  return `intent://${host}${query ? `?${query}` : ""}${APP_INTENT}${tail};end`;
}

/** How the next phone send goes (Tom, 2026-12-02: set in SWapp, not on a screen in the app). */
export type SendSettings = { auto: boolean; wifiOnly: boolean };

/** The SWapp app's picker for a new video, carrying Full auto, Wi-Fi only and the instructions. */
export function newVideoAppHref(settings: SendSettings, instructions: string, fallback: string): string {
  const note = instructions.trim().slice(0, 50000);
  return appHref(
    "pick",
    { auto: settings.auto ? "1" : "0", wifi: settings.wifiOnly ? "1" : "0", ...(note ? { instructions: note } : {}) },
    fallback,
  );
}

/**
 * The SWapp app's Add clips picker for this video (app 3.10+, swappsend://add). Older apps do not claim that link,
 * so Chrome opens [fallback], the web send page.
 */
export function addClipsAppHref(batch: string, fallback: string, wifiOnly = true): string {
  return appHref("add", { batch, wifi: wifiOnly ? "1" : "0" }, fallback);
}

/** The app's own Android settings page, where App battery usage → Unrestricted lets sends run (app 3.13+). */
export function fixPhoneAppHref(): string {
  return appHref("fix", {});
}

/** Stop sending this video from the phone (app 3.12+): the app stops, tells ripley, and comes back here. */
export function stopSendingAppHref(batch: string): string {
  return appHref("cancel", { batch });
}

/**
 * Bar order (Tom, 2026-12-02: the bar showed only an old stopped video): sending or building first, then waiting,
 * then stopped; newest first within each. Batch ids start with the send time in base 36.
 */
export function barOrder(items: ProductionItem[]): ProductionItem[] {
  const group = (item: ProductionItem) => (item.stopped ? 2 : item.waiting ? 1 : 0);
  return [...items].sort((a, b) => group(a) - group(b) || (a.batch < b.batch ? 1 : a.batch > b.batch ? -1 : 0));
}

/** Rows the bar shows before a "+N more" row to the Videos tab. */
export const BAR_ROWS = 3;

/** True while the autopilot is at the gate waiting for more clips or Finish. */
export function isWaitingForYou(
  steps?: { state: string; label: string }[] | null,
  stage?: string | null,
): boolean {
  if (steps?.some((step) => step.state === "now" && step.label.startsWith("Waiting for you"))) return true;
  return Boolean(stage?.includes("Waiting for you"));
}

/** The bar while the phone holds the send app back in the background (Tom, 2026-12-02). */
export const PHONE_BLOCKED_LABEL = "Phone is blocking background uploads";

/** What the episode says while More coming holds it (Tom, 2026-11-30). */
export const HELD_LABEL = "Waiting for more clips";

/** Ripley's reason when its stage line reads "Stopped: …" (a crash, e.g. out of memory), else null. */
export function stoppedReason(stage: string | null | undefined): string | null {
  const match = /^\s*Stopped:\s*([\s\S]*)$/.exec(stage ?? "");
  return match ? match[1].trim() || "ripley stopped" : null;
}

/** Percent from a phone-send stage line ("Sending 1 of 9 — 54%"), else 0. */
export function stageProgress(stage: string | null | undefined): number {
  if (!stage) return 0;
  const match = /(\d{1,3})\s*%\s*$/.exec(stage);
  if (!match) return 0;
  return Math.min(1, Math.max(0, Number(match[1]) / 100));
}

/**
 * A video still being made, reduced to one bar (Tom, 2026-11-25): done steps plus the current step's render share,
 * over all steps. Published videos are not in production.
 */
export function productionItem(video: VideoCard): ProductionItem | null {
  if (video.url) return null;
  const name = video.title ?? video.project ?? "New video";
  const steps = video.steps ?? [];
  const crashed = stoppedReason(video.stage);
  if (crashed !== null || (video.held && !video.finishRequestedAt)) {
    const at = steps.findIndex((step) => step.state === "now" || step.state === "stopped");
    return {
      batch: video.batch,
      name,
      label: crashed ?? HELD_LABEL,
      step: at >= 0 ? at + 1 : null,
      steps: steps.length || null,
      progress: steps.length ? steps.filter((step) => step.state === "done").length / steps.length : 0,
      stopped: crashed !== null,
      waiting: crashed === null,
      finishing: false,
    };
  }
  if (steps.length === 0) {
    const label = video.stage ?? "On its way to ripley";
    const finishing = Boolean(video.finishRequestedAt);
    // The phone holds the app back, so the send stalls (Tom, 2026-12-02): say so in the bar, amber like waiting.
    const blocked = Boolean(video.phoneBlocked) && !finishing;
    return {
      batch: video.batch,
      name,
      label: finishing ? "Starting the build" : blocked ? `${PHONE_BLOCKED_LABEL} · ${label}` : label,
      step: null,
      steps: null,
      progress: stageProgress(label),
      stopped: false,
      waiting: blocked || (!finishing && isWaitingForYou(null, label)),
      finishing,
    };
  }
  const stopped = steps.find((step) => step.state === "stopped");
  const current = stopped ?? steps.find((step) => step.state === "now") ?? steps.find((step) => step.state === "todo") ?? steps[steps.length - 1];
  const done = steps.filter((step) => step.state === "done").length;
  const share = current.state === "now" ? Math.min(1, Math.max(0, video.render?.total ?? 0)) : 0;
  const finishing = Boolean(video.finishRequestedAt);
  const waiting = !stopped && !finishing && current.state === "now" && current.label.startsWith("Waiting for you");
  return {
    batch: video.batch,
    name,
    label: finishing ? "Starting the build" : current.label,
    step: steps.indexOf(current) + 1,
    steps: steps.length,
    progress: Math.min(1, (done + share) / steps.length),
    stopped: Boolean(stopped),
    waiting,
    finishing,
  };
}
