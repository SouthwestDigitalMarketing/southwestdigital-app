import type { OfferLiveStatus } from "@/lib/quotes/offerLiveStatus";

/**
 * Spec 11 builder view-model helpers (Builder B).
 *
 * Pure functions so the header / finalize / cover-letter / detail-page copy
 * is pinned by node tests. Components render these strings; they add no
 * behavior of their own.
 */

export function clientUrlFromStatus(status: OfferLiveStatus | null | undefined): string | null {
  if (!status || status.state === "new" || status.state === "frozen") {
    return status?.state === "frozen" ? (status.clientUrl ?? null) : null;
  }
  return status.clientUrl;
}

export function staffUrlFromStatus(status: OfferLiveStatus | null | undefined): string | null {
  if (!status || status.state === "new" || status.state === "frozen") {
    return status?.state === "frozen" ? (status.staffUrl ?? null) : null;
  }
  return status.staffUrl;
}

/** True once the server has saved at least once, so links exist. */
export function hasLiveUrls(status: OfferLiveStatus | null | undefined): boolean {
  return Boolean(clientUrlFromStatus(status) && staffUrlFromStatus(status));
}

/**
 * Builder header label for the link buttons while there is no link to open.
 * A frozen quote with no published link is labeled as locked — never
 * "Saving…", which would imply a save is still coming (autosave has stopped
 * for good on frozen quotes). Only used when `hasLiveUrls` is false.
 */
export function unlinkedButtonLabel(
  live: OfferLiveStatus | null | undefined,
  frozen: boolean,
): "Locked — no proposal link" | "Link revoked — send to re-open" | "Saving…" {
  if (frozen || live?.state === "frozen") return "Locked — no proposal link";
  if (live?.state === "new" && live.linkRevoked) return "Link revoked — send to re-open";
  return "Saving…";
}

/** Staff path for a public token. The origin is prepended by the caller. */
export function staffProposalPath(publicToken: string): string {
  return `/proposal/${encodeURIComponent(publicToken)}?internal=1`;
}

/** Client path for a public token. The origin is prepended by the caller. */
export function clientProposalPath(publicToken: string): string {
  return `/proposal/${encodeURIComponent(publicToken)}`;
}

/**
 * Plain date+time in the shop's timezone for "client sees the version from".
 * Falls back to a dateless label when the timestamp is missing or invalid.
 */
export function formatClientSeenDate(publishedAt: string | null | undefined): string {
  if (!publishedAt) return "the sent version";
  const date = new Date(publishedAt);
  if (Number.isNaN(date.getTime())) return "the sent version";
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Chicago",
    month: "long",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

/** Finalize-step status line for each live state. */
export function finalizeStatusLine(status: OfferLiveStatus | null | undefined): string {
  if (status?.state === "new" && status.linkRevoked) return "Link revoked — sending re-opens it";
  if (!status || status.state === "new") return "Saving…";
  if (status.state === "live") return "Live — the client link shows every change";
  if (status.state === "sent") {
    return `Sent — client sees the version from ${formatClientSeenDate(status.publishedAt)}`;
  }
  return "Locked";
}

/** The "Update client's proposal" button shows only for sent quotes whose draft differs. */
export function shouldShowUpdateButton(
  status: OfferLiveStatus | null | undefined,
): status is Extract<OfferLiveStatus, { state: "sent" }> {
  return status?.state === "sent" && status.draftDiffers === true;
}

/** Quiet autosave indicator text. Empty string means show nothing. */
export function autosaveIndicatorText(
  phase: "idle" | "saving" | "retrying",
  dirty = false,
): string {
  if (phase === "saving") return "Saving…";
  if (phase === "retrying") return "Not saved — retrying";
  if (dirty) return "Unsaved changes";
  return "";
}

/**
 * Target for the legacy /offer-preview route, which is now a staff-only
 * redirect. A known token goes to its staff link; anything else goes home to
 * the offers list. The caller prepends the brand proposal origin.
 */
export function offerPreviewRedirectTarget(publicToken: string | null | undefined): string {
  if (!publicToken) return "/offers";
  return staffProposalPath(publicToken);
}
