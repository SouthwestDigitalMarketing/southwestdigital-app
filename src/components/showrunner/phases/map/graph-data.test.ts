import { describe, expect, it } from "vitest";
import { starterMap } from "@/lib/showrunner/channel-map";
import { demandLevel, mapGraphData, topicRadius } from "./graph-data";

describe("mapGraphData", () => {
  it("turns the live map into graph data with stand-in ids and only real links", () => {
    const map = {
      at: "2026-12-05T00:00:00.000Z",
      topics: [{ name: "QuickBooks", videos: 2, views: null, demand: 5 }],
      videos: [
        { id: "aaaaaaaaaaa", title: "One", views: 10, topics: ["QuickBooks", "Gone"], next: "zzzzzzzzzzz", published: true },
        { title: "Two", views: null, topics: ["QuickBooks"], published: false },
      ],
    };
    const data = mapGraphData(map);
    expect(data.topics).toEqual(["QuickBooks"]);
    expect(data.videos[0]).toMatchObject({ id: "aaaaaaaaaaa", topics: ["QuickBooks"], next: null, views: 10 });
    expect(data.videos[1].id).toBe("video:1");
  });

  it("keeps the starter map's next-watch links", () => {
    const data = mapGraphData(starterMap());
    expect(data.videos.some((video) => video.next)).toBe(true);
  });
});

describe("demandLevel and topicRadius", () => {
  it("buckets searches against the busiest topic", () => {
    expect(demandLevel(0, 10)).toBe(0);
    expect(demandLevel(5, 0)).toBe(0);
    expect(demandLevel(2, 10)).toBe(1);
    expect(demandLevel(5, 10)).toBe(2);
    expect(demandLevel(10, 10)).toBe(3);
  });

  it("grows with videos, with a cap", () => {
    expect(topicRadius(0)).toBe(14);
    expect(topicRadius(4)).toBeGreaterThan(topicRadius(1));
    expect(topicRadius(1000)).toBe(36);
  });
});
