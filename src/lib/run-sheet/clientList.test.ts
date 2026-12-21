import { describe, expect, it } from "vitest";
import type { RunItem } from "./build";
import { listSheet, matchClient } from "./clientList";

const KNOWN = ["AAA DISCOUNT MAID SERVICE", "Anytime Pilot Car LLC", "ARNETT PERSONAL", "RODAN PROPERTIES, LLC", "SJ Equity LLC", "Rodan Lawn Care"];

describe("matchClient", () => {
  it("takes workspace labels and folder names", () => {
    expect(matchClient("Anytime Pilot Car", KNOWN)).toEqual({ name: "Anytime Pilot Car LLC" });
    expect(matchClient("anytime-pilot-car", KNOWN)).toEqual({ name: "Anytime Pilot Car LLC" });
    expect(matchClient("Sj Equity Llc", KNOWN)).toEqual({ name: "SJ Equity LLC" });
    expect(matchClient("arnett", KNOWN)).toEqual({ name: "ARNETT PERSONAL" });
  });
  it("prefers the same name over a longer one that contains it", () => {
    expect(matchClient("Rodan Properties", KNOWN)).toEqual({ name: "RODAN PROPERTIES, LLC" });
  });
  it("never guesses", () => {
    expect(matchClient("Bookkeeping Conroe", KNOWN)).toEqual({ matches: [] });
    expect(matchClient("Personal", KNOWN)).toEqual({ matches: [] });
    expect(matchClient("arnette", KNOWN)).toEqual({ matches: [] });
    expect(matchClient("lawn pilot", KNOWN)).toEqual({ matches: [] });
    expect(matchClient("smith", ["Smith Plumbing", "Smith Roofing"])).toEqual({ matches: ["Smith Plumbing", "Smith Roofing"] });
  });
});

function item(over: Partial<RunItem>): RunItem {
  return {
    id: "task-1", source: "task", title: "Row", who: null, owner: "you", ownerDetail: null, dueOn: null, state: "due",
    href: "", sourceHref: null, kind: "task:1", pane: "clients", clients: [], sop: null, trusted: false, priority: "normal",
    prioritySetBy: "default", priorityReason: "", priorityMoved: null, since: null, detail: null, agent: null, ...over,
  };
}

describe("listSheet", () => {
  const duty = (state: RunItem["state"], periods: string[], note: string | null = null) =>
    item({
      id: `duty-${state}`, source: "duty", kind: "duty:daily-bank-feeds", title: "Bank feeds categorized", owner: "auto", state,
      dueOn: periods[0], clients: [{ name: "Arnett", dueOn: periods[0], periods, note }, { name: "Rodan", dueOn: "2026-12-01", periods: ["2026-12-01"] }],
    });
  const sheet = {
    now: [
      duty("due", ["2026-12-21"]),
      duty("overdue", ["2026-12-07", "2026-12-08"], "QBO sign-in expired"),
      item({ kind: "task:3", title: "One hour of work on Arnett", detail: "Ask first", clients: [{ name: "Arnett", dueOn: null }] }),
      item({ id: "inv-9", source: "invoice", kind: "invoice:unpaid", title: "Unpaid invoice", clients: [{ name: "Rodan", dueOn: null }] }),
      item({ id: "x", kind: "task:9", title: "Vehicle reg", pane: "other" }),
    ],
    later: [],
  };
  it("merges a duty's days into one row and keeps only this client's", () => {
    const { now } = listSheet(sheet, "Arnett");
    expect(now.map((r) => r.ref).sort()).toEqual(["duty:daily-bank-feeds", "task:3"]);
    expect(now.find((r) => r.ref.startsWith("duty"))).toMatchObject({
      state: "overdue", dueOn: "2026-12-07", periods: ["2026-12-07", "2026-12-08", "2026-12-21"], note: "QBO sign-in expired",
    });
  });
  it("gives read-only rows their own id, and Everything else without a client", () => {
    expect(listSheet(sheet, "Rodan").now.map((r) => r.ref)).toContain("inv-9");
    expect(listSheet(sheet, null).now.map((r) => r.ref)).toEqual(["task:9"]);
  });
});
