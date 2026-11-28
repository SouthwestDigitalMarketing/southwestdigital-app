/**
 * Spec 02 company bundle pricing (P1 pricing core + integration fixes).
 *
 * Model:
 * - `assessment.companies[]` is canonical when present; `assessment.accounts`
 *   mirrors `companies[0].accounts` so Spec 01 code (effective counts, volume
 *   clause, public inventory) keeps working untouched.
 * - The main company (index 0) prices exactly like today's builder package
 *   price from the main (effective) assessment, except the legacy
 *   `numberOfEntities` per-entity charge is NOT applied when a bundle is
 *   present — the bundle replaces it, so there is no double charge.
 *   The main row is ALWAYS priced as the main file, even when its own
 *   `ownQboFile` flag is false: only non-main rows use that flag to choose
 *   between an owned file and a location-like tag. A solo main company with
 *   `ownQboFile: false` therefore still prices at the full main monthly.
 * - Each additional company with `ownQboFile: true` prices as its own small
 *   proposal from its own accounts AND its own `propertiesCount` (the same
 *   per-property rules `packagePricing` applies to the main assessment:
 *   `recurringPerProperty` monthly; backlog follows the same inputs), minus
 *   the bundle discount, rounded UP to $5 like builder prices. No other
 *   driver is inherited from the main company. Spec 03: an added company's own
 *   `CompanyEntry.complexity` selection prices into its standalone monthly
 *   (before discount); per-proposal overrides live on that selection and the
 *   proposal-level `complexityDriverDefaults` act as its template source.
 * - A company with `ownQboFile: false` is a location-like tag: no standalone
 *   price, and tags alone never activate the bundle (adding a tag keeps the
 *   legacy per-entity charge). Locations are charged only via the main
 *   company's `locationsCount` x `locationMonthlyCharge`.
 * - `fileStatus: "new_file"` adds a one-time setup charge per company, whose
 *   default resolves per-proposal override -> options-template
 *   `bundlePricingDefaults` -> brand catalog `new-quickbooks-file` price
 *   (when > 0) -> $150.
 *   `"desktop_to_online"` is flagged only (Spec 05 prices it) and costs 0
 *   here, but every such company emits a priced-separately marker line so
 *   spec 05 has something to key on.
 *
 * One bundle object: the builder snapshot publishes
 * `pricing.companyBundle` = per-tier BundlePricing (grow/improve/maintain)
 * when a bundle is active. Preview, the public payload (per-tier
 * whitelisted map), the agreement route (selected tier) and checkout all
 * read THAT object through `resolveCompanyBundleForTier`; direct
 * `priceCompanyBundle` calls are only the fallback for old snapshots that
 * predate the bundle wiring.
 *
 * Callers pass the EFFECTIVE main assessment (`effectiveAssessment(...)`) as
 * `baseAssessment`; this module zeroes `numberOfEntities` itself.
 */
import {
  normalizeAccountInventory,
  summarizeAccountInventory,
  type AccountEntry,
} from "./accountInventory";
import {
  applyGrowPriceOverride,
  buildPackagePricing,
  emptyPackagePricingInputs,
  PACKAGE_PRICING,
  roundUpToNearestIncrement,
  type PackageId,
  type PackagePricingInputs,
} from "./packagePricing";

export type CompanyFileStatus = "existing" | "new_file" | "desktop_to_online";

/** Spec 09: a company row is either a business or a household (personal books). */
export type CompanyKind = "business" | "household";

export interface CompanyEntry {
  id: string;
  name: string;
  ownQboFile: boolean;
  fileStatus: CompanyFileStatus;
  /**
   * Spec 09 kind. Optional so legacy rows (which omit it) keep parsing —
   * a missing kind MEANS business. Normalize only materializes the key
   * for explicit household rows, so legacy stored shapes stay
   * byte-identical.
   */
  kind?: CompanyKind;
  locationsCount: number;
  /** Spec 02 R1: properties held in this company's own file (>= 0). The main
   *  company prices its properties through the existing assessment
   *  `numberOfProperties` input instead; this field is for added companies. */
  propertiesCount: number;
  accounts: AccountEntry[];
  complexity: Record<string, unknown> | null;
}

export interface BundlePricingOptions {
  additionalCompanyDiscountPct: number;
  locationMonthlyCharge: number;
  newFileSetupCharge: number;
}

/** PROPOSED, Ummon/Tom to confirm: 20% off each added file, $25/location/mo, $150/new file. */
export const DEFAULT_BUNDLE_PRICING_OPTIONS: BundlePricingOptions = {
  additionalCompanyDiscountPct: 20,
  locationMonthlyCharge: 25,
  newFileSetupCharge: 150,
};

/** Brand catalog service whose price (> 0) becomes the new-file setup default. */
export const NEW_QUICKBOOKS_FILE_SERVICE_ID = "new-quickbooks-file";

export interface CompanyPriced {
  company: CompanyEntry;
  isMain: boolean;
  standaloneMonthly: number;
  discountPct: number;
  discountedMonthly: number;
  setupOneTime: number;
}

export interface BundlePricing {
  perCompany: CompanyPriced[];
  locationsMonthly: number;
  bundleMonthly: number;
  discountTotal: number;
  setupTotal: number;
}

/** Per-tier snapshot bundle: the one object every consumer reads. */
export type CompanyBundleSnapshot = Record<PackageId, BundlePricing>;

export type CompanyBundleFeeLineKind =
  | "company-monthly"
  | "tag"
  | "setup"
  | "locations"
  | "migration";

