import { describe, expect, it } from "vitest";
import { daysCovered, parse, render, statusOf } from "./runsheet.mjs";

const row = { ref: "duty:daily-bank-feeds", title: "Bank | feeds", owner: "auto", priority: "high", dueOn: "2026-12-07", state: "overdue", periods: ["2026-12-07", "2026-12-08"], note: null, sop: null };

describe("daysCovered", () => {
  it("a daily check settles every open day; weekly and monthly work only its own", () => {
    expect(daysCovered("daily-portal", ["2026-12-18", "2026-12-21"])).toEqual(["2026-12-18", "2026-12-21"]);
    expect(daysCovered("weekly-status-note", ["2026-12-14", "2026-12-21"])).toEqual(["2026-12-21"]);
    expect(daysCovered("weekly-status-note", ["2026-12-14", "2026-12-21"], "2026-12-14")).toEqual(["2026-12-14"]);
    expect(() => daysCovered("weekly-status-note", ["2026-12-21"], "2026-12-07")).toThrow("not open");
  });
});

describe("render", () => {
  it("one table row per item, pipes made safe, ids kept apart from Tom's table", () => {
    const text = render({ today: "2026-12-21", client: { name: "Arnett" }, now: [row], later: [] });
    expect(text).toContain("| 1 | Bank / feeds | Claude | High | 12/7 | Late (2 days open) |");
    expect(text.split("--- for the agent")[0]).not.toContain("duty:");
  });
  it("says what a row waits for", () => {
    expect(statusOf({ ...row, state: "waiting" }, "2026-12-21")).toBe("Waiting on client");
    expect(statusOf({ ...row, ref: "task:1", state: "waiting" }, "2026-12-21")).toBe("Waiting");
    expect(statusOf({ ...row, state: "due", dueOn: "2026-12-21" }, "2026-12-21")).toBe("Due today");
  });
});

describe("parse", () => {
  it("refuses an option it does not know or that has no value", () => {
    expect(parse(["done", "rodan", "task:3", "--summary", "x"])).toEqual({ args: ["done", "rodan", "task:3"], opts: { summary: "x" } });
    expect(() => parse(["done", "--sumary", "x"])).toThrow("Unknown");
    expect(() => parse(["done", "--summary"])).toThrow("Unknown or empty");
  });
});
