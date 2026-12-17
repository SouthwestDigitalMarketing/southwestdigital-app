import type {
  AssessmentState,
  ProposalAdditionalOption,
  ProposalBonus,
} from "./ProposalCreationWorkspaceDemo";
import {
  includedServicePackages,
  servicePackageIds,
  SERVICE_TIERS,
} from "@/lib/quotes/proposalServices";
import type { PackageId } from "./proposalPackageNames";

export type ServiceRow = {
  id: string;
  option?: ProposalAdditionalOption;
  bonus?: ProposalBonus;
};
export type ServiceConfiguration = {
  included: PackageId[];
  optional: PackageId[];
  cadence: "monthly" | "one-time";
  price: number;
  visible: boolean;
  /** Add-ons only: the client cannot untick it; checkout charges it on every package it is offered on. */
  required?: boolean;
  /** Add-ons only: an included bonus, shown at `price` struck through and charged $0. */
  bonus?: boolean;
  /** Struck-through price shown next to the real one. */
  compareAtPrice?: number;
  /** Own step: shown on a step of its own instead of the add-ons grid when a title is set. */
  stepTitle?: string;
  stepIntro?: string;
  stepBullets?: string[];
  stepNote?: string;
  stepYesLabel?: string;
  stepNoLabel?: string;
  stepNoBullets?: string[];
  /** Choosing it waives the onboarding fee (Tom, 2026-12-13). */
  waivesOnboardingFee?: boolean;
  /** Asks which QuickBooks Online plan for a new file, and what kind of business it is for (Tom, 2026-12-14). */
  qboPlanChoice?: "real-estate" | "rentals" | "general";
};
type ServiceAssessment = Pick<
  AssessmentState,
  | "additionalOptions"
  | "bonuses"
  | "bonusPackageSelections"
  | "servicesInitialized"
>;

export function readServiceConfiguration(
  assessment: ServiceAssessment,
  row: ServiceRow,
): ServiceConfiguration {
  const item = row.option ?? row.bonus!;
  const included = row.bonus
    ? includedServicePackages(assessment, row.bonus)
    : [];
  return {
    included,
    optional: servicePackageIds(
      row.option
        ? (row.option.packageIds ??
            assessment.bonusPackageSelections[row.id] ??
            SERVICE_TIERS)
        : row.bonus?.addOnPackageIds,
    ).filter((id) => !included.includes(id)),
    cadence: item.billingCadence ?? (row.option ? "monthly" : "one-time"),
    price: (item.bonusValue ?? 0) > 0
      ? item.bonusValue!
      : row.option?.monthlyPrice ?? row.bonus?.addOnPrice ?? 0,
    visible: !item.archived && row.option?.showInProposal !== false,
    ...(item.required === true ? { required: true } : {}),
    ...(item.required === true && (item.bonusValue ?? 0) > 0 ? { bonus: true } : {}),
    ...((item.compareAtPrice ?? 0) > 0 ? { compareAtPrice: item.compareAtPrice } : {}),
    ...(item.stepTitle ? { stepTitle: item.stepTitle, stepIntro: item.stepIntro ?? "", stepBullets: item.stepBullets ?? [], stepNote: item.stepNote ?? "", ...(item.stepNoLabel ? { stepYesLabel: item.stepYesLabel ?? "", stepNoLabel: item.stepNoLabel, stepNoBullets: item.stepNoBullets ?? [] } : {}) } : {}),
    ...(item.waivesOnboardingFee ? { waivesOnboardingFee: true } : {}),
    ...(item.qboPlanChoice ? { qboPlanChoice: item.qboPlanChoice } : {}),
  };
}