export interface CompanyBundleFeeLine {
  /** Structured identity: consumers key on `companyName` + `kind`, never on the label. */
  companyName: string;
  kind: CompanyBundleFeeLineKind;
  label: string;
  amount: number;
  cadence: "monthly" | "one-time";
}

const COMPANY_FILE_STATUSES: readonly string[] = ["existing", "new_file", "desktop_to_online"];

const PACKAGE_IDS = ["grow", "improve", "maintain"] as const satisfies readonly PackageId[];

function trimmedText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function normalizeFileStatus(value: unknown): CompanyFileStatus {
  return COMPANY_FILE_STATUSES.includes(value as string)
    ? (value as CompanyFileStatus)
    : "existing";
}

function normalizeLocationsCount(value: unknown): number {
  const count = typeof value === "number" ? value : typeof value === "string" ? Number(value) : 0;
  return Number.isFinite(count) ? Math.trunc(Math.min(1_000_000, Math.max(0, count))) : 0;
}

function normalizePropertiesCount(value: unknown): number {
  const count = typeof value === "number" ? value : typeof value === "string" ? Number(value) : 0;
  return Number.isFinite(count) ? Math.trunc(Math.min(1_000_000, Math.max(0, count))) : 0;
}

/**
 * Spec 09 kind. Only an explicit "household" survives — everything else
 * (including a missing kind) means business and stays UNSET, so legacy rows
 * keep their exact stored shape.
 */
