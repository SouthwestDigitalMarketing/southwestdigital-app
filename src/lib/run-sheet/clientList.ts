import type { Priority, RunItem, RunOwner, RunSheet, RunState } from "./build";
import { nameWords, onlyClient, paneSheet, type PaneSheet } from "./panes";

/**
 * One client's Run Sheet as plain rows, for `/runsheet` in that client's Herdr workspace
 * (Tom, 2026-12-21; All Thing sops/sop-runsheet.md). Same rows as the Clients filter on screen,
 * except that a duty open in several states or on several days is one row with all its open days.
 */
export type ListRow = {
  /** What to report against: "duty:<id>" or "task:<number>"; anything else is read-only (its own id). */
  ref: string;
  title: string;
  owner: RunOwner;
  priority: Priority;
  dueOn: string | null;
  state: RunState;
  /** Duties: every open due day, oldest first. */
  periods: string[];
  /** The last report on it, or a task's instructions and notes. */
  note: string | null;
  sop: string | null;
};

/**
 * The client a workspace or folder name means: the same name, else the only one that holds all of
 * its words ("Anytime Pilot Car" -> "Anytime Pilot Car LLC", "rodan" -> "RODAN PROPERTIES, LLC").
 */
export function matchClient(asked: string, known: string[]): { name: string } | { matches: string[] } {
  const want = [...new Set(nameWords(asked))];
  if (want.length === 0) return { matches: [] };
  const holds = known.filter((name) => want.every((w) => nameWords(name).includes(w)));
  const same = holds.filter((name) => new Set(nameWords(name)).size === want.length);
  if (same.length === 1) return { name: same[0] };
  return holds.length === 1 ? { name: holds[0] } : { matches: holds };
}

const WORST: RunState[] = ["blocked", "overdue", "due", "waiting", "scheduled"];

export function listRows(items: RunItem[], client: string | null): ListRow[] {
  const rows = new Map<string, ListRow>();
  for (const item of items) {
    if (item.source === "agent") continue;
    const own = item.clients.find((c) => c.name === client);
    const isDuty = item.source === "duty";
    const ref = item.kind && (isDuty || item.source === "task") ? item.kind : item.id;
    const row: ListRow = {
      ref,
      title: item.title,
      owner: item.owner,
      priority: item.priority,
      dueOn: item.dueOn,
      state: item.state,
      periods: isDuty ? (own?.periods ?? (item.dueOn ? [item.dueOn] : [])) : [],
      note: isDuty ? (own?.note ?? null) : item.detail,
      sop: item.sop?.path ?? null,
    };
    const before = rows.get(ref);
    if (!before) {
      rows.set(ref, row);
      continue;
    }
    before.periods = [...new Set([...before.periods, ...row.periods])].sort();
    before.dueOn = before.periods[0] ?? before.dueOn;
    if (WORST.indexOf(row.state) < WORST.indexOf(before.state)) before.state = row.state;
    if (row.owner === "you") before.owner = "you";
    before.note ??= row.note;
  }
  return [...rows.values()];
}

export function listSheet(sheet: Pick<RunSheet, "now" | "later">, client: string | null) {
  let rows: PaneSheet = paneSheet(sheet, client ? "clients" : "other");
  if (client) rows = onlyClient(rows, client);
  return {
    now: listRows(rows.now, client),
    // One line per duty per day: what is coming is not merged.
    later: rows.later.flatMap((day) => listRows(day.items, client)),
  };
}

