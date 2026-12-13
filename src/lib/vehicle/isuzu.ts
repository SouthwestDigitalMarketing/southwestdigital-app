/** The Isuzu tab (Tom, 2026-12-12): the Rodeo we own, its upkeep, repairs and upgrades. Pure; no database. */

export const ISUZU_KEY = "isuzu-rodeo";

export const ISUZU_VEHICLE = {
  key: ISUZU_KEY,
  name: "Isuzu Rodeo",
  description: "2001 Isuzu Rodeo LS · 3.2L V6 · automatic · 2WD",
  // Tom, 2026-12-12 (for the Kelley Blue Book value).
  mileage: 158000,
  mileageAt: "2026-12-12",
};

export type VehicleKind = "maintenance" | "repair" | "upgrade";

export const KIND_PATH: Record<VehicleKind, string> = { maintenance: "maintenance", repair: "repairs", upgrade: "upgrades" };

export const REPAIR_STATUSES = ["To do", "Waiting", "In progress", "Done"] as const;
export const UPGRADE_STATUSES = ["Idea", "Planned", "In progress", "Done"] as const;

export function statusesFor(kind: VehicleKind): readonly string[] {
  if (kind === "repair") return REPAIR_STATUSES;
  if (kind === "upgrade") return UPGRADE_STATUSES;
  return [];
}

export type ItemSeed = {
  kind: VehicleKind;
  slug: string;
  title: string;
  status?: string;
  summary?: string;
  notes?: string;
  intervalMonths?: number;
  intervalMiles?: number;
};

const TYPICAL = "Typical interval, not yet checked against the 2001 Rodeo owner's manual. Change it here once checked.";

/** Rows each tab starts with. Facts from the All Thing page entities/isuzu-rodeo.md. */
export const ISUZU_SEED: ItemSeed[] = [
  { kind: "maintenance", slug: "oil", title: "Oil and filter", intervalMonths: 6, intervalMiles: 5000, notes: TYPICAL },
  { kind: "maintenance", slug: "tire-rotation", title: "Tire rotation", intervalMiles: 7500, notes: TYPICAL },
  { kind: "maintenance", slug: "air-filter", title: "Engine air filter", intervalMiles: 15000, notes: TYPICAL },
  { kind: "maintenance", slug: "transmission-fluid", title: "Transmission fluid", intervalMiles: 30000, notes: `${TYPICAL} This model has no transmission dipstick.` },
  { kind: "maintenance", slug: "coolant", title: "Coolant", intervalMonths: 24, intervalMiles: 30000, notes: `${TYPICAL} Radiator already replaced (it kept overheating).` },
  { kind: "maintenance", slug: "brake-fluid", title: "Brake fluid", intervalMonths: 24, notes: TYPICAL },
  { kind: "maintenance", slug: "wipers", title: "Wiper blades", intervalMonths: 12, notes: "Probably need replacing now." },
  { kind: "maintenance", slug: "timing-belt", title: "Timing belt", notes: "3.2L V6 (6VD1) has a timing belt. Interval not set yet: check the owner's manual." },
  { kind: "maintenance", slug: "registration", title: "Registration renewal", intervalMonths: 12, notes: "Texas registration. Runbook: ripley ~/rodeo-renewal-runbook.md." },

  {
    kind: "repair", slug: "trans", title: "Transmission", status: "Waiting",
    summary: "Failed late November 2026: will not shift out of first. Plan: swap in a used 4L30-E ourselves.",
    notes: "Next: fluid test with the pump. Candidate: Huntsville Salvage, stock K33100 (2000 Rodeo 3.2 auto), 936-293-8000; emailed HuntsvilleATS@gmail.com 2026-12-12. Backup: Callahan Auto Parts, Mesquite, 2001 Passport 4x2, $1,000, tested, 60-day warranty. Full list: All Thing entities/isuzu-rodeo.md.",
  },
  { kind: "repair", slug: "brakes", title: "Brakes", status: "To do", summary: "Front passenger side brakes poorly: broken caliper slide pin. The front driver's side pad wears out too fast." },
  { kind: "repair", slug: "tires", title: "Tires", status: "To do", summary: "Front tires badly need replacing." },
  { kind: "repair", slug: "lights", title: "Lights", status: "To do", summary: "Tail lights go out too often, possibly a wiring problem." },
  { kind: "repair", slug: "seatbelt", title: "Seatbelt", status: "To do", summary: "Driver's side: the plastic seatbelt cover by the door frame has come loose." },

  { kind: "upgrade", slug: "wrap", title: "Wrap", status: "Idea", summary: "Marketing wrap." },
  { kind: "upgrade", slug: "aircon", title: "Air conditioning", status: "Idea" },
  { kind: "upgrade", slug: "privacy", title: "Privacy", status: "Idea" },
  { kind: "upgrade", slug: "storage", title: "Storage", status: "Idea" },
];

