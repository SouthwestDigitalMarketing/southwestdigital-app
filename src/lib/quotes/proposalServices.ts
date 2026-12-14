import { extraIsRealEstateSpecific } from "./catalog";
import { findSuppressedFlatMigrationOptions } from "./desktopMigration";
import { serviceLevelTitle } from "./serviceLevels";
import {
  hasCompanyBundle,
  NEW_QUICKBOOKS_FILE_SERVICE_ID,
  normalizeCompanyBundle,
} from "./companyBundle";

// Shared by preview and checkout: eligibility must not depend on browser state.
export const SERVICE_TIERS = ["maintain", "improve", "grow"] as const;
export type ServiceTier = (typeof SERVICE_TIERS)[number];
type RecordValue = Record<string, unknown>;
function record(value: unknown): RecordValue {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as RecordValue)
    : {};
}
function records(value: unknown): RecordValue[] {
  return Array.isArray(value) ? value.map(record) : [];
}
export function servicePackageIds(value: unknown): ServiceTier[] {
  return Array.isArray(value)
    ? SERVICE_TIERS.filter((tier) => value.includes(tier))
    : [];
}
export function includedServicePackages(
  assessmentValue: unknown,
  serviceValue: unknown,
): ServiceTier[] {
  const assessment = record(assessmentValue);
  const service = record(serviceValue);
  const saved = record(assessment.bonusPackageSelections)[String(service.id)];
  if (Array.isArray(saved)) return servicePackageIds(saved);
  if (Array.isArray(service.defaultPackageIds))
    return servicePackageIds(service.defaultPackageIds);
  const legacyKey = (
    {
      "stessa-migration": "includeConditionalStessaMigration",
      "property-reporting-setup": "includePropertyLevelReportingSetup",
      "document-organization": "includeDocumentOrganizationSetup",
      "quarterly-review": "includeQuarterlyFinancialReview",
      "doublehq-client-portal": "includeDoubleHqClientPortal",
      "real-estate-chart-of-accounts": "includeRealEstateChartOfAccounts",
      "new-quickbooks-file": "includeNewQuickBooksFileSetup",
    } as Record<string, string>
  )[String(service.id)];
  return assessment[legacyKey] === true ? [...SERVICE_TIERS] : [];
}
export function serviceIsApplicable(
  assessmentValue: unknown,
  serviceValue: unknown,
): boolean {
  const assessment = record(assessmentValue);
  const service = record(serviceValue);
  if (typeof service.applicable === "boolean") return service.applicable;
  const realEstate =
    assessment.bookSetType === "real-estate-only" ||
    assessment.bookSetType === "mixed-books";
  if (service.id === "stessa-migration")
    return (
      assessment.platformMigrationEnabled === true &&
      assessment.ongoingBookkeepingPlatform === "stessa"
    );
  if (service.id === "new-quickbooks-file")
    return realEstate && assessment.ongoingBookkeepingPlatform === "qbo";
  return (
    !extraIsRealEstateSpecific(
      {
        id: String(service.id),
        name: typeof service.name === "string" ? service.name : "",
        realEstateSpecific:
          typeof service.realEstateSpecific === "boolean"
            ? service.realEstateSpecific
            : undefined,
      },
      [],
    ) || realEstate
  );
}
export type ProposalServiceAddOn = {
  id: string;
  name: string;
  description: string;
  monthlyPrice: number;
  billingCadence: "monthly" | "one-time";
  packageIds: ServiceTier[];
  required?: boolean;
  /** Included bonus: the value shown struck through; checkout charges monthlyPrice (Tom, 2026-12-12). */
  bonusValue?: number;
  // Own-step add-ons (Tom, 2026-12-12): a struck compare-at price, and a step of its own with a title, intro, bullets and fine print.
  compareAtPrice?: number;
  stepTitle?: string;
  stepIntro?: string;
  stepBullets?: string[];
  stepNote?: string;
  // Two choices instead of yes / no: the yes choice's name, and the no choice's name and bullets (Tom, 2026-12-13).
  stepYesLabel?: string;
  stepNoLabel?: string;
  stepNoBullets?: string[];
  // Choosing it waives the onboarding fee, e.g. the Desktop migration (Tom, 2026-12-13).
  waivesOnboardingFee?: boolean;
  // Asks which QuickBooks Online plan for a new file, e.g. D&M Investments (Tom, 2026-12-14).
  qboPlanChoice?: "real-estate" | "rentals" | "general";
};

