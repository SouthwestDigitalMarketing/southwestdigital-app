"use client";

import { useCallback, useSyncExternalStore } from "react";
import { OfferAutosave, type OfferAutosaveSnapshot } from "./offerAutosave";
import { saveOfferBuilderNow } from "./offerBuilderSave";
import { subscribeToProposalBuilderState } from "./ProposalBuilderStorage";
import { getOfferLiveStatusAction } from "../who/actions";
import { ensureOfferBuilderHydrated } from "./offerBuilderHydration";

/**
 * Spec 11 builder autosave (Builder B).
 *
 * One shared `OfferAutosave` per offer id, so the header and the finalize
 * step on the same page never run two savers. Subscribes to every builder
 * state change (debounced ~2s), flushes on unmount (step change) and on
 * pagehide / hidden tab, and stops for good on frozen quotes.
 *
 * Lifecycle lives in the `useSyncExternalStore` subscription: mounting when
 * an offer id is present acquires (or joins) the shared instance, unmounting
 * releases it, and the last release disposes it.
 */

const sharedAutosaves = new Map<string, { auto: OfferAutosave; refs: number }>();

function getSharedAutosave(offerId: string): OfferAutosave {
  const existing = sharedAutosaves.get(offerId);
  if (existing) {
    existing.refs += 1;
    return existing.auto;
  }
  const auto = new OfferAutosave({
    load: () => getOfferLiveStatusAction(offerId),
    save: () => saveOfferBuilderNow(offerId),
    // Gated until the saved offer is in this browser (INCIDENT 2026-12-05).
    hydration: "loading",
  });
  sharedAutosaves.set(offerId, { auto, refs: 1 });
  return auto;
}

function releaseSharedAutosave(offerId: string, auto: OfferAutosave) {
  const existing = sharedAutosaves.get(offerId);
  if (!existing || existing.auto !== auto) return;
  existing.refs -= 1;
  if (existing.refs <= 0) {
    sharedAutosaves.delete(offerId);
    auto.dispose();
  }
}

const IDLE_SNAPSHOT: OfferAutosaveSnapshot = {
  live: null,
  phase: "idle",
  frozen: false,
  dirty: false,
  hydration: "ready",
};

function snapshotForOffer(offerId: string | null): OfferAutosaveSnapshot {
  if (!offerId) return IDLE_SNAPSHOT;
  return sharedAutosaves.get(offerId)?.auto.getSnapshot() ?? IDLE_SNAPSHOT;
}

export function useOfferAutosave(offerId: string | null): OfferAutosaveSnapshot & {
  saveNow: () => void;
  refresh: () => void;
} {
  const subscribe = useCallback(
    (notify: () => void) => {
      if (!offerId) return () => {};
      const auto = getSharedAutosave(offerId);
      const unsubscribeAutosave = auto.subscribe(() => notify());
      // INCIDENT 2026-12-05: never listen for changes (or save) before the
      // saved offer has been loaded into this browser. The hydration write
      // itself announces a change; subscribing only afterwards keeps that
      // from counting as an edit.
      let unsubscribeState: () => void = () => {};
      let active = true;
      void ensureOfferBuilderHydrated(offerId).then((status) => {
        if (!active) return;
        auto.setHydration(status);
        if (status !== "ready") return;
        void auto.refresh();
        unsubscribeState = subscribeToProposalBuilderState(() => auto.markDirty());
      });
      function handlePageHide() {
        // Best-effort only: the browser may cancel this fetch as the page
        // unloads, so last keystrokes before a tab close can still be lost.
        // The earlier visibilitychange flush and the header's "Unsaved
        // changes" state (while dirty) are the backstops — staff can see
        // the save did not finish.
        auto.flush();
      }
      function handleVisibilityChange() {
        if (document.visibilityState === "hidden") auto.flush();
      }
      window.addEventListener("pagehide", handlePageHide);
      document.addEventListener("visibilitychange", handleVisibilityChange);
      return () => {
        active = false;
        // Unmount means a step change: best-effort flush before leaving.
        auto.flush();
        window.removeEventListener("pagehide", handlePageHide);
        document.removeEventListener("visibilitychange", handleVisibilityChange);
        unsubscribeState();
        unsubscribeAutosave();
        releaseSharedAutosave(offerId, auto);
      };
    },
    [offerId],
  );

  const snapshot = useSyncExternalStore(
    subscribe,
    () => snapshotForOffer(offerId),
    () => IDLE_SNAPSHOT,
  );

  return {
    ...snapshot,
    saveNow: () => sharedAutosaves.get(offerId ?? "")?.auto.saveNow(),
    refresh: () => {
      const auto = offerId ? sharedAutosaves.get(offerId)?.auto : undefined;
      if (auto) void auto.refresh();
    },
  };
}