export type DueState = "overdue" | "soon" | "ok" | "unknown" | "no-interval";

export type DueInput = {
  intervalMonths: number | null;
  intervalMiles: number | null;
  lastDoneAt: Date | null;
  lastDoneMiles: number | null;
};

export type Due = { state: DueState; date: Date | null; miles: number | null };

const SOON_DAYS = 30;
const SOON_MILES = 500;

function addMonths(date: Date, months: number) {
  const d = new Date(date);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d;
}

/** When a maintenance item is next due, by date and/or miles, and how close that is. Whichever comes first wins. */
export function nextDue(item: DueInput, mileage: number | null, today: Date): Due {
  if (!item.intervalMonths && !item.intervalMiles) return { state: "no-interval", date: null, miles: null };
  const date = item.intervalMonths && item.lastDoneAt ? addMonths(item.lastDoneAt, item.intervalMonths) : null;
  const miles = item.intervalMiles && item.lastDoneMiles != null ? item.lastDoneMiles + item.intervalMiles : null;
  if (!date && miles == null) return { state: "unknown", date: null, miles: null };

  const days = date ? Math.floor((date.getTime() - today.getTime()) / 86_400_000) : null;
  const left = miles != null && mileage != null ? miles - mileage : null;
  if ((days != null && days < 0) || (left != null && left < 0)) return { state: "overdue", date, miles };
  if ((days != null && days <= SOON_DAYS) || (left != null && left <= SOON_MILES)) return { state: "soon", date, miles };
  return { state: "ok", date, miles };
}

const ORDER: Record<DueState, number> = { overdue: 0, soon: 1, unknown: 2, ok: 3, "no-interval": 4 };

/** Most urgent first; ties keep their seeded order. */
export function byUrgency<T extends { due: Due; position: number }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => ORDER[a.due.state] - ORDER[b.due.state] || (a.due.date?.getTime() ?? Infinity) - (b.due.date?.getTime() ?? Infinity) || a.position - b.position);
}

export function formatMiles(n: number | null | undefined) {
  return n == null ? "" : `${n.toLocaleString("en-US")} mi`;
}

export function intervalLabel(item: { intervalMonths: number | null; intervalMiles: number | null }) {
  const parts = [];
  if (item.intervalMiles) parts.push(formatMiles(item.intervalMiles));
  if (item.intervalMonths) parts.push(item.intervalMonths === 12 ? "1 year" : item.intervalMonths % 12 === 0 ? `${item.intervalMonths / 12} years` : `${item.intervalMonths} months`);
  return parts.length ? `Every ${parts.join(" or ")}` : "Not set";
}

/**
 * The one broad line an Isuzu item gets on the Run Sheet (Tom, 2026-12-13: "the runsheet item
 * should just be broad, like 'replace isuzu transmission'"); the details stay in the Isuzu tab.
 */
const RUN_SHEET_TITLES: Record<string, string> = {
  "repair/trans": "Replace Isuzu transmission",
  "repair/brakes": "Fix Isuzu brakes",
  "repair/tires": "Replace Isuzu front tires",
  "repair/lights": "Fix Isuzu tail lights",
  "repair/seatbelt": "Fix Isuzu seatbelt cover",
};

export function runSheetTitle(item: { kind: string; slug: string; title: string }): string {
  const named = RUN_SHEET_TITLES[`${item.kind}/${item.slug}`];
  if (named) return named;
  if (item.kind === "maintenance") return `Isuzu: ${item.title} due`;
  if (item.kind === "upgrade") return `Isuzu upgrade: ${item.title}`;
  return `Isuzu repair: ${item.title}`;
}

/**
 * Which Isuzu items are to-dos for the Run Sheet: open repairs, upgrades that are Planned or In
 * progress (an Idea is not a to-do yet), and maintenance that is due soon or overdue.
 */
export function onRunSheet(item: { kind: string; status: string }, due: Due | null): boolean {
  if (item.kind === "repair") return item.status !== "Done";
  if (item.kind === "upgrade") return item.status === "Planned" || item.status === "In progress";
  return due?.state === "overdue" || due?.state === "soon";
}