export function proposalIncludedServices(assessmentValue: unknown, tier: ServiceTier) {
  const assessment = record(assessmentValue);
  return records(assessment.bonuses)
    .filter((item) => item.archived !== true && serviceIsApplicable(assessment, item)
      && includedServicePackages(assessment, item).includes(tier))
    .map((item) => ({
      name: serviceLevelTitle(typeof item.name === "string" ? item.name : String(item.id)),
      description: typeof item.description === "string" ? item.description : "",
    }));
}
export function proposalServiceAddOns(
  assessmentValue: unknown,
): ProposalServiceAddOn[] {
  const assessment = record(assessmentValue);
  // Spec 02 R2: when the bundle already charges a per-file new-QuickBooks
  // setup, the legacy catalog line for the same work must not charge again.
  const bundleOwnsNewFileSetup =
    hasCompanyBundle({ companies: assessment.companies }) &&
    normalizeCompanyBundle(assessment.companies).some((company) => company.fileStatus === "new_file");
  // Spec 05: when the sized Desktop migration is chosen, the legacy flat
  // migration option never stacks with it. Legacy proposals (no selection)
  // suppress nothing, so the flat $640 charges byte-identical.
  const suppressedFlatMigrationIds = new Set(
    findSuppressedFlatMigrationOptions(
      assessment.additionalOptions,
      record(assessment.desktopMigration),
    ).suppressedIds,
  );
  const selections = record(assessment.bonusPackageSelections);
  const result = new Map<string, ProposalServiceAddOn>();
  const append = (
    item: RecordValue,
    price: unknown,
    packages: ServiceTier[],
    fallbackCadence: "monthly" | "one-time",
  ) => {
    if (bundleOwnsNewFileSetup && item.id === NEW_QUICKBOOKS_FILE_SERVICE_ID) return;
    if (
      typeof item.id !== "string" ||
      item.archived === true ||
      !serviceIsApplicable(assessment, item)
    )
      return;
    if (
      typeof price !== "number" ||
      !Number.isFinite(price) ||
      price < 0 ||
      packages.length === 0
    )
      return;
    result.set(item.id, {
      id: item.id,
      name: typeof item.name === "string" ? item.name : item.id,
      description: typeof item.description === "string" ? item.description : "",
      monthlyPrice: price,
      billingCadence:
        item.billingCadence === "one-time"
          ? "one-time"
          : item.billingCadence === "monthly"
            ? "monthly"
            : fallbackCadence,
      packageIds: packages,
      ...(item.required === true ? { required: true } : {}),
      ...(item.required === true && typeof item.bonusValue === "number" && item.bonusValue > 0
        ? { bonusValue: item.bonusValue }
        : {}),
      ...(typeof item.compareAtPrice === "number" && item.compareAtPrice > 0 ? { compareAtPrice: item.compareAtPrice } : {}),
      ...(typeof item.stepTitle === "string" && item.stepTitle.trim() ? {
        stepTitle: item.stepTitle.trim(),
        ...(typeof item.stepIntro === "string" && item.stepIntro.trim() ? { stepIntro: item.stepIntro.trim() } : {}),
        stepBullets: Array.isArray(item.stepBullets) ? item.stepBullets.filter((line): line is string => typeof line === "string" && line.trim() !== "") : [],
        ...(typeof item.stepNote === "string" && item.stepNote.trim() ? { stepNote: item.stepNote.trim() } : {}),
        ...(typeof item.stepNoLabel === "string" && item.stepNoLabel.trim() ? {
          stepNoLabel: item.stepNoLabel.trim(),
          ...(typeof item.stepYesLabel === "string" && item.stepYesLabel.trim() ? { stepYesLabel: item.stepYesLabel.trim() } : {}),
          stepNoBullets: Array.isArray(item.stepNoBullets) ? item.stepNoBullets.filter((line): line is string => typeof line === "string" && line.trim() !== "") : [],
        } : {}),
      } : {}),
      ...(item.waivesOnboardingFee === true && item.required !== true ? { waivesOnboardingFee: true } : {}),
      ...((item.qboPlanChoice === "real-estate" || item.qboPlanChoice === "rentals" || item.qboPlanChoice === "general") && item.required !== true ? { qboPlanChoice: item.qboPlanChoice as "real-estate" | "rentals" | "general" } : {}),
    });
  };
  for (const option of records(assessment.additionalOptions)) {
    if (option.showInProposal !== true) continue;
    if (typeof option.id === "string" && suppressedFlatMigrationIds.has(option.id)) continue;
    append(
      option,
      option.monthlyPrice,
      servicePackageIds(
        option.packageIds ?? selections[String(option.id)] ?? SERVICE_TIERS,
      ),
      "monthly",
    );
  }
  for (const bonus of records(assessment.bonuses)) {
    const included = includedServicePackages(assessment, bonus);
    append(
      bonus,
      bonus.addOnPrice,
      servicePackageIds(bonus.addOnPackageIds).filter(
        (tier) => !included.includes(tier),
      ),
      "one-time",
    );
  }
  return orderAddOns([...result.values()], assessment.addOnOrder);
}

/**
 * Staff-chosen add-on order (builder up/down buttons). Absent on legacy
 * proposals, which keep options-then-bonuses order byte-identical. Ids not in
 * the list keep their relative order after the listed ones.
 */
function orderAddOns<T extends { id: string }>(items: T[], order: unknown): T[] {
  if (!Array.isArray(order) || order.length === 0) return items;
  const rank = new Map<string, number>();
  order.forEach((id, index) => {
    if (typeof id === "string" && !rank.has(id)) rank.set(id, index);
  });
  return items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => (rank.get(a.item.id) ?? order.length + a.index) - (rank.get(b.item.id) ?? order.length + b.index))
    .map(({ item }) => item);
}

/**
 * Required one-time add-on lines for one tier, for the agreement fee
 * section. Tier-filtered exactly like checkout (`packageIds.includes(tier)`),
 * so no line appears that isn't charged on that tier. Only explicitly
 * selected ids list — a required option the selection never picked stays a
 * checkout charge, not an agreement line, matching the previous listing rule.
 */
export function requiredOneTimeAddOnsForTier(
  assessmentValue: unknown,
  selectedIds: readonly string[],
  tier: ServiceTier,
): Array<{ name: string; price: number }> {
  const selected = new Set(selectedIds);
  return proposalServiceAddOns(assessmentValue)
    .filter(
      (option) =>
        option.required === true &&
        option.billingCadence === "one-time" &&
        option.packageIds.includes(tier) &&
        selected.has(option.id),
    )
    .map((option) => ({ name: option.name, price: option.monthlyPrice }));
}
