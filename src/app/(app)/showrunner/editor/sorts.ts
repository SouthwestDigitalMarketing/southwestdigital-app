/** The published videos' sort options (Tom, 2026-12-06). The first is the default. */
export const SORTS = [
  { id: "newest", label: "Newest first" },
  { id: "best", label: "Best performing" },
  { id: "oldest", label: "Oldest first" },
  { id: "most-views", label: "Most views" },
  { id: "fewest-views", label: "Fewest views" },
  { id: "best-score", label: "Highest score" },
  { id: "worst-score", label: "Lowest score" },
  { id: "title", label: "Title A to Z" },
] as const;

export type SortId = (typeof SORTS)[number]["id"];

export function parseSort(value: unknown): SortId {
  return SORTS.find((sort) => sort.id === value)?.id ?? SORTS[0].id;
}

export type SortRow = { at: string | null; views: number | null; score: number | null; performance?: number | null; title: string; order: number };

/** Missing numbers and dates sort last either way; ties keep the list's own order (newest film first). */
export function sortRows<T extends SortRow>(rows: T[], sort: SortId): T[] {
  const last = (a: number | string | null, b: number | string | null, dir: 1 | -1) =>
    a === null && b === null ? 0 : a === null ? 1 : b === null ? -1 : a < b ? -dir : a > b ? dir : 0;
  const by: Record<SortId, (a: T, b: T) => number> = {
    newest: (a, b) => last(a.at, b.at, -1),
    best: (a, b) => last(a.performance ?? null, b.performance ?? null, -1),
    oldest: (a, b) => last(a.at, b.at, 1),
    "most-views": (a, b) => last(a.views, b.views, -1),
    "fewest-views": (a, b) => last(a.views, b.views, 1),
    "best-score": (a, b) => last(a.score, b.score, -1),
    "worst-score": (a, b) => last(a.score, b.score, 1),
    title: (a, b) => a.title.localeCompare(b.title, "en-US", { sensitivity: "base" }),
  };
  return [...rows].sort((a, b) => by[sort](a, b) || a.order - b.order);
}
