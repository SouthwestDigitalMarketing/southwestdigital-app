import { describe, expect, it } from "vitest";
import {
  changeStatusLabel,
  checkStatusToken,
  clipStatusLabel,
  episodeClips,
  parseChanges, displayClips, parseVideoStatus, youtubeVisibilityLabel } from "./video-status";

const steps = [
  { label: "Sorting the clips: talking and b-roll", state: "done" },
  { label: "Rendering the finished video", state: "now" },
  { label: "Uploading to YouTube", state: "todo" },
];

describe("parseVideoStatus", () => {
  it("keeps the YouTube title, an inline JPEG thumbnail and numeric details", () => {
    const thumbnail = "data:image/jpeg;base64,/9j/4AAQSkZJRg==";
    const row = parseVideoStatus({
      batch: "b4",
      state: "episode",
      title: "  How We Landed a New Bookkeeping Client  ",
      thumbnail,
      details: { lengthSeconds: 1299, graphics: 22, quickbooksScreens: 0, extra: "x" },
    });
    expect(row?.title).toBe("How We Landed a New Bookkeeping Client");
    expect(row?.thumbnail).toBe(thumbnail);
    expect(row?.details).toEqual({ lengthSeconds: 1299, graphics: 22, quickbooksScreens: 0 });
  });

  it("drops thumbnails that are not small inline JPEGs and details that are not numbers", () => {
    const big = "data:image/jpeg;base64," + "A".repeat(210 * 1024);
    for (const thumbnail of ["https://x/y.jpg", "data:image/png;base64,AAAA", "data:image/jpeg;base64,<script>", big]) {
      expect(parseVideoStatus({ batch: "b5", state: "episode", thumbnail })?.thumbnail).toBeNull();
    }
    const row = parseVideoStatus({ batch: "b5", state: "episode", title: "x".repeat(300), details: { graphics: "22", lengthSeconds: -1 } });
    expect(row?.title).toHaveLength(200);
    expect(row?.details).toBeNull();
  });

  it("keeps the graphics step's unit and current graphic", () => {
    const row = parseVideoStatus({
      batch: "b3",
      state: "episode",
      render: { total: 0.3, piece: 12, pieces: 50, pieceShare: 0.4, pieceLabel: " Graphic ", pieceName: "Lower third", minutesLeft: 25 },
    });
    expect(row?.render).toEqual({ total: 0.3, piece: 12, pieces: 50, pieceShare: 0.4, minutesLeft: 25, pieceLabel: "Graphic", pieceName: "Lower third" });
  });

  it("keeps a queue.json row with steps, render bars and its sent time", () => {
    const row = parseVideoStatus({
      batch: "mwjmg87n-a9a9fc", project: "TREB 261116 New Video", state: "episode", stage: "Rendering",
      steps, render: { total: 0.47, piece: 14, pieces: 28, pieceShare: 0.5, minutesLeft: 17 }, url: "", created: 1794850000,
    });
    expect(row?.batch).toBe("mwjmg87n-a9a9fc");
    expect(row?.steps?.map((s) => s.state)).toEqual(["done", "now", "todo"]);
    expect(row?.render).toEqual({ total: 0.47, piece: 14, pieces: 28, pieceShare: 0.5, minutesLeft: 17 });
    expect(row?.url).toBeNull();
    expect(row?.sentAt?.getTime()).toBe(1794850000 * 1000);
  });

  it("keeps the transcript and a few thumbnail wordings", () => {
    const row = parseVideoStatus({
      batch: "b6",
      state: "episode",
      transcript: "  able to give them three years of bookkeeping with solid reporting.  ",
      thumbnailText: " SOLID / REPORTING ",
      thumbnailOptions: ["SOLID REPORTING", "EVERYTHING RECONCILED", "  ", 12],
      thumbnailBusy: true,
    });
    expect(row?.transcript).toBe("able to give them three years of bookkeeping with solid reporting.");
    expect(row?.thumbnailText).toBe("SOLID / REPORTING");
    expect(row?.thumbnailOptions).toEqual(["SOLID REPORTING", "EVERYTHING RECONCILED"]);
    expect(row?.thumbnailBusy).toBe(true);
  });

  it("keeps timed transcript cues and the teaser span", () => {
    const row = parseVideoStatus({
      batch: "b7",
      state: "episode",
      transcriptCues: [
        { start: 10, end: 14, text: "able to give them three years" },
        { start: 14, end: 18, text: "with solid reporting." },
        { start: 18, end: 10, text: "backwards" },
        "nope",
      ],
      teaser: { wanted: true, start: 10, end: 18.3, text: "able to give them three years with solid reporting." },
      teaserBusy: true,
    });
    expect(row?.transcriptCues).toEqual([
      { start: 10, end: 14, text: "able to give them three years" },
      { start: 14, end: 18, text: "with solid reporting." },
    ]);
    expect(row?.teaser).toEqual({
      wanted: true,
      start: 10,
      end: 18.3,
      text: "able to give them three years with solid reporting.",
    });
    expect(row?.teaserBusy).toBe(true);
  });

  it("keeps the title-screen still, kind and day number", () => {
    const titleScreen = "data:image/jpeg;base64,/9j/4AAQSkZJRg==";
    const row = parseVideoStatus({
      batch: "b9",
      state: "episode",
      titleScreen,
      titleScreenKind: "daily",
      titleScreenDay: 452,
    });
    expect(row?.titleScreen).toBe(titleScreen);
    expect(row?.titleScreenKind).toBe("daily");
    expect(row?.titleScreenDay).toBe(452);
    expect(parseVideoStatus({ batch: "b9", state: "episode", titleScreenKind: "other", titleScreenDay: -1 })?.titleScreenKind).toBeNull();
  });

  it("keeps YouTube privacy and names it plainly", () => {
    const row = parseVideoStatus({
      batch: "b8",
      state: "episode",
      url: "https://www.youtube.com/watch?v=1vP6RQ3J2EI",
      visibility: "private",
      visibilityBusy: true,
    });
    expect(row?.visibility).toBe("private");
    expect(row?.visibilityBusy).toBe(true);
    expect(youtubeVisibilityLabel("private", true)).toBe("Private on YouTube");
    expect(youtubeVisibilityLabel("unlisted", true)).toBe("Unlisted on YouTube");
    expect(youtubeVisibilityLabel("public", true)).toBe("Public on YouTube");
    expect(parseVideoStatus({ batch: "b8", state: "episode", visibility: "secret" })?.visibility).toBeNull();
  });

  it("keeps the YouTube link and a stopped step's reason", () => {
    const row = parseVideoStatus({
      batch: "b1", state: "episode", url: "https://www.youtube.com/watch?v=g-S6zVZycr4",
      steps: [{ label: "Uploading to YouTube", state: "stopped", message: "YouTube refused the saved sign-in" }],
    });
    expect(row?.url).toBe("https://www.youtube.com/watch?v=g-S6zVZycr4");
    expect(row?.steps?.[0]).toEqual({ label: "Uploading to YouTube", state: "stopped", message: "YouTube refused the saved sign-in" });
  });

  it("uses an error row's message as its stage and drops bad parts", () => {
    const row = parseVideoStatus({ batch: "b2", state: "error", message: "The video drive is not writable", url: "http://x", render: { piece: 2 }, steps: [{ label: "x", state: "weird" }] });
    expect(row?.stage).toBe("The video drive is not writable");
    expect(row?.url).toBeNull();
    expect(row?.render).toBeNull();
    expect(row?.steps).toBeNull();
  });

  it("keeps each clip's send progress and pads up to expected", () => {
    const row = parseVideoStatus({
      batch: "mx2c2zqq-ef14da",
      state: "paused",
      expected: 10,
      files: [
        { name: "PXL_20261128_135750446.mp4", bytes: 1931246991, done: 1410334720, state: "paused" },
        { name: "", bytes: 1, done: 0, state: "sending" },
      ],
    });
    expect(row?.files).toEqual({
      expected: 10,
      clips: [{ name: "PXL_20261128_135750446.mp4", bytes: 1931246991, done: 1410334720, state: "paused" }],
    });
    const shown = displayClips(row?.files);
    expect(shown).toHaveLength(10);
    expect(shown[0].state).toBe("paused");
    expect(clipStatusLabel(shown[0])).toBe("Paused · 73%");
    expect(shown[9]).toEqual({ name: null, bytes: 0, done: 0, state: "waiting" });
  });

  it("refuses rows without a valid batch or state", () => {
    expect(parseVideoStatus({ batch: "../etc", state: "episode" })).toBeNull();
    expect(parseVideoStatus({ batch: "b3" })).toBeNull();
    expect(parseVideoStatus(null)).toBeNull();
  });
});

