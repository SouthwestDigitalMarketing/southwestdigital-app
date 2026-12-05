import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  staff: vi.fn(),
  loadPlan: vi.fn(),
  loadPlanStatus: vi.fn(),
  askJson: vi.fn(),
  directPlan: vi.fn(),
  writeScript: vi.fn(),
  planFind: vi.fn(),
  planUpdate: vi.fn(),
  statusFind: vi.fn(),
  statusUpdateMany: vi.fn(),
  revalidate: vi.fn(),
}));

vi.mock("@/lib/brands/staff", () => ({ requireStaffBrandOrThrow: mocks.staff }));
vi.mock("@/lib/showrunner/channel-brand", () => ({ showChannelBrand: async (brand: unknown) => brand }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidate }));
vi.mock("@/lib/tenancy/context", () => ({
  createBrandDataContext: (input: { brandId: string; actorUserId: string }) => input,
  withBrandDataTransaction: (_context: unknown, fn: (tx: unknown) => unknown) =>
    fn({
      $queryRaw: async () => [],
      showrunnerPlan: { findFirst: mocks.planFind, update: mocks.planUpdate },
      showrunnerVideoStatus: { findFirst: mocks.statusFind, updateMany: mocks.statusUpdateMany },
    }),
}));
vi.mock("@/lib/showrunner/plan-load", () => ({ loadPlan: mocks.loadPlan }));
vi.mock("@/lib/showrunner/phase-load", () => ({ loadPlanStatus: mocks.loadPlanStatus }));
vi.mock("@/lib/showrunner/llm", () => ({ askJson: mocks.askJson }));
vi.mock("@/lib/showrunner/plan", async (original) => ({ ...(await original<typeof import("@/lib/showrunner/plan")>()), directPlan: mocks.directPlan }));
vi.mock("@/lib/showrunner/script", async (original) => ({ ...(await original<typeof import("@/lib/showrunner/script")>()), writeScript: mocks.writeScript }));

import { POST } from "./route";
import { emptyPhaseState } from "@/lib/showrunner/phases";
import { planSchema } from "@/lib/showrunner/plan";
import { scriptSchema } from "@/lib/showrunner/script";

const PLAN_ID = "cplan00000000000000000001";
const UPDATED = new Date(1_000);
// Real planSchema / scriptSchema values, so the tests run the path where saved versions are kept.
const plan = planSchema.parse({
  options: [{ title: "Late rent", thumbnail: "LATE", firstLine: "Rent is late again." }],
  beats: [
    { name: "The reminder", say: "We warn them first.", show: "talk", visual: { kind: "talk", what: "", record: "" } },
    { name: "Matched", say: "QuickBooks finds it.", show: "bank feed", visual: { kind: "quickbooks", what: "Matched", record: "Bank page" } },
  ],
  broll: ["Calendar close up"],
  lastLine: "That is invoice day.",
  cta: "Book a call.",
  viewer: "landlord",
  playlist: "Lessons",
  length: "5 minutes",
  why: ["Clear"],
  before: [],
  changed: "",
});
const script = scriptSchema.parse({
  at: "2026-12-05T00:00:00.000Z",
  model: "m",
  ask: null,
  parts: [
    { kind: "open", name: "Cold open", say: "Rent is late again.", tip: "" },
    { kind: "intro", name: "Your intro", say: "I'm Thomas.", tip: "" },
    { kind: "beat", name: "The reminder", say: "We warn them first.", tip: "" },
    { kind: "end", name: "Watch next", say: "Next video.", tip: "" },
  ],
});
const newScript = { ...script, at: "2026-12-05T01:00:00.000Z", ask: "shorter", parts: script.parts.map((part) => ({ ...part, say: `${part.say} Short.` })) };
const emptyPublish: { description: string; tags: string[]; category: string; language: string } = { description: "", tags: [], category: "", language: "" };

function saved(extra: Record<string, unknown> = {}) {
  return {
    id: PLAN_ID,
    concept: "late rent video",
    versions: [{ at: "2026-12-05T00:00:00.000Z", ask: null, plan, model: "m", ms: 1 }],
    picked: 0,
    startedAt: null,
    script: null,
    phases: emptyPhaseState(),
    createdAt: UPDATED,
    updatedAt: UPDATED,
    ...extra,
  };
}

function post(body: unknown, headers: Record<string, string> = {}) {
  return POST(
    new Request("https://app.test/api/showrunner/johnny", {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
    }),
  );
}

function modelSays(action: { kind: string; ask: string; publish?: typeof emptyPublish }, items = ["Do the thing"]) {
  mocks.askJson.mockResolvedValueOnce({ raw: JSON.stringify({ items, reply: "Here's what I heard:", action: { publish: emptyPublish, ...action } }), model: "m" });
}

