import { describe, expect, it } from "vitest";
import { emptyPhaseState, parsePhaseState } from "./phases";
import type { VideoReview } from "./review";
import { scoreText, scoreTone, scoresFor } from "./scores";

const item = (id: string, points: number, max: number) => ({ id, title: id, points, max, reason: "", at: "" });

const review: VideoReview = {
  reviewedAt: "2026-12-05T10:00:00Z",
  videoId: null,
  title: "Invoice Day",
  score: 0,
  // Hook (1-5): 18/20 = 90; Open (A,B,C,7,9): 21/30 = 70; Body (10-15): 25/50 = 50; total 64/100.
  items: [item("1", 10, 10), item("2", 8, 10), item("A", 21, 30), item("10", 25, 50)],
  fixNow: { title: "", thumbnailText: "", notes: [] },
  nextTime: "",
  results: null,
};

describe("scoresFor", () => {
  it("uses the real review when there is one", () => {
    const s = scoresFor({ status: { review }, phases: parsePhaseState({ estimate: { total: 99 } }) });
    expect(s).toEqual({
      spark: { value: null, real: false },
      idea: { value: null, real: false },
      hook: { value: 90, real: true },
      open: { value: 70, real: true },
      body: { value: 50, real: true },
      total: { value: 64, real: true },
    });
  });

  it("marks a part with no review items as not scored", () => {
    const s = scoresFor({ status: { review: { ...review, items: [item("1", 5, 10)] } }, phases: emptyPhaseState() });
    expect(s.hook).toEqual({ value: 50, real: true });
    expect(s.body).toEqual({ value: null, real: false });
  });

  it("falls back to the estimate, then to not scored", () => {
    const s = scoresFor({ status: { review: null }, phases: parsePhaseState({ estimate: { hook: 88, total: 73.6 } }) });
    expect(s.hook).toEqual({ value: 88, real: false });
    expect(s.total).toEqual({ value: 74, real: false });
    expect(s.open).toEqual({ value: null, real: false });
    expect(scoresFor({ status: null, phases: emptyPhaseState() }).total.value).toBeNull();
  });
});

describe("score colors and text", () => {
  it("green 80+, yellow 60-79, red under 60", () => {
    expect(scoreTone(80)).toBe("green");
    expect(scoreTone(100)).toBe("green");
    expect(scoreTone(79)).toBe("yellow");
    expect(scoreTone(60)).toBe("yellow");
    expect(scoreTone(59)).toBe("red");
    expect(scoreTone(0)).toBe("red");
    expect(scoreTone(null)).toBe("none");
  });

  it("~ for estimates, plain for real, – for none", () => {
    expect(scoreText({ value: 88, real: false })).toBe("~88");
    expect(scoreText({ value: 88, real: true })).toBe("88");
    expect(scoreText({ value: null, real: false })).toBe("–");
  });
});