function normalizeCompanyKind(value: unknown): CompanyKind | undefined {
  return value === "household" ? "household" : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

/** Tolerant like `normalizeAccountInventory`: unique ids, index 0 = main company. */
export function normalizeCompanyBundle(raw: unknown): CompanyEntry[] {
  if (!Array.isArray(raw)) return [];
  const rows = raw.filter(isRecord);
  const reservedIds = new Set(
    rows.map((row) => trimmedText(row.id)).filter((id) => id.length > 0),
  );
  const usedIds = new Set<string>();
  const nextSuffix = new Map<string, number>();
  return rows.map((row, index) => {
    const originalId = trimmedText(row.id);
    const base = originalId || "company";
    let id = base;
    if (!originalId || usedIds.has(originalId)) {
      let suffix = nextSuffix.get(base) ?? 2;
      while (reservedIds.has(id) || usedIds.has(id)) {
        id = `${base}-${suffix++}`;
      }
      nextSuffix.set(base, suffix);
    }
    usedIds.add(id);
    const name = trimmedText(row.name) || `Company ${index + 1}`;
    const complexity = isRecord(row.complexity) ? (row.complexity as Record<string, unknown>) : null;
    const kind = normalizeCompanyKind(row.kind);
    return {
      id,
      name,
      ...(kind !== undefined ? { kind } : {}),
      // A listed company is assumed to hold its own QBO file unless marked otherwise.
      ownQboFile: row.ownQboFile !== false,
      fileStatus: normalizeFileStatus(row.fileStatus),
      locationsCount: normalizeLocationsCount(row.locationsCount),
      propertiesCount: normalizePropertiesCount(row.propertiesCount),
      accounts: normalizeAccountInventory(row.accounts),
      complexity,
    };
  });
}

/**
 * True when the bundle replaces the legacy per-entity charge: at least one
 * NON-MAIN company holds its own file, or the main company itself carries
 * bundle inputs (locations or a new file). A tag-only addition
 * (`ownQboFile: false`) never activates the bundle, so the legacy entity
 * charge survives it.
 */
/**
 * Spec 09 priced-household predicate: a household row is priced (and
 * suppresses the flat personal-books add-on, and activates the bundle) only
 * when it holds its own file — including the main (index 0) row, which is
 * always priced as its own file. A non-main household tag
 * (`ownQboFile: false`) is a $0 shared-file row: it never activates, never
 * suppresses, and never bills.
 */
export function hasPricedHousehold(companies: unknown): boolean {
  return normalizeCompanyBundle(companies).some(
    (company, index) => company.kind === "household" && (index === 0 || company.ownQboFile),
  );
}

/**
 * Spec 09 round 3: true when the main (index 0) row is a household — a
 * family bundle priced by household money, not the business package. The
 * proposal-level Complexity Checklist prices the business package, so its
 * driver monthlies are phantom money on a household main: callers hide the
 * checklist and its Why lines when this is true. A non-main household tag
 * never counts — the business main still prices complexity.
 */
export function isHouseholdMain(companies: unknown): boolean {
  return normalizeCompanyBundle(companies)[0]?.kind === "household";
}

export function hasCompanyBundle(assessment: { companies?: unknown }): boolean {
  const companies = normalizeCompanyBundle(assessment?.companies);
  if (companies.length === 0) return false;
  // Spec 09: a priced household row activates the bundle by KIND — see
  // `hasPricedHousehold`. A non-main household tag never activates, like any
  // other tag.
  if (hasPricedHousehold(companies)) {
    return true;
  }
  if (companies.slice(1).some((company) => company.ownQboFile)) return true;
  const main = companies[0];
  return main.locationsCount > 0 || main.fileStatus === "new_file";
}

function clampDiscountPct(value: unknown, fallback: number): number {
  const pct = typeof value === "number" && Number.isFinite(value) ? value : fallback;
  return Math.min(100, Math.max(0, pct));
}

function clampCharge(value: unknown, fallback: number): number {
  const charge = typeof value === "number" && Number.isFinite(value) ? value : fallback;
  return Math.max(0, charge);
}

function sanitizeBundlePricingOptions(options: BundlePricingOptions): BundlePricingOptions {
  const fallback = DEFAULT_BUNDLE_PRICING_OPTIONS;
  const source = isRecord(options as unknown) ? (options as BundlePricingOptions) : fallback;
  return {
    additionalCompanyDiscountPct: clampDiscountPct(
      source.additionalCompanyDiscountPct,
      fallback.additionalCompanyDiscountPct,
    ),
    locationMonthlyCharge: clampCharge(source.locationMonthlyCharge, fallback.locationMonthlyCharge),
    newFileSetupCharge: clampCharge(source.newFileSetupCharge, fallback.newFileSetupCharge),
  };
}

/**
 * Storage-shape sanitizer for a raw per-proposal override (or raw template
 * defaults): finite values clamp into range, anything else stays UNSET so the
 * resolution chain can fall through to the next source. In particular an
 * omitted `newFileSetupCharge` must survive sanitizing — filling the $150
 * placeholder here would shadow the brand catalog price forever. This
 * deliberately knows NOTHING about the catalog — baking a catalog price in
 * here would freeze it into the stored override and shadow later catalog
 * changes. Use `resolveBundlePricingOptions` for pricing.
 */
export function sanitizeBundlePricingOverride(raw: unknown): Partial<BundlePricingOptions> {
  if (!isRecord(raw)) return {};
  const source = raw as Partial<BundlePricingOptions>;
  const partial: Partial<BundlePricingOptions> = {};
  if (typeof source.additionalCompanyDiscountPct === "number" &&
    Number.isFinite(source.additionalCompanyDiscountPct)) {
    partial.additionalCompanyDiscountPct = Math.min(100, Math.max(0, source.additionalCompanyDiscountPct));
  }
  if (typeof source.locationMonthlyCharge === "number" && Number.isFinite(source.locationMonthlyCharge)) {
    partial.locationMonthlyCharge = Math.max(0, source.locationMonthlyCharge);
  }
  if (typeof source.newFileSetupCharge === "number" && Number.isFinite(source.newFileSetupCharge)) {
    partial.newFileSetupCharge = Math.max(0, source.newFileSetupCharge);
  }
  return partial;
}

/**
 * One editor keystroke as a stored-partial patch. A blank input DELETES the
 * key so the field falls back down the resolution chain (template, catalog,
 * placeholder) — it never stores `Number("")` (0). Any other non-numeric
 * input returns null (no change). The caller stores the returned partial
 * as-is; only the edited field is ever added or removed, so a stored
 * catalog-following setup charge is never frozen into an explicit override.
 */
export function applyBundleOptionEdit(
  stored: Partial<BundlePricingOptions>,
  key: keyof BundlePricingOptions,
  raw: string,
): Partial<BundlePricingOptions> | null {
  if (raw.trim() === "") {
    const next = { ...stored };
    delete next[key];
    return next;
  }
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return null;
  return { ...stored, [key]: parsed };
}

function finiteNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** PROPOSED, Ummon/Tom to confirm: $175 household base + $8/mo per inventory account, $100 new household file setup. */
export const DEFAULT_HOUSEHOLD_PRICING_OPTIONS: HouseholdPricingOptions = {
  householdBaseMonthly: 175,
  householdPerAccountMonthly: 8,
  householdSetupOneTime: 100,
};

export interface HouseholdPricingOptions {
  householdBaseMonthly: number;
  householdPerAccountMonthly: number;
  householdSetupOneTime: number;
}

/**
 * Spec 09 fixed client-facing scope copy for household (personal-books)
 * rows, shared by the proposal and the agreement's WHAT'S INCLUDED. Code
 * copy — never staff free text — so the Spec 07 promise scanner (which
 * scans only staff-editable fields) ignores it. None of these lines trip
 * a promise pattern: "tax preparation" is not "tax filing", and
 * "tax-ready" matches no pattern either.
 */
export const HOUSEHOLD_SCOPE_LINES: readonly string[] = [
  "Spending tracking",
  "Monthly bank and card reconciliation",
  "Year-end tax-ready summary",
];

/** Spec 09 fixed exclusion line for household scope, proposal + agreement. */
export const HOUSEHOLD_SCOPE_EXCLUSION_LINE = "Personal tax preparation is not included.";

/** One agreement WHAT'S INCLUDED bullet (or proposal scope line) for a household. */
export function householdScopeDescription(): string {
  return `${HOUSEHOLD_SCOPE_LINES.join("; ")}. ${HOUSEHOLD_SCOPE_EXCLUSION_LINE}`;
}

/** Agreement WHAT'S INCLUDED item for one household row. */
export function householdWhatsIncludedItem(companyName: string): { name: string; description: string } {
  return {
    name: `Personal books — ${companyName}`,
    description: householdScopeDescription(),
  };
}

/**
 * Spec 09 round 2: explicit household money sanitizes exactly like the
 * stored-partial sanitizer (`sanitizeHouseholdPricingDefaults`) — a finite
 * value >= 0 is kept, anything else (including a negative) falls through to
 * the fallback. Negatives are never floored to 0 into an explicit charge.
 */
function sanitizeHouseholdCharge(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : fallback;
}

function sanitizeHouseholdPricingOptions(options: HouseholdPricingOptions): HouseholdPricingOptions {
  const fallback = DEFAULT_HOUSEHOLD_PRICING_OPTIONS;
  const source = isRecord(options as unknown) ? (options as HouseholdPricingOptions) : fallback;
  return {
    householdBaseMonthly: sanitizeHouseholdCharge(
      source.householdBaseMonthly,
      fallback.householdBaseMonthly,
    ),
    householdPerAccountMonthly: sanitizeHouseholdCharge(
      source.householdPerAccountMonthly,
      fallback.householdPerAccountMonthly,
    ),
    householdSetupOneTime: sanitizeHouseholdCharge(
      source.householdSetupOneTime,
      fallback.householdSetupOneTime,
    ),
  };
}

/**
 * One editor keystroke as a stored-partial patch for household money. A
 * blank input DELETES the key so the field falls back down the chain
 * (template, then the code default) — it never stores `Number("")` (0).
 * Any other non-numeric input returns null (no change). Mirrors
 * `applyBundleOptionEdit`.
 */
export function applyHouseholdPricingOptionEdit(
  stored: Partial<HouseholdPricingOptions>,
  key: keyof HouseholdPricingOptions,
  raw: string,
): Partial<HouseholdPricingOptions> | null {
  if (raw.trim() === "") {
    const next = { ...stored };
    delete next[key];
    return next;
  }
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return null;
  return { ...stored, [key]: parsed };
}

/**
 * Storage-shape sanitizer for a raw per-proposal override or raw template
 * default: finite values >= 0 are kept, anything else stays UNSET so the
 * resolution chain falls through. Mirrors `sanitizeDesktopMigrationDefaults`.
 */
export function sanitizeHouseholdPricingDefaults(raw: unknown): Partial<HouseholdPricingOptions> {
  if (!isRecord(raw)) return {};
  const partial: Partial<HouseholdPricingOptions> = {};
  for (const key of ["householdBaseMonthly", "householdPerAccountMonthly", "householdSetupOneTime"] as const) {
    const value = (raw as Partial<HouseholdPricingOptions>)[key];
    if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
      partial[key] = value;
    }
  }
  return partial;
}

