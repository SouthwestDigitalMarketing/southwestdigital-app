import { describe, expect, it } from "vitest";
import {
  filmKey,
  filmedOn,
  isInProgressSend,
  listedVideos,
  videoListStatus,
  videoListTitle,
  type VideoListRow,
} from "./video-list";

function row(over: Partial<VideoListRow>): VideoListRow {
  return {
    batch: "b1",
    project: "TREB 261127 New Video",
    title: "Behind on Books",
    url: "https://youtu.be/x",
    stage: null,
    updatedAt: new Date("2026-11-27T12:00:00Z"),
    ...over,
  };
}

describe("filmedOn / filmKey", () => {
  it("reads the YYMMDD in the project name", () => {
    expect(filmedOn("TREB 261127 New Video")).toBe("Nov 27, 2026");
    expect(filmKey("TREB 261113 New Video 2")).toBe("261113 2");
  });
});

describe("listedVideos", () => {
  it("keeps a paused phone send even with no title or project", () => {
    const send = row({
      batch: "mx2c2zqq-ef14da",
      project: null,
      title: null,
      url: null,
      stage: "Paused 1 of 10 — 73%",
      updatedAt: new Date("2026-11-29T21:50:00Z"),
    });
    const published = row({});
    const listed = listedVideos([published, send]);
    expect(listed.map((v) => v.batch)).toEqual(["mx2c2zqq-ef14da", "b1"]);
  });

  it("drops a published row that has no title and no project", () => {
    expect(listedVideos([row({ title: null, project: null })])).toEqual([]);
  });

  it("sorts named episodes by film date, newest first", () => {
    const older = row({ batch: "old", project: "TREB 261119 New Video", updatedAt: new Date("2026-11-20T00:00:00Z") });
    const newer = row({ batch: "new", project: "TREB 261127 New Video", updatedAt: new Date("2026-11-10T00:00:00Z") });
    expect(listedVideos([older, newer]).map((v) => v.batch)).toEqual(["new", "old"]);
  });
});

describe("videoListTitle / videoListStatus", () => {
  it("names a live send New video and shows the pause line", () => {
    const send = row({ project: null, title: null, url: null, stage: "Paused 1 of 10 — 73%" });
    expect(isInProgressSend(send)).toBe(true);
    expect(videoListTitle(send)).toBe("New video");
    expect(videoListStatus(send, false)).toBe("Paused 1 of 10 — 73%");
  });

  it("keeps Published and Waiting on you for named episodes", () => {
    expect(videoListStatus(row({}), false)).toBe("Nov 27, 2026 · Published");
    expect(videoListStatus(row({ url: null }), true)).toBe("Nov 27, 2026 · Waiting on you");
    expect(videoListStatus(row({ url: null, title: null }), false)).toBe("Nov 27, 2026 · In production");
  });
});

describe("videoListStatus: held and stopped (Tom, 2026-11-30)", () => {
  it("says Waiting for more clips while held, Stopped after a crash", () => {
    expect(videoListStatus({ ...row({ url: null }), held: true }, false)).toBe("Nov 27, 2026 · Waiting for more clips");
    expect(videoListStatus(row({ url: null, stage: "Stopped: ripley ran out of memory" }), false)).toBe("Nov 27, 2026 · Stopped");
  });
});
