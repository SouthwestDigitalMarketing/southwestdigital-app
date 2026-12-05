import { afterEach, describe, expect, it, vi } from "vitest";
import {
  allowedKinds,
  guardFor,
  hrefFor,
  normalizeAction,
  readJohnnyToken,
  signJohnnyToken,
  TOKEN_MINUTES,
  understand,
  type JohnnyState,
} from "./johnny";
import type { Plan } from "./plan";

const SECRET = "test-secret";
const NOW = 1_800_000_000_000;
const PLAN_ID = "cplan00000000000000000001";
const base = { planId: PLAN_ID, phase: "script" as const, userId: "user-1", guard: "plan:5", action: { kind: "rescript" as const, ask: "Make beat 2 shorter." } };
const emptyPublish = { description: "", tags: [], category: "", language: "" };
const plan = { options: [{ title: "T", thumbnail: "W", firstLine: "F" }], beats: [], broll: [], lastLine: "L", cta: "C", viewer: "landlord", playlist: "Lessons", length: "5", why: [], before: [] } as unknown as Plan;
const video = { batch: "b1", stage: "uploaded", url: null, visibility: "private", title: null };

describe("Johnny token", () => {
  it("round-trips for the same user, video and phase", () => {
    const token = signJohnnyToken(base, NOW, SECRET);
    const read = readJohnnyToken(token, { planId: PLAN_ID, phase: "script", userId: "user-1" }, NOW + 1000, SECRET);
    expect(read.ok && read.token.action).toEqual(base.action);
    expect(read.ok && read.token.guard).toBe("plan:5");
  });

  it("refuses a changed action", () => {
    const token = signJohnnyToken(base, NOW, SECRET);
    const [payload, mac] = token.split(".");
    const data = JSON.parse(Buffer.from(payload, "base64url").toString());
    data.action = { kind: "change-request", ask: "Delete everything" };
    const forged = `${Buffer.from(JSON.stringify(data)).toString("base64url")}.${mac}`;
    expect(readJohnnyToken(forged, { planId: PLAN_ID, phase: "script", userId: "user-1" }, NOW, SECRET).ok).toBe(false);
  });

  it("refuses another secret, user, video or phase", () => {
    const token = signJohnnyToken(base, NOW, SECRET);
    const expectOk = { planId: PLAN_ID, phase: "script", userId: "user-1" };
    expect(readJohnnyToken(token, expectOk, NOW, "other").ok).toBe(false);
    expect(readJohnnyToken(token, { ...expectOk, userId: "user-2" }, NOW, SECRET).ok).toBe(false);
    expect(readJohnnyToken(token, { ...expectOk, planId: "cplan00000000000000000002" }, NOW, SECRET).ok).toBe(false);
    expect(readJohnnyToken(token, { ...expectOk, phase: "hook" }, NOW, SECRET).ok).toBe(false);
    expect(readJohnnyToken("garbage", expectOk, NOW, SECRET).ok).toBe(false);
    expect(readJohnnyToken(token, expectOk, NOW, "").ok).toBe(false);
  });

  it("expires", () => {
    const token = signJohnnyToken(base, NOW, SECRET);
    const read = readJohnnyToken(token, { planId: PLAN_ID, phase: "script", userId: "user-1" }, NOW + TOKEN_MINUTES * 60_000, SECRET);
    expect(read).toEqual({ ok: false, error: "That was a while ago. Tell Johnny again." });
  });
});

describe("action mapping", () => {
  it("offers cut changes only once a video exists", () => {
    expect(allowedKinds({ concept: "", plan: null, video: null })).toEqual(["publish-details", "none"]);
    expect(allowedKinds({ concept: "rent roll video", plan, video: null })).toEqual(["replan", "rescript", "publish-details", "none"]);
    expect(allowedKinds({ concept: "x", plan, video })).toContain("change-request");
  });

  it("turns a kind that is not allowed into none", () => {
    expect(normalizeAction({ kind: "change-request", ask: "cut the intro", publish: emptyPublish }, { concept: "x", plan, video: null })).toEqual({ kind: "none", ask: "" });
    expect(normalizeAction({ kind: "rescript", ask: "", publish: emptyPublish }, { concept: "x", plan, video: null })).toEqual({ kind: "none", ask: "" });
    expect(normalizeAction({ kind: "editors", ask: "look again", publish: emptyPublish }, { concept: "x", plan, video })).toEqual({ kind: "editors", ask: "look again" });
  });

  it("keeps only the publish fields Johnny filled", () => {
    const action = normalizeAction(
      { kind: "publish-details", ask: "", publish: { description: " New words ", tags: ["rent", "rent", " "], category: "", language: "en" } },
      { concept: "", plan: null, video: null },
    );
    expect(action).toEqual({ kind: "publish-details", ask: "", publish: { description: "New words", tags: ["rent"], language: "en" } });
    expect(normalizeAction({ kind: "publish-details", ask: "x", publish: emptyPublish }, { concept: "", plan: null, video: null }).kind).toBe("none");
  });

  it("guards each kind on what it changes", () => {
    const facts = { planUpdatedAt: new Date(5), changeRequestedAt: null, editorsRequestedAt: new Date(9) };
    expect(guardFor("replan", facts)).toBe("plan:5");
    expect(guardFor("publish-details", facts)).toBe("plan:5");
    expect(guardFor("change-request", facts)).toBe("change:-");
    expect(guardFor("editors", facts)).toBe("editors:9");
    expect(guardFor("none", facts)).toBe("");
  });

  it("links to the phase that shows the result", () => {
    expect(hrefFor("replan", PLAN_ID)).toBe(`/showrunner/video/${PLAN_ID}?phase=hook`);
    expect(hrefFor("change-request", PLAN_ID)).toBe(`/showrunner/video/${PLAN_ID}?phase=review`);
    expect(hrefFor("none", PLAN_ID)).toBeUndefined();
  });
});

describe("understand (model mocked)", () => {
  afterEach(() => vi.unstubAllEnvs());
  const state: JohnnyState = { phase: "hook", concept: "rent roll video", plan, picked: 0, script: null, video: null, publish: {} };

  function answer(json: unknown) {
    return vi.fn(async () => new Response(JSON.stringify({ status: "completed", output_text: JSON.stringify(json) }), { status: 200 })) as unknown as typeof fetch;
  }

  it("returns the list and the cleaned action", async () => {
    vi.stubEnv("OPENAI_API_KEY", "k");
    vi.stubEnv("GEMINI_API_KEY", "");
    const fetcher = answer({ items: ["Make the title about late rent"], reply: "Here's what I heard:", action: { kind: "replan", ask: "Title about late rent", publish: emptyPublish } });
    const result = await understand("make the title about late rent", state, fetcher);
    expect(result).toEqual({ items: ["Make the title about late rent"], reply: "Here's what I heard:", action: { kind: "replan", ask: "Title about late rent" } });
  });

  it("drops the list when the action is not allowed", async () => {
    vi.stubEnv("OPENAI_API_KEY", "k");
    vi.stubEnv("GEMINI_API_KEY", "");
    const fetcher = answer({ items: ["Cut the intro"], reply: "Not filmed yet.", action: { kind: "change-request", ask: "cut", publish: emptyPublish } });
    const result = await understand("cut the intro", state, fetcher);
    expect(result.items).toEqual([]);
    expect(result.action.kind).toBe("none");
  });

  it("explains a bad answer plainly", async () => {
    vi.stubEnv("OPENAI_API_KEY", "k");
    vi.stubEnv("GEMINI_API_KEY", "");
    await expect(understand("hi", state, answer({ nope: true }))).rejects.toThrow("did not make sense");
  });
});