/**
 * Canonical Spec 09 household resolution: the per-proposal
 * `householdPricingOptions` override wins field by field, then the
 * options-template `householdPricingDefaults`, then the proposed code
 * defaults. Every pricing call site uses this; nothing hard-codes 175/8/100.
 */
export function resolveHouseholdPricingOptions(input: {
  override?: unknown;
  template?: unknown;
}): HouseholdPricingOptions {
  const override = sanitizeHouseholdPricingDefaults(input.override);
  const template = sanitizeHouseholdPricingDefaults(input.template);
  const fallback = DEFAULT_HOUSEHOLD_PRICING_OPTIONS;
  const pick = (key: keyof HouseholdPricingOptions): number =>
    override[key] ?? template[key] ?? fallback[key];
  return {
    householdBaseMonthly: Math.max(0, pick("householdBaseMonthly")),
    householdPerAccountMonthly: Math.max(0, pick("householdPerAccountMonthly")),
    householdSetupOneTime: Math.max(0, pick("householdSetupOneTime")),
  };
}

/** Where household options come from when the caller passes none explicitly. */
function householdOptionsFromBase(
  baseAssessment: unknown,
  explicit?: HouseholdPricingOptions,
): HouseholdPricingOptions {
  if (explicit) return sanitizeHouseholdPricingOptions(explicit);
  const base = isRecord(baseAssessment) ? (baseAssessment as Record<string, unknown>) : {};
  return resolveHouseholdPricingOptions({
    override: base.householdPricingOptions,
    template: base.householdPricingDefaults,
  });
}

/**
 * Brand catalog price for the `new-quickbooks-file` service: the largest
 * finite price above zero found on the assessment's matching bonus
 * (`addOnPrice`) or additional option (`monthlyPrice`). Null when the brand
 * prices it at $0 (the seed row) or does not carry it.
 */
export function catalogNewQuickBooksFilePrice(assessment: unknown): number | null {
  const source = isRecord(assessment) ? assessment : {};
  const rows = [
    ...(Array.isArray(source.bonuses) ? source.bonuses : []),
    ...(Array.isArray(source.additionalOptions) ? source.additionalOptions : []),
  ];
  let best: number | null = null;
  for (const row of rows) {
    if (!isRecord(row) || row.id !== NEW_QUICKBOOKS_FILE_SERVICE_ID) continue;
    for (const key of ["addOnPrice", "monthlyPrice"] as const) {
      const price = row[key];
      if (typeof price === "number" && Number.isFinite(price) && price > 0) {
        best = best === null ? price : Math.max(best, price);
      }
    }
  }
  return best;
}

/**
 * Canonical Spec 02 options resolution (R2): the per-proposal
 * `bundlePricingOptions` override wins field by field, then the
 * options-template `bundlePricingDefaults`, then the brand catalog
 * `new-quickbooks-file` price (only for `newFileSetupCharge`, only when it
 * carries a price above zero — the seed row is $0.00), then the proposed
 * $150 default. Every pricing call site uses this; nothing hard-codes 150.
 * A template default counts as explicitly set whenever it is a finite
 * number — including exactly 150, which is what the old seed wrote. Stored
 * templates are never second-guessed here.
 */
export function resolveBundlePricingOptions(assessment: unknown): BundlePricingOptions {
  const source = isRecord(assessment) ? assessment : {};
  const overrideRaw = isRecord(source.bundlePricingOptions)
    ? (source.bundlePricingOptions as Partial<BundlePricingOptions>)
    : {};
  const defaultsRaw = isRecord(source.bundlePricingDefaults)
    ? (source.bundlePricingDefaults as Partial<BundlePricingOptions>)
    : {};
  const pick = (key: keyof BundlePricingOptions): number | null =>
    finiteNumber(overrideRaw[key]) ?? finiteNumber(defaultsRaw[key]);
  return {
    additionalCompanyDiscountPct: clampDiscountPct(
      pick("additionalCompanyDiscountPct"),
      DEFAULT_BUNDLE_PRICING_OPTIONS.additionalCompanyDiscountPct,
    ),
    locationMonthlyCharge: clampCharge(
      pick("locationMonthlyCharge"),
      DEFAULT_BUNDLE_PRICING_OPTIONS.locationMonthlyCharge,
    ),
    newFileSetupCharge: clampCharge(
      pick("newFileSetupCharge") ??
        catalogNewQuickBooksFilePrice(source) ??
        DEFAULT_BUNDLE_PRICING_OPTIONS.newFileSetupCharge,
      DEFAULT_BUNDLE_PRICING_OPTIONS.newFileSetupCharge,
    ),
  };
}

