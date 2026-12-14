/**
 * QuickBooks Online plans a client can pick when an add-on needs a new QuickBooks file
 * (e.g. separate books for D&M Investments; Tom, 2026-12-14). They pick on the proposal so
 * we can open the file right after they sign and pay, without asking again.
 *
 * Clients always pay Intuit themselves (Tom, 2026-12-14). Opened through our accountant
 * account on the client-billed "Direct discount": 30% off list for the first 12 months,
 * then list price (Intuit ProAdvisor pricing page and terms, checked 2026-12-14).
 * List prices: Simple Start $38, Plus $140 (Plus rose for renewals from 2026-08-01).
 * Update the prices and QBO_PRICES_AS_OF together when Intuit changes them.
 */
export const QBO_PRICES_AS_OF = "2026-12-14";
export const QBO_DIRECT_DISCOUNT = { percent: 30, months: 12 } as const;

export type QboPlanId = "simple-start" | "plus";

export type QboPlan = {
  id: QboPlanId;
  name: string;
  listPrice: number;
  /** Who should pick it, in the client's terms. */
  pickIf: string;
  points: string[];
};

export const QBO_PLANS: QboPlan[] = [
  {
    id: "simple-start",
    name: "QuickBooks Online Simple Start",
    listPrice: 38,
    pickIf: "Right for most owners with a few rentals.",
    points: [
      "Income and expenses tagged by property",
      "Monthly reports by property, ready for your CPA",
      "One login for you, plus our team",
    ],
  },
  {
    id: "plus",
    name: "QuickBooks Online Plus",
    listPrice: 140,
    pickIf: "Pick Plus only if you want a full profit and loss for each property, or other people need their own login.",
    points: [
      "Everything in Simple Start",
      "A full profit and loss for each property (class tracking)",
      "Budgets, and up to 5 logins",
    ],
  },
];

export const DEFAULT_QBO_PLAN: QboPlanId = "simple-start";

export function isQboPlanId(value: unknown): value is QboPlanId {
  return value === "simple-start" || value === "plus";
}

export function qboPlan(id: QboPlanId): QboPlan {
  return QBO_PLANS.find((plan) => plan.id === id) ?? QBO_PLANS[0];
}

/** The monthly price for the first 12 months with our discount. */
export function qboDiscountedPrice(plan: QboPlan): number {
  return Math.round(plan.listPrice * (100 - QBO_DIRECT_DISCOUNT.percent)) / 100;
}

/** { addOnId: planId } from a request body, keeping only known plans and selected add-ons. */
export function parseQboPlanChoices(value: unknown, selectedAddOnIds: string[]): Record<string, QboPlanId> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const allowed = new Set(selectedAddOnIds);
  const out: Record<string, QboPlanId> = {};
  for (const [addOnId, planId] of Object.entries(value as Record<string, unknown>)) {
    if (allowed.has(addOnId) && isQboPlanId(planId)) out[addOnId] = planId;
  }
  return out;
}
