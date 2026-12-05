import type { OfferLiveStatus } from "@/lib/quotes/offerLiveStatus";

/**
 * Spec 11 builder autosave core (Builder B).
 *
 * Framework-free so the debounce / trailing-save / frozen-stop / backoff
 * behavior is pinned by node tests with fake timers. The `useOfferAutosave`
 * hook owns one of these per offer and wires it to builder state changes,
 * step changes, and pagehide/visibilitychange.
 */

export const OFFER_AUTOSAVE_DEBOUNCE_MS = 2000;
export const OFFER_AUTOSAVE_RETRY_MS = 10000;
const OFFER_AUTOSAVE_MAX_RETRY_MS = 60000;

export type OfferAutosavePhase = "idle" | "saving" | "retrying";

export type OfferAutosaveSnapshot = {
  /** Last status returned by the server. Null until the first load resolves. */
  live: OfferLiveStatus | null;
  phase: OfferAutosavePhase;
  /** Once true, autosave stops for good: no more saves, no error spam. */
  frozen: boolean;
  /** True when builder edits arrived since the last successful save. */
  dirty: boolean;
  /**
   * Whether the saved offer has been loaded into this browser
   * (offerBuilderHydration). Nothing saves until "ready" — INCIDENT
   * 2026-12-05: empty defaults were autosaved over a populated offer.
   */
  hydration: OfferAutosaveHydration;
};

export type OfferAutosaveHydration = "loading" | "ready" | "failed";

/** A frozen quote refuses writes server-side; match it once, then stop. */
export function isFrozenSaveError(error: unknown): boolean {
  return error instanceof Error && /frozen/i.test(error.message);
}

export function autosaveRetryDelayMs(failures: number, baseMs = OFFER_AUTOSAVE_RETRY_MS): number {
  return Math.min(baseMs * 2 ** Math.max(0, failures - 1), OFFER_AUTOSAVE_MAX_RETRY_MS);
}

export class OfferAutosave {
  private live: OfferLiveStatus | null = null;
  private phase: OfferAutosavePhase = "idle";
  private cachedSnapshot: OfferAutosaveSnapshot | null = null;
  private frozen = false;
  private dirty = false;
  private hydration: OfferAutosaveHydration;
  private inFlight = false;
  private trailing = false;
  private failures = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private disposed = false;
  private listeners = new Set<() => void>();

  constructor(
    private readonly hooks: {
      load: () => Promise<OfferLiveStatus>;
      save: () => Promise<OfferLiveStatus>;
      debounceMs?: number;
      retryBaseMs?: number;
      /** Start gated until setHydration("ready"). Defaults to "ready". */
      hydration?: OfferAutosaveHydration;
    },
  ) {
    this.hydration = hooks.hydration ?? "ready";
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /**
   * Cached snapshot: `useSyncExternalStore` requires a stable reference, so
   * the same object is returned until the next mutation rebuilds it.
   */
  getSnapshot = (): OfferAutosaveSnapshot => {
    if (!this.cachedSnapshot) {
      this.cachedSnapshot = {
        live: this.live,
        phase: this.phase,
        frozen: this.frozen,
        dirty: this.dirty,
        hydration: this.hydration,
      };
    }
    return this.cachedSnapshot;
  };

  private emit() {
    this.cachedSnapshot = null;
    for (const listener of this.listeners) listener();
  }

  private clearTimer() {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  /**
   * Record whether the saved offer is loaded into this browser. Changes seen
   * while not "ready" were never queued, so becoming ready saves nothing by
   * itself; the next real edit does.
   */
  setHydration(hydration: OfferAutosaveHydration): void {
    if (this.disposed || this.hydration === hydration) return;
    this.hydration = hydration;
    if (hydration !== "ready") {
      this.clearTimer();
      this.dirty = false;
      this.trailing = false;
    }
    this.emit();
  }

  private canSave(): boolean {
    return !this.disposed && !this.frozen && this.hydration === "ready";
  }

  /** Initial status fetch. Frozen stays frozen; other load errors stay quiet. */
  async refresh(): Promise<void> {
    if (this.disposed || this.frozen) return;
    try {
      const live = await this.hooks.load();
      if (this.disposed) return;
      this.live = live;
      if (live.state === "frozen") this.stopFrozen();
      this.emit();
    } catch (error) {
      if (this.disposed) return;
      if (isFrozenSaveError(error)) {
        this.stopFrozen();
        this.emit();
      }
    }
  }

  /** A builder change arrived. Debounced; one request in flight at a time. */
  markDirty(): void {
    if (!this.canSave()) return;
    // One render per dirty cycle so the header's "Unsaved changes" state
    // appears promptly; the save itself emits again when it runs.
    const becameDirty = !this.dirty;
    this.dirty = true;
    if (becameDirty) this.emit();
    if (this.inFlight) {
      // Collapse every change during a save into exactly one trailing save.
      this.trailing = true;
      return;
    }
    this.clearTimer();
    const debounceMs = this.hooks.debounceMs ?? OFFER_AUTOSAVE_DEBOUNCE_MS;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.doSave();
    }, debounceMs);
  }

  /** Best-effort immediate save: step change, pagehide, hidden tab. */
  flush(): void {
    if (!this.canSave() || !this.dirty) return;
    if (this.inFlight) {
      this.trailing = true;
      return;
    }
    this.clearTimer();
    void this.doSave();
  }

  /**
   * Manual Save button: the same save, but skipped when nothing changed
   * since the last successful save — except the very first save of a new
   * offer, which must always run so the staff link exists.
   */
  saveNow(): void {
    if (!this.canSave()) return;
    if (!this.dirty && this.live !== null && this.live.state !== "new") return;
    if (this.inFlight) {
      this.trailing = true;
      return;
    }
    this.clearTimer();
    this.dirty = true;
    void this.doSave();
  }

  dispose(): void {
    this.disposed = true;
    this.clearTimer();
    this.listeners.clear();
  }

  private stopFrozen() {
    this.frozen = true;
    this.phase = "idle";
    this.dirty = false;
    this.trailing = false;
    this.clearTimer();
  }

  private async doSave(): Promise<void> {
    if (!this.canSave() || this.inFlight) return;
    this.inFlight = true;
    this.dirty = false;
    this.phase = "saving";
    this.emit();
    try {
      const live = await this.hooks.save();
      this.inFlight = false;
      if (this.disposed) return;
      this.live = live;
      this.failures = 0;
      if (live.state === "frozen") {
        this.stopFrozen();
        this.emit();
        return;
      }
      this.phase = "idle";
      this.emit();
      if (this.trailing && !this.frozen) {
        this.trailing = false;
        this.dirty = true;
        this.clearTimer();
        void this.doSave();
      }
    } catch (error) {
      this.inFlight = false;
      if (this.disposed) return;
      if (isFrozenSaveError(error)) {
        this.stopFrozen();
        this.emit();
        return;
      }
      this.failures += 1;
      this.phase = "retrying";
      this.emit();
      // One quiet retry with backoff. The trailing flag stays set so a save
      // that failed while newer changes arrived still catches them up.
      this.clearTimer();
      const retryMs = autosaveRetryDelayMs(
        this.failures,
        this.hooks.retryBaseMs ?? OFFER_AUTOSAVE_RETRY_MS,
      );
      this.timer = setTimeout(() => {
        this.timer = null;
        if (this.disposed || this.frozen || this.inFlight) return;
        this.dirty = true;
        void this.doSave();
      }, retryMs);
    }
  }
}