/** Where the effective new-file setup charge came from, for the editor label. */
export type NewFileSetupChargeSource = "override" | "template" | "catalog" | "placeholder";

/**
 * The effective `newFileSetupCharge` alongside its source, using the same
 * precedence as `resolveBundlePricingOptions`: per-proposal override, then
 * template default (any finite value counts, including a stored 150), then
 * the brand catalog price above zero, then the $150 placeholder.
 */
export function describeNewFileSetupCharge(assessment: unknown): {
  value: number;
  source: NewFileSetupChargeSource;
} {
  const source = isRecord(assessment) ? assessment : {};
  const overrideRaw = isRecord(source.bundlePricingOptions)
    ? (source.bundlePricingOptions as Partial<BundlePricingOptions>)
    : {};
  const defaultsRaw = isRecord(source.bundlePricingDefaults)
    ? (source.bundlePricingDefaults as Partial<BundlePricingOptions>)
    : {};
  const override = finiteNumber(overrideRaw.newFileSetupCharge);
  if (override !== null) return { value: Math.max(0, override), source: "override" };
  const template = finiteNumber(defaultsRaw.newFileSetupCharge);
  if (template !== null) return { value: Math.max(0, template), source: "template" };
  const catalog = catalogNewQuickBooksFilePrice(source);
  if (catalog !== null) return { value: catalog, source: "catalog" };
  return { value: DEFAULT_BUNDLE_PRICING_OPTIONS.newFileSetupCharge, source: "placeholder" };
}

/**
 * Synthetic per-company inputs: the company's own accounts supply the
 * transaction band and reconciliation counts, and its own `propertiesCount`
 * supplies the per-property rules; every other driver is zero so one file's
 * volume never leaks into another's price. Mirrors what
 * `effectiveAssessment` derives for inventory, without depending on it.
 *
 * Spec 03: the company's own `complexity` selection rides along, with the
 * proposal-level `complexityDriverDefaults` as its template source (tag
 * companies never reach this function with a priced selection — they price
 * nothing). No headcount or add-on flags are synthesized, so per-company
 * existing-line drivers honestly report their line absent (monthly $0).
 */
function syntheticCompanyInputs(
  company: CompanyEntry,
  baseAssessment?: unknown,
): PackagePricingInputs {
  const summary = summarizeAccountInventory(normalizeAccountInventory(company.accounts));
  const base = (
    baseAssessment && typeof baseAssessment === "object" && !Array.isArray(baseAssessment)
      ? (baseAssessment as Record<string, unknown>)
      : {}
  );
  return {
    ...emptyPackagePricingInputs(),
    // No headcount or add-on flags are synthesized: per-company existing-line
    // drivers honestly report their line absent (monthly $0 with
    // `requiresExistingLine`), matching the per-company checklist display.
    // Stated explicitly rather than relying on the `?? true` legacy default
    // in `complexityExistingPresence`.
    offerSalesTaxFiling: false,
    offerProjectTracking: false,
    transactionBand: summary.hasInventory ? (summary.derivedBand ?? "") : "",
    numberOfProperties: company.propertiesCount,
    bankAccountsCount: summary.derivedCounts.bankAccountsCount,
    creditCardsCount: summary.derivedCounts.creditCardsCount,
    loansCount: summary.derivedCounts.loansCount,
    linesOfCreditCount: summary.derivedCounts.linesOfCreditCount,
    vehicleNotesCount: summary.derivedCounts.vehicleNotesCount,
    complexity: company.complexity,
    complexityDriverDefaults: base.complexityDriverDefaults,
  };
}

/**
 * Spec 09 standalone household monthly: the household base plus the
 * per-account charge for every open Spec 01 inventory row on that household,
 * rounded UP to $5 like builder prices. Identical on all three tiers.
 */
export function householdStandaloneMonthly(
  company: CompanyEntry,
  options: HouseholdPricingOptions,
): number {
  const resolved = sanitizeHouseholdPricingOptions(options);
  const summary = summarizeAccountInventory(normalizeAccountInventory(company.accounts));
  return roundUpToNearestIncrement(
    resolved.householdBaseMonthly +
      summary.openAccounts.length * resolved.householdPerAccountMonthly,
  );
}

/** Standalone monthly for one owned file, with the same grow override the builder applies. */
function standaloneCompanyMonthly(
  company: CompanyEntry,
  packageId: PackageId,
  baseAssessment?: unknown,
): number {
  const inputs = syntheticCompanyInputs(company, baseAssessment);
  const priced = applyGrowPriceOverride({
    grow: buildPackagePricing(PACKAGE_PRICING.grow, inputs, 0, 0),
    improve: buildPackagePricing(PACKAGE_PRICING.improve, inputs, 0, 0),
    maintain: buildPackagePricing(PACKAGE_PRICING.maintain, inputs, 0, 0),
  });
  return priced[packageId].monthly;
}

