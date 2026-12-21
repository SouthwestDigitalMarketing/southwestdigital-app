import { describe, expect, it } from "vitest";
import { agentKind, arrange, attachAgents, monthBounds, sameJob, type LiveAgent, type RunItem } from "./build";

function item(over: Partial<RunItem>): RunItem {
  return {
    id: over.id ?? "task-1",
    source: "task",
    title: "Row",
    who: null,
    owner: "auto",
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
    since: over.dueOn ?? null,
    detail: null,
    agent: null,
    ...over,
  };
}

function agent(over: Partial<LiveAgent>): LiveAgent {
  return { kind: "claude", name: "ummon", status: "working", title: "", paneId: "w1:p1", about: "", ...over };
}

describe("monthBounds", () => {
  it("covers the whole firm month", () => {
    expect(monthBounds("2026-12-10")).toEqual({ monthStart: "2026-12-01", monthEnd: "2026-12-31" });
    expect(monthBounds("2027-02-03")).toEqual({ monthStart: "2027-02-01", monthEnd: "2027-02-28" });
  });
});

describe("sameJob", () => {
  it("matches on two shared words, not on one common one", () => {
    expect(sameJob("Sort out pipe tag sync to SWapp", "Pipe tag sync fix")).toBe(true);
    expect(sameJob("Purchase items online", "Music: named set lists")).toBe(false);
    expect(sameJob("Reminder Day", "Music: reminder about the gig")).toBe(false);
  });
});

describe("attachAgents", () => {
  it("lights a matching row and adds unmatched working agents as rows", () => {
    const rows = attachAgents(
      [item({ id: "task-1", title: "Sort out pipe tag sync to SWapp" })],
      [
        agent({ paneId: "w1:p1", about: "pipe tag sync to SWapp" }),
        agent({ paneId: "w2:p1", kind: "codex", title: "Anytime Pilot Car closes", about: "Anytime Pilot Car closes" }),
        agent({ paneId: "w3:p1", status: "idle", title: "Old job", about: "Old job" }),
      ],
    );
    expect(rows[0].agent?.paneId).toBe("w1:p1");
    expect(rows).toHaveLength(2);
    expect(rows[1]).toMatchObject({ source: "agent", title: "Anytime Pilot Car closes", id: "agent-w2.3ap1" });
  });

  it("a blocked agent makes the row need Tom", () => {
    const [row] = attachAgents([], [agent({ status: "blocked", title: "Approve the deploy" })]);
    expect(row).toMatchObject({ owner: "you", state: "blocked" });
  });
});

describe("arrange", () => {
  it("puts due, undated and worked-on rows in Now and the rest of the month by day", () => {
    const sheet = arrange({
      today: "2026-12-10",
      marks: [
        { date: "2026-12-23", label: "Reminder Day" },
        { date: "2026-11-23", label: "Reminder Day" },
      ],
      agentsVisible: true,
      items: [
        item({ id: "a", title: "Overdue", dueOn: "2026-12-01", state: "overdue" }),
        item({ id: "b", title: "Undated" }),
        item({ id: "c", title: "Later", dueOn: "2026-12-15", state: "scheduled" }),
        item({ id: "d", title: "Next month", dueOn: "2027-01-02", state: "scheduled" }),
        item({
          id: "e",
          title: "Working ahead",
          dueOn: "2026-12-20",
          agent: { kind: "codex", name: "sol", status: "working", title: "", paneId: "p" },
        }),
      ],
    });
    expect(sheet.now.map((i) => i.id).sort()).toEqual(["a", "b", "e"]);
    expect(sheet.later.map((d) => [d.date, d.marks, d.items.map((i) => i.id)])).toEqual([
      ["2026-12-15", [], ["c"]],
      ["2026-12-23", ["Reminder Day"], []],
    ]);
    expect(sheet.counts).toMatchObject({ now: 3, later: 1, working: 1 });
  });

  it("groups Now by priority, highest first, oldest first inside a group, lone agents on top", () => {
    const sheet = arrange({
      today: "2026-12-13",
      marks: [],
      agentsVisible: true,
      items: [
        item({ id: "n-new", title: "Normal new", since: "2026-12-12" }),
        item({ id: "n-old", title: "Normal old", since: "2026-10-01" }),
        item({ id: "n-undated", title: "Normal no date", since: null }),
        item({ id: "u", title: "Urgent", priority: "urgent", since: "2026-12-13" }),
        item({ id: "l", title: "Low", priority: "low", since: "2026-01-01" }),
        item({ id: "h", title: "High", priority: "high", since: "2026-12-01" }),
        item({ id: "agent-x", source: "agent", kind: null, title: "Agent at work" }),
      ],
    });
    expect(sheet.nowGroups.map((g) => [g.key, g.items.map((i) => i.id)])).toEqual([
      ["agents", ["agent-x"]],
      ["urgent", ["u"]],
      ["high", ["h"]],
      ["normal", ["n-old", "n-new", "n-undated"]],
      ["low", ["l"]],
    ]);
    expect(sheet.now.map((i) => i.id)).toEqual(["agent-x", "u", "h", "n-old", "n-new", "n-undated", "l"]);
  });

  it("always shows the four priority groups, but the agents band only when there are agents", () => {
    const sheet = arrange({ today: "2026-12-13", marks: [], agentsVisible: true, items: [item({ id: "n" })] });
    expect(sheet.nowGroups.map((g) => [g.key, g.items.length])).toEqual([
      ["urgent", 0],
      ["high", 0],
      ["normal", 1],
      ["low", 0],
    ]);
  });

  it("orders a later day by priority", () => {
    const sheet = arrange({
      today: "2026-12-13",
      marks: [],
      agentsVisible: true,
      items: [
        item({ id: "a", title: "A normal", dueOn: "2026-12-20", state: "scheduled" }),
        item({ id: "z", title: "Z urgent", dueOn: "2026-12-20", state: "scheduled", priority: "urgent" }),
      ],
    });
    expect(sheet.later[0].items.map((i) => i.id)).toEqual(["z", "a"]);
  });
});

describe("agentKind", () => {
  it("maps CLI names to agent kinds", () => {
    expect(agentKind("claude")).toBe("claude");
    expect(agentKind("codex")).toBe("codex");
    expect(agentKind("gpt-5.6-sol")).toBe("codex");
    expect(agentKind("grok")).toBe("grok");
    expect(agentKind("opencode")).toBe("other");
  });
});
