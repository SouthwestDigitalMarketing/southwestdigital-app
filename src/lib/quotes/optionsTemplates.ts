import {
  sanitizeHouseholdPricingDefaults,
  type BundlePricingOptions,
  type HouseholdPricingOptions,
} from "@/lib/quotes/companyBundle";
import {
  sanitizeComplexityDriverDefaults,
  type ComplexityDriverDefaultsPatch,
  type ComplexityDriverId,
} from "@/lib/quotes/complexityDrivers";
import {
  sanitizeDesktopMigrationDefaults,
  type DesktopMigrationPricingKey,
  type DesktopMigrationPricingOptions,
} from "@/lib/quotes/desktopMigration";
import {
  sanitizeQboSubscriptionDefaults,
  type QboSubscriptionPricingKey,
  type QboSubscriptionPricingOptions,
} from "@/lib/quotes/qboSubscription";

export const OPTIONS_TEMPLATE_SNAPSHOT_VERSION = 1;

/**
 * Spec 10: when staff last checked the Intuit list prices behind the QBO
 * defaults below. Surfaced in the template manager as a staleness cue — it
 * never changes pricing by itself, and frozen snapshots never update.
 */
export const QBO_PRICES_LAST_CHECKED = "2026-11-27";

export type OptionsTemplatePackageId = "grow" | "improve" | "maintain";

/**
 * Staff-set marker for the legacy flat Desktop→Online migration option.
 * When the sized migration is chosen, options carrying this role are
 * suppressed so the flat price never stacks with the sized price.
 * Spec 09 adds "personal-books": the legacy flat personal-books add-on,
 * suppressed when the proposal prices a household row.
 */
export type OptionsTemplateAdditionalOptionRole = "desktop-migration" | "personal-books";

export type OptionsTemplateAdditionalOption = {
  id: string;
  name: string;
  description: string;
  monthlyPrice: number;
  showInProposal: boolean;
  archived: boolean;
  billingCadence?: "monthly" | "one-time";
  includedPlacement?: "main" | "included";
  packageIds?: OptionsTemplatePackageId[];
  required?: boolean;
  realEstateSpecific?: boolean;
  role?: OptionsTemplateAdditionalOptionRole;
};

export type OptionsTemplateBonus = {
  id: string;
  name: string;
  description: string;
  archived: boolean;
  realEstateSpecific?: boolean;
  billingCadence?: "monthly" | "one-time";
  includedPlacement?: "main" | "included";
  defaultPackageIds?: OptionsTemplatePackageId[];
  addOnPrice?: number;
  addOnPackageIds?: OptionsTemplatePackageId[];
};

export type OptionsTemplateSnapshot = {
  version: typeof OPTIONS_TEMPLATE_SNAPSHOT_VERSION;
  productKind: "bookkeeping";
  optionsCatalogOrder: string[];
  additionalOptions: OptionsTemplateAdditionalOption[];
  bonuses: OptionsTemplateBonus[];
  bonusPackageSelections: Record<string, OptionsTemplatePackageId[]>;
  /**
   * Spec 02 brand-level defaults for BundlePricingOptions. Additive and
   * optional so snapshots written before Spec 02 (which omit it) still parse
   * at version 1. Each field is optional too: an omitted field (in
   * particular `newFileSetupCharge`, which new seeds leave out) falls
   * through to the brand catalog price and then the proposed default at
   * resolution time. When a template is applied to a proposal it lands on
   * the assessment as `bundlePricingDefaults`; a per-proposal
   * `bundlePricingOptions` override on the assessment wins over it.
   */
  bundlePricingDefaults?: Partial<BundlePricingOptions>;
  /**
   * Spec 03 brand-level defaults for complexity-driver money: maintain-tier
   * monthly (per-payee rate for 1099 filing) plus per-cleanup-month add.
   * Additive and optional like `bundlePricingDefaults`, so snapshots written
   * before Spec 03 (which omit it) still parse at version 1. Each driver and
   * each field is optional: omitted fields fall through to the code defaults
   * at resolution time. When a template is applied to a proposal it lands on
   * the assessment as `complexityDriverDefaults`; a per-proposal
   * `monthlyOverride` on the selection wins over it.
   */
  complexityDriverDefaults?: ComplexityDriverDefaultsPatch;
  /**
   * Spec 05 brand-level defaults for Desktop-migration money. Additive and
   * optional like the other defaults, so snapshots written before Spec 05
   * (which omit it) still parse at version 1. Each field is optional:
   * omitted fields fall through to the code defaults at resolution time.
   * When a template is applied to a proposal it lands on the assessment as
   * `desktopMigrationDefaults`; per-proposal `overrides` on the selection
   * win over it.
   */
  desktopMigrationDefaults?: Partial<DesktopMigrationPricingOptions>;
  /**
   * Spec 09 brand-level defaults for household pricing (base + per-account
   * + new-file setup). Additive and optional like the other defaults, so
   * snapshots written before Spec 09 (which omit it) still parse at
   * version 1. Seeds omit it, so resolution falls through to the code
   * defaults. When a template is applied to a proposal it lands on the
   * assessment as `householdPricingDefaults`; a per-proposal
   * `householdPricingOptions` override on the assessment wins over it.
   */
  householdPricingDefaults?: Partial<HouseholdPricingOptions>;
  /**
   * Spec 10 brand-level list prices for the QuickBooks subscription plus the
   * billed-by-us partner discount. Additive and optional like the other
   * defaults, so snapshots written before Spec 10 (which omit it) still
   * parse at version 1. Seeds omit it, so resolution falls through to the
   * code placeholders. When a template is applied to a proposal it lands on
   * the assessment as `qboSubscriptionDefaults`; a per-proposal
   * `qboSubscriptionOptions` override (or the selection's own `overrides`)
   * wins over it.
   */
  qboSubscriptionDefaults?: Partial<QboSubscriptionPricingOptions>;
};