export function priceCompanyBundle(input: {
  companies: CompanyEntry[];
  packageId: PackageId;
  baseAssessment: unknown;
  options: BundlePricingOptions;
  /** Spec 09 household money. When omitted it resolves from the assessment
   *  (`householdPricingOptions` override, then `householdPricingDefaults`
   *  template, then the code defaults), so existing callers pricing legacy
   *  assessments need no changes. */
  householdOptions?: HouseholdPricingOptions;
}): BundlePricing {
  const companies = normalizeCompanyBundle(input.companies);
  const options = sanitizeBundlePricingOptions(input.options);
  const householdOpts = householdOptionsFromBase(input.baseAssessment, input.householdOptions);
  const packageId = PACKAGE_PRICING[input.packageId] ? input.packageId : "maintain";
  const mainInputs: PackagePricingInputs = {
    ...emptyPackagePricingInputs(),
    ...(isRecord(input.baseAssessment) ? (input.baseAssessment as Partial<PackagePricingInputs>) : {}),
    // The bundle replaces the legacy per-entity charge: never stack them.
    numberOfEntities: 0,
  };
  const mainPriced = applyGrowPriceOverride({
    grow: buildPackagePricing(PACKAGE_PRICING.grow, mainInputs, 0, 0),
    improve: buildPackagePricing(PACKAGE_PRICING.improve, mainInputs, 0, 0),
    maintain: buildPackagePricing(PACKAGE_PRICING.maintain, mainInputs, 0, 0),
  });
  const mainMonthly = mainPriced[packageId].monthly;

  const perCompany: CompanyPriced[] = companies.map((company, index) => {
    const isMain = index === 0;
    // Spec 09: a household row prices from the household base + per-account
    // charge by KIND — including the main (index 0) row — never the business
    // package price. A `new_file` household carries the household setup
    // charge, not the business one.
    if (company.kind === "household" && (isMain || company.ownQboFile)) {
      const standaloneMonthly = householdStandaloneMonthly(company, householdOpts);
      const discountPct = isMain ? 0 : options.additionalCompanyDiscountPct;
      return {
        company,
        isMain,
        standaloneMonthly,
        discountPct,
        discountedMonthly: isMain
          ? standaloneMonthly
          : roundUpToNearestIncrement(standaloneMonthly * (1 - discountPct / 100)),
        setupOneTime: company.fileStatus === "new_file" ? householdOpts.householdSetupOneTime : 0,
      };
    }
    if (isMain) {
      return {
        company,
        isMain,
        standaloneMonthly: mainMonthly,
        discountPct: 0,
        discountedMonthly: mainMonthly,
        setupOneTime: company.fileStatus === "new_file" ? options.newFileSetupCharge : 0,
      };
    }
    if (!company.ownQboFile) {
      // Location-like tag: priced as part of the main file, not on its own.
      return {
        company,
        isMain,
        standaloneMonthly: 0,
        discountPct: 0,
        discountedMonthly: 0,
        setupOneTime: 0,
      };
    }
    const standaloneMonthly = standaloneCompanyMonthly(company, packageId, input.baseAssessment);
    const discountPct = options.additionalCompanyDiscountPct;
    return {
      company,
      isMain,
      standaloneMonthly,
      discountPct,
      discountedMonthly: roundUpToNearestIncrement(standaloneMonthly * (1 - discountPct / 100)),
      setupOneTime: company.fileStatus === "new_file" ? options.newFileSetupCharge : 0,
    };
  });

  // Spec 09 round 2: a household main never bills for locations — locations
  // and business drivers do not apply to personal books, so a stale
  // `locationsCount` kept from a business→household toggle prices $0.
  const locationsMonthly =
    (companies[0]?.kind === "household" ? 0 : (companies[0]?.locationsCount ?? 0)) *
    options.locationMonthlyCharge;
  const discountedTotal = perCompany.reduce((total, entry) => total + entry.discountedMonthly, 0);
  const discountTotal = perCompany.reduce(
    (total, entry) => total + (entry.standaloneMonthly - entry.discountedMonthly),
    0,
  );
  const setupTotal = perCompany.reduce((total, entry) => total + entry.setupOneTime, 0);

  return {
    perCompany,
    locationsMonthly,
    bundleMonthly: discountedTotal + locationsMonthly,
    discountTotal,
    setupTotal,
  };
}

/**
 * The one bundle object for a snapshot: per-tier BundlePricing priced with
 * one shared options resolution. Null when no bundle is active, so legacy
 * snapshots carry no `companyBundle` key at all.
 */
export function buildCompanyBundleSnapshot(input: {
  companies: unknown;
  baseAssessment: unknown;
  options: BundlePricingOptions;
  /** Spec 09 household money; resolves from the assessment when omitted. */
  householdOptions?: HouseholdPricingOptions;
}): CompanyBundleSnapshot | null {
  if (!hasCompanyBundle({ companies: input.companies })) return null;
  const companies = normalizeCompanyBundle(input.companies);
  const options = sanitizeBundlePricingOptions(input.options);
  const householdOptions = householdOptionsFromBase(input.baseAssessment, input.householdOptions);
  return {
    grow: priceCompanyBundle({ companies, packageId: "grow", baseAssessment: input.baseAssessment, options, householdOptions }),
    improve: priceCompanyBundle({ companies, packageId: "improve", baseAssessment: input.baseAssessment, options, householdOptions }),
    maintain: priceCompanyBundle({ companies, packageId: "maintain", baseAssessment: input.baseAssessment, options, householdOptions }),
  };
}

function isBundlePricingLike(value: unknown): value is BundlePricing {
  if (!isRecord(value)) return false;
  if (!Array.isArray(value.perCompany)) return false;
  if (
    !value.perCompany.every(
      (entry) =>
        isRecord(entry) &&
        isRecord(entry.company) &&
        typeof entry.company.name === "string" &&
        typeof entry.isMain === "boolean" &&
        typeof entry.standaloneMonthly === "number" &&
        Number.isFinite(entry.standaloneMonthly) &&
        typeof entry.discountedMonthly === "number" &&
        Number.isFinite(entry.discountedMonthly) &&
        typeof entry.setupOneTime === "number" &&
        Number.isFinite(entry.setupOneTime),
    )
  ) {
    return false;
  }
  return ["locationsMonthly", "bundleMonthly", "discountTotal", "setupTotal"].every(
    (key) => typeof value[key] === "number" && Number.isFinite(value[key]),
  );
}

