import { describe, expect, it } from "vitest";
import type { RunItem } from "./build";
import { applyPriorities, dueBucket, fingerprint, needsJudging, priorityTarget, rulePriority, type PriorityRow } from "./priority";

const today = "2026-12-13";
const now = new Date("2026-12-13T18:00:00Z");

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

function row(over: Partial<PriorityRow>): PriorityRow {
  return { target: "task-1", priority: "high", setBy: "agent", reason: "Client waiting.", fingerprint: null, changedAt: now, previous: "normal", ...over };
}

describe("priorityTarget", () => {
  it("is the kind for duties, the item otherwise, nothing for agent rows", () => {
    expect(priorityTarget(item({ source: "duty", id: "duty-x", kind: "duty:monthly-close" }))).toBe("duty:monthly-close");
    expect(priorityTarget(item({ source: "invoice", id: "inv-9", kind: "invoice:unpaid" }))).toBe("inv-9");
    expect(priorityTarget(item({ source: "agent", id: "agent-x", kind: null }))).toBeNull();
  });
});

describe("rulePriority", () => {
  it("big three, offers about to expire, long overdue", () => {
    expect(rulePriority(item({ priority: "urgent" }), today)?.priority).toBe("urgent");
    expect(rulePriority(item({ source: "offer", id: "offer-1", dueOn: "2026-12-14" }), today)).toEqual({
      priority: "urgent",
      reason: "Offer expires tomorrow.",
    });
    expect(rulePriority(item({ source: "offer", id: "offer-1", dueOn: "2026-12-16" }), today)?.priority).toBe("high");
    expect(rulePriority(item({ dueOn: "2026-10-22", state: "overdue" }), today)?.priority).toBe("high");
    expect(rulePriority(item({ dueOn: "2026-12-01", state: "overdue" }), today)).toBeNull();
  });
});

describe("applyPriorities", () => {
  const apply = (it: RunItem, rows: PriorityRow[], legacy: Array<[string, string | null]> = []) =>
    applyPriorities([it], new Map(rows.map((r) => [r.target, r])), new Map(legacy), today, now)[0];

  it("Tom beats the agent, the agent beats the rules, rules beat the default", () => {
    const late = item({ dueOn: "2026-10-01", state: "overdue" });
    expect(apply(late, [row({ setBy: "tom", priority: "low" })])).toMatchObject({ priority: "low", prioritySetBy: "tom" });
    expect(apply(late, [row({ priority: "urgent" })])).toMatchObject({ priority: "urgent", prioritySetBy: "agent", priorityReason: "Client waiting." });
    expect(apply(late, [])).toMatchObject({ priority: "high", prioritySetBy: "rules" });
    expect(apply(item({}), [])).toMatchObject({ priority: "normal", prioritySetBy: "default" });
  });

  it("an older per-kind choice from Sort still counts as Tom's, over the agent", () => {
    expect(apply(item({}), [row({ priority: "urgent" })], [["task:1", "low"]])).toMatchObject({ priority: "low", prioritySetBy: "tom" });
  });

  it("marks agent moves from the last day, up or down", () => {
    expect(apply(item({}), [row({ priority: "urgent", previous: "normal" })]).priorityMoved).toBe("up");
    expect(apply(item({}), [row({ priority: "low", previous: "high" })]).priorityMoved).toBe("down");
    expect(apply(item({}), [row({ changedAt: new Date("2026-12-11T00:00:00Z") })]).priorityMoved).toBeNull();
  });
});

describe("needsJudging", () => {
  it("never Tom's, always on a full pass, otherwise only when the item changed", () => {
    const it = item({ title: "Call Bill" });
    const fp = fingerprint(it, today);
    expect(needsJudging(it, row({ setBy: "tom" }), today, true)).toBe(false);
    expect(needsJudging({ ...it, prioritySetBy: "tom" }, undefined, today, true)).toBe(false);
    expect(needsJudging(it, undefined, today, false)).toBe(true);
    expect(needsJudging(it, row({ fingerprint: fp }), today, false)).toBe(false);
    expect(needsJudging(it, row({ fingerprint: fp }), today, true)).toBe(true);
    expect(needsJudging({ ...it, detail: "New note" }, row({ fingerprint: fp }), today, false)).toBe(true);
  });

  it("a new day only counts as a change when it crosses a due step", () => {
    const it = item({ dueOn: "2026-12-20" });
    expect(fingerprint(it, "2026-12-13")).toBe(fingerprint(it, "2026-12-14"));
    expect(fingerprint(it, "2026-12-13")).not.toBe(fingerprint(it, "2026-12-17"));
    expect(dueBucket("2026-12-13", today)).toBe("today");
    expect(dueBucket("2026-11-01", today)).toBe("late>30");
  });
});