export type OptionsTemplateAssessmentSlice = {
  optionsCatalogOrder: string[];
  additionalOptions: OptionsTemplateAdditionalOption[];
  bonuses: OptionsTemplateBonus[];
  bonusPackageSelections: Record<string, OptionsTemplatePackageId[]>;
  bundlePricingDefaults?: Partial<BundlePricingOptions>;
  complexityDriverDefaults?: ComplexityDriverDefaultsPatch;
  desktopMigrationDefaults?: Partial<DesktopMigrationPricingOptions>;
  householdPricingDefaults?: Partial<HouseholdPricingOptions>;
  qboSubscriptionDefaults?: Partial<QboSubscriptionPricingOptions>;
};

const VALID_PACKAGES: readonly OptionsTemplatePackageId[] = ["grow", "improve", "maintain"];
const MONTHLY_BOOKKEEPING_NAME = "Monthly QuickBooks Bookkeeping";
const MONTHLY_BOOKKEEPING_DESCRIPTION =
  "Recurring categorization and reconciliation for the QuickBooks accounts included in your plan, using the information and access available to us.";
const DOCUMENT_ORGANIZATION_NAME = "Bookkeeping Document Organization";
const DOCUMENT_ORGANIZATION_DESCRIPTION =
  "We organize the documents you provide as part of the bookkeeping process.";

function isPackageId(value: unknown): value is OptionsTemplatePackageId {
  return typeof value === "string" && (VALID_PACKAGES as readonly string[]).includes(value);
}

function finiteChargeOrUndefined(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? Math.max(0, value) : undefined;
}

/**
 * Canonical Spec 02 bundle defaults for storage. Finite values are kept
 * (discount clamped to 0–100, charges floored at 0); anything else stays
 * UNSET so resolution can fall through to the catalog and then the proposed
 * defaults. A stored 150 is kept as-is: it counts as explicitly set.
 */
export function sanitizeBundlePricingDefaults(value: unknown): Partial<BundlePricingOptions> {
  const source = (value && typeof value === "object" ? value : {}) as Partial<BundlePricingOptions>;
  const partial: Partial<BundlePricingOptions> = {};
  if (typeof source.additionalCompanyDiscountPct === "number" &&
    Number.isFinite(source.additionalCompanyDiscountPct)) {
    partial.additionalCompanyDiscountPct = Math.min(100, Math.max(0, source.additionalCompanyDiscountPct));
  }
  const location = finiteChargeOrUndefined(source.locationMonthlyCharge);
  if (location !== undefined) partial.locationMonthlyCharge = location;
  const setup = finiteChargeOrUndefined(source.newFileSetupCharge);
  if (setup !== undefined) partial.newFileSetupCharge = setup;
  return partial;
}

/**
 * Parse the manager's bundle-defaults text inputs. A blank input DELETES its
 * key so the field falls back down the resolution chain (catalog, then the
 * proposed defaults) — it never saves `Number("")` (0). A non-blank input
 * must be a finite non-negative number. Returns null when any non-blank
 * input is invalid.
 */
