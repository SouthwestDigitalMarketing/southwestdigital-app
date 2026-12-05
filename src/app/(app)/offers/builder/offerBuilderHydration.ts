import {
  currentOfferIdFromUrl,
  readProposalBuilderLocalState,
  writeProposalBuilderLocalState,
} from "./ProposalBuilderStorage";
import { getOfferBuilderSnapshotAction } from "../who/actions";

/**
 * Load a saved offer into this browser before the builder uses it.
 *
 * INCIDENT 2026-12-05 15:56 UTC: builder state lived only in localStorage and
 * nothing ever loaded it from the server. Opening an existing offer in a
 * browser with no local draft rendered empty defaults, and Spec 11 autosave
 * saved and republished those defaults over the real offer.
 *
 * Now, when the builder opens with `?offer=<id>` and this browser is missing
 * the assessment and/or contact info for that offer, the saved snapshot is
 * fetched and written to localStorage first. The state hooks do not read or
 * persist, and autosave does not save, until this resolves "ready". Local
 * state that already exists wins (it may hold unsaved edits); only missing
 * blobs are filled from the server. A brand-new offer has neither blob on the
 * server, so it starts from defaults as before.
 */

type Blob = Record<string, unknown>;

export type OfferBuilderLocalState = {
  assessment?: Blob;
  contactInfo?: Blob;
};

/** What the server holds for an offer; null when there is no such offer. */
export type OfferBuilderServerState = {
  assessment: Blob | null;
  contactInfo: Blob | null;
} | null;

export type OfferHydrationStatus = "loading" | "ready" | "failed";

/** Does this browser need the server copy before the builder may run? */
export function offerNeedsServerHydration(
  offerId: string | null | undefined,
  local: OfferBuilderLocalState,
): boolean {
  if (!offerId) return false;
  return !local.assessment || !local.contactInfo;
}

/**
 * The blobs to write locally: the server's copy of each blob this browser is
 * missing. Never overwrites a local blob. Empty when there is nothing to load
 * (brand-new offer, or local already complete) — the builder then uses
 * whatever is local, or defaults.
 */
export function planOfferBuilderHydration(
  local: OfferBuilderLocalState,
  server: OfferBuilderServerState,
): OfferBuilderLocalState {
  const plan: OfferBuilderLocalState = {};
  if (!server) return plan;
  if (!local.assessment && server.assessment) plan.assessment = server.assessment;
  if (!local.contactInfo && server.contactInfo) plan.contactInfo = server.contactInfo;
  return plan;
}

export type OfferHydrationDeps = {
  load: (offerId: string) => Promise<OfferBuilderServerState>;
  read: () => OfferBuilderLocalState;
  write: (state: OfferBuilderLocalState) => void;
};

const defaultDeps: OfferHydrationDeps = {
  load: (offerId) => getOfferBuilderSnapshotAction(offerId),
  // No engagementId: the exact keys the save path (readOfferBuilderSaveInput) reads.
  read: () => readProposalBuilderLocalState() as OfferBuilderLocalState,
  write: (state) =>
    writeProposalBuilderLocalState(undefined, {
      assessment: state.assessment,
      contactInfo: state.contactInfo,
    }),
};

const hydrations = new Map<string, Promise<OfferHydrationStatus>>();

async function hydrate(offerId: string, deps: OfferHydrationDeps): Promise<OfferHydrationStatus> {
  try {
    if (!offerNeedsServerHydration(offerId, deps.read())) return "ready";
    const server = await deps.load(offerId);
    // Re-read: never overwrite a blob that appeared while the request ran.
    const plan = planOfferBuilderHydration(deps.read(), server);
    if (plan.assessment || plan.contactInfo) deps.write(plan);
    return "ready";
  } catch {
    // Network/auth failure, or storage blocked. Stay "failed": the builder
    // must not persist or save defaults it never compared with the server.
    return "failed";
  }
}

/**
 * Resolve once this browser holds the offer's saved state. Shared per offer
 * id, so every hook on the page waits on one request. "ready" with no offer
 * id (or outside a browser). A failure is not cached, so a reload or remount
 * retries.
 */
export function ensureOfferBuilderHydrated(
  offerId: string | null | undefined,
  deps: OfferHydrationDeps = defaultDeps,
): Promise<OfferHydrationStatus> {
  if (!offerId || typeof window === "undefined") return Promise.resolve("ready");
  const existing = hydrations.get(offerId);
  if (existing) return existing;
  const pending = hydrate(offerId, deps).then((status) => {
    if (status === "failed") hydrations.delete(offerId);
    return status;
  });
  hydrations.set(offerId, pending);
  return pending;
}

/** Same, for the offer named in the current URL (what the state hooks edit). */
export function ensureCurrentOfferBuilderHydrated(): Promise<OfferHydrationStatus> {
  return ensureOfferBuilderHydrated(currentOfferIdFromUrl());
}

/** Test hook: forget cached hydrations. */
export function resetOfferBuilderHydrationsForTest() {
  hydrations.clear();
}