// Apply the complete edit atomically. Reading or opening the editor never converts a row.
export function applyServiceConfiguration<T extends ServiceAssessment>(
  assessment: T,
  id: string,
  config: ServiceConfiguration,
): T {
  if (!Number.isFinite(config.price) || config.price < 0)
    throw new Error("Enter a valid nonnegative add-on price.");
  const option = assessment.additionalOptions.find((item) => item.id === id);
  const bonus = assessment.bonuses.find((item) => item.id === id);
  const item = option ?? bonus;
  if (!item) return assessment;
  const included = servicePackageIds(config.included);
  const optional = servicePackageIds(config.optional).filter(
    (tier) => !included.includes(tier),
  );
  const shared = {
    id,
    name: item.name,
    description: item.description,
    realEstateSpecific: item.realEstateSpecific,
    applicable: item.applicable,
    applicabilityReason: item.applicabilityReason,
    billingCadence: config.cadence,
    includedPlacement: item.includedPlacement,
  };
  // Keep existing included rows in their historical representation even when unassigned.
  const asBonus = Boolean(bonus) || included.length > 0;
  const nextBonus: ProposalBonus = {
    ...shared,
    archived: !config.visible,
    defaultPackageIds: included,
    addOnPrice: config.bonus ? 0 : config.price,
    addOnPackageIds: optional,
    ...(config.required || config.bonus ? { required: true } : {}),
    ...(config.bonus ? { bonusValue: config.price } : {}),
    ...((config.compareAtPrice ?? 0) > 0 ? { compareAtPrice: config.compareAtPrice } : {}),
    ...(config.stepTitle?.trim() ? {
      stepTitle: config.stepTitle.trim(),
      stepIntro: config.stepIntro?.trim() ?? "",
      stepBullets: (config.stepBullets ?? []).map((line) => line.trim()).filter(Boolean),
      stepNote: config.stepNote?.trim() ?? "", ...(config.stepNoLabel?.trim() ? { stepYesLabel: config.stepYesLabel?.trim() ?? "", stepNoLabel: config.stepNoLabel.trim(), stepNoBullets: (config.stepNoBullets ?? []).map((line) => line.trim()).filter(Boolean) } : {}),
    } : {}),
    ...(config.waivesOnboardingFee && !config.required && !config.bonus ? { waivesOnboardingFee: true } : {}),
    ...(config.qboPlanChoice && !config.required && !config.bonus ? { qboPlanChoice: config.qboPlanChoice } : {}),
  };
  return {
    ...assessment,
    servicesInitialized: true,
    additionalOptions: asBonus
      ? assessment.additionalOptions.filter((entry) => entry.id !== id)
      : assessment.additionalOptions.map((entry) =>
          entry.id === id
            ? {
                ...shared,
                archived: false,
                showInProposal: config.visible,
                monthlyPrice: config.bonus ? 0 : config.price,
                packageIds: optional,
                // Applying an edit used to drop the flag (Tom, 2026-12-12).
                ...(config.required || config.bonus ? { required: true } : {}),
                ...(config.bonus ? { bonusValue: config.price } : {}),
                ...((config.compareAtPrice ?? 0) > 0 ? { compareAtPrice: config.compareAtPrice } : {}),
                ...(config.stepTitle?.trim() ? {
                  stepTitle: config.stepTitle.trim(),
                  stepIntro: config.stepIntro?.trim() ?? "",
                  stepBullets: (config.stepBullets ?? []).map((line) => line.trim()).filter(Boolean),
                  stepNote: config.stepNote?.trim() ?? "", ...(config.stepNoLabel?.trim() ? { stepYesLabel: config.stepYesLabel?.trim() ?? "", stepNoLabel: config.stepNoLabel.trim(), stepNoBullets: (config.stepNoBullets ?? []).map((line) => line.trim()).filter(Boolean) } : {}),
                } : {}),
                ...(config.waivesOnboardingFee && !config.required && !config.bonus ? { waivesOnboardingFee: true } : {}),
                ...(config.qboPlanChoice && !config.required && !config.bonus ? { qboPlanChoice: config.qboPlanChoice } : {}),
              }
            : entry,
        ),
    bonuses: asBonus
      ? bonus
        ? assessment.bonuses.map((entry) => entry.id === id ? nextBonus : entry)
        : [...assessment.bonuses, nextBonus]
      : assessment.bonuses,
    bonusPackageSelections: {
      ...assessment.bonusPackageSelections,
      [id]: asBonus ? included : optional,
    },
  };
}