export function parseBundlePricingDefaultsInputs(values: {
  discountPct: string;
  locationCharge: string;
  setupCharge: string;
}): Partial<BundlePricingOptions> | null {
  const parsed: Partial<BundlePricingOptions> = {};
  const fields = [
    ["discountPct", "additionalCompanyDiscountPct"],
    ["locationCharge", "locationMonthlyCharge"],
    ["setupCharge", "newFileSetupCharge"],
  ] as const;
  for (const [inputKey, optionKey] of fields) {
    const raw = values[inputKey].trim();
    if (raw === "") continue;
    const value = Number(raw);
    if (!Number.isFinite(value) || value < 0) return null;
    parsed[optionKey] = optionKey === "additionalCompanyDiscountPct" ? Math.min(100, value) : value;
  }
  return parsed;
}

function sanitizePackageIds(value: unknown): OptionsTemplatePackageId[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter(isPackageId))];
}

function sanitizeAdditionalOption(raw: unknown): OptionsTemplateAdditionalOption | null {
  if (!raw || typeof raw !== "object") return null;
  const record = raw as Record<string, unknown>;
  if (typeof record.id !== "string" || record.id.length === 0) return null;
  return {
    id: record.id,
    name: typeof record.name === "string" ? record.name : "",
    description: typeof record.description === "string" ? record.description : "",
    monthlyPrice:
      typeof record.monthlyPrice === "number" && Number.isFinite(record.monthlyPrice)
        ? record.monthlyPrice
        : 0,
    showInProposal: record.showInProposal !== false,
    archived: record.archived === true,
    includedPlacement: record.includedPlacement === "main" || record.includedPlacement === "included"
      ? record.includedPlacement : undefined,
    billingCadence: record.billingCadence === "monthly" || record.billingCadence === "one-time"
      ? record.billingCadence
      : undefined,
    packageIds: Array.isArray(record.packageIds) ? sanitizePackageIds(record.packageIds) : undefined,
    required: record.required === true ? true : undefined,
    realEstateSpecific: record.realEstateSpecific === true ? true : undefined,
    role: record.role === "desktop-migration" || record.role === "personal-books"
      ? record.role
      : undefined,
  };
}

function sanitizeBonus(raw: unknown): OptionsTemplateBonus | null {
  if (!raw || typeof raw !== "object") return null;
  const record = raw as Record<string, unknown>;
  if (typeof record.id !== "string" || record.id.length === 0) return null;
  const billingCadence =
    record.billingCadence === "monthly" || record.billingCadence === "one-time"
      ? record.billingCadence
      : undefined;
  const bonus: OptionsTemplateBonus = {
    id: record.id,
    name: typeof record.name === "string" ? record.name : "",
    description: typeof record.description === "string" ? record.description : "",
    archived: record.archived === true,
    realEstateSpecific: record.realEstateSpecific === true ? true : undefined,
    billingCadence,
    includedPlacement: record.includedPlacement === "main" || record.includedPlacement === "included"
      ? record.includedPlacement : undefined,
    defaultPackageIds: Array.isArray(record.defaultPackageIds)
      ? sanitizePackageIds(record.defaultPackageIds)
      : undefined,
    addOnPrice:
      typeof record.addOnPrice === "number" && Number.isFinite(record.addOnPrice)
        ? Math.max(0, record.addOnPrice)
        : undefined,
    addOnPackageIds: Array.isArray(record.addOnPackageIds)
      ? sanitizePackageIds(record.addOnPackageIds)
      : undefined,
  };
  const hasLegacyAuditClaim =
    bonus.id === "document-organization" &&
    (/audit[- ]ready/i.test(bonus.name) ||
      bonus.description === "Use one organized process for sending records, resolving missing items, and keeping supporting documents connected to the books." ||
      bonus.description === "We replace paper files and loose digital files with one clear system. The client uploads records to the portal. We organize them and link them to the right items in the books.");
  if (hasLegacyAuditClaim) {
    return {
      ...bonus,
      name: DOCUMENT_ORGANIZATION_NAME,
      description: DOCUMENT_ORGANIZATION_DESCRIPTION,
    };
  }
  const hasLegacyMonthlyClaim =
    bonus.id === "monthly-bookkeeping" &&
    bonus.description === "We categorize transactions, reconcile accounts, complete the monthly close, and deliver a clear Balance Sheet and Profit & Loss statement.";
  if (hasLegacyMonthlyClaim) {
    return {
      ...bonus,
      name: MONTHLY_BOOKKEEPING_NAME,
      description: MONTHLY_BOOKKEEPING_DESCRIPTION,
    };
  }
  return bonus;
}

