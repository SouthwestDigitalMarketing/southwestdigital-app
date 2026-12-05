import { describe, expect, it } from "vitest";
import type { Plan } from "@/lib/showrunner/plan";
import type { Script } from "@/lib/showrunner/script";
import {
  animationItems,
  approvedCount,
  beatItems,
  brollItems,
  firstSentence,
  graphicTiles,
  isRobotKey,
  robotCheck,
  robotDoneKey,
  screenItems,
  shortHash,
  storyboardFrames,
  uploadCounts,
  visualKey,
} from "./items";

const plan: Plan = {
  viewer: "landlord",
  playlist: "Lessons",
  length: "4 minutes",
  options: [{ title: "Invoice day", thumbnail: "PAID", firstLine: "What is invoice day?" }],
  beats: [
    { name: "The reminder", say: "We warn them first. Then we send it.", show: "Reminder email", visual: { kind: "talk", what: "", record: "The reminder email in Gmail" } },
    { name: "Matched", say: "QuickBooks finds the invoice. One click.", show: "Bank feed", visual: { kind: "quickbooks", what: "Matched for you", record: "Bank transactions page" } },
    { name: "Rent", say: "Rent each month.", show: "Rent chart", visual: { kind: "chart", what: "Rent each month", record: "" } },
    { name: "Total", say: "Five clients.", show: "Big total", visual: { kind: "number", what: "Monthly total", record: "" } },
    { name: "Flow", say: "Step by step.", show: "Flow", visual: { kind: "diagram", what: "23rd to 1st to paid", record: "" } },
  ],
  broll: ["Calendar close up", "Coffee on the desk"],
  lastLine: "That is invoice day.",
  cta: "Book a call.",
  why: ["Clear"],
  before: [],
  changed: "",
} as unknown as Plan;

const keyOf = (at: number) => visualKey(plan.beats[at], at);

const script: Script = {
  at: "2026-12-05T00:00:00Z",
  model: "test",
  ask: null,
  parts: [
    { kind: "open", name: "Cold open", say: "What is invoice day? It is the one day.", tip: "" },
    { kind: "intro", name: "Your intro", say: "I'm Thomas.", tip: "Smile" },
    { kind: "beat", name: "The reminder", say: "Here's the trick. We warn them first.", tip: "" },
    { kind: "beat", name: "Matched", say: "QuickBooks already found it. One click.", tip: "" },
    { kind: "end", name: "Watch next", say: "Next: the client three years behind.", tip: "" },
  ],
};

describe("firstSentence", () => {
  it("keeps the first sentence and trims long ones", () => {
    expect(firstSentence("One. Two.")).toBe("One.");
    expect(firstSentence("no end here")).toBe("no end here");
    expect(firstSentence("a".repeat(200), 20)).toHaveLength(20);
  });
});

describe("beatItems", () => {
  it("uses the script parts when there is a script", () => {
    const items = beatItems(script, plan);
    expect(items.map((item) => item.title)).toEqual(["Cold open", "Your intro", "The reminder", "Matched", "Watch next"]);
    expect(items[0].key).toMatch(/^0-[a-z0-9]+$/);
    expect(items[0]).toMatchObject({ line: "What is invoice day?", full: "What is invoice day? It is the one day." });
    expect(items[1]).toMatchObject({ full: null, note: "Smile" });
  });
  it("falls back to the plan beats, then to nothing", () => {
    expect(beatItems(null, plan)).toHaveLength(5);
    expect(beatItems(null, null)).toEqual([]);
  });
});

describe("uploads", () => {
  it("counts only received clips", () => {
    const items = brollItems(plan);
    expect(items.map((item) => item.line)).toEqual(["Calendar close up", "Coffee on the desk"]);
    expect(uploadCounts(items, { [items[0].key]: { state: "received" }, [items[1].key]: { state: "sent" } })).toEqual({ done: 1, total: 2 });
    // A tag on the old index-only key, or on a beat whose words changed, does not count.
    expect(uploadCounts(items, { "0": { state: "received" } })).toEqual({ done: 0, total: 2 });
  });
});

