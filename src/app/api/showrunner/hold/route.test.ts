import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ findMany: vi.fn(), updateMany: vi.fn(), token: vi.fn() }));
vi.mock("@/lib/simpleRateLimit", () => ({ checkRateLimit: () => ({ allowed: true }) }));
vi.mock("@/lib/pipe/contacts", () => ({ PipeBrandError: class extends Error {}, resolveBrand: async () => ({ id: "brand" }) }));
vi.mock("@/lib/showrunner/video-status", () => ({ checkStatusToken: mocks.token }));
vi.mock("@/lib/tenancy/context", () => ({
  createBrandDataContext: (c: unknown) => c,
  withBrandDataTransaction: (_c: unknown, fn: (tx: unknown) => unknown) =>
    fn({ showrunnerVideoStatus: { findMany: mocks.findMany, updateMany: mocks.updateMany } }),
}));
import { GET, POST } from "./route";

const post = (body: unknown) =>
  POST(new Request("https://example.test/api/showrunner/hold", { method: "POST", headers: { authorization: "Bearer t" }, body: JSON.stringify(body) }));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.token.mockReturnValue({ ok: true, actorUserId: null });
  mocks.updateMany.mockResolvedValue({ count: 1 });
});

describe("/api/showrunner/hold", () => {
  it("refuses without the status token", async () => {
    mocks.token.mockReturnValue({ ok: false, status: 401 });
    expect((await GET(new Request("https://example.test/api/showrunner/hold?brand=treb"))).status).toBe(401);
    expect(mocks.findMany).not.toHaveBeenCalled();
  });

  it("lists held and released requests", async () => {
    const at = new Date("2026-11-30T23:00:00Z");
    mocks.findMany.mockResolvedValue([{ batch: "mx2c2zqq-ef14da", project: "TREB 261130 New Video", held: true, holdRequestedAt: at }]);
    const reply = await GET(new Request("https://example.test/api/showrunner/hold?brand=treb"));
    expect(await reply.json()).toEqual({
      requests: [{ batch: "mx2c2zqq-ef14da", project: "TREB 261130 New Video", held: true, holdRequestedAt: at.toISOString() }],
    });
    expect(mocks.findMany.mock.calls[0]![0].where).toEqual({ brandId: "brand", holdRequestedAt: { not: null } });
  });

  it("clears the request and keeps held", async () => {
    expect((await post({ brand: "treb", batch: "b1" })).status).toBe(200);
    expect(mocks.updateMany.mock.calls[0]![0].data).toEqual({ holdRequestedAt: null });
  });

  it("releases the hold when ripley says held false", async () => {
    expect((await post({ brand: "treb", batch: "b1", held: false })).status).toBe(200);
    expect(mocks.updateMany.mock.calls[0]![0].data).toEqual({ holdRequestedAt: null, held: false });
  });

  it("refuses a bad batch, a bad held, and an unknown video", async () => {
    expect((await post({ brand: "treb", batch: "../x" })).status).toBe(400);
    expect((await post({ brand: "treb", batch: "b1", held: "no" })).status).toBe(400);
    mocks.updateMany.mockResolvedValue({ count: 0 });
    expect((await post({ brand: "treb", batch: "b1" })).status).toBe(404);
  });
});
