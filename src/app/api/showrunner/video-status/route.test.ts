import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ findMany: vi.fn(), upsert: vi.fn(), deleteMany: vi.fn() }));
vi.mock("@/lib/simpleRateLimit", () => ({ checkRateLimit: () => ({ allowed: true }) }));
vi.mock("@/lib/pipe/contacts", () => ({ PipeBrandError: class extends Error {}, resolveBrand: async () => ({ id: "brand" }) }));
vi.mock("@/lib/showrunner/video-status", async (actual) => ({
  ...(await actual<typeof import("@/lib/showrunner/video-status")>()),
  checkStatusToken: () => ({ ok: true, actorUserId: null }),
}));
vi.mock("@/lib/tenancy/context", () => ({
  createBrandDataContext: (c: unknown) => c,
  withBrandDataTransaction: (_c: unknown, fn: (tx: unknown) => unknown) =>
    fn({ showrunnerVideoStatus: { findMany: mocks.findMany, upsert: mocks.upsert, deleteMany: mocks.deleteMany } }),
}));
import { POST } from "./route";

const push = (videos: unknown[]) =>
  POST(new Request("https://example.test/api/showrunner/video-status", {
    method: "POST",
    headers: { authorization: "Bearer t" },
    body: JSON.stringify({ brand: "treb", videos }),
  }));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.findMany.mockResolvedValue([]);
});

describe("/api/showrunner/video-status settings", () => {
  it("stores ripley's instructions and Full auto", async () => {
    await push([{ batch: "mx6kdmvx-132084", state: "sending", instructions: " Open on coffee ", fullAuto: false, originalAudio: true }]);
    expect(mocks.upsert.mock.calls[0]![0].update).toMatchObject({ instructions: "Open on coffee", fullAuto: false, originalAudio: true });
  });

  it("leaves them alone when ripley does not say", async () => {
    await push([{ batch: "mx6kdmvx-132084", state: "sending" }]);
    const update = mocks.upsert.mock.calls[0]![0].update;
    expect("instructions" in update).toBe(false);
    expect("fullAuto" in update).toBe(false);
    expect("originalAudio" in update).toBe(false);
  });

  it("keeps what Tom saved until ripley applies it", async () => {
    mocks.findMany.mockResolvedValue([{ batch: "mx6kdmvx-132084" }]);
    await push([{ batch: "mx6kdmvx-132084", state: "sending", instructions: "old words", fullAuto: true, originalAudio: false }]);
    const update = mocks.upsert.mock.calls[0]![0].update;
    expect("instructions" in update).toBe(false);
    expect("fullAuto" in update).toBe(false);
    expect("originalAudio" in update).toBe(false);
  });

  it("stores ripley's change status and the episode's footage", async () => {
    await push([{ batch: "mx2c2zqq-ef14da", state: "episode", changes: { text: "Cut it", state: "uploading" },
      footage: [{ name: "Pixel_9/a.mp4", bytes: 5 }] }]);
    const update = mocks.upsert.mock.calls[0]![0].update;
    expect(update.changes).toMatchObject({ text: "Cut it", state: "uploading" });
    expect(update.footage).toEqual([{ name: "Pixel_9/a.mp4", bytes: 5 }]);
  });
});