/** Tolerant reader for a stored `pricing.companyBundle` (null for legacy or malformed). */
export function asCompanyBundleSnapshot(value: unknown): CompanyBundleSnapshot | null {
  if (!isRecord(value)) return null;
  if (!PACKAGE_IDS.every((tier) => isBundlePricingLike(value[tier]))) return null;
  return value as unknown as CompanyBundleSnapshot;
}

function normalizePackageId(value: unknown): PackageId {
  return value === "grow" || value === "improve" || value === "maintain" ? value : "maintain";
}

/**
 * Shared F1 resolver: read the tier's BundlePricing from a published pricing
 * snapshot's `companyBundle`, falling back to a fresh `priceCompanyBundle`
 * for old snapshots that predate the bundle wiring. Null when no bundle is
 * active, so legacy proposals price exactly as today.
 */
export function resolveCompanyBundleForTier(input: {
  pricing?: unknown;
  packageId: unknown;
  companies?: unknown;
  baseAssessment?: unknown;
  options?: BundlePricingOptions;
  /** Spec 09 household money; resolves from the assessment when omitted. */
  householdOptions?: HouseholdPricingOptions;
}): BundlePricing | null {
  const packageId = normalizePackageId(input.packageId);
  const snapshot = asCompanyBundleSnapshot(
    isRecord(input.pricing) ? (input.pricing as Record<string, unknown>).companyBundle : null,
  );
  if (snapshot) return snapshot[packageId];
  const companies = normalizeCompanyBundle(input.companies);
  if (!hasCompanyBundle({ companies })) return null;
  return priceCompanyBundle({
    companies,
    packageId,
    baseAssessment: input.baseAssessment,
    options: input.options ?? DEFAULT_BUNDLE_PRICING_OPTIONS,
    householdOptions: householdOptionsFromBase(input.baseAssessment, input.householdOptions),
  });
}

export function companyBundleFeeLines(p: BundlePricing): CompanyBundleFeeLine[] {
  const lines: CompanyBundleFeeLine[] = [];
  for (const entry of p.perCompany) {
    if (entry.isMain || entry.company.ownQboFile) {
      lines.push({
        companyName: entry.company.name,
        kind: "company-monthly",
        // Spec 09: household rows read as personal books, never as a company
        // file. A discounted non-main household discloses the bundle
        // discount exactly like a business row; the undiscounted main reads
        // plain.
        label: entry.company.kind === "household"
          ? entry.isMain
            ? `Personal books — ${entry.company.name}`
            : `Personal books — ${entry.company.name} (bundle, ${entry.discountPct}% off)`
          : entry.isMain
            ? `${entry.company.name} — monthly bookkeeping`
            : `${entry.company.name} — monthly bookkeeping (bundle, ${entry.discountPct}% off)`,
        amount: entry.discountedMonthly,
        cadence: "monthly",
      });
    } else {
      lines.push({
        companyName: entry.company.name,
        kind: "tag",
        // Spec 09 round 2: a household tag shares the main file — it is a
        // family member on the shared file, never a "location".
        label: entry.company.kind === "household"
          ? `Personal books — ${entry.company.name} (shared file)`
          : `${entry.company.name} — location (included with main file)`,
        amount: 0,
        cadence: "monthly",
      });
    }
    if (entry.company.fileStatus === "desktop_to_online") {
      lines.push({
        companyName: entry.company.name,
        kind: "migration",
        // Spec 09 round 3: a household migration reads as a personal-books
        // file, never business wording — like the monthly, tag, and setup
        // lines above.
        label: entry.company.kind === "household"
          ? `Personal books — ${entry.company.name} — Desktop → Online migration (priced separately)`
          : `${entry.company.name} — Desktop → Online migration (priced separately)`,
        amount: 0,
        cadence: "one-time",
      });
    }
    if (entry.setupOneTime > 0) {
      lines.push({
        companyName: entry.company.name,
        kind: "setup",
        // Spec 09 round 2: a household setup reads as a personal-books file,
        // never business wording.
        label: entry.company.kind === "household"
          ? `Personal books — ${entry.company.name}: new QuickBooks file setup`
          : `${entry.company.name} — new QuickBooks file setup`,
        amount: entry.setupOneTime,
        cadence: "one-time",
      });
    }
  }
  if (p.locationsMonthly > 0) {
    lines.push({
      companyName: p.perCompany[0]?.company.name ?? "",
      kind: "locations",
      label: "Locations — location reporting",
      amount: p.locationsMonthly,
      cadence: "monthly",
    });
  }
  return lines;
}

export interface PublicCompanyBundle {
  companies: Array<{
    name: string;
    ownQboFile: boolean;
    monthly: number;
    setupOneTime: number;
    migrationFlagged: boolean;
    /**
     * Spec 09 kind. Present only for household rows, so legacy business
     * rows keep their exact published shape.
     */
    kind?: CompanyKind;
  }>;
  locationsCount: number;
  locationsMonthly: number;
  bundleMonthly: number;
}

export type PublicCompanyBundleMap = Record<PackageId, PublicCompanyBundle>;

