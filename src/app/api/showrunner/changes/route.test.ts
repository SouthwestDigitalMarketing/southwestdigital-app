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
  POST(new Request("https://example.test/api/showrunner/changes", { method: "POST", headers: { authorization: "Bearer t" }, body: JSON.stringify(body) }));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.token.mockReturnValue({ ok: true, actorUserId: null });
  mocks.updateMany.mockResolvedValue({ count: 1 });
});

describe("/api/showrunner/changes", () => {
  it("refuses without the status token", async () => {
    mocks.token.mockReturnValue({ ok: false, status: 401 });
    expect((await GET(new Request("https://example.test/api/showrunner/changes?brand=treb"))).status).toBe(401);
    expect(mocks.findMany).not.toHaveBeenCalled();
  });

  it("lists change requests waiting for ripley", async () => {
    const at = new Date("2026-12-03T01:00:00Z");
    mocks.findMany.mockResolvedValue([
      { batch: "mx2c2zqq-ef14da", project: "TREB 261202 New Video", changeRequest: "Swap the coffee shot", changeRequestedAt: at },
    ]);
    const reply = await GET(new Request("https://example.test/api/showrunner/changes?brand=treb"));
    expect(await reply.json()).toEqual({
      requests: [{ batch: "mx2c2zqq-ef14da", project: "TREB 261202 New Video", text: "Swap the coffee shot", requestedAt: at.toISOString() }],
    });
    expect(mocks.findMany.mock.calls[0]![0].where).toEqual({ brandId: "brand", changeRequestedAt: { not: null } });
  });

  it("clears only the request ripley recorded, not a newer one", async () => {
    const at = "2026-12-03T01:00:00.000Z";
    expect(await (await post({ brand: "treb", batch: "mx2c2zqq-ef14da", requestedAt: at })).json()).toEqual({ cleared: 1 });
    expect(mocks.updateMany).toHaveBeenCalledWith({
      where: { brandId: "brand", batch: "mx2c2zqq-ef14da", changeRequestedAt: new Date(at) },
      data: { changeRequestedAt: null },
    });
  });

  it("refuses a bad batch or time", async () => {
    expect((await post({ brand: "treb", batch: "../x", requestedAt: "2026-12-03T01:00:00Z" })).status).toBe(400);
    expect((await post({ brand: "treb", batch: "mx2c2zqq-ef14da", requestedAt: "soon" })).status).toBe(400);
  });
});
