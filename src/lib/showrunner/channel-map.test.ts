import { describe, expect, it, vi } from "vitest";
import { buildChannelMap, gapsFor, modelTagger, parseChannelMap, starterMap, tagResult, youtubeId } from "./channel-map";
import type { SearchDemand } from "./search-demand";

const demand: SearchDemand = {
  at: "2026-12-01T00:00:00.000Z",
  seeds: ["rental income"],
  failed: 0,
  terms: [
    { term: "quickbooks for landlords", google: true, youtube: true, hits: 30, topic: "QuickBooks" },
    { term: "rental property bookkeeping", google: true, youtube: false, hits: 50, topic: "Real-estate workflows" },
    { term: "rent ledger", google: true, youtube: false, hits: 10, topic: "Real-estate workflows" },
    { term: "random", google: true, youtube: false, hits: 99 },
  ],
};

describe("starterMap", () => {
  it("is the hand-made map: 8 topics, 25 published videos, real recorded views", () => {
    const map = starterMap(demand);
    expect(map.at).toBeNull();
    expect(map.topics).toHaveLength(8);
    expect(map.videos).toHaveLength(25);
    expect(map.videos.every((video) => video.published)).toBe(true);
    expect(map.topics.find((topic) => topic.name === "QuickBooks")?.demand).toBe(30);
    expect(parseChannelMap(JSON.parse(JSON.stringify(map)))).toEqual(map);
  });
});

describe("youtubeId", () => {
  it("reads common link shapes", () => {
    expect(youtubeId("https://www.youtube.com/watch?v=M4rCoX4CAoM&t=1")).toBe("M4rCoX4CAoM");
    expect(youtubeId("https://youtu.be/BH6Z0mxElQI")).toBe("BH6Z0mxElQI");
    expect(youtubeId("https://studio.youtube.com/video/x")).toBeUndefined();
  });
});

describe("buildChannelMap", () => {
  it("updates known views, adds new videos with null views, and tags only the new ones in one call", async () => {
    const tag = vi.fn(async (videos: { title: string }[]) => ({
      topics: videos.map((video) => (video.title.includes("Rent") ? ["Cash & payments", "Made Up"] : ["Tenant screening"])),
      newTopic: "Tenant screening",
    }));
    const { map, tagged, untagged } = await buildChannelMap({
      known: [
        { id: "M4rCoX4CAoM", title: "The BEST Receive Payments Tutorial", views: 999, published: true },
        { title: "Collect Rent Without Chasing", url: "https://youtu.be/AAAAAAAAAAA", views: null, published: true },
        { title: "Screen Tenants Fast", views: null, published: false },
      ],
      demand,
      tag,
      now: new Date("2026-12-05T00:00:00Z"),
    });
    expect(tag).toHaveBeenCalledTimes(1);
    expect(tag.mock.calls[0][0]).toHaveLength(2);
    expect(tagged).toBe(2);
    expect(untagged).toBe(0);
    expect(map.videos).toHaveLength(27);
    expect(map.videos.find((video) => video.id === "M4rCoX4CAoM")?.views).toBe(999);
    // Starter videos YouTube gave no number for drop the old hand-made snapshot.
    expect(map.videos.filter((video) => video.id !== "M4rCoX4CAoM" && starterMap().videos.some((s) => s.id === video.id)).every((video) => video.views === null)).toBe(true);
    const rent = map.videos.find((video) => video.id === "AAAAAAAAAAA");
    expect(rent).toMatchObject({ views: null, topics: ["Cash & payments"], published: true });
    expect(map.videos.find((video) => video.title === "Screen Tenants Fast")).toMatchObject({ topics: ["Tenant screening"], published: false });
    expect(map.topics.map((topic) => topic.name)).toContain("Tenant screening");
    expect(map.topics).toHaveLength(9);
    expect(map.topics.find((topic) => topic.name === "Tenant screening")).toMatchObject({ videos: 1, views: null });
  });

  it("keeps earlier tags, skips the call when nothing is new, and survives a failed call", async () => {
    const first = await buildChannelMap({
      known: [{ id: "BBBBBBBBBBB", title: "New One", views: 5, published: true }],
      tag: async () => ({ topics: [["QuickBooks"]] }),
    });
    const tag = vi.fn(async () => ({ topics: [] as string[][] }));
    const again = await buildChannelMap({ known: [{ id: "BBBBBBBBBBB", title: "New One (renamed)", views: 7, published: true }], previous: first.map, tag });
    expect(tag).not.toHaveBeenCalled();
    expect(again.map.videos.find((video) => video.id === "BBBBBBBBBBB")).toMatchObject({ topics: ["QuickBooks"], views: 7 });

    const failed = await buildChannelMap({
      known: [{ title: "Brand New", views: null, published: true }],
      tag: async () => {
        throw new Error("down");
      },
    });
    expect(failed.untagged).toBe(1);
    expect(failed.map.videos.find((video) => video.title === "Brand New")?.topics).toEqual([]);
  });
});

describe("gapsFor", () => {
  it("puts the topic people search for most but we cover least first, with its top terms", () => {
    const gaps = gapsFor(starterMap(demand), demand);
    expect(gaps[0].topic).toBe("Real-estate workflows");
    expect(gaps[0].terms.map((term) => term.term)).toEqual(["rental property bookkeeping", "rent ledger"]);
    expect(gaps[0].demand).toBe(60);
    expect(gapsFor(starterMap(), null).every((gap) => gap.demand === 0)).toBe(true);
  });
});

describe("tagger", () => {
  it("parses the model's answer by index and drops a bad shape", async () => {
    expect(tagResult(JSON.stringify({ videos: [{ index: 1, topics: ["QuickBooks"] }, { index: 9, topics: ["X"] }], newTopic: "" }), 2)).toEqual({ topics: [[], ["QuickBooks"]] });
    expect(() => tagResult("{}", 1)).toThrow();
  });

  it("makes one model call", async () => {
    const previous = { ...process.env };
    process.env.OPENAI_API_KEY = "test";
    delete process.env.GEMINI_API_KEY;
    const fetcher = vi.fn(async () =>
      ({ ok: true, json: async () => ({ status: "completed", output_text: JSON.stringify({ videos: [{ index: 0, topics: ["QuickBooks"] }], newTopic: "" }) }) }) as unknown as Response,
    );
    try {
      const result = await modelTagger(fetcher as unknown as typeof fetch)([{ title: "QBO for landlords" }], ["QuickBooks"]);
      expect(result.topics).toEqual([["QuickBooks"]]);
      expect(fetcher).toHaveBeenCalledTimes(1);
    } finally {
      process.env = previous;
    }
  });
});