export function toPublicCompanyBundle(
  raw: unknown,
  pricing: BundlePricing | null,
): PublicCompanyBundle | null {
  if (!pricing) return null;
  const companies = normalizeCompanyBundle(raw);
  if (companies.length === 0) return null;
  const pricedById = new Map(pricing.perCompany.map((entry) => [entry.company.id, entry]));
  return {
    companies: companies.map((company) => {
      const priced = pricedById.get(company.id);
      return {
        name: company.name,
        ownQboFile: company.ownQboFile,
        monthly: priced?.discountedMonthly ?? 0,
        setupOneTime: priced?.setupOneTime ?? 0,
        migrationFlagged: company.fileStatus === "desktop_to_online",
        ...(company.kind === "household" ? { kind: "household" as CompanyKind } : {}),
      };
    }),
    // Spec 09 round 2: a household main bills no locations (see
    // `priceCompanyBundle`), so the public payload carries 0 — never a stale
    // count beside a $0 locations line.
    locationsCount: companies[0]?.kind === "household" ? 0 : (companies[0]?.locationsCount ?? 0),
    locationsMonthly: pricing.locationsMonthly,
    bundleMonthly: pricing.bundleMonthly,
  };
}

/** Whitelisted per-tier public bundle, so the public block can show the selected tab's numbers. */
export function toPublicCompanyBundleMap(
  raw: unknown,
  snapshot: CompanyBundleSnapshot | null,
): PublicCompanyBundleMap | null {
  if (!snapshot) return null;
  const grow = toPublicCompanyBundle(raw, snapshot.grow);
  const improve = toPublicCompanyBundle(raw, snapshot.improve);
  const maintain = toPublicCompanyBundle(raw, snapshot.maintain);
  if (!grow || !improve || !maintain) return null;
  return { grow, improve, maintain };
}

function isPublicCompanyBundleLike(value: unknown): value is PublicCompanyBundle {
  if (!isRecord(value)) return false;
  if (!Array.isArray(value.companies)) return false;
  if (
    !value.companies.every(
      (entry) =>
        isRecord(entry) &&
        typeof entry.name === "string" &&
        typeof entry.ownQboFile === "boolean" &&
        typeof entry.monthly === "number" &&
        Number.isFinite(entry.monthly) &&
        typeof entry.setupOneTime === "number" &&
        Number.isFinite(entry.setupOneTime),
    )
  ) {
    return false;
  }
  return ["locationsMonthly", "bundleMonthly"].every(
    (key) => typeof value[key] === "number" && Number.isFinite(value[key]),
  );
}

/**
 * Tolerant reader for the public `companyBundle` payload: the current
 * per-tier map, or a legacy single-tier bundle (expanded to every tier so
 * old snapshots keep rendering the maintain numbers they published).
 */
export function asPublicCompanyBundleMap(value: unknown): PublicCompanyBundleMap | null {
  if (!value) return null;
  if (isRecord(value) && PACKAGE_IDS.every((tier) => isPublicCompanyBundleLike(value[tier]))) {
    return value as unknown as PublicCompanyBundleMap;
  }
  if (isPublicCompanyBundleLike(value)) {
    return { grow: value, improve: value, maintain: value };
  }
  return null;
}

/** Explicit staff marker for the legacy flat personal-books add-on. */
export const PERSONAL_BOOKS_OPTION_ROLE = "personal-books";

/**
 * Whole-name content match for the legacy flat personal-books add-on:
 * "Personal" or "Personal books" only. A sibling like "Personal finance
 * coaching" must not match — mirrors how the Spec 05 desktop-migration
 * match is anchored to the whole name.
 */
const FLAT_PERSONAL_BOOKS_NAME_PATTERN = /^\s*personal(\s+books)?\s*$/i;

/**
 * The legacy flat personal-books add-on, by explicit staff `role` OR by
 * whole-name content match. Accepts raw (unnormalized) option rows.
 */
export function isFlatPersonalBooksOption(option: unknown): boolean {
  if (!isRecord(option)) return false;
  if (option.role === PERSONAL_BOOKS_OPTION_ROLE) return true;
  return FLAT_PERSONAL_BOOKS_NAME_PATTERN.test(
    typeof option.name === "string" ? option.name : "",
  );
}

export interface SuppressedFlatPersonalBooks {
  suppressedIds: string[];
  note: string;
}

/**
 * Which flat personal-books options to suppress when the proposal prices a
 * household row (the household bundle replaces the flat add-on). Only a
 * PRICED household row suppresses (see `hasPricedHousehold`) — a $0
 * shared-file tag never does. Proposals without a priced household suppress
 * nothing, so the legacy flat row prices byte-identical.
 */
export function findSuppressedFlatPersonalBooksOptions(
  companies: unknown,
  additionalOptions: unknown,
): SuppressedFlatPersonalBooks {
  if (!hasPricedHousehold(companies)) {
    return { suppressedIds: [], note: "" };
  }
  const rows = Array.isArray(additionalOptions) ? additionalOptions : [];
  const suppressedIds: string[] = [];
  const names: string[] = [];
  for (const row of rows) {
    if (!isRecord(row) || typeof row.id !== "string" || row.id.length === 0) continue;
    if (!isFlatPersonalBooksOption(row)) continue;
    if (suppressedIds.includes(row.id)) continue;
    suppressedIds.push(row.id);
    if (typeof row.name === "string" && row.name.trim().length > 0) {
      names.push(row.name.trim());
    } else {
      names.push(row.id);
    }
  }
  if (suppressedIds.length === 0) return { suppressedIds: [], note: "" };
  const named = names.map((name) => `"${name}"`).join(", ");
  return {
    suppressedIds,
    note: `Flat personal-books option${suppressedIds.length === 1 ? "" : "s"} ${named} suppressed — priced by the household bundle instead.`,
  };
}