describe("screens and storyboard", () => {
  it("lists QuickBooks beats and beats with something to record", () => {
    expect(screenItems(plan)).toEqual([
      { key: keyOf(0), what: "The reminder email in Gmail", beat: "Beat 1 · The reminder", quickbooks: false },
      { key: keyOf(1), what: "QuickBooks: Bank transactions page", beat: "Beat 2 · Matched", quickbooks: true },
    ]);
    expect(screenItems(null)).toEqual([]);
  });
  it("makes one frame per QuickBooks moment with the script's line", () => {
    const frames = storyboardFrames(plan, script);
    expect(frames).toHaveLength(1);
    expect(frames[0]).toMatchObject({ key: keyOf(1), n: 1, label: "Matched for you", shot: "Bank transactions page", says: "QuickBooks already found it." });
  });
  it("matches the line by beat name when the script adds a Pitch", () => {
    const withPitch: Script = {
      ...script,
      parts: [
        ...script.parts.slice(0, 2),
        { kind: "beat", name: "Pitch", say: "Book a call with us.", tip: "" },
        ...script.parts.slice(2),
      ],
    };
    expect(storyboardFrames(plan, withPitch)[0].says).toBe("QuickBooks already found it.");
  });
  it("reads ripley's robot-check flag only when set", () => {
    expect(robotCheck(null)).toBeNull();
    expect(robotCheck({ robotCheck: false })).toBeNull();
    expect(robotCheck({ robotCheck: true })).toEqual({ id: "true", url: null });
    expect(robotCheck({ robotCheck: "2026-12-05T10:00:00Z", robotCheckUrl: "https://ripley.example/vnc" })).toEqual({
      id: "2026-12-05T10:00:00Z",
      url: "https://ripley.example/vnc",
    });
    expect(robotCheck({ robotCheck: true, robotCheckUrl: "javascript:alert(1)" })?.url).toBeNull();
    expect(isRobotKey(robotDoneKey("true"))).toBe(true);
    expect(isRobotKey("beat-1")).toBe(false);
  });
});

describe("graphics and animations", () => {
  it("plans tiles from charts, diagrams and numbers before the build", () => {
    const { built, tiles } = graphicTiles(null, plan);
    expect(built).toBe(false);
    expect(tiles.map((tile) => [tile.key, tile.kind])).toEqual([
      [keyOf(2), "Chart"],
      [keyOf(3), "Big number"],
      [keyOf(4), "Diagram"],
    ]);
  });
  it("uses ripley's graphics once built", () => {
    const { built, tiles } = graphicTiles([{ n: 3, kind: "chart", headline: "Rent", start: 42, end: 50, picture: "" }], plan);
    expect(built).toBe(true);
    expect(tiles[0]).toMatchObject({ key: "g-3", where: "0:42–0:50 in the video", picture: null });
  });
  it("keeps the planned key when ripley names the beat it built", () => {
    const { tiles } = graphicTiles([{ n: 1, kind: "chart", headline: "Rent", start: 1, end: 2, picture: "", beat: 2 }], plan);
    expect(tiles[0].key).toBe(keyOf(2));
  });
  it("a changed visual gets a new key, so an old approval does not stick", () => {
    const changed = { ...plan.beats[2], visual: { kind: "chart" as const, what: "Late fees each month", record: "" } };
    expect(visualKey(changed, 2)).not.toBe(keyOf(2));
    expect(shortHash("a")).toBe(shortHash("a"));
  });
  it("turns charts and numbers into moving charts", () => {
    expect(animationItems(plan).map((item) => item.key)).toEqual([keyOf(2), keyOf(3)]);
    expect(animationItems(null)).toEqual([]);
  });
  it("counts approvals for the listed keys only", () => {
    expect(approvedCount(["a", "b", "c"], { a: true, b: false, z: true })).toBe(1);
  });
});