/**
 * The drivers the options-template editor prices: the new Spec 03 money
 * drivers only (existing-line drivers are covered by their own lines and
 * carry no template amount).
 */
export const COMPLEXITY_TEMPLATE_DRIVER_IDS: readonly ComplexityDriverId[] = [
  "inventory_cogs",
  "pos_system",
  "online_store",
  "loans_mca",
  "personal_commingling",
  "filing_1099",
];

/**
 * Parse the manager's complexity-defaults text inputs (one monthly +
 * cleanup-add pair per new driver). A blank input DELETES its field so the
 * driver falls back to the code default — it never saves `Number("")` (0).
 * A non-blank input must be a finite non-negative number (1099 monthly is
 * the per-payee rate). Returns null when any non-blank input is invalid.
 */
export function parseComplexityDriverDefaultsInputs(
  values: Partial<
    Record<ComplexityDriverId, { monthly: string; cleanupPerMonth: string }>
  >,
): ComplexityDriverDefaultsPatch | null {
  const patch: ComplexityDriverDefaultsPatch = {};
  for (const id of COMPLEXITY_TEMPLATE_DRIVER_IDS) {
    const pair = values[id];
    if (!pair) continue;
    const entry: { monthly?: number; cleanupPerMonth?: number } = {};
    const monthlyRaw = pair.monthly.trim();
    if (monthlyRaw !== "") {
      const value = Number(monthlyRaw);
      if (!Number.isFinite(value) || value < 0) return null;
      entry.monthly = value;
    }
    const cleanupRaw = pair.cleanupPerMonth.trim();
    if (cleanupRaw !== "") {
      const value = Number(cleanupRaw);
      if (!Number.isFinite(value) || value < 0) return null;
      entry.cleanupPerMonth = value;
    }
    if (entry.monthly !== undefined || entry.cleanupPerMonth !== undefined) {
      patch[id] = entry;
    }
  }
  return patch;
}

/**
 * Editor rows for the Spec 05 migration defaults table: key, staff-facing
 * label, and the code default shown as the input placeholder (blank = use
 * it). Order matches the agreement line order: base, history, volume, add-ons.
 */
export const DESKTOP_MIGRATION_DEFAULT_FIELDS: readonly {
  key: DesktopMigrationPricingKey;
  label: string;
}[] = [
  { key: "baseAmount", label: "Fresh-start base / full-history base ($)" },
  { key: "historyPerYear", label: "History price, per year ($)" },
  { key: "historyYearCap", label: "History year cap (years)" },
  { key: "bandAdd0to99", label: "Volume add, 0–99 / mo ($)" },
  { key: "bandAdd100to499", label: "Volume add, 100–499 / mo ($)" },
  { key: "bandAdd500to999", label: "Volume add, 500–999 / mo ($)" },
  { key: "bandAdd1000plus", label: "Volume add, 1000+ / mo ($)" },
  { key: "payrollHistoryAdd", label: "Payroll history add-on ($)" },
  { key: "inventoryAdd", label: "Inventory add-on ($)" },
  { key: "openJobsAdd", label: "Open jobs/projects add-on ($)" },
  { key: "extraFileAdd", label: "Each additional Desktop file ($)" },
];

/**
 * Parse the manager's migration-defaults text inputs. A blank (or missing)
 * input DELETES its key so the field falls back down the resolution chain
 * (per-proposal override, then the code default) — it never saves
 * `Number("")` (0). A non-blank input must be a finite non-negative number
 * (the year cap truncates); returns null when any non-blank input is
 * invalid.
 */
export function parseDesktopMigrationDefaultsInputs(
  values: Partial<Record<DesktopMigrationPricingKey, string>>,
): Partial<DesktopMigrationPricingOptions> | null {
  const parsed: Partial<DesktopMigrationPricingOptions> = {};
  for (const { key } of DESKTOP_MIGRATION_DEFAULT_FIELDS) {
    const raw = values[key];
    if (raw === undefined || raw.trim() === "") continue;
    const value = Number(raw.trim());
    if (!Number.isFinite(value) || value < 0) return null;
    parsed[key] = key === "historyYearCap" ? Math.trunc(value) : value;
  }
  return parsed;
}

/**
 * Parse the manager's household-defaults text inputs. A blank (or missing)
 * input DELETES its key so the field falls back down the resolution chain
 * (per-proposal override, then the code default) — it never saves
 * `Number("")` (0). A non-blank input must be a finite non-negative number;
 * returns null when any non-blank input is invalid.
 */