async function understandThen(action: Parameters<typeof modelSays>[0], phase = "hook") {
  modelSays(action);
  const first = await post({ step: "understand", planId: PLAN_ID, phase, message: "please change it" });
  expect(first.status).toBe(200);
  const data = (await first.json()) as { token: string };
  return post({ step: "apply", planId: PLAN_ID, phase, token: data.token });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("AUTH_SECRET", "secret");
  mocks.staff.mockResolvedValue({ brand: { id: "brand-1", slug: "x" }, dataContext: { actorUserId: "user-1" } });
  mocks.loadPlan.mockResolvedValue(saved());
  mocks.loadPlanStatus.mockResolvedValue(null);
  mocks.planFind.mockResolvedValue({ versions: saved().versions, phases: emptyPhaseState(), updatedAt: UPDATED });
  mocks.statusUpdateMany.mockResolvedValue({ count: 1 });
});

describe("POST /api/showrunner/johnny", () => {
  it("refuses signed-out users and bad bodies", async () => {
    mocks.staff.mockRejectedValueOnce(new Error("Unauthorized"));
    expect((await post({ step: "understand", planId: PLAN_ID, phase: "hook", message: "hi" })).status).toBe(401);
    expect((await post({ step: "understand", planId: "x", phase: "hook", message: "hi" })).status).toBe(400);
    expect((await post({ step: "understand", planId: PLAN_ID, phase: "nope", message: "hi" })).status).toBe(400);
    expect((await post({ step: "understand", planId: PLAN_ID, phase: "hook", message: "hi" }, { "sec-fetch-site": "cross-site" })).status).toBe(403);
    expect(mocks.askJson).not.toHaveBeenCalled();
  });

  it("answers a question with no token", async () => {
    modelSays({ kind: "none", ask: "" }, []);
    const response = await post({ step: "understand", planId: PLAN_ID, phase: "hook", message: "what is a hook?" });
    const data = await response.json();
    expect(data).toEqual({ items: [], reply: "Here's what I heard:" });
  });

  it("caps the message at 4,000 characters", async () => {
    modelSays({ kind: "none", ask: "" }, []);
    await post({ step: "understand", planId: PLAN_ID, phase: "hook", message: "a".repeat(9000) });
    const input = mocks.askJson.mock.calls[0][0].input as string;
    expect(input.endsWith("a".repeat(4000))).toBe(true);
    expect(input).not.toContain("a".repeat(4001));
  });

  it("replan adds a plan version with Tom's ask", async () => {
    mocks.directPlan.mockResolvedValue({ plan, model: "m", ms: 1 });
    const response = await understandThen({ kind: "replan", ask: "Title about late rent" });
    expect(await response.json()).toMatchObject({ done: true, href: `/showrunner/video/${PLAN_ID}?phase=hook` });
    expect(mocks.directPlan).toHaveBeenCalledWith(expect.objectContaining({ ask: "Title about late rent", concept: "late rent video" }));
    const data = mocks.planUpdate.mock.calls[0][0].data;
    // The earlier version is kept; the new one is appended last.
    expect(data.versions).toHaveLength(2);
    expect(data.versions[0].ask).toBeNull();
    expect(data.versions.at(-1).ask).toBe("Title about late rent");
    expect(data.picked).toBe(0);
  });

  it("rescript rewrites the script and keeps the old one in history", async () => {
    mocks.loadPlan.mockResolvedValue(saved({ script }));
    mocks.planFind.mockResolvedValue({ versions: saved().versions, phases: emptyPhaseState(), script, updatedAt: UPDATED });
    mocks.writeScript.mockResolvedValue(newScript);
    const response = await understandThen({ kind: "rescript", ask: "shorter" }, "script");
    expect((await response.json()).done).toBe(true);
    expect(mocks.writeScript).toHaveBeenCalledWith(expect.objectContaining({ ask: "shorter" }));
    const saved_ = mocks.planUpdate.mock.calls[0][0].data.script;
    expect(saved_.at).toBe(newScript.at);
    expect(saved_.parts).toEqual(newScript.parts);
    expect(saved_.history).toHaveLength(1);
    expect(saved_.history[0].at).toBe(script.at);
  });

  it("a change-request token acts once, even after ripley clears the request", async () => {
    mocks.loadPlan.mockResolvedValue(saved({ startedAt: new Date() }));
    mocks.loadPlanStatus.mockResolvedValue({ batch: "20261205-a", stage: "uploaded", url: "u", visibility: "private", title: "T", changeRequestedAt: null, editorsRequestedAt: null });
    mocks.statusFind.mockResolvedValue({ changeRequestedAt: null, editorsRequestedAt: null });
    modelSays({ kind: "change-request", ask: "Cut the long pause" });
    const { token } = await (await post({ step: "understand", planId: PLAN_ID, phase: "review", message: "cut it" })).json();
    const first = await post({ step: "apply", planId: PLAN_ID, phase: "review", token });
    expect((await first.json()).done).toBe(true);
    const phases = mocks.planUpdate.mock.calls[0][0].data.phases;
    expect(phases.johnnyUsed).toHaveLength(1);
    // ripley picked it up and cleared changeRequestedAt back to null: the guard matches again, the used list does not.
    mocks.planFind.mockResolvedValue({ versions: saved().versions, phases, updatedAt: new Date(3_000) });
    const again = await post({ step: "apply", planId: PLAN_ID, phase: "review", token });
    expect(again.status).toBe(409);
    expect(mocks.statusUpdateMany).toHaveBeenCalledTimes(1);
  });

  it("change-request sets the same fields as Request changes", async () => {
    mocks.loadPlan.mockResolvedValue(saved({ startedAt: new Date() }));
    mocks.loadPlanStatus.mockResolvedValue({ batch: "20261205-a", stage: "uploaded", url: "u", visibility: "private", title: "T", changeRequestedAt: null, editorsRequestedAt: null });
    mocks.statusFind.mockResolvedValue({ changeRequestedAt: null, editorsRequestedAt: null });
    const response = await understandThen({ kind: "change-request", ask: "Cut the long pause" }, "review");
    expect((await response.json()).done).toBe(true);
    const call = mocks.statusUpdateMany.mock.calls[0][0];
    expect(call.where).toEqual({ brandId: "brand-1", batch: "20261205-a", changeRequestedAt: null });
    expect(call.data.changeRequest).toBe("Cut the long pause");
    expect(call.data.changeRequestedAt).toBeInstanceOf(Date);
  });

  it("editors sets editorsAsk", async () => {
    mocks.loadPlan.mockResolvedValue(saved({ startedAt: new Date() }));
    mocks.loadPlanStatus.mockResolvedValue({ batch: "20261205-a", stage: "uploaded", url: "u", visibility: "private", title: "T", changeRequestedAt: null, editorsRequestedAt: null });
    mocks.statusFind.mockResolvedValue({ changeRequestedAt: null, editorsRequestedAt: null });
    await understandThen({ kind: "editors", ask: "Is the open too slow?" }, "review");
    const call = mocks.statusUpdateMany.mock.calls[0][0];
    expect(call.data.editorsAsk).toBe("Is the open too slow?");
    expect(call.data.editorsRequestedAt).toBeInstanceOf(Date);
  });

  it("does not offer a cut change before the video exists", async () => {
    modelSays({ kind: "change-request", ask: "Cut it" });
    const data = await (await post({ step: "understand", planId: PLAN_ID, phase: "hook", message: "cut it" })).json();
    expect(data.token).toBeUndefined();
    expect(data.items).toEqual([]);
  });

  it("publish-details merges into phases.publish", async () => {
    const response = await understandThen({ kind: "publish-details", ask: "", publish: { description: "New words", tags: ["rent"], category: "", language: "" } }, "publish");
    expect((await response.json()).done).toBe(true);
    expect(mocks.planUpdate.mock.calls[0][0].data.phases.publish).toEqual({ description: "New words", tags: ["rent"] });
  });

  it("refuses a token once the video changed", async () => {
    modelSays({ kind: "rescript", ask: "shorter" });
    const { token } = await (await post({ step: "understand", planId: PLAN_ID, phase: "script", message: "shorter" })).json();
    mocks.loadPlan.mockResolvedValue(saved({ updatedAt: new Date(2_000) }));
    const response = await post({ step: "apply", planId: PLAN_ID, phase: "script", token });
    expect(response.status).toBe(409);
    expect(mocks.writeScript).not.toHaveBeenCalled();
  });

  it("refuses a token from another user or a tampered one", async () => {
    modelSays({ kind: "rescript", ask: "shorter" });
    const { token } = await (await post({ step: "understand", planId: PLAN_ID, phase: "script", message: "shorter" })).json();
    mocks.staff.mockResolvedValue({ brand: { id: "brand-1", slug: "x" }, dataContext: { actorUserId: "user-2" } });
    expect((await post({ step: "apply", planId: PLAN_ID, phase: "script", token })).status).toBe(400);
    mocks.staff.mockResolvedValue({ brand: { id: "brand-1", slug: "x" }, dataContext: { actorUserId: "user-1" } });
    expect((await post({ step: "apply", planId: PLAN_ID, phase: "script", token: `${token}x` })).status).toBe(400);
    expect(mocks.writeScript).not.toHaveBeenCalled();
  });
});
