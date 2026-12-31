import { createHash } from "node:crypto";
import { isPriority, type Priority, type RunItem } from "./build";

/**
 * Ongoing prioritization (Tom, 2026-12-13): an agent on ripley keeps the Run Sheet prioritized,
 * looking again only at items that changed (every 5 minutes) plus a full pass each morning.
 * Tom's own choice always wins and locks the item.
 *
 * Who decides an item's priority, first match wins:
 *   1. Tom (RunSheetPriority setBy "tom", or a legacy RunSheetKind.priority he set from Sort)
 *   2. the agent (RunSheetPriority setBy "agent", with a reason)
 *   3. rules (no AI): big-three tasks, offers about to expire, long overdue
 *   4. Normal
 *
 * Recurring duties are prioritized per kind ("duty:monthly-close"); everything else per item.
 */

export type PrioritySetBy = "tom" | "agent" | "rules" | "default";

export type PriorityRow = {
  target: string;
  priority: string;
  setBy: string;
  reason: string;
  fingerprint: string | null;
  changedAt: Date;
  previous: string | null;
};

/** Where an item's priority is kept: the kind for recurring duties, the item itself otherwise. */
export function priorityTarget(item: Pick<RunItem, "source" | "id" | "kind">): string | null {
  // A client waiting on a reply is always Urgent (Tom, 2026-12-31); no agent or rule moves it.
  if (item.source === "agent" || item.source === "comms" || !item.kind) return null;
  return item.source === "duty" ? item.kind : item.id;
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

const RANK: Record<Priority, number> = { urgent: 0, high: 1, normal: 2, low: 3 };

/** The higher (more urgent) of two priorities. */
function higher(a: Priority, b: Priority): Priority {
  return RANK[a] <= RANK[b] ? a : b;
}

/**
 * The no-AI rules, worked out fresh on every page load. `item.priority` comes in as the source's
 * own default (Normal, or Urgent for a pipe big-three task).
 */
export function rulePriority(item: RunItem, today: string): { priority: Priority; reason: string } | null {
  if (item.priority === "urgent" && item.source === "task") {
    return { priority: "urgent", reason: "One of your big three in pipe." };
  }
  if (item.source === "offer" && item.dueOn) {
    const left = daysBetween(today, item.dueOn);
    if (left <= 1) return { priority: "urgent", reason: left <= 0 ? "Offer expires today." : "Offer expires tomorrow." };
    if (left <= 3) return { priority: "high", reason: `Offer expires in ${left} days.` };
  }
  if (item.dueOn && item.state === "overdue" && daysBetween(item.dueOn, today) > 30) {
    return { priority: higher(item.priority, "high"), reason: `Over 30 days late (due ${item.dueOn}).` };
  }
  return null;
}

/** Days late or ahead in coarse steps, so a new step (not every new day) counts as a change. */
export function dueBucket(dueOn: string | null, today: string): string {
  if (!dueOn) return "none";
  const ahead = daysBetween(today, dueOn);
  if (ahead < -30) return "late>30";
  if (ahead < -7) return "late8-30";
  if (ahead < 0) return "late1-7";
  if (ahead === 0) return "today";
  if (ahead <= 3) return "soon1-3";
  if (ahead <= 7) return "soon4-7";
  return "later";
}

/** What the agent judged: a different fingerprint means the item changed and needs another look. */
export function fingerprint(item: RunItem, today: string): string {
  const facts = [
    item.source,
    item.title,
    item.who ?? "",
    item.owner,
    item.state,
    item.dueOn ?? "",
    dueBucket(item.dueOn, today),
    item.detail ?? "",
    item.agent?.status ?? "",
  ].join("\u0000");
  return createHash("sha256").update(facts).digest("hex").slice(0, 32);
}

/** Should the agent look at this item now? Never at Tom's; always on a full pass; else when it changed. */
export function needsJudging(item: RunItem, row: PriorityRow | undefined, today: string, full: boolean): boolean {
  if (!priorityTarget(item)) return false;
  // Tom's, including a per-kind choice from the old Sort (applyPriorities marks those "tom" too).
  if (row?.setBy === "tom" || item.prioritySetBy === "tom") return false;
  if (full || !row) return true;
  return row.fingerprint !== fingerprint(item, today);
}

const MOVED_HOURS = 24;

/**
 * Settles each row's priority, who set it and why, and whether the agent moved it in the last
 * day. `legacyKind` is a RunSheetKind.priority Tom set from Sort before per-item priority existed.
 */
export function applyPriorities(
  items: RunItem[],
  rows: Map<string, PriorityRow>,
  legacyKind: Map<string, string | null>,
  today: string,
  now: Date,
): RunItem[] {
  return items.map((item) => {
    const target = priorityTarget(item);
    if (!target) return item;
    const row = rows.get(target);
    if (row && isPriority(row.priority) && row.setBy === "tom") {
      return { ...item, priority: row.priority, prioritySetBy: "tom", priorityReason: row.reason, priorityMoved: null };
    }
    // A priority Tom set from Sort before per-item priority existed still counts as his.
    const legacy = item.kind ? legacyKind.get(item.kind) : null;
    if (isPriority(legacy)) {
      return { ...item, priority: legacy, prioritySetBy: "tom", priorityReason: "", priorityMoved: null };
    }
    if (row && isPriority(row.priority) && row.setBy === "agent") {
      const recent = now.getTime() - row.changedAt.getTime() < MOVED_HOURS * 3_600_000;
      const moved =
        recent && isPriority(row.previous) && row.previous !== row.priority
          ? RANK[row.priority] < RANK[row.previous]
            ? "up"
            : "down"
          : null;
      return { ...item, priority: row.priority, prioritySetBy: "agent", priorityReason: row.reason, priorityMoved: moved };
    }
    const rule = rulePriority(item, today);
    if (rule) return { ...item, priority: rule.priority, prioritySetBy: "rules", priorityReason: rule.reason, priorityMoved: null };
    return { ...item, priority: "normal", prioritySetBy: "default", priorityReason: "", priorityMoved: null };
  });
}