export function parseHouseholdPricingDefaultsInputs(
  values: Partial<Record<keyof HouseholdPricingOptions, string>>,
): Partial<HouseholdPricingOptions> | null {
  const parsed: Partial<HouseholdPricingOptions> = {};
  for (const key of ["householdBaseMonthly", "householdPerAccountMonthly", "householdSetupOneTime"] as const) {
    const raw = values[key];
    if (raw === undefined || raw.trim() === "") continue;
    const value = Number(raw.trim());
    if (!Number.isFinite(value) || value < 0) return null;
    parsed[key] = value;
  }
  return parsed;
}

/**
 * Editor rows for the Spec 10 QBO defaults table: key, staff-facing label,
 * and the code default shown as the input placeholder (blank = use it).
 * The staleness cue next to the table reads QBO_PRICES_LAST_CHECKED.
 */
export const QBO_SUBSCRIPTION_DEFAULT_FIELDS: readonly {
  key: QboSubscriptionPricingKey;
  label: string;
}[] = [
  { key: "simpleStartMonthly", label: "Simple Start list, per month ($)" },
  { key: "essentialsMonthly", label: "Essentials list, per month ($)" },
  { key: "plusMonthly", label: "Plus list, per month ($)" },
  { key: "advancedMonthly", label: "Advanced list, per month ($)" },
  { key: "billedByUsDiscountPct", label: "Billed-by-us discount (%)" },
];

/**
 * Parse the manager's QBO-defaults text inputs. A blank (or missing) input
 * DELETES its key so the field falls back down the resolution chain
 * (per-proposal override, then the code placeholder) — it never saves
 * `Number("")` (0). A non-blank input must be a finite non-negative number
 * (the discount clamps to 0–100); returns null when any non-blank input is
 * invalid.
 */
export function parseQboSubscriptionDefaultsInputs(
  values: Partial<Record<QboSubscriptionPricingKey, string>>,
): Partial<QboSubscriptionPricingOptions> | null {
  const parsed: Partial<QboSubscriptionPricingOptions> = {};
  for (const { key } of QBO_SUBSCRIPTION_DEFAULT_FIELDS) {
    const raw = values[key];
    if (raw === undefined || raw.trim() === "") continue;
    const value = Number(raw.trim());
    if (!Number.isFinite(value) || value < 0) return null;
    parsed[key] = key === "billedByUsDiscountPct" ? Math.min(100, value) : value;
  }
  return parsed;
}

export function buildOptionsTemplateSnapshot(
  slice: OptionsTemplateAssessmentSlice,
): OptionsTemplateSnapshot {
  const additionalOptions = slice.additionalOptions
    .map(sanitizeAdditionalOption)
    .filter((item): item is OptionsTemplateAdditionalOption => item !== null);
  const bonuses = slice.bonuses
    .map(sanitizeBonus)
    .filter((item): item is OptionsTemplateBonus => item !== null);
  const bonusPackageSelections = Object.fromEntries(
    Object.entries(slice.bonusPackageSelections)
      .filter(([id]) => typeof id === "string" && id.length > 0)
      .map(([id, value]) => [id, sanitizePackageIds(value)]),
  );
  const optionsCatalogOrder = Array.isArray(slice.optionsCatalogOrder)
    ? [...new Set(slice.optionsCatalogOrder.filter((id): id is string => typeof id === "string" && id.length > 0))]
    : [];
  return {
    version: OPTIONS_TEMPLATE_SNAPSHOT_VERSION,
    productKind: "bookkeeping",
    optionsCatalogOrder,
    additionalOptions,
    bonuses,
    bonusPackageSelections,
    bundlePricingDefaults: sanitizeBundlePricingDefaults(slice.bundlePricingDefaults),
    complexityDriverDefaults: sanitizeComplexityDriverDefaults(slice.complexityDriverDefaults),
    desktopMigrationDefaults: sanitizeDesktopMigrationDefaults(slice.desktopMigrationDefaults),
    householdPricingDefaults: sanitizeHouseholdPricingDefaults(slice.householdPricingDefaults),
    qboSubscriptionDefaults: sanitizeQboSubscriptionDefaults(slice.qboSubscriptionDefaults),
  };
}

