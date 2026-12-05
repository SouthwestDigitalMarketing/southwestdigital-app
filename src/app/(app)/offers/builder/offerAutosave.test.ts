import { beforeEach, describe, expect, it, vi, afterEach } from "vitest";
import { OfferAutosave, autosaveRetryDelayMs, isFrozenSaveError } from "./offerAutosave";
import type { OfferLiveStatus } from "@/lib/quotes/offerLiveStatus";

const LIVE: OfferLiveStatus = {
  state: "live",
  publishedAt: "2026-11-30T18:00:00.000Z",
  version: 1,
  clientUrl: "https://proposals.example/proposal/abc",
  staffUrl: "https://proposals.example/proposal/abc?internal=1",
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("isFrozenSaveError", () => {
  it("matches frozen refusals and nothing else", () => {
    expect(isFrozenSaveError(new Error("Quote is frozen"))).toBe(true);
    expect(isFrozenSaveError(new Error("FROZEN quote"))).toBe(true);
    expect(isFrozenSaveError(new Error("Network error"))).toBe(false);
    expect(isFrozenSaveError("frozen")).toBe(false);
    expect(isFrozenSaveError(null)).toBe(false);
  });
});

describe("autosaveRetryDelayMs", () => {
  it("backs off exponentially and caps at a minute", () => {
    expect(autosaveRetryDelayMs(1, 1000)).toBe(1000);
    expect(autosaveRetryDelayMs(2, 1000)).toBe(2000);
    expect(autosaveRetryDelayMs(3, 1000)).toBe(4000);
    expect(autosaveRetryDelayMs(100, 1000)).toBe(60000);
  });
});

describe("OfferAutosave", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function setup(overrides: { load?: () => Promise<OfferLiveStatus>; save?: () => Promise<OfferLiveStatus> } = {}) {
    const load = vi.fn(overrides.load ?? (async () => LIVE));
    const save = vi.fn(overrides.save ?? (async () => LIVE));
    const auto = new OfferAutosave({ load, save, debounceMs: 2000, retryBaseMs: 1000 });
    return { auto, load, save };
  }

  it("debounces rapid changes into one save ~2s after the last change", async () => {
    const { auto, save } = setup();
    auto.markDirty();
    await vi.advanceTimersByTimeAsync(1000);
    auto.markDirty();
    await vi.advanceTimersByTimeAsync(1000);
    expect(save).not.toHaveBeenCalled();
    auto.markDirty();
    await vi.advanceTimersByTimeAsync(2000);
    expect(save).toHaveBeenCalledTimes(1);
    auto.dispose();
  });

  it("flushes a pending save immediately on step change or pagehide", async () => {
    const { auto, save } = setup();
    auto.markDirty();
    await vi.advanceTimersByTimeAsync(500);
    auto.flush();
    await vi.advanceTimersByTimeAsync(0);
    expect(save).toHaveBeenCalledTimes(1);
    expect(auto.getSnapshot().phase).toBe("idle");
    auto.dispose();
  });

  it("does not save on flush when nothing changed", async () => {
    const { auto, save } = setup();
    auto.flush();
    await vi.advanceTimersByTimeAsync(5000);
    expect(save).not.toHaveBeenCalled();
    auto.dispose();
  });

  it("keeps one request in flight and queues exactly one trailing save", async () => {
    const gate = deferred<OfferLiveStatus>();
    const { auto, save } = setup({ save: () => gate.promise });
    auto.markDirty();
    await vi.advanceTimersByTimeAsync(2000);
    expect(save).toHaveBeenCalledTimes(1);
    // Three changes during the flight collapse into one trailing save.
    auto.markDirty();
    auto.markDirty();
    auto.markDirty();
    gate.resolve(LIVE);
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(0);
    expect(save).toHaveBeenCalledTimes(2);
    expect(auto.getSnapshot().phase).not.toBe("saving");
    auto.dispose();
  });

  it("saveNow runs when the status never loaded, even when clean", async () => {
    const { auto, save } = setup();
    auto.saveNow();
    await vi.advanceTimersByTimeAsync(0);
    expect(save).toHaveBeenCalledTimes(1);
    auto.dispose();
  });

  it("saveNow skips the server call when nothing changed since the last save", async () => {
    const { auto, save } = setup();
    await auto.refresh();
    expect(auto.getSnapshot().live).toEqual(LIVE);
    auto.saveNow();
    await vi.advanceTimersByTimeAsync(0);
    expect(save).not.toHaveBeenCalled();
    expect(auto.getSnapshot().dirty).toBe(false);
    // A change after the skip saves again.
    auto.markDirty();
    expect(auto.getSnapshot().dirty).toBe(true);
    auto.saveNow();
    await vi.advanceTimersByTimeAsync(0);
    expect(save).toHaveBeenCalledTimes(1);
    auto.dispose();
  });

  it("saveNow still runs the very first save of a new offer", async () => {
    const { auto, save } = setup({ load: async () => ({ state: "new" }) });
    await auto.refresh();
    auto.saveNow();
    await vi.advanceTimersByTimeAsync(0);
    expect(save).toHaveBeenCalledTimes(1);
    auto.dispose();
  });

  it("stops for good on a frozen refusal with no error spam", async () => {
    const { auto, save } = setup({
      save: async () => {
        throw new Error("Quote is frozen and cannot be edited");
      },
    });
    const emissions: string[] = [];
    auto.subscribe(() => emissions.push(auto.getSnapshot().phase));
    auto.markDirty();
    await vi.advanceTimersByTimeAsync(2000);
    await vi.advanceTimersByTimeAsync(0);
    expect(save).toHaveBeenCalledTimes(1);
    expect(auto.getSnapshot().frozen).toBe(true);
    // No retry is scheduled and later changes are ignored.
    auto.markDirty();
    auto.flush();
    auto.saveNow();
    await vi.advanceTimersByTimeAsync(120000);
    expect(save).toHaveBeenCalledTimes(1);
    expect(auto.getSnapshot().phase).toBe("idle");
    auto.dispose();
  });

  it("stops when the loaded status is frozen", async () => {
    const { auto, save } = setup({
      load: async () => ({ state: "frozen", clientUrl: null, staffUrl: null }),
    });
    await auto.refresh();
    expect(auto.getSnapshot().frozen).toBe(true);
    auto.markDirty();
    await vi.advanceTimersByTimeAsync(10000);
    expect(save).not.toHaveBeenCalled();
    auto.dispose();
  });

  it("retries a failed save once quietly with backoff, then recovers", async () => {
    let calls = 0;
    const { auto, save } = setup({
      save: async () => {
        calls += 1;
        if (calls === 1) throw new Error("Network error");
        return LIVE;
      },
    });
    auto.markDirty();
    await vi.advanceTimersByTimeAsync(2000);
    await vi.advanceTimersByTimeAsync(0);
    expect(save).toHaveBeenCalledTimes(1);
    expect(auto.getSnapshot().phase).toBe("retrying");
    // Backoff: base 1s for the first failure.
    await vi.advanceTimersByTimeAsync(1000);
    await vi.advanceTimersByTimeAsync(0);
    expect(save).toHaveBeenCalledTimes(2);
    expect(auto.getSnapshot().phase).toBe("idle");
    expect(auto.getSnapshot().frozen).toBe(false);
    auto.dispose();
  });

  it("refresh loads the initial status", async () => {
    const { auto } = setup();
    expect(auto.getSnapshot().live).toBeNull();
    await auto.refresh();
    expect(auto.getSnapshot().live).toEqual(LIVE);
    auto.dispose();
  });

  // INCIDENT 2026-12-05: defaults were autosaved before the saved offer was
  // loaded into the browser. Nothing saves until hydration is "ready".
  it("saves nothing while the saved offer is still loading, or if loading failed", async () => {
    const save = vi.fn(async () => LIVE);
    const auto = new OfferAutosave({ load: async () => LIVE, save, debounceMs: 2000, hydration: "loading" });
    expect(auto.getSnapshot().hydration).toBe("loading");
    auto.markDirty();
    auto.flush();
    auto.saveNow();
    await vi.advanceTimersByTimeAsync(10000);
    expect(save).not.toHaveBeenCalled();
    expect(auto.getSnapshot().dirty).toBe(false);

    auto.setHydration("failed");
    auto.markDirty();
    auto.saveNow();
    await vi.advanceTimersByTimeAsync(10000);
    expect(save).not.toHaveBeenCalled();

    // Becoming ready saves nothing by itself; the next real edit does.
    auto.setHydration("ready");
    await vi.advanceTimersByTimeAsync(10000);
    expect(save).not.toHaveBeenCalled();
    auto.markDirty();
    await vi.advanceTimersByTimeAsync(2000);
    expect(save).toHaveBeenCalledTimes(1);
    auto.dispose();
  });
});
