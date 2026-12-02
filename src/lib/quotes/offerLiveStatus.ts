// Shared Spec-11 contract: builder save-and-publish status.
//
// This module is client-safe on purpose (no server imports): Builder B
// imports only the type names into builder UI. All database work lives in
// `src/app/(app)/offers/who/actions.ts`.
//
// Dates are ISO strings. clientUrl = `<origin>/proposal/<token>`,
// staffUrl = same + `?internal=1` (origin from resolveBrandProposalOrigin,
// never request Host).

export type OfferLiveStatus =
  | { state: "new"; linkRevoked?: true }
  | {
      state: "live";
      publishedAt: string;
      version: number;
      clientUrl: string;
      staffUrl: string;
    }
  | {
      state: "sent";
      publishedAt: string;
      version: number;
      clientUrl: string;
      staffUrl: string;
      firstSentAt: string;
      draftDiffers: boolean;
    }
  | { state: "frozen"; clientUrl: string | null; staffUrl: string | null };

/** Same input shape as today's saveOfferDraftAction. */
export type OfferBuilderState = {
  contactInfo?: unknown;
  assessment?: unknown;
  pricing?: unknown;
  isTestProposal?: boolean;
};

/**
 * Snapshot keys the system (not staff) writes, excluded from the
 * draft-vs-published comparison. Exactly these two:
 * - `proposalPromoExpiresAt`: stamped by publish AND re-stamped (or
 *   cleared) by every send via resolveSendExpiry, so a promo deleted after
 *   publish stops capping later sends. A restamp at send time is not a
 *   staff edit and must not raise "Update client's proposal".
 * - `proposalSendClaim`: transient email-send claim (`sending`/`sent`/...)
 *   written by the email send route. Never a staff edit.
 * Everything else (including `proposalValidityDays`, written by the staff
 * validity control, and `replacesQuoteId`/`replacedByQuoteId`) is compared.
 */
export const PUBLISH_MANAGED_SNAPSHOT_KEYS = [
  "proposalPromoExpiresAt",
  "proposalSendClaim",
] as const;

/** Key-order-stable JSON encoding so key order never counts as a change. */
export function canonicalizeSnapshot(value: unknown): string {
  if (value === null || value === undefined) return "null";
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalizeSnapshot(item)).join(",")}]`;
  }
  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record).sort();
    return `{${keys
      .map((key) => `${JSON.stringify(key)}:${canonicalizeSnapshot(record[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

function stripManagedKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripManagedKeys);
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(record)) {
      if ((PUBLISH_MANAGED_SNAPSHOT_KEYS as readonly string[]).includes(key)) continue;
      out[key] = stripManagedKeys(record[key]);
    }
    return out;
  }
  return value;
}

/**
 * True when the saved draft differs from what the client sees. Compares the
 * draft against the latest revision snapshot (else publishedSnapshotJson),
 * ignoring only PUBLISH_MANAGED_SNAPSHOT_KEYS. Key order never counts.
 */
export function snapshotsDiffer(draft: unknown, published: unknown): boolean {
  if (draft === published) return false;
  if (published === null || published === undefined) return draft !== null && draft !== undefined;
  return canonicalizeSnapshot(stripManagedKeys(draft)) !== canonicalizeSnapshot(stripManagedKeys(published));
}

export function buildProposalUrls(origin: string, token: string): { clientUrl: string; staffUrl: string } {
  const base = origin.replace(/\/$/, "");
  const clientUrl = `${base}/proposal/${encodeURIComponent(token)}`;
  return { clientUrl, staffUrl: `${clientUrl}?internal=1` };
}