export function parseOptionsTemplateSnapshot(raw: unknown): OptionsTemplateSnapshot | null {
  if (!raw || typeof raw !== "object") return null;
  const record = raw as Record<string, unknown>;
  if (record.version !== OPTIONS_TEMPLATE_SNAPSHOT_VERSION) return null;
  if (record.productKind !== "bookkeeping") return null;
  return buildOptionsTemplateSnapshot({
    optionsCatalogOrder: Array.isArray(record.optionsCatalogOrder)
      ? (record.optionsCatalogOrder.filter((id): id is string => typeof id === "string") as string[])
      : [],
    additionalOptions: Array.isArray(record.additionalOptions)
      ? (record.additionalOptions
          .map(sanitizeAdditionalOption)
          .filter((item): item is OptionsTemplateAdditionalOption => item !== null) as OptionsTemplateAdditionalOption[])
      : [],
    bonuses: Array.isArray(record.bonuses)
      ? (record.bonuses
          .map(sanitizeBonus)
          .filter((item): item is OptionsTemplateBonus => item !== null) as OptionsTemplateBonus[])
      : [],
    bonusPackageSelections:
      record.bonusPackageSelections && typeof record.bonusPackageSelections === "object"
        ? Object.fromEntries(
            Object.entries(record.bonusPackageSelections as Record<string, unknown>).map(([id, value]) => [
              id,
              sanitizePackageIds(value),
            ]),
          )
        : {},
    // Raw shapes are sanitized inside `buildOptionsTemplateSnapshot`; the
    // casts only bridge the unknown-typed record.
    bundlePricingDefaults: record.bundlePricingDefaults as Partial<BundlePricingOptions> | undefined,
    complexityDriverDefaults: record.complexityDriverDefaults as ComplexityDriverDefaultsPatch | undefined,
    desktopMigrationDefaults: record.desktopMigrationDefaults as
      | Partial<DesktopMigrationPricingOptions>
      | undefined,
    householdPricingDefaults: record.householdPricingDefaults as
      | Partial<HouseholdPricingOptions>
      | undefined,
    qboSubscriptionDefaults: record.qboSubscriptionDefaults as
      | Partial<QboSubscriptionPricingOptions>
      | undefined,
  });
}

export type OptionsTemplateReconcileResult = {
  slice: OptionsTemplateAssessmentSlice;
  skippedIds: string[];
};

export function reconcileOptionsTemplateSnapshot(
  snapshot: OptionsTemplateSnapshot,
  catalogOfferKeys: readonly string[],
): OptionsTemplateReconcileResult {
  const validKeys = new Set(catalogOfferKeys);
  const isValid = (id: string) => validKeys.size === 0 || validKeys.has(id);

  const additionalOptions = snapshot.additionalOptions.filter((item) => isValid(item.id));
  const bonuses = snapshot.bonuses.filter((item) => isValid(item.id));
  const kept = new Set<string>([
    ...additionalOptions.map((item) => item.id),
    ...bonuses.map((item) => item.id),
  ]);
  const optionsCatalogOrder = snapshot.optionsCatalogOrder.filter((id) => kept.has(id));
  const bonusPackageSelections = Object.fromEntries(
    Object.entries(snapshot.bonusPackageSelections).filter(([id]) => kept.has(id)),
  );

  const skippedIds = [
    ...snapshot.additionalOptions.filter((item) => !isValid(item.id)).map((item) => item.id),
    ...snapshot.bonuses.filter((item) => !isValid(item.id)).map((item) => item.id),
  ];

  return {
    slice: {
      optionsCatalogOrder,
      additionalOptions,
      bonuses,
      bonusPackageSelections,
      // Brand-level bundle defaults are not catalog items, so reconciliation
      // never drops them — they always travel with the slice.
      bundlePricingDefaults: sanitizeBundlePricingDefaults(snapshot.bundlePricingDefaults),
      // Same for the Spec 03 complexity defaults: not catalog items, never dropped.
      complexityDriverDefaults: sanitizeComplexityDriverDefaults(snapshot.complexityDriverDefaults),
      // Same for the Spec 05 migration defaults: not catalog items, never dropped.
      desktopMigrationDefaults: sanitizeDesktopMigrationDefaults(snapshot.desktopMigrationDefaults),
      // Same for the Spec 09 household defaults: not catalog items, never dropped.
      householdPricingDefaults: sanitizeHouseholdPricingDefaults(snapshot.householdPricingDefaults),
      // Same for the Spec 10 QBO defaults: not catalog items, never dropped.
      qboSubscriptionDefaults: sanitizeQboSubscriptionDefaults(snapshot.qboSubscriptionDefaults),
    },
    skippedIds,
  };
}
