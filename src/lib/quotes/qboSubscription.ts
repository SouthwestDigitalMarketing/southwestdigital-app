/**
 * Spec 10 QuickBooks-subscription pricing core (pure, no React, no prisma).
 *
 * The Intuit subscription sits BESIDE our fee, never inside it: `billed_by_us`
 * adds a pass-through monthly line (list price minus the partner discount);
 * `client_pays_intuit` is information only ("you pay Intuit directly") and
 * never enters our totals.
 *
 * Money resolution per field mirrors the Spec 02/05/09 chain: the
 * per-proposal `overrides` on the selection win, then the options-template
 * `qboSubscriptionDefaults`, then the code defaults below (US list prices,
 * last checked 2026-11-27 — see QBO_PRICES_LAST_CHECKED in
 * optionsTemplates.ts; Tom sets final amounts). Seeds deliberately omit list
 * prices so resolution falls through to these code placeholders.
 *
 * Every client-facing figure is an estimate and every label below is fixed
 * code copy — never staff free text — so the Spec 07 promise scanner (which
 * scans only staff-editable fields) ignores it. The copy avoids every
 * scanner pattern (guarantee, unlimited, same-day, tax filing, audit, CPA,
 * 24/7): a regression test below pins that no QBO string trips
 * `scanPromiseRisks`.
 *
 * Legacy rule: no `qboSubscriptions` selection on the assessment means zero
 * lines — snapshots are never re-priced, and checkouts/receipts stay
 * byte-identical.
 */

/** Intuit plan ids, cheapest first. */
export type QboPlanId = "simple_start" | "essentials" | "plus" | "advanced";

/** Who pays Intuit for the subscription. */
export type QboBilling = "client_pays_intuit" | "billed_by_us";

export interface QboSubscriptionPricingOptions {
  simpleStartMonthly: number;
  essentialsMonthly: number;
  plusMonthly: number;
  advancedMonthly: number;
  /** Partner discount percent applied to the list price when we bill the client. */
  billedByUsDiscountPct: number;
}

export type QboSubscriptionPricingKey = keyof QboSubscriptionPricingOptions;

/**
 * Editable placeholders (Tom decides final): US list, last checked
 * 2026-11-27. Simple Start $38, Essentials $85, Plus $140, Advanced $340.
 */
export const DEFAULT_QBO_SUBSCRIPTION_OPTIONS: QboSubscriptionPricingOptions = {
  simpleStartMonthly: 38,
  essentialsMonthly: 85,
  plusMonthly: 140,
  advancedMonthly: 340,
  billedByUsDiscountPct: 30,
};

/**
 * Lead ruling (Ummon): per-plan suggested user caps. The suggestion rule
 * derives its user-count thresholds from these caps instead of hard-coding
 * them: exceeding a plan's cap bumps the suggestion to the next plan up.
 */
export const QBO_PLAN_USER_CAPS: Record<QboPlanId, number> = {
  simple_start: 1,
  essentials: 3,
  plus: 5,
  advanced: 25,
};

/** Client-facing plan names (fixed copy). */
export const QBO_PLAN_LABELS: Record<QboPlanId, string> = {
  simple_start: "Simple Start",
  essentials: "Essentials",
  plus: "Plus",
  advanced: "Advanced",
};

/**
 * Per-company-file selection, keyed by company id on the assessment
 * (`assessment.qboSubscriptions`). `plan: null` means staff has not confirmed
 * a plan yet — it prices no line and renders "to confirm".
 * `userCount` / `classReporting` / `advancedNeeds` are the suggestion inputs
 * staff confirms; `payroll` is deliberately NOT an input (payroll never
 * changes the plan). Per-proposal `overrides` win over the template.
 */
export interface QboSubscriptionSelection {
  billing: QboBilling;
  plan: QboPlanId | null;
  userCount?: number;
  classReporting?: boolean;
  advancedNeeds?: boolean;
  overrides?: Partial<QboSubscriptionPricingOptions>;
}

