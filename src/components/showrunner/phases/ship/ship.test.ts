import { describe, expect, it } from "vitest";
import type { VideoCard } from "@/components/showrunner/VideosInProgress";
import { buildView, parseTags, publishForm, publishPatch, resultTiles } from "./ship";

function card(over: Partial<VideoCard>): VideoCard {
  return {
    batch: "mx1-abc",
    project: "TREB 261205",
    state: "running",
    stage: null,
    steps: null,
    render: null,
    url: null,
    title: null,
    thumbnail: null,
    details: null,
    ...over,
  };
}

describe("buildView", () => {
  it("is empty before ripley has the video", () => {
    expect(buildView(null)).toEqual({ kind: "none" });
  });

  it("is built once the video has a URL", () => {
    expect(buildView(card({ url: "https://youtu.be/x" }))).toEqual({ kind: "built" });
  });

  it("reports ripley's steps and minutes left", () => {
    const view = buildView(
      card({
        steps: [
          { label: "Cut", state: "done" },
          { label: "Render", state: "now" },
          { label: "Upload", state: "todo" },
        ],
        render: { total: 0.5, minutesLeft: 9 },
      }),
    );
    expect(view.kind).toBe("building");
    if (view.kind !== "building") return;
    expect(view.minutesLeft).toBe(9);
    expect(view.step).toBe(2);
    expect(view.steps).toBe(3);
    expect(view.percent).toBeGreaterThan(0);
    expect(view.percent).toBeLessThan(100);
    expect(view.stopped).toBe(false);
  });

  it("says stopped when ripley stopped", () => {
    const view = buildView(card({ stage: "Stopped: out of memory", steps: [{ label: "Render", state: "stopped" }] }));
    expect(view.kind === "building" && view.stopped).toBe(true);
  });
});

describe("parseTags", () => {
  it("splits on commas and lines, trims, drops repeats and hashes", () => {
    expect(parseTags(" invoice day, #QuickBooks\nquickbooks ,, real estate ")).toEqual(["invoice day", "QuickBooks", "real estate"]);
  });

  it("keeps at most 50", () => {
    expect(parseTags(Array.from({ length: 60 }, (_, i) => `t${i}`).join(","))).toHaveLength(50);
  });
});

describe("publishPatch", () => {
  it("removes empty fields with null", () => {
    expect(publishPatch({ description: "  ", tags: "", category: "", language: "" })).toEqual({
      publish: { description: null, tags: null, category: null, language: null },
    });
  });

  it("round-trips with publishForm", () => {
    const patch = publishPatch({ description: "Hi", tags: "a, b", category: "Education", language: "en" });
    expect(patch.publish).toEqual({ description: "Hi", tags: ["a", "b"], category: "Education", language: "en" });
    expect(publishForm({ description: "Hi", tags: ["a", "b"], category: "Education", language: "en" })).toEqual({
      description: "Hi",
      tags: "a, b",
      category: "Education",
      language: "en",
    });
  });
});

describe("resultTiles", () => {
  it("shows no numbers before YouTube reports", () => {
    expect(resultTiles(null).every((tile) => tile.value === null)).toBe(true);
    expect(resultTiles({ waiting: "48 hours" }).every((tile) => tile.value === null)).toBe(true);
  });

  it("uses only YouTube's numbers and leaves the untracked ones empty", () => {
    const tiles = resultTiles({
      views: 1214,
      averageMinutes: 2.5,
      averagePercent: 41.4,
      typicalPercent: 38,
      stillWatchingAt30s: 58,
      dropOffs: [],
    });
    const by = Object.fromEntries(tiles.map((tile) => [tile.label, tile]));
    expect(by.Views.value).toBe("1,214");
    expect(by["Stayed past 30 s"].value).toBe("58%");
    expect(by["Watched on average"].value).toBe("41%");
    expect(by["Click rate"].value).toBeNull();
    expect(by["Clicked watch next"].value).toBeNull();
  });
});
