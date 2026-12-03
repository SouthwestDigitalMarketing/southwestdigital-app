import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/tenancy/context", () => ({
  withBrandDataTransaction: async () => {
    throw new Error("not used");
  },
}));

import { onePerEpisode, videoCardFromStatus, type VideoStatusRow } from "./load";

function row(over: Partial<VideoStatusRow> = {}): VideoStatusRow {
  return {
    batch: "mwzglzlj-5643aa",
    project: "TREB 261127 New Video",
    state: "episode",
    stage: null,
    steps: null,
    render: null,
    url: "https://www.youtube.com/watch?v=QymGZFEDcg4",
    title: "Behind on Books",
    thumbnail: null,
    details: null,
    updatedAt: new Date("2026-11-28T18:30:00Z"),
    finishRequestedAt: null,
    transcript: null,
    thumbnailText: null,
    thumbnailOptions: null,
    thumbnailBusy: false,
    thumbnailRequestedAt: null,
    transcriptCues: null,
    teaser: null,
    teaserBusy: false,
    teaserRequestedAt: null,
    visibility: "private",
    visibilityBusy: false,
    visibilityRequestedAt: null,
    titleScreen: null,
    titleScreenKind: "daily",
    titleScreenDay: 452,
    titleScreenApprovedAt: new Date("2026-11-28T18:30:00Z"),
    titleScreenBusy: false,
    titleScreenRecutRequestedAt: null,
    files: null,
    held: false,
    instructions: null,
    fullAuto: null,
    originalAudio: null,
    settingsRequestedAt: null,
    phoneBlocked: false,
    ...over,
  };
}

describe("videoCardFromStatus title screen", () => {
  it("is busy while a recut is requested", () => {
    expect(videoCardFromStatus(row({ titleScreenRecutRequestedAt: new Date() })).titleScreenBusy).toBe(true);
  });

  it("is busy while ripley is recutting", () => {
    expect(videoCardFromStatus(row({ titleScreenBusy: true })).titleScreenBusy).toBe(true);
  });

  it("is not busy after the recut finishes", () => {
    expect(videoCardFromStatus(row()).titleScreenBusy).toBe(false);
  });
});

describe("videoCardFromStatus original audio", () => {
  it("is off until ripley says otherwise", () => {
    expect(videoCardFromStatus(row()).originalAudio).toBe(false);
    expect(videoCardFromStatus(row({ originalAudio: true })).originalAudio).toBe(true);
  });
});

describe("onePerEpisode", () => {
  it("keeps the episode's first batch when an Add clips batch joined it", () => {
    const rows = [
      row({ batch: "mx70zp14-3c1830", project: "TREB 261202 New Video", url: null }),
      row({ batch: "mx6kdmvx-132084", project: "TREB 261202 New Video", url: null }),
      row({ batch: "mwzglzlj-5643aa", project: "TREB 261127 New Video" }),
    ];
    expect(onePerEpisode(rows).map((r) => r.batch)).toEqual(["mx6kdmvx-132084", "mwzglzlj-5643aa"]);
  });
  it("keeps every send that has no episode yet", () => {
    const rows = [row({ batch: "a", project: null }), row({ batch: "b", project: null })];
    expect(onePerEpisode(rows)).toHaveLength(2);
  });
});
