import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../who/actions", () => ({ getOfferBuilderSnapshotAction: vi.fn() }));

import {
  ensureOfferBuilderHydrated,
  offerNeedsServerHydration,
  planOfferBuilderHydration,
  resetOfferBuilderHydrationsForTest,
  type OfferBuilderLocalState,
  type OfferBuilderServerState,
  type OfferHydrationDeps,
} from "./offerBuilderHydration";

// INCIDENT 2026-12-05: an existing offer opened in a browser with no local
// draft rendered defaults, and autosave saved them over the real offer.

const serverAssessment = { accounts: [{ id: "a1" }], companyName: "Acme Holdings LLC" };
const serverContact = { companyName: "Acme Holdings LLC", owners: [{ id: "owner-1", firstName: "Jane" }] };
const SERVER: OfferBuilderServerState = { assessment: serverAssessment, contactInfo: serverContact };

describe("offerNeedsServerHydration", () => {
  it("needs the server when this browser has no local state for the offer", () => {
    expect(offerNeedsServerHydration("offer-1", {})).toBe(true);
    expect(offerNeedsServerHydration("offer-1", { assessment: {} })).toBe(true);
    expect(offerNeedsServerHydration("offer-1", { contactInfo: {} })).toBe(true);
  });

  it("keeps local when both blobs are present, and skips without an offer id", () => {
    expect(offerNeedsServerHydration("offer-1", { assessment: {}, contactInfo: {} })).toBe(false);
    expect(offerNeedsServerHydration(null, {})).toBe(false);
  });
});

describe("planOfferBuilderHydration", () => {
  it("no local state: loads both blobs from the server", () => {
    expect(planOfferBuilderHydration({}, SERVER)).toEqual({
      assessment: serverAssessment,
      contactInfo: serverContact,
    });
  });

  it("local state present: keeps local, never overwrites", () => {
    const local = { assessment: { accounts: [] }, contactInfo: { companyName: "Local edit" } };
    expect(planOfferBuilderHydration(local, SERVER)).toEqual({});
  });

  it("fills only the missing blob", () => {
    expect(planOfferBuilderHydration({ assessment: { local: true } }, SERVER)).toEqual({
      contactInfo: serverContact,
    });
  });

  it("server empty (brand-new offer): nothing to write, defaults stay", () => {
    expect(planOfferBuilderHydration({}, { assessment: null, contactInfo: null })).toEqual({});
    expect(planOfferBuilderHydration({}, null)).toEqual({});
  });
});

describe("ensureOfferBuilderHydrated", () => {
  let stored: OfferBuilderLocalState;
  let deps: OfferHydrationDeps & {
    load: ReturnType<typeof vi.fn>;
    write: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    resetOfferBuilderHydrationsForTest();
    vi.stubGlobal("window", {});
    stored = {};
    deps = {
      load: vi.fn(async () => SERVER),
      read: () => stored,
      write: vi.fn((state: OfferBuilderLocalState) => {
        stored = { ...stored, ...state };
      }),
    };
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("no local state: writes the server snapshot before resolving ready", async () => {
    await expect(ensureOfferBuilderHydrated("offer-1", deps)).resolves.toBe("ready");
    expect(deps.load).toHaveBeenCalledWith("offer-1");
    expect(deps.write).toHaveBeenCalledOnce();
    expect(stored).toEqual({ assessment: serverAssessment, contactInfo: serverContact });
  });

  it("local state present: never calls the server", async () => {
    stored = { assessment: { mine: true }, contactInfo: { mine: true } };
    await expect(ensureOfferBuilderHydrated("offer-1", deps)).resolves.toBe("ready");
    expect(deps.load).not.toHaveBeenCalled();
    expect(deps.write).not.toHaveBeenCalled();
  });

  it("server empty: ready with nothing written (defaults, first save)", async () => {
    deps.load.mockResolvedValue({ assessment: null, contactInfo: null });
    await expect(ensureOfferBuilderHydrated("offer-1", deps)).resolves.toBe("ready");
    expect(deps.write).not.toHaveBeenCalled();
  });

  it("no offer id: ready immediately, no server call", async () => {
    await expect(ensureOfferBuilderHydrated(null, deps)).resolves.toBe("ready");
    expect(deps.load).not.toHaveBeenCalled();
  });

  it("load failure: failed (nothing written), and a later call retries", async () => {
    deps.load.mockRejectedValueOnce(new Error("network"));
    await expect(ensureOfferBuilderHydrated("offer-1", deps)).resolves.toBe("failed");
    expect(deps.write).not.toHaveBeenCalled();
    await expect(ensureOfferBuilderHydrated("offer-1", deps)).resolves.toBe("ready");
    expect(deps.load).toHaveBeenCalledTimes(2);
  });

  it("shares one request per offer", async () => {
    const [a, b] = await Promise.all([
      ensureOfferBuilderHydrated("offer-1", deps),
      ensureOfferBuilderHydrated("offer-1", deps),
    ]);
    expect([a, b]).toEqual(["ready", "ready"]);
    expect(deps.load).toHaveBeenCalledOnce();
  });

  it("does not overwrite a blob that appeared while the request ran", async () => {
    deps.load.mockImplementation(async () => {
      stored = { contactInfo: { appeared: true } };
      return SERVER;
    });
    await ensureOfferBuilderHydrated("offer-1", deps);
    expect(stored).toEqual({ contactInfo: { appeared: true }, assessment: serverAssessment });
  });
});
