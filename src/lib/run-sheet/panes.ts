import { byPriorityThenAge, type RunItem, type RunSheet } from "./build";

/**
 * The Run Sheet's two panes (Tom, 2026-12-21): work for clients on one side, everything else on the
 * other. Client duties and unpaid client invoices are client work by nature. Tasks, offers and agent
 * rows are free text, so they are client work when they name a known client (one on Operations, or
 * one we have invoiced). A tag on a task, set from its page, overrules the guess.
 */
export const PANES = ["clients", "other"] as const;
export type Pane = (typeof PANES)[number];
export const PANE_LABEL: Record<Pane, string> = { clients: "Clients", other: "Everything else" };

/** Task tags that put a task in a pane whatever its title says. */
export const PANE_TAG: Record<Pane, string> = { clients: "pane-clients", other: "pane-other" };

export function isPane(value: unknown): value is Pane {
  return typeof value === "string" && (PANES as readonly string[]).includes(value);
}

export function paneFromTags(labels: string[]): Pane | null {
  return PANES.find((pane) => labels.includes(PANE_TAG[pane])) ?? null;
}

/** Words in a client's name that do not tell one client from another. */
const GENERIC = new Set("the and of a an llc inc co corp ltd company group personal properties services service solutions".split(" "));

/** The words that tell one client from another. */
export const nameWords = (text: string) =>
  text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w && !GENERIC.has(w));

/**
 * True when the text names one of the clients, by whole words: two of the name's own words, or its
 * only one ("Rodan Properties, LLC" -> "rodan"). One word of a longer name is not enough: "anytime"
 * alone is not Anytime Pilot Car.
 */
export function namesClient(text: string, clients: string[]): boolean {
  const said = new Set(nameWords(text));
  return clients.some((client) => {
    const name = [...new Set(nameWords(client))];
    if (name.length === 0) return false;
    return name.filter((w) => said.has(w)).length >= Math.min(2, name.length);
  });
}

/** One name per client: QuickBooks may bill "ARI Warehouse Solutions Cleanup" for ARI Warehouse Solutions. */
export function knownClients(operations: string[], invoiced: string[]): string[] {
  const known = [...new Set(operations)];
  for (const name of invoiced) if (!namesClient(name, known)) known.push(name);
  return known;
}

/** Names the clients of each row that does not list its own, and settles the pane of the unplaced ones. */
export function assignPanes(items: RunItem[], known: string[]): RunItem[] {
  return items.map((item) => {
    if (item.clients.length > 0) return item;
    const billed = item.source === "offer" || item.source === "invoice";
    const text = billed ? `${item.title} ${item.who ?? ""}` : item.title;
    const clients = known.filter((name) => namesClient(text, [name])).map((name) => ({ name, dueOn: item.dueOn }));
    return { ...item, clients, pane: item.pane ?? (clients.length > 0 ? "clients" : "other") };
  });
}

export type PaneSheet = Pick<RunSheet, "now" | "later"> & { pane: Pane; count: number; needYou: number };

/** One pane's rows, in the sheet's own order. A day stays if it has rows or a mark of this pane. */
export function paneSheet(sheet: Pick<RunSheet, "now" | "later">, pane: Pane): PaneSheet {
  const mine = (items: RunItem[]) => items.filter((item) => (item.pane ?? "other") === pane);
  const now = mine(sheet.now);
  const later = sheet.later
    .map((day) => ({ ...day, items: mine(day.items) }))
    // A day's name (Reminder Day, Late fees) goes wherever the day has rows. With no rows at all it
    // still shows once, under Clients, since the named days are about clients.
    .map((day, i) => ({ ...day, marks: day.items.length || (pane === "clients" && !sheet.later[i].items.length) ? day.marks : [] }))
    .filter((day) => day.items.length > 0 || day.marks.length > 0);
  const all = [...now, ...later.flatMap((day) => day.items)];
  return { pane, now, later, count: all.length, needYou: all.filter((item) => item.owner === "you").length };
}

/** The clients with something in the pane, by name, with how many rows each has. */
export function clientChoices(rows: PaneSheet): Array<{ name: string; count: number }> {
  const counts = new Map<string, number>();
  for (const item of [...rows.now, ...rows.later.flatMap((day) => day.items)]) {
    for (const { name } of item.clients) counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
}

/** One client's rows. A grouped row ("6 clients") becomes this client's own, with its due day; the header names it. */
export function onlyClient(rows: PaneSheet, client: string): PaneSheet {
  const pick = (items: RunItem[]) =>
    items.flatMap((item) => {
      const own = item.clients.find((c) => c.name === client);
      if (!own) return [];
      return [item.source === "duty" ? { ...item, who: null, dueOn: own.dueOn, since: own.dueOn } : item];
    });
  const picked = pick(rows.now);
  const now = [
    ...picked.filter((item) => item.source === "agent"),
    ...picked.filter((item) => item.source !== "agent").sort(byPriorityThenAge),
  ];
  const later = rows.later
    .map((day) => ({
      ...day,
      items: pick(day.items),
      // Another client's offer is not this client's day.
      marks: day.marks.filter((mark) => !mark.endsWith(" offer expires") || namesClient(mark, [client])),
    }))
    .filter((day) => day.items.length > 0);
  const all = [...now, ...later.flatMap((day) => day.items)];
  return { pane: rows.pane, now, later, count: all.length, needYou: all.filter((item) => item.owner === "you").length };
}

/** Which pane is folded (never both), kept in a cookie so the server draws it right the first time. */
export const FOLD_COOKIE = "run-sheet-folded";

export function foldedPane(cookie: string | undefined): Pane | null {
  return isPane(cookie) ? cookie : null;
}