export interface QboSuggestInput {
  inventory: boolean;
  jobTracking: boolean;
  locationsCount: number;
  classReporting: boolean;
  /** Null when staff has not entered a user count — no user bump applies. */
  userCount: number | null;
  advancedNeeds: boolean;
}

/**
 * Suggest a plan from the assessment signals. Spec order:
 * - `advancedNeeds` or users above the Plus cap → Advanced;
 * - inventory / job tracking / any Spec 02 location / class reporting, or
 *   users above the Essentials cap → Plus;
 * - users above the Simple Start cap → Essentials;
 * - otherwise Simple Start.
 * Payroll is not consulted. Thresholds come from QBO_PLAN_USER_CAPS; users
 * above the Advanced cap still suggest Advanced (the top plan).
 */
export function suggestQboPlan(input: QboSuggestInput): QboPlanId {
  const users =
    typeof input.userCount === "number" &&
    Number.isFinite(input.userCount) &&
    input.userCount > 0
      ? input.userCount
      : 0;
  if (input.advancedNeeds || users > QBO_PLAN_USER_CAPS.plus) return "advanced";
  const locations =
    typeof input.locationsCount === "number" &&
    Number.isFinite(input.locationsCount) &&
    input.locationsCount > 0
      ? input.locationsCount
      : 0;
  if (
    input.inventory ||
    input.jobTracking ||
    locations > 0 ||
    input.classReporting ||
    users > QBO_PLAN_USER_CAPS.essentials
  ) {
    return "plus";
  }
  if (users > QBO_PLAN_USER_CAPS.simple_start) return "essentials";
  return "simple_start";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function money(value: number): number {
  return Math.round(Math.max(0, value) * 100) / 100;
}

function finiteOrUndefined(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

/**
 * Storage-shape sanitizer for a raw per-proposal override or raw template
 * default: finite values >= 0 are kept, anything else stays UNSET so the
 * resolution chain falls through. The discount is clamped to 0–100 at
 * resolution (like `sanitizeBundlePricingDefaults`), not here, so a stored
 * 120 still reads as "set" and resolves to a free line rather than vanishing.
 */
export function sanitizeQboSubscriptionDefaults(
  raw: unknown,
): Partial<QboSubscriptionPricingOptions> {
  if (!isRecord(raw)) return {};
  const partial: Partial<QboSubscriptionPricingOptions> = {};
  for (const key of [
    "simpleStartMonthly",
    "essentialsMonthly",
    "plusMonthly",
    "advancedMonthly",
  ] as const) {
    const value = finiteOrUndefined(raw[key]);
    if (value !== undefined && value >= 0) partial[key] = value;
  }
  const discount = finiteOrUndefined(raw.billedByUsDiscountPct);
  if (discount !== undefined && discount >= 0) partial.billedByUsDiscountPct = discount;
  return partial;
}

/**
 * Canonical Spec 10 money resolution: the per-proposal override wins field
 * by field, then the options-template default, then the code placeholders.
 * Every pricing call site uses this; nothing hard-codes list prices.
 */
export function resolveQboSubscriptionOptions(input: {
  override?: unknown;
  template?: unknown;
}): QboSubscriptionPricingOptions {
  const override = sanitizeQboSubscriptionDefaults(input.override);
  const template = sanitizeQboSubscriptionDefaults(input.template);
  const fallback = DEFAULT_QBO_SUBSCRIPTION_OPTIONS;
  const pick = (key: keyof QboSubscriptionPricingOptions): number =>
    override[key] ?? template[key] ?? fallback[key];
  return {
    simpleStartMonthly: Math.max(0, pick("simpleStartMonthly")),
    essentialsMonthly: Math.max(0, pick("essentialsMonthly")),
    plusMonthly: Math.max(0, pick("plusMonthly")),
    advancedMonthly: Math.max(0, pick("advancedMonthly")),
    billedByUsDiscountPct: Math.min(100, Math.max(0, pick("billedByUsDiscountPct"))),
  };
}

/** List price for one plan under resolved options. */
export function qboListMonthly(
  plan: QboPlanId,
  options: QboSubscriptionPricingOptions,
): number {
  switch (plan) {
    case "simple_start":
      return options.simpleStartMonthly;
    case "essentials":
      return options.essentialsMonthly;
    case "plus":
      return options.plusMonthly;
    case "advanced":
      return options.advancedMonthly;
  }
}

/**
 * What the client pays us per month for one plan: the list price minus the
 * partner discount (`client_pays_intuit` is information only — charged 0).
 */
export function qboChargedMonthly(
  plan: QboPlanId,
  billing: QboBilling,
  options: QboSubscriptionPricingOptions,
): number {
  if (billing !== "billed_by_us") return 0;
  return money(
    qboListMonthly(plan, options) * (1 - options.billedByUsDiscountPct / 100),
  );
}

function isPlanId(value: unknown): value is QboPlanId {
  return (
    value === "simple_start" ||
    value === "essentials" ||
    value === "plus" ||
    value === "advanced"
  );
}

/**
 * Tolerant like `normalizeCompanyBundle`: accepts a full selection record;
 * junk anywhere (including the whole input) normalizes to an unconfirmed
 * selection (plan null, client pays Intuit). Unknown extra keys are dropped;
 * `overrides` is sanitized and omitted when empty so snapshots stay clean.
 */
export function normalizeQboSubscriptionSelection(
  raw: unknown,
): QboSubscriptionSelection {
  const record = isRecord(raw) ? raw : {};
  const billing: QboBilling =
    record.billing === "billed_by_us" ? "billed_by_us" : "client_pays_intuit";
  const plan = isPlanId(record.plan) ? record.plan : null;
  const selection: QboSubscriptionSelection = { billing, plan };
  const users = finiteOrUndefined(record.userCount);
  if (users !== undefined && users > 0) selection.userCount = Math.trunc(users);
  if (record.classReporting === true) selection.classReporting = true;
  if (record.advancedNeeds === true) selection.advancedNeeds = true;
  const overrides = sanitizeQboSubscriptionDefaults(record.overrides);
  if (Object.keys(overrides).length > 0) selection.overrides = overrides;
  return selection;
}

/** True when at least one company carries a selection object (any plan). */
export function hasQboSubscriptionSelection(raw: unknown): boolean {
  if (!isRecord(raw)) return false;
  return Object.keys(raw).length > 0;
}

export type QboSubscriptionLine = {
  companyId: string;
  companyName: string;
  plan: QboPlanId;
  listMonthly: number;
  /** Billed-by-us charge (discount applied); 0 for client_pays_intuit lines. */
  chargedMonthly: number;
  billing: QboBilling;
  /** Fixed code copy — includes the estimate wording and the payer. */
  label: string;
}

/** Fixed client-facing line label for a priced company file. */
export function qboLineLabel(input: {
  companyName: string;
  plan: QboPlanId;
  billing: QboBilling;
  amountMonthly: number;
}): string {
  const planLabel = QBO_PLAN_LABELS[input.plan];
  const amount = `$${input.amountMonthly}/month`;
  if (input.billing === "billed_by_us") {
    return `QuickBooks ${planLabel} subscription for ${input.companyName}, billed through us (estimate, about ${amount})`;
  }
  return `QuickBooks ${planLabel} for ${input.companyName} — you pay Intuit directly (estimate, about ${amount})`;
}

/**
 * Price the subscription for each own-file company (business or household —
 * Intuit charges per file either way). Companies with `ownQboFile: false`
 * are shared-file tags and get no line; companies without a selection, or
 * with an unconfirmed (`null`) plan, price no line (legacy: zero lines, and
 * nothing downstream changes). Never re-prices snapshots: the caller passes
 * the stored selections, and frozen lines are stored by checkout at
 * selection time.
 */
export function priceQboSubscription(input: {
  companies: unknown;
  selections: unknown;
  options?: unknown;
}): {
  lines: QboSubscriptionLine[];
  billedMonthlyTotal: number;
  infoMonthlyTotal: number;
} {
  const pairForm =
    isRecord(input.options) &&
    ("override" in input.options || "template" in input.options)
      ? (input.options as { override?: unknown; template?: unknown })
      : { override: input.options, template: undefined as unknown };
  const selections = isRecord(input.selections) ? input.selections : {};
  const companies = Array.isArray(input.companies) ? input.companies : [];
  const lines: QboSubscriptionLine[] = [];
  for (const entry of companies) {
    if (!isRecord(entry)) continue;
    if (entry.ownQboFile === false) continue;
    const companyId = typeof entry.id === "string" ? entry.id : "";
    if (!companyId) continue;
    const rawSelection = (selections as Record<string, unknown>)[companyId];
    if (rawSelection === undefined) continue;
    const selection = normalizeQboSubscriptionSelection(rawSelection);
    if (selection.plan === null) continue;
    const options = resolveQboSubscriptionOptions({
      override: {
        ...sanitizeQboSubscriptionDefaults(pairForm.override),
        ...sanitizeQboSubscriptionDefaults(selection.overrides),
      },
      template: pairForm.template,
    });
    const listMonthly = money(qboListMonthly(selection.plan, options));
    const chargedMonthly = qboChargedMonthly(
      selection.plan,
      selection.billing,
      options,
    );
    const companyName =
      typeof entry.name === "string" && entry.name.trim().length > 0
        ? entry.name.trim()
        : "your company";
    lines.push({
      companyId,
      companyName,
      plan: selection.plan,
      listMonthly,
      chargedMonthly,
      billing: selection.billing,
      label: qboLineLabel({
        companyName,
        plan: selection.plan,
        billing: selection.billing,
        amountMonthly:
          selection.billing === "billed_by_us" ? chargedMonthly : listMonthly,
      }),
    });
  }
  return {
    lines,
    billedMonthlyTotal: money(
      lines.reduce((total, line) => total + line.chargedMonthly, 0),
    ),
    infoMonthlyTotal: money(
      lines.reduce(
        (total, line) =>
          total + (line.billing === "client_pays_intuit" ? line.listMonthly : 0),
        0,
      ),
    ),
  };
}

/**
 * Whitelisted public QBO line: plan labels, amounts, billing, and the
 * estimate flag only — never the raw selection or pricing knobs.
 */
export interface PublicQboSubscriptionLine {
  companyId: string;
  companyName: string;
  plan: QboPlanId;
  planLabel: string;
  listMonthly: number;
  chargedMonthly: number;
  billing: QboBilling;
  /** Every QBO figure is an estimate — always true, pinned by tests. */
  estimate: true;
}

/**
 * Whitelisted public QBO block for a priced result, or null for legacy
 * proposals without lines (so public payloads stay byte-identical).
 */
export function toPublicQboSubscription(
  result: unknown,
): PublicQboSubscriptionLine[] | null {
  if (!isRecord(result) || !Array.isArray(result.lines)) return null;
  const lines: PublicQboSubscriptionLine[] = [];
  for (const entry of result.lines) {
    if (!isRecord(entry)) continue;
    if (!isPlanId(entry.plan)) continue;
    const listMonthly = finiteOrUndefined(entry.listMonthly);
    const chargedMonthly = finiteOrUndefined(entry.chargedMonthly);
    if (listMonthly === undefined || chargedMonthly === undefined) continue;
    const billing: QboBilling =
      entry.billing === "billed_by_us" ? "billed_by_us" : "client_pays_intuit";
    lines.push({
      companyId: typeof entry.companyId === "string" ? entry.companyId : "",
      companyName: typeof entry.companyName === "string" ? entry.companyName : "",
      plan: entry.plan,
      planLabel: QBO_PLAN_LABELS[entry.plan],
      listMonthly: Math.max(0, listMonthly),
      chargedMonthly: Math.max(0, chargedMonthly),
      billing,
      estimate: true as const,
    });
  }
  return lines.length > 0 ? lines : null;
}