describe("checkStatusToken", () => {
  const env = { SHOWRUNNER_STATUS_TOKEN: "x".repeat(40), SHOWRUNNER_STATUS_ACTOR_USER_ID: "user-1" };
  it("accepts the right token and names the actor", () => {
    expect(checkStatusToken(`Bearer ${"x".repeat(40)}`, env)).toEqual({ ok: true, actorUserId: "user-1" });
  });
  it("rejects a wrong or missing token", () => {
    expect(checkStatusToken("Bearer nope", env)).toEqual({ ok: false, status: 401 });
    expect(checkStatusToken(null, env)).toEqual({ ok: false, status: 401 });
  });
  it("says not configured without a long token, and names ripley when no actor is set", () => {
    expect(checkStatusToken("Bearer x", { SHOWRUNNER_STATUS_TOKEN: "short" })).toEqual({ ok: false, status: 503 });
    expect(checkStatusToken(`Bearer ${"x".repeat(40)}`, { SHOWRUNNER_STATUS_TOKEN: "x".repeat(40) })).toEqual({ ok: true, actorUserId: "showrunner-ripley" });
  });
});

describe("change requests and clips on the video", () => {
  it("keeps ripley's change status and drops unknown states", () => {
    const row = parseVideoStatus({
      batch: "mx2c2zqq-ef14da",
      state: "episode",
      changes: {
        at: "2026-12-03T01:00:00Z",
        text: " Cut the car part ",
        state: "done",
        message: "Done",
        summary: "Cut 0:42-0:58.",
        cannot: ["Add a song", 3],
        newUrl: "https://www.youtube.com/watch?v=new",
        oldVideo: "Old private video deleted.",
      },
      footage: [{ name: "Pixel_9/a.mp4", bytes: 2048 }, { name: "", bytes: 1 }, { name: "b.mp4", bytes: -1 }],
    })!;
    expect(row.changes).toEqual({
      at: "2026-12-03T01:00:00Z",
      text: "Cut the car part",
      state: "done",
      message: "Done",
      summary: "Cut 0:42-0:58.",
      oldVideo: "Old private video deleted.",
      cannot: ["Add a song"],
      newUrl: "https://www.youtube.com/watch?v=new",
    });
    expect(row.footage).toEqual([{ name: "Pixel_9/a.mp4", bytes: 2048 }]);
    expect(parseChanges({ text: "x", state: "thinking" })).toBeNull();
    expect(parseVideoStatus({ batch: "mx2c2zqq-ef14da", state: "episode" })!.changes).toBeNull();
  });

  it("says where a change request is in plain words", () => {
    const base = { at: null, text: "x", message: "" };
    expect(changeStatusLabel(null, true)).toMatch(/Sent to ripley/);
    expect(changeStatusLabel({ ...base, state: "rebuilding" }, false)).toBe("Working on your changes");
    expect(changeStatusLabel({ ...base, state: "uploading" }, false)).toBe("Re-uploading");
    expect(changeStatusLabel({ ...base, state: "done" }, false)).toBe("Done — new video is up");
    expect(changeStatusLabel({ ...base, state: "error", message: "Johnny could not work out the changes." }, false)).toBe(
      "Johnny could not work out the changes.",
    );
    expect(changeStatusLabel(null, false)).toBeNull();
  });

  it("lists clips on ripley, then clips still sending or waiting, once each", () => {
    const clips = episodeClips([{ name: "Pixel_9/a.mp4", bytes: 100 }], {
      expected: 3,
      clips: [
        { name: "a.mp4", bytes: 100, done: 100, state: "received" },
        { name: "b.mp4", bytes: 200, done: 50, state: "sending" },
      ],
    });
    expect(clips.map((clip) => [clip.name, clip.label])).toEqual([
      ["Pixel_9/a.mp4", "On ripley"],
      ["b.mp4", "Sending · 25%"],
      ["Clip still to send", "Waiting"],
    ]);
    expect(episodeClips(null, null)).toEqual([]);
  });
});

