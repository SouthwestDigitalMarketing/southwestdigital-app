import type { RunItem, RunSheet } from "./build";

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

const words = (text: string) =>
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
  const said = new Set(words(text));
  return clients.some((client) => {
    const name = [...new Set(words(client))];
    if (name.length === 0) return false;
    return name.filter((w) => said.has(w)).length >= Math.min(2, name.length);
  });
}

/** Settles the pane of the free-text rows that no tag has placed. */
export function assignPanes(items: RunItem[], clients: string[]): RunItem[] {
  return items.map((item) => ({
    ...item,
    pane: item.pane ?? (namesClient(`${item.title} ${item.source === "offer" ? (item.who ?? "") : ""}`, clients) ? "clients" : "other"),
  }));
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

/** Which panes are folded, kept in a cookie so the server draws them right the first time. */
export const FOLD_COOKIE = "run-sheet-folded";

export function foldedPanes(cookie: string | undefined): Pane[] {
  return (cookie ?? "").split(".").filter(isPane);
}
