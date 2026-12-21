import { describe, expect, it } from "vitest";
import type { RunItem } from "./build";
import { assignPanes, clientChoices, foldedPane, knownClients, namesClient, onlyClient, paneFromTags, paneSheet } from "./panes";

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
    clients: [],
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

describe("client filter", () => {
  const rows = paneSheet(
    {
      now: [
        item({ id: "feeds", source: "duty", pane: "clients", who: "2 clients", dueOn: "2026-12-07", since: "2026-12-07",
          clients: [{ name: "Arnett", dueOn: "2026-12-07" }, { name: "Rodan", dueOn: "2026-12-14" }] }),
        item({ id: "call", pane: "clients", who: "Bookkeeping Conroe", dueOn: "2026-12-10", since: "2026-12-10", clients: [{ name: "Rodan", dueOn: "2026-12-10" }] }),
        item({ id: "moved-by-hand", pane: "clients" }),
      ],
      later: [
        { date: "2026-12-23", marks: ["Reminder Day", "Arnett offer expires"], items: [item({ id: "rem", source: "duty", pane: "clients", clients: [{ name: "Rodan", dueOn: "2026-12-23" }] })] },
        { date: "2026-12-28", marks: ["Late fees"], items: [] },
      ],
    },
    "clients",
  );
  it("lists clients with a row", () => {
    expect(clientChoices(rows)).toEqual([{ name: "Arnett", count: 1 }, { name: "Rodan", count: 3 }]);
  });
  it("shows only that client, with its own due day on grouped rows, oldest first", () => {
    const rodan = onlyClient(rows, "Rodan");
    expect(rodan.now.map((i) => [i.id, i.who, i.dueOn])).toEqual([
      ["call", "Bookkeeping Conroe", "2026-12-10"],
      ["feeds", null, "2026-12-14"],
    ]);
    expect(rodan.later.map((d) => [d.date, d.marks])).toEqual([["2026-12-23", ["Reminder Day"]]]);
    expect(rodan.count).toBe(3);
  });
  it("one name per client across Operations and QuickBooks", () => {
    const known = knownClients(["ARI WAREHOUSE SOLUTIONS"], ["ARI Warehouse Solutions Cleanup", "George Alexander LLC"]);
    expect(known).toEqual(["ARI WAREHOUSE SOLUTIONS", "George Alexander LLC"]);
    const [row] = assignPanes([item({ source: "invoice", pane: "clients", who: "ARI Warehouse Solutions Cleanup" })], known);
    expect(row.clients.map((c) => c.name)).toEqual(["ARI WAREHOUSE SOLUTIONS"]);
  });
});

describe("foldedPane", () => {
  it("ignores anything unknown in the cookie", () => {
    expect(foldedPane("clients")).toBe("clients");
    expect(foldedPane("clients.other")).toBeNull();
    expect(foldedPane(undefined)).toBeNull();
  });
});
