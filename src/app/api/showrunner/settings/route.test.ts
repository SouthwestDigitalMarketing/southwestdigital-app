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
  POST(new Request("https://example.test/api/showrunner/settings", { method: "POST", headers: { authorization: "Bearer t" }, body: JSON.stringify(body) }));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.token.mockReturnValue({ ok: true, actorUserId: null });
  mocks.updateMany.mockResolvedValue({ count: 1 });
});

describe("/api/showrunner/settings", () => {
  it("refuses without the status token", async () => {
    mocks.token.mockReturnValue({ ok: false, status: 401 });
    expect((await GET(new Request("https://example.test/api/showrunner/settings?brand=treb"))).status).toBe(401);
    expect(mocks.findMany).not.toHaveBeenCalled();
  });

  it("lists saved settings, Full auto on and no instructions by default", async () => {
    const at = new Date("2026-12-02T23:00:00Z");
    mocks.findMany.mockResolvedValue([
      { batch: "mx6kdmvx-132084", project: null, instructions: "Open on the coffee shot", fullAuto: false, originalAudio: true, settingsRequestedAt: at },
      { batch: "mx2c2zqq-ef14da", project: "TREB 261130 New Video", instructions: null, fullAuto: null, originalAudio: null, settingsRequestedAt: at },
    ]);
    const reply = await GET(new Request("https://example.test/api/showrunner/settings?brand=treb"));
    expect(await reply.json()).toEqual({
      requests: [
        // originalAudio only when SWapp has a value: null leaves ripley's own.
        { batch: "mx6kdmvx-132084", project: null, instructions: "Open on the coffee shot", fullAuto: false, originalAudio: true, settingsRequestedAt: at.toISOString() },
        { batch: "mx2c2zqq-ef14da", project: "TREB 261130 New Video", instructions: "", fullAuto: true, settingsRequestedAt: at.toISOString() },
      ],
    });
    expect(mocks.findMany.mock.calls[0]![0].where).toEqual({ brandId: "brand", settingsRequestedAt: { not: null } });
  });

  it("clears the request once ripley applied it", async () => {
    expect((await post({ brand: "treb", batch: "mx6kdmvx-132084" })).status).toBe(200);
    expect(mocks.updateMany).toHaveBeenCalledWith({ where: { brandId: "brand", batch: "mx6kdmvx-132084" }, data: { settingsRequestedAt: null } });
  });

  it("refuses a bad batch and an unknown video", async () => {
    expect((await post({ brand: "treb", batch: "../x" })).status).toBe(400);
    mocks.updateMany.mockResolvedValue({ count: 0 });
    expect((await post({ brand: "treb", batch: "mx6kdmvx-132084" })).status).toBe(404);
  });
});
