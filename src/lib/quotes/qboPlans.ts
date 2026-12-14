/**
 * QuickBooks Online plans a client picks when an add-on needs a new QuickBooks file
 * (e.g. separate books for D&M Investments; Tom, 2026-12-14). They pick on the proposal so
 * we can open the file right after they sign and pay, without asking again.
 *
 * We explain; the client decides (Tom, 2026-12-14): no plan is pre-picked or marked
 * recommended. What we assume only sets the order. A real estate business most likely wants
 * profit by property (class tracking, Plus and up), so Plus is listed first; any other
 * business most likely does not, so Simple Start is first. Tags no longer give Simple Start
 * per-property reports (Intuit moved tags to custom fields from 2025-05-16).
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
export type QboBusinessKind = "real-estate" | "general";

export type QboPlan = {
  id: QboPlanId;
  name: string;
  listPrice: number;
  /** When to choose it, in the client's terms. */
  chooseIf: string;
  points: string[];
};

const PLANS: Record<QboBusinessKind, Record<QboPlanId, QboPlan>> = {
  "real-estate": {
    plus: {
      id: "plus",
      name: "QuickBooks Online Plus",
      listPrice: 140,
      chooseIf: "Choose Plus if you want to see how each property is doing on its own.",
      points: [
        "A separate profit and loss for each property",
        "Budgets you can compare against",
        "Up to 5 logins, plus our team",
      ],
    },
    "simple-start": {
      id: "simple-start",
      name: "QuickBooks Online Simple Start",
      listPrice: 38,
      chooseIf: "Choose Simple Start if one set of numbers for all your properties together is enough.",
      points: [
        "Profit and loss for all properties together",
        "Everything your CPA needs at tax time",
        "1 login, plus our team",
      ],
    },
  },
  general: {
    "simple-start": {
      id: "simple-start",
      name: "QuickBooks Online Simple Start",
      listPrice: 38,
      chooseIf: "Choose Simple Start if one set of numbers for the whole business is enough.",
      points: [
        "Profit and loss for the whole business",
        "Everything your CPA needs at tax time",
        "1 login, plus our team",
      ],
    },
    plus: {
      id: "plus",
      name: "QuickBooks Online Plus",
      listPrice: 140,
      chooseIf: "Choose Plus if you want profit and loss by location, department or job.",
      points: [
        "Profit and loss by location, department or job",
        "Budgets you can compare against",
        "Up to 5 logins, plus our team",
      ],
    },
  },
};

/** The plans in the order shown: Plus first for a real estate business, else Simple Start. */
export function qboPlansFor(kind: QboBusinessKind): QboPlan[] {
  const plans = PLANS[kind];
  return kind === "real-estate" ? [plans.plus, plans["simple-start"]] : [plans["simple-start"], plans.plus];
}

export function isQboPlanId(value: unknown): value is QboPlanId {
  return value === "simple-start" || value === "plus";
}

export function qboPlan(id: QboPlanId, kind: QboBusinessKind = "general"): QboPlan {
  return PLANS[kind][id];
}

/** "Simple Start" or "Plus". */
export function qboPlanShortName(id: QboPlanId): string {
  return id === "plus" ? "Plus" : "Simple Start";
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
