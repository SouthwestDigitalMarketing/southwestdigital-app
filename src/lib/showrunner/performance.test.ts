import { describe, expect, it } from "vitest";
import { performanceScores, viewsPerDay } from "./performance";

const now = new Date("2026-12-31T00:00:00Z");
const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString();

describe("viewsPerDay", () => {
  it("counts at least 7 days so a new video cannot top the list", () => {
    expect(viewsPerDay(70, daysAgo(1), now)).toBe(10);
    expect(viewsPerDay(300, daysAgo(30), now)).toBe(10);
    expect(viewsPerDay(null, daysAgo(30), now)).toBeNull();
    expect(viewsPerDay(5, null, now)).toBeNull();
  });
});

describe("performanceScores", () => {
  it("ranks a video that gets clicks and holds attention above one with only views", () => {
    const scores = performanceScores(
      [
        { id: "views", views: 3000, publishedAt: daysAgo(30), attention: 20, clicks: 0 },
        { id: "business", views: 600, publishedAt: daysAgo(30), attention: 55, clicks: 9 },
        { id: "middle", views: 900, publishedAt: daysAgo(30), attention: 35, clicks: 2 },
      ],
      now,
    );
    expect(scores.get("business")!.score).toBeGreaterThan(scores.get("views")!.score);
    expect(scores.get("business")!.reason).toContain("top in clicks");
    expect(scores.get("views")!.reason).toBe("top in views per day");
  });

  it("leaves clicks out while no video has any, and skips missing parts", () => {
    const scores = performanceScores(
      [
        { id: "a", views: 100, publishedAt: daysAgo(10), attention: null, clicks: 0 },
        { id: "b", views: 50, publishedAt: daysAgo(10), attention: null, clicks: 0 },
      ],
      now,
    );
    expect(scores.get("a")).toEqual({ score: 100, parts: { reach: 1, attention: null, business: null }, reason: "top in views per day" });
    expect(scores.get("b")!.score).toBe(0);
  });

  it("gives no score when nothing is known", () => {
    expect(performanceScores([{ id: "x", views: null, publishedAt: null, attention: null, clicks: null }], now).size).toBe(0);
  });
});
