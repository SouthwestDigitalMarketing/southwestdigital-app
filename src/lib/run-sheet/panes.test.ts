import { describe, expect, it } from "vitest";
import type { RunItem } from "./build";
import { assignPanes, foldedPanes, namesClient, paneFromTags, paneSheet } from "./panes";

const CLIENTS = ["ARNETT PERSONAL", "RODAN PROPERTIES, LLC", "Anytime Pilot Car LLC", "George Alexander LLC", "ARI WAREHOUSE SOLUTIONS"];

function item(over: Partial<RunItem>): RunItem {
  return {
    id: "task-1",
    source: "task",
    title: "Row",
    who: null,
    owner: "you",
    ownerDetail: null,
    dueOn: null,
    state: "due",
    href: "/run-sheet/task-1",
    sourceHref: null,
    kind: "task:1",
    pane: null,
    sop: null,
    trusted: false,
    priority: "normal",
    prioritySetBy: "default",
    priorityReason: "",
    priorityMoved: null,
    since: null,
    detail: null,
    agent: null,
    ...over,
  };
}

describe("namesClient", () => {
  it("finds a client named in a task", () => {
    expect(namesClient("One hour of work on Arnett", CLIENTS)).toBe(true);
    expect(namesClient("Call back Dan Ruiz - Rodan Properties", CLIENTS)).toBe(true);
    expect(namesClient("Follow up with George Alexander (golf LLC)", CLIENTS)).toBe(true);
  });
  it("is not fooled by near names, one common word or generic words", () => {
    expect(namesClient("Call back Mike Arnette - Barbecue Grill People", CLIENTS)).toBe(false);
    expect(namesClient("Showrunner: add clips anytime", CLIENTS)).toBe(false);
    expect(namesClient("Look at properties LLC services", CLIENTS)).toBe(false);
    expect(namesClient("Anything", ["LLC", ""])).toBe(false);
  });
});

describe("assignPanes", () => {
  it("keeps a settled pane and guesses the rest", () => {
    const rows = assignPanes(
      [
        item({ title: "Rodan books", pane: "other" }),
        item({ title: "Rodan books" }),
        item({ title: "Vehicle reg", who: "Rodan" }),
        item({ source: "offer", title: "Offer expires", who: "ARI Warehouse Solutions" }),
      ],
      CLIENTS,
    );
    expect(rows.map((r) => r.pane)).toEqual(["other", "clients", "other", "clients"]);
  });
  it("reads the override from tags", () => {
    expect(paneFromTags(["callback", "pane-clients"])).toBe("clients");
    expect(paneFromTags(["callback"])).toBeNull();
  });
});

describe("paneSheet", () => {
  it("puts every row and named day in exactly one pane", () => {
    const sheet = {
      now: [item({ id: "a", pane: "clients" }), item({ id: "b", pane: "other", owner: "auto" })],
      later: [
        { date: "2026-12-23", marks: ["Reminder Day"], items: [item({ id: "c", pane: "clients" })] },
        { date: "2026-12-24", marks: [], items: [item({ id: "d", pane: "other" })] },
        { date: "2026-12-28", marks: ["Late fees"], items: [] },
      ],
    };
    const clients = paneSheet(sheet, "clients");
    const other = paneSheet(sheet, "other");
    expect(clients.now.map((i) => i.id)).toEqual(["a"]);
    expect(clients.later.map((d) => d.date)).toEqual(["2026-12-23", "2026-12-28"]);
    expect(other.later.map((d) => d.date)).toEqual(["2026-12-24"]);
    expect([clients.count, clients.needYou, other.count, other.needYou]).toEqual([2, 2, 2, 1]);
  });
});

describe("foldedPanes", () => {
  it("ignores anything unknown in the cookie", () => {
    expect(foldedPanes("clients.junk")).toEqual(["clients"]);
    expect(foldedPanes(undefined)).toEqual([]);
  });
});
