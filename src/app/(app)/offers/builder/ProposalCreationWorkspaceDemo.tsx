"use client";

import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import AssessmentCardSection from "./AssessmentCardSection";
import AccountInventoryEditor from "./AccountInventoryEditor";
import { effectiveAssessment } from "./effectiveAssessment";
import {
  normalizeAccountInventory,
  validateBandOverride,
  type AccountEntry,
  type BandOverride,
} from "@/lib/quotes/accountInventory";
import type { ProposalOptionCatalogItem } from "@/lib/quotes/catalog";
import ProposalAppDemoHeader from "./ProposalAppDemoHeader";
import PricingSnapshotSidebar from "./PricingSnapshotSidebar";
import {
  announceProposalBuilderStateChange,
  assessmentStorageKey,
} from "./ProposalBuilderStorage";
import { ensureCurrentOfferBuilderHydrated, type OfferHydrationStatus } from "./offerBuilderHydration";
import { useProposalBuilderStateSync } from "./useProposalBuilderStateSync";
import {
  formatPersonName,
  resolvePrimaryContact,
  useProposalContactInfoDemoState,
  type ContactInfoState,
  type OwnerContact,
} from "./ProposalContactInfoState";
import {
  CircleHelp,
  Plus,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Trash2,
} from "lucide-react";
import {
  DEFAULT_HERO_CONTINUE_BUTTON,
  DEFAULT_HERO_MEDIA_BUTTON,
  normalizeHeroButton,
  type HeroButtonConfig,
} from "./heroButtons";
import {
  DEFAULT_URGENCY_OFFER,
  normalizeUrgencyOffer,
  type UrgencyOfferConfig,
} from "./urgencyOffer";
import { DEFAULT_PROPOSAL_THEME_ID, DEFAULT_PROPOSAL_MODE } from "./proposalThemes";
import {
  DEFAULT_PROPOSAL_PACKAGE_NAMES,
  normalizeProposalPackageNames,
  PROPOSAL_PACKAGE_IDS,
  resolveProposalPackageName,
  type PackageId,
  type ProposalPackageNames,
} from "./proposalPackageNames";
import {
  proposalCatalogOptionPrice,
  proposalCatalogOptionSelected,
} from "./proposalCatalogSync";
import { normalizeTierPackageIds } from "./proposalTierRanges";
import {
  applyGrowPriceOverride,
  buildPackagePricing,
  countValue,
  DEFAULT_PRICE_PER_TRANSACTION,
  getMonthlyRateBreakdown,
  perTransactionBasis,
  resolvePricePerTransaction,
  hasComplexRealEstateOperations,
  knownPaymentPlatformCount,
  knownRealEstateOperationCount,
  PACKAGE_PRICING,
  paymentPlatformComplexityCount,
  reconciliationAccountCount,
  transactionBandScore,
  type CountValue,
  type MonthlyRateBreakdownItem,
  type PackagePricingSpec,
  type PackagePricingSummary,
} from "@/lib/quotes/packagePricing";
import {
  buildCompanyBundleSnapshot,
  describeNewFileSetupCharge,
  hasCompanyBundle,
  normalizeCompanyBundle,
  resolveBundlePricingOptions,
  sanitizeBundlePricingOverride,
  type BundlePricingOptions,
  type CompanyBundleSnapshot,
  type CompanyEntry,
} from "@/lib/quotes/companyBundle";
import CompanyBundleEditor, { withSyncedMainAccounts } from "./CompanyBundleEditor";
import ComplexityChecklist from "./ComplexityChecklist";
import DesktopMigrationEditor from "./DesktopMigrationEditor";
import {
  COMPLEXITY_DRIVER_IDS,
  complexityDriverDefs,
  hasComplexitySelection,
  normalizeComplexitySelection,
  sanitizeComplexityDriverDefaults,
  type ComplexityDriverDefaultsPatch,
  type ComplexitySelection,
} from "@/lib/quotes/complexityDrivers";
import {
  findSuppressedFlatMigrationOptions,
  normalizeDesktopMigrationSelection,
  sanitizeDesktopMigrationDefaults,
  toPublicDesktopMigration,
  type DesktopMigrationPricingOptions,
  type DesktopMigrationSelection,
} from "@/lib/quotes/desktopMigration";
import {
  resolveDesktopMigrationPrice,
} from "@/lib/quotes/desktopMigrationWiring";
import {
  sanitizeBundlePricingDefaults,
  type OptionsTemplateAssessmentSlice,
} from "@/lib/quotes/optionsTemplates";
import {
  formatCaughtUpThrough as formatCleanupCaughtUpThrough,
  formatWrapUpDateLong as formatCleanupWrapUpDate,
  readCleanupPlan,
  type CleanupPlan,
} from "@/lib/quotes/cleanupPlan";
import {
  currentServiceStartMonth,
  formatServiceStartMonth,
  isServiceStartMonth,
  monthlyAlongsideStartText,
  normalizeServiceStartMonth,
  serviceStartMonthForPlan,
} from "@/lib/quotes/serviceStart";
import {
  ensureCleanupPlan,
  nextCleanupPlanOnPeriodsChange,
  resetCleanupWrapUp,
  setCleanupPaymentPlan,
  setCleanupWrapUpOverride,
} from "./cleanupPlanState";
import CleanupWrapUpCard from "./CleanupWrapUpCard";
import {
  normalizeBudgetLineCount,
  resolveBudgetReportingPrice,
} from "@/lib/quotes/budgetReportingPrice";

export {
  reconcileProposalAssessmentWithCatalog,
  type ProposalCatalogAssessmentSlice,
} from "./proposalCatalogSync";
import {
  applyCleanupDiscount,
  CLEANUP_DISCOUNT_LABEL_MAX_LENGTH,
  cleanupDiscountTag,
  DEFAULT_CLEANUP_DISCOUNT_LABEL,
  normalizeCleanupDiscountPercent,
  readCleanupDiscount,
} from "@/lib/quotes/cleanupDiscount";

export type { PackageId } from "./proposalPackageNames";
export type ProposalBonusId =
  | "stessa-migration"
  | "tax-preparer-coordination"
  | "property-reporting-setup"
  | "document-organization"
  | "quarterly-review"
  | "doublehq-client-portal"
  | "real-estate-chart-of-accounts"
  | "new-quickbooks-file"
  | "per-property-class-tracking";
type BookSetType = "" | "real-estate-only" | "mixed-books" | "other-business" | "unknown";
type RealEstateOperation =
  | "buy-hold"
  | "long-term-rentals"
  | "short-term-rentals"
  | "flips"
  | "land"
  | "development"
  | "unknown";
type TransactionBand = "" | "0-99" | "100-499" | "500-999" | "1000+" | "unknown";
export type HistoricalCleanupPeriod = {
  id: string;
  year: number;
  startMonth: number;
  endMonth: number;
  platform?: BookkeepingPlatform;
  purchasedOrSoldPropertiesCount?: number | "";
};
export type BookkeepingPlatform = "qbo" | "stessa" | "sage";

export function bookkeepingPlatformLabel(platform: BookkeepingPlatform | undefined) {
  if (platform === "stessa") return "Stessa";
  if (platform === "sage") return "Sage";
  return "QuickBooks Online";
}
type PaymentPlatform =
  | "paypal"
  | "cash-app"
  | "venmo"
  | "stripe"
  | "airbnb-payouts"
  | "other"
  | "unknown";
type EntityType =
  | ""
  | "llc"
  | "s-corp"
  | "c-corp"
  | "partnership"
  | "sole-proprietor"
  | "trust"
  | "other"
  | "unknown";
type TaxElection =
  | ""
  | "disregarded"
  | "partnership"
  | "s-corp"
  | "c-corp"
  | "trust-estate"
  | "unknown";
type PayrollProvider =
  | ""
  | "gusto"
  | "quickbooks-payroll"
  | "adp"
  | "paychex"
  | "rippling"
  | "justworks"
  | "other"
  | "unknown";
type PayCadence = "" | "weekly" | "every-other-week" | "twice-a-month" | "monthly" | "unknown";
type PayrollResponsibleParty =
  | ""
  | "owner"
  | "admin-assistant"
  | "internal-bookkeeper"
  | "payroll-provider-managed"
  | "outsourced-accountant"
  | "other"
  | "unknown";
type PayrollQboIntegrationStatus =
  | ""
  | "fully-integrated"
  | "partially-integrated"
  | "not-integrated"
  | "unsure";
type PayrollPaymentMethod =
  | "direct-deposit"
  | "paper-check"
  | "cash"
  | "venmo"
  | "zelle"
  | "cash-app"
  | "other"
  | "unknown";
type ContractorType =
  | "cleaner"
  | "landscaping"
  | "handyman"
  | "hvac"
  | "plumber"
  | "electrician"
  | "pest-control"
  | "pool-service"
  | "snow-removal"
  | "property-manager"
  | "locksmith"
  | "painter"
  | "other"
  | "unknown";
type ContractorPayCadence =
  | ""
  | "regular-schedule"
  | "per-job-milestone"
  | "mixed"
  | "unsure";
type ContactSourceType = "" | "primary-contact" | "business-owner" | "custom";
type CustomerInvoicingMethod =
  | "appfolio"
  | "buildium"
  | "rentec-direct"
  | "tenantcloud"
  | "quickbooks-invoicing"
  | "paypal"
  | "venmo"
  | "zelle"
  | "cash-app"
  | "check-mail"
  | "other"
  | "unknown";
type BankOption =
  | "chase"
  | "bank-of-america"
  | "wells-fargo"
  | "us-bank"
  | "pnc"
  | "truist"
  | "regions"
  | "fifth-third"
  | "mercury"
  | "novo"
  | "relay"
  | "bluevine"
  | "grasshopper"
  | "local-community-bank"
  | "other"
  | "unknown";
export type ProposalAdditionalOption = {
  id: string;
  name: string;
  description: string;
  monthlyPrice: number;
  showInProposal: boolean;
  archived: boolean;
  billingCadence?: ProposalBonusCadence;
  includedPlacement?: "main" | "included";
  packageIds?: PackageId[];
  // Charged on every package without the client ticking a box (e.g. a required migration).
  required?: boolean;
  // Included bonus: shown at this value struck through, charged monthlyPrice (0) (Tom, 2026-12-12).
  bonusValue?: number;
  // Own-step add-ons (Tom, 2026-12-12): a struck compare-at price, and a step of its own with a title, intro, bullets and fine print.
  compareAtPrice?: number;
  stepTitle?: string;
  stepIntro?: string;
  stepBullets?: string[];
  stepNote?: string;
  stepYesLabel?: string;
  stepNoLabel?: string;
  stepNoBullets?: string[];
  // Choosing it waives the onboarding fee, e.g. the Desktop migration (Tom, 2026-12-13).
  waivesOnboardingFee?: boolean;
  qboPlanChoice?: "real-estate" | "rentals" | "general";
  realEstateSpecific?: boolean;
  applicable?: boolean;
  applicabilityReason?: string;
};
export type ProposalBonusCadence = "monthly" | "one-time";
export type ProposalBonus = {
  id: string;
  name: string;
  description: string;
  archived: boolean;
  realEstateSpecific?: boolean;
  billingCadence?: ProposalBonusCadence;
  includedPlacement?: "main" | "included";
  defaultPackageIds?: PackageId[];
  addOnPrice?: number;
  addOnPackageIds?: PackageId[];
  // Same meaning as on ProposalAdditionalOption, for rows kept as bonuses (Tom, 2026-12-12).
  required?: boolean;
  bonusValue?: number;
  compareAtPrice?: number;
  stepTitle?: string;
  stepIntro?: string;
  stepBullets?: string[];
  stepNote?: string;
  stepYesLabel?: string;
  stepNoLabel?: string;
  stepNoBullets?: string[];
  waivesOnboardingFee?: boolean;
  qboPlanChoice?: "real-estate" | "rentals" | "general";
  applicable?: boolean;
  applicabilityReason?: string;
};
export type QboAccessStatus =
  | "not_requested"
  | "requested_not_received"
  | "invite_received_review_not_completed"
  | "review_completed"
  | "unknown";

export type AssessmentState = {
  servicesInitialized?: boolean;
  clientName: string;
  contactEmail: string;
  contactPhone: string;
  contactRole: string;
  companyName: string;
  bookSetType: BookSetType;
  realEstateOperations: RealEstateOperation[];
  transactionBand: TransactionBand;
  accounts: AccountEntry[];
  bandOverride: BandOverride | null;
  /** Spec 02 company bundle (canonical when present); `accounts` mirrors companies[0].accounts. */
  companies?: CompanyEntry[];
  /** Per-proposal override; set fields win, omitted fields fall through to the template/catalog/defaults. */
  bundlePricingOptions?: Partial<BundlePricingOptions>;
  /** Options-template defaults applied to the proposal; set fields beat the catalog, omitted fields fall through. */
  bundlePricingDefaults?: Partial<BundlePricingOptions>;
  /**
   * Spec 03 main-company complexity selection, written normalized by the
   * checklist UI and normalized again at pricing; absent on legacy proposals.
   */
  complexity?: ComplexitySelection;
  /** Options-template complexity driver defaults applied to the proposal. */
  complexityDriverDefaults?: ComplexityDriverDefaultsPatch;
  /**
   * Spec 05 QuickBooks Desktop → Online migration selection, written
   * normalized by the builder section and normalized again at pricing;
   * absent on legacy proposals.
   */
  desktopMigration?: DesktopMigrationSelection | null;
  /** Options-template Desktop-migration money defaults applied to the proposal. */
  desktopMigrationDefaults?: Partial<DesktopMigrationPricingOptions>;
  entityType: EntityType;
  taxElection: TaxElection;
  booksOverTwoMonthsBehind: boolean | null;
  runsPayroll: boolean | null;
  payrollProvider: PayrollProvider;
  payCadence: PayCadence;
  payrollResponsibleParty: PayrollResponsibleParty;
  payrollQboIntegrationStatus: PayrollQboIntegrationStatus;
  payrollPaymentMethods: PayrollPaymentMethod[];
  payrollContactSource: ContactSourceType;
  payrollContactOwnerId: string;
  payrollContactFirstName: string;
  payrollContactLastName: string;
  payrollContactEmail: string;
  payrollContactPhone: string;
  numberOfProperties: CountValue;
  numberOfEntities: CountValue;
  employeesCount: CountValue;
  contractorsCount: CountValue;
  recurringContractorTypes: ContractorType[];
  contractorPayCadence: ContractorPayCadence;
  hasAdminAssistant: boolean | null;
  adminAssistantContactSource: ContactSourceType;
  adminAssistantContactOwnerId: string;
  adminAssistantFirstName: string;
  adminAssistantLastName: string;
  adminAssistantEmail: string;
  adminAssistantPhone: string;
  bankAccountsCount: CountValue;
  creditCardsCount: CountValue;
  unconnectedBankAccountsCount: CountValue;
  unconnectedCreditCardsCount: CountValue;
  paymentPlatforms: PaymentPlatform[];
  zeroBalancePlatformCount: CountValue;
  loansCount: CountValue;
  vehicleNotesCount: CountValue;
  linesOfCreditCount: CountValue;
  unconnectedLinesOfCreditCount: CountValue;
  banksUsed: BankOption[];
  banksAllowDelegateAccess: boolean | null;
  customerInvoicingMethods: CustomerInvoicingMethod[];
  acceptsTipsForContractors: boolean | null;
  hasTipsLiabilityAccount: boolean | null;
  cleanupStartMonth: string;
  cleanupEndMonth: string;
  historicalCleanupPeriods: HistoricalCleanupPeriod[];
  /**
   * Spec 04 wrap-up plan (snapshot key `assessment.cleanupPlan`). Absent on
   * legacy drafts; created only by explicit staff interaction (see
   * cleanupPlanState.ts), never on load. Carries through save/publish
   * untouched and prices nothing by itself.
   */
  cleanupPlan?: CleanupPlan | null;
  isTestProposal: boolean;
  waiveOnboardingFee: boolean;
  onboardingFeeOverride: number | null;
  /** Dollars already paid, credited against today's payment on the public proposal. */
  firstPaymentCredit: number;
  /**
   * Spec 06 client-readable reason for the credit (shown to the client on
   * the credit line). "" = none (the default label). Trimmed and capped
   * when published; the checkout stores it only with a carried remainder.
   */
  firstPaymentCreditReason: string;
  /**
   * Spec 06 explicit service-start month ("YYYY-MM"). "" = unset: the
   * checkout derives the default (1st of next month) or, with a cleanup
   * plan, the wrap-up month. An explicit month always wins.
   */
  serviceStartMonth: string;
  /**
   * Owner decision (Tom, 2026-12-05): start monthly service on
   * `serviceStartMonth` while the cleanup runs, instead of at wrap-up. The
   * first month is due at signing with onboarding. Absent/false = today's
   * behaviour; only active with a valid `serviceStartMonth`.
   */
  monthlyAlongsideCleanup?: boolean;
  /**
   * Per-offer cleanup (catch-up) discount, 0–100 (Tom, 2026-12-05). Applies
   * to the historical cleanup estimate only — never monthly service,
   * onboarding or add-ons. Absent/0 = no discount (existing offers unchanged).
   */
  cleanupDiscountPercent?: number;
  /** Client-facing label for the discount; "" / absent = "Catch-up discount". */
  cleanupDiscountLabel?: string;
  /** Optional "YYYY-MM-DD"; the client tag reads "50% off · expires Dec 15th". */
  cleanupDiscountExpires?: string;
  showOriginalOneTimePrices: boolean;
  annualSavingsPercent: number;
  packageNames: ProposalPackageNames;
  includeConditionalStessaMigration: boolean;
  includeTaxPreparerCoordinationCall: boolean;
  includePropertyLevelReportingSetup: boolean;
  includeDocumentOrganizationSetup: boolean;
  includeQuarterlyFinancialReview: boolean;
  includeDoubleHqClientPortal: boolean;
  includeRealEstateChartOfAccounts: boolean;
  includeNewQuickBooksFileSetup: boolean;
  bonusPackageSelections: Record<string, PackageId[]>;
  offerAdvancedReceiptManagement: boolean;
  advancedReceiptManagementPriceOverride: number | null;
  offerProjectTracking: boolean;
  projectTrackingPriceOverride: number | null;
  offerBudgetReporting: boolean;
  budgetReportingPriceOverride: number | null;
  // Budget add-on price input: P&L accounts with activity in the last 12
  // months. Null = not counted yet (priced at the minimum).
  budgetLineCount: number | null;
  offerSalesTaxFiling: boolean;
  salesTaxFilingPriceOverride: number | null;
  includeRegisteredAgentService: boolean;
  additionalOptions: ProposalAdditionalOption[];
  bonuses: ProposalBonus[];
  optionsCatalogOrder: string[];
  // Set by the Services step's up/down buttons; the proposal lists add-ons in
  // this order. Absent until someone reorders, so legacy proposals are unchanged.
  addOnOrder?: string[];
  featuredImageUrl: string;
  featuredVideoUrl: string;
  featuredMediaId: string;
  introHeadline: string;
  introBody: string;
  heroMediaButton: HeroButtonConfig;
  heroContinueButton: HeroButtonConfig;
  urgencyOffer: UrgencyOfferConfig;
  proposalTheme: string;
  proposalMode: "light" | "dark";
  agreementTemplateId?: string;
  agreementTemplateName?: string;
  // The signed page is a short acceptance; the full service agreement is sent after payment.
  contractFollowsPayment?: boolean;
  agreementTemplateContent?: string;
  ongoingBookkeepingPlatform: BookkeepingPlatform;
  platformMigrationEnabled: boolean;
  platformMigrationEffectiveMonth: string;
  cleanupPurchasedOrSoldPropertiesCount: CountValue;
  discretionaryMultiplier: number;
  discretionaryMultiplierNote: string;
  /**
   * Per-transaction rate (Tom, 2026-12-05): Maintain monthly = rate x the
   * account inventory's average monthly transactions. Defaults to
   * DEFAULT_PRICE_PER_TRANSACTION; stored snapshots from before the rule
   * gain it only when loaded and re-saved in the builder.
   */
  pricePerTransaction: number;
  currentBookkeepingStatus: string;
  assessmentNotes: string;
  qboAccessStatus: QboAccessStatus;
};

type PackageDefinition = PackagePricingSpec & {
  name: string;
  description: string;
  accentClass: string;
  icon: typeof ShieldCheck;
  clientFit: string;
};

type RecommendationSummary = {
  servicePath: string;
  packageId: PackageId;
  confidence: string;
  rationale: string[];
  watchouts: string[];
};

type ProposalAssessmentStep = "scale" | "complexity" | "adjustments";

const CURRENT_DATE = new Date();
const CURRENT_YEAR = CURRENT_DATE.getFullYear();
const LAST_COMPLETED_MONTH = Math.max(1, CURRENT_DATE.getMonth());
const MONTH_OPTIONS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const INITIAL_ASSESSMENT: AssessmentState = {
  clientName: "",
  contactEmail: "",
  contactPhone: "",
  contactRole: "",
  companyName: "",
  bookSetType: "",
  realEstateOperations: [],
  transactionBand: "",
  accounts: [],
  bandOverride: null,
  entityType: "",
  taxElection: "",
  booksOverTwoMonthsBehind: null,
  runsPayroll: null,
  payrollProvider: "unknown",
  payCadence: "unknown",
  payrollResponsibleParty: "unknown",
  payrollQboIntegrationStatus: "unsure",
  payrollPaymentMethods: ["unknown"],
  payrollContactSource: "",
  payrollContactOwnerId: "owner-1",
  payrollContactFirstName: "",
  payrollContactLastName: "",
  payrollContactEmail: "",
  payrollContactPhone: "",
  numberOfProperties: 0,
  numberOfEntities: 0,
  employeesCount: 0,
  contractorsCount: 0,
  recurringContractorTypes: ["unknown"],
  contractorPayCadence: "unsure",
  hasAdminAssistant: null,
  adminAssistantContactSource: "",
  adminAssistantContactOwnerId: "owner-1",
  adminAssistantFirstName: "",
  adminAssistantLastName: "",
  adminAssistantEmail: "",
  adminAssistantPhone: "",
  bankAccountsCount: 0,
  creditCardsCount: 0,
  unconnectedBankAccountsCount: 0,
  unconnectedCreditCardsCount: 0,
  paymentPlatforms: ["unknown"],
  zeroBalancePlatformCount: 0,
  loansCount: 0,
  vehicleNotesCount: 0,
  linesOfCreditCount: 0,
  unconnectedLinesOfCreditCount: 0,
  banksUsed: ["unknown"],
  banksAllowDelegateAccess: null,
  customerInvoicingMethods: ["unknown"],
  acceptsTipsForContractors: null,
  hasTipsLiabilityAccount: null,
  cleanupStartMonth: `${CURRENT_YEAR}-01`,
  cleanupEndMonth: `${CURRENT_YEAR}-${String(LAST_COMPLETED_MONTH).padStart(2, "0")}`,
  historicalCleanupPeriods: [
    {
      id: `cleanup-${CURRENT_YEAR}`,
      year: CURRENT_YEAR,
      startMonth: 1,
      endMonth: LAST_COMPLETED_MONTH,
      platform: "qbo",
      purchasedOrSoldPropertiesCount: 0,
    },
  ],
  isTestProposal: false,
  waiveOnboardingFee: false,
  onboardingFeeOverride: null,
  firstPaymentCredit: 0,
  firstPaymentCreditReason: "",
  serviceStartMonth: "",
  showOriginalOneTimePrices: true,
  annualSavingsPercent: 20,
  packageNames: { ...DEFAULT_PROPOSAL_PACKAGE_NAMES },
  includeConditionalStessaMigration: false,
  includeTaxPreparerCoordinationCall: true,
  includePropertyLevelReportingSetup: false,
  includeDocumentOrganizationSetup: false,
  includeQuarterlyFinancialReview: false,
  includeDoubleHqClientPortal: false,
  includeRealEstateChartOfAccounts: false,
  includeNewQuickBooksFileSetup: false,
  bonusPackageSelections: {},
  offerAdvancedReceiptManagement: false,
  advancedReceiptManagementPriceOverride: null,
  offerProjectTracking: false,
  projectTrackingPriceOverride: null,
  offerBudgetReporting: false,
  budgetReportingPriceOverride: null,
  budgetLineCount: null,
  offerSalesTaxFiling: false,
  salesTaxFilingPriceOverride: null,
  includeRegisteredAgentService: false,
  additionalOptions: [],
  bonuses: [],
  optionsCatalogOrder: [],
  featuredImageUrl: "",
  featuredVideoUrl: "",
  featuredMediaId: "",
  introHeadline: "",
  introBody: "",
  heroMediaButton: DEFAULT_HERO_MEDIA_BUTTON,
  heroContinueButton: DEFAULT_HERO_CONTINUE_BUTTON,
  urgencyOffer: DEFAULT_URGENCY_OFFER,
  proposalTheme: DEFAULT_PROPOSAL_THEME_ID,
  proposalMode: DEFAULT_PROPOSAL_MODE,
  ongoingBookkeepingPlatform: "qbo",
  platformMigrationEnabled: false,
  platformMigrationEffectiveMonth: "",
  cleanupPurchasedOrSoldPropertiesCount: 0,
  discretionaryMultiplier: 1,
  discretionaryMultiplierNote: "",
  pricePerTransaction: DEFAULT_PRICE_PER_TRANSACTION,
  currentBookkeepingStatus: "",
  assessmentNotes: "",
  qboAccessStatus: "not_requested",
};

const ADVANCED_RECEIPT_MANAGEMENT_PRICING: Record<TransactionBand, number> = {
  "": 180,
  "0-99": 99,
  "100-499": 499,
  "500-999": 999,
  "1000+": 1000,
  unknown: 180,
};

export function getAdvancedReceiptManagementPrice(assessment: AssessmentState) {
  assessment = effectiveAssessment(assessment);
  const minimumPrice = ADVANCED_RECEIPT_MANAGEMENT_PRICING[assessment.transactionBand];
  return assessment.advancedReceiptManagementPriceOverride === null
    ? minimumPrice
    : Math.max(minimumPrice, assessment.advancedReceiptManagementPriceOverride);
}

export function getProjectTrackingPrice(assessment: AssessmentState) {
  return assessment.projectTrackingPriceOverride ?? 150;
}

export function getBudgetReportingPrice(assessment: AssessmentState) {
  return resolveBudgetReportingPrice(assessment);
}

export function getSalesTaxFilingPrice(assessment: AssessmentState) {
  return assessment.salesTaxFilingPriceOverride ?? 650;
}

export function getProposalAdditionalOptions(
  assessment: AssessmentState,
  catalogItems: ProposalOptionCatalogItem[] = [],
): ProposalAdditionalOption[] {
  if (assessment.servicesInitialized || assessment.additionalOptions.length > 0) return assessment.additionalOptions;
  const catalogOptions = catalogItems.filter((item) => item.defaultInclusion === "optional");
  if (catalogOptions.length > 0) {
    return catalogOptions.map((item) => ({
      id: item.offerKey,
      name: item.name,
      description: item.description,
      monthlyPrice: proposalCatalogOptionPrice(item, assessment),
      showInProposal: proposalCatalogOptionSelected(item, assessment),
      archived: false,
      billingCadence: item.billingCadence === "monthly" ? "monthly" : "one-time",
      packageIds: normalizeTierPackageIds(item.defaultPackageIds),
      realEstateSpecific: item.realEstateSpecific,
    }));
  }

  return [
    { id: "advanced-receipt-management", name: "Advanced Receipt Management", description: "Enhanced receipt collection, organization, and matching support.", monthlyPrice: getAdvancedReceiptManagementPrice(assessment), showInProposal: assessment.offerAdvancedReceiptManagement, archived: false },
    { id: "project-tracking", name: "Project Tracking", description: "Income, cost, and profitability tracking for Improve and Grow.", monthlyPrice: getProjectTrackingPrice(assessment), showInProposal: assessment.offerProjectTracking, archived: false },
    { id: "budget-reporting", name: "Budget Setup & Budget vs. Actuals Reporting", description: "Build the client’s budget and provide recurring budget-versus-actuals reporting.", monthlyPrice: getBudgetReportingPrice(assessment), showInProposal: assessment.offerBudgetReporting, archived: false },
    { id: "sales-tax-filing", name: "Sales Tax Filing & Remittance", description: "Calculate, file, and remit the client’s sales tax payments.", monthlyPrice: getSalesTaxFilingPrice(assessment), showInProposal: assessment.offerSalesTaxFiling, archived: false },
    { id: "tax-preparer-coordination", name: "Tax Preparer Coordination", description: "Coordinate with the client’s tax preparer and provide organized bookkeeping records.", monthlyPrice: 0, showInProposal: assessment.includeTaxPreparerCoordinationCall, archived: false },
    { id: "registered-agent-service", name: "Registered Agent Service", description: "Forward official state correspondence to the designated contact.", monthlyPrice: 0, showInProposal: assessment.includeRegisteredAgentService, archived: false },
  ];
}

const DEFAULT_PROPOSAL_BONUSES: ProposalBonus[] = [
  { id: "stessa-migration", name: "QuickBooks to Stessa Migration", description: "We will move the client's books to Stessa for free when they buy the cleanup and monthly bookkeeping in this offer.", archived: false, realEstateSpecific: true },
  { id: "property-reporting-setup", name: "Reports by Property", description: "We will set up the books so the client can see income and costs for each property.", archived: false, realEstateSpecific: true },
  { id: "document-organization", name: "Bookkeeping Document Organization", description: "We organize the documents you provide as part of the bookkeeping process.", archived: false },
  { id: "quarterly-review", name: "First Quarterly Review", description: "After the first full quarter, we will meet with the client to review reports, answer questions, and plan the next steps.", archived: false },
  { id: "doublehq-client-portal", name: "DoubleHQ Client Portal", description: "The client gets one online place to talk with our team, send files, view requests, and check the work in progress.", archived: false },
  { id: "real-estate-chart-of-accounts", name: "Real Estate Chart of Accounts", description: "We will add our real estate Chart of Accounts to the client's current QuickBooks file. This makes reports easier to read and keeps the books consistent.", archived: false, realEstateSpecific: true },
  { id: "new-quickbooks-file", name: "New QuickBooks Setup", description: "If a fresh start is best, we will build a new QuickBooks file for monthly bookkeeping. It will include our Real Estate Chart of Accounts.", archived: false, realEstateSpecific: true },
  { id: "per-property-class-tracking", name: "Per-Property Class Tracking", description: "Track income and expenses by property using classes for property-level reporting.", archived: false, realEstateSpecific: true, billingCadence: "monthly" },
];

export function getProposalBonuses(
  assessment: AssessmentState,
  catalogItems: ProposalOptionCatalogItem[] = [],
): ProposalBonus[] {
  if (assessment.servicesInitialized) return assessment.bonuses;
  const catalogBonuses = catalogItems.filter((item) => item.defaultInclusion === "included");
  const mapCatalogBonus = (item: ProposalOptionCatalogItem): ProposalBonus => ({
    id: item.offerKey,
    name: item.name,
    description: item.description,
    archived: false,
    realEstateSpecific: item.realEstateSpecific,
    billingCadence: item.billingCadence === "monthly" ? "monthly" : "one-time",
    defaultPackageIds: normalizeTierPackageIds(item.defaultPackageIds),
    ...(item.defaultPrice > 0 && normalizeTierPackageIds(item.defaultPackageIds).length > 0
      ? {
          addOnPrice: item.defaultPrice,
          addOnPackageIds: PROPOSAL_PACKAGE_IDS.filter(
            (id) => !normalizeTierPackageIds(item.defaultPackageIds).includes(id),
          ),
        }
      : {}),
  });
  if (assessment.bonuses.length > 0 || assessment.additionalOptions.length > 0) {
    const existingIds = new Set([
      ...assessment.bonuses.map((item) => item.id),
      ...assessment.additionalOptions.map((item) => item.id),
    ]);
    const newlyCatalogedCoreServices = catalogBonuses
      .filter((item) => item.offerSection === "core-services" && !existingIds.has(item.offerKey))
      .map(mapCatalogBonus);
    return [...assessment.bonuses, ...newlyCatalogedCoreServices];
  }
  if (catalogBonuses.length > 0) {
    return catalogBonuses.map(mapCatalogBonus);
  }
  return DEFAULT_PROPOSAL_BONUSES;
}

export function getOptionsCatalogOrder(
  assessment: AssessmentState,
  catalogItems: ProposalOptionCatalogItem[] = [],
): string[] {
  const optionIds = getProposalAdditionalOptions(assessment, catalogItems).map((item) => item.id);
  const bonusIds = getProposalBonuses(assessment, catalogItems).map((item) => item.id);
  const known = new Set([...optionIds, ...bonusIds]);
  const stored = assessment.optionsCatalogOrder.filter((id) => known.has(id));
  const missing = [...optionIds, ...bonusIds].filter((id) => !stored.includes(id));
  return [...stored, ...missing];
}

const PACKAGES: PackageDefinition[] = [
  {
    ...PACKAGE_PRICING.grow,
    name: "Grow",
    description:
      "Includes everything in Improve, plus concierge support, CFO-level reporting, faster turnaround, and more proactive financial guidance.",
    accentClass: "text-emerald-600",
    icon: Sparkles,
    clientFit:
      "Best for owners who want high-touch support, executive-level visibility, and a more strategic finance partner.",
  },
  {
    ...PACKAGE_PRICING.improve,
    name: "Improve",
    description:
      "Includes everything in Maintain, plus budgeting, advanced reporting, A/R and A/P reporting visibility, and stronger operating insight.",
    accentClass: "text-indigo-600",
    icon: TrendingUp,
    clientFit:
      "Best for most investors who want stronger visibility, better operating support, and more confidence in the numbers.",
  },
  {
    ...PACKAGE_PRICING.maintain,
    name: "Maintain",
    description:
      "Core monthly bookkeeping, reconciliations, and clean monthly financials for owners who want reliable books and a steady close process.",
    accentClass: "text-amber-600",
    icon: ShieldCheck,
    clientFit:
      "Best for owners who need a reliable monthly close, clean books, and a simpler ongoing support structure.",
  },
];

const MAINTAIN_PACKAGE = PACKAGES.find((pkg) => pkg.id === "maintain") as PackageDefinition;

const INPUT_CLASS_NAME =
  "w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-base text-slate-900 shadow-sm transition focus:border-brandnavy focus:outline-none focus:ring-2 focus:ring-brandnavy/10";
const FIELD_LABEL_CLASS =
  "text-sm font-semibold uppercase tracking-[0.08em] text-slate-500";


export const BOOK_SET_OPTIONS: Array<{ value: BookSetType; label: string; description: string }> = [
  {
    value: "",
    label: "Select...",
    description: "",
  },
  {
    value: "real-estate-only",
    label: "Real estate books only",
    description: "The books are primarily for real estate ownership or operations.",
  },
  {
    value: "mixed-books",
    label: "Real estate + other",
    description: "The books combine real estate activity with another operating business or side activity.",
  },
  {
    value: "other-business",
    label: "Non-RE business",
    description: "The books are not primarily real-estate books.",
  },
  {
    value: "unknown",
    label: "Unknown",
    description: "The primary activity in the books has not been confirmed yet.",
  },
];

export const QBO_ACCESS_STATUS_OPTIONS: Array<{
  value: QboAccessStatus;
  label: string;
}> = [
  {
    value: "not_requested",
    label: "Not yet invited",
  },
  {
    value: "requested_not_received",
    label: "Invited — awaiting acceptance",
  },
  {
    value: "invite_received_review_not_completed",
    label: "Accepted — pending file review",
  },
  {
    value: "review_completed",
    label: "File reviewed",
  },
  {
    value: "unknown",
    label: "Unknown",
  },
];

export const REAL_ESTATE_OPERATIONS: Array<{ value: RealEstateOperation; label: string }> = [
  { value: "buy-hold", label: "Buy and hold" },
  { value: "long-term-rentals", label: "Long-term rentals" },
  { value: "short-term-rentals", label: "Short-term rentals" },
  { value: "flips", label: "Flips" },
  { value: "land", label: "Land" },
  { value: "development", label: "Development" },
  { value: "unknown", label: "Unknown" },
];

const TRANSACTION_BANDS: Array<{ value: TransactionBand; label: string; score: number }> = [
  { value: "", label: "Select...", score: 0 },
  { value: "0-99", label: "0-99 / month", score: 0 },
  { value: "100-499", label: "100-499 / month", score: 1 },
  { value: "500-999", label: "500-999 / month", score: 2 },
  { value: "1000+", label: "1000+ / month", score: 3 },
  { value: "unknown", label: "Unknown", score: 0 },
];

export const ENTITY_TYPE_OPTIONS: Array<{ value: EntityType; label: string }> = [
  { value: "", label: "Select..." },
  { value: "llc", label: "LLC" },
  { value: "s-corp", label: "S Corp" },
  { value: "c-corp", label: "C Corp" },
  { value: "partnership", label: "Partnership" },
  { value: "sole-proprietor", label: "Sole proprietor" },
  { value: "trust", label: "Trust" },
  { value: "other", label: "Other" },
  { value: "unknown", label: "Unknown" },
];

export const TAX_ELECTION_OPTIONS: Array<{ value: TaxElection; label: string }> = [
  { value: "", label: "Select..." },
  { value: "disregarded", label: "Disregarded" },
  { value: "partnership", label: "Partnership" },
  { value: "s-corp", label: "S Corp" },
  { value: "c-corp", label: "C Corp" },
  { value: "trust-estate", label: "Trust / estate" },
  { value: "unknown", label: "Unknown" },
];

const PAYROLL_PROVIDER_OPTIONS: Array<{ value: PayrollProvider; label: string }> = [
  { value: "", label: "Select..." },
  { value: "gusto", label: "Gusto" },
  { value: "quickbooks-payroll", label: "QuickBooks Payroll" },
  { value: "adp", label: "ADP" },
  { value: "paychex", label: "Paychex" },
  { value: "rippling", label: "Rippling" },
  { value: "justworks", label: "Justworks" },
  { value: "other", label: "Other" },
  { value: "unknown", label: "Unknown" },
];

const PAY_CADENCE_OPTIONS: Array<{ value: PayCadence; label: string }> = [
  { value: "", label: "Select..." },
  { value: "weekly", label: "Weekly" },
  { value: "every-other-week", label: "Every other week" },
  { value: "twice-a-month", label: "Twice a month" },
  { value: "monthly", label: "Monthly" },
  { value: "unknown", label: "Unknown" },
];

const PAYROLL_RESPONSIBLE_PARTY_OPTIONS: Array<{
  value: PayrollResponsibleParty;
  label: string;
}> = [
  { value: "", label: "Select..." },
  { value: "owner", label: "Owner (does it themselves)" },
  { value: "admin-assistant", label: "Admin Assistant / Office Staff" },
  { value: "internal-bookkeeper", label: "Internal Bookkeeper / Controller" },
  { value: "payroll-provider-managed", label: "Payroll Provider (Full-Service / Managed)" },
  { value: "outsourced-accountant", label: "Outsourced Accountant / CPA" },
  { value: "other", label: "Other" },
  { value: "unknown", label: "Unknown" },
];

const PAYROLL_QBO_INTEGRATION_STATUS_OPTIONS: Array<{
  value: PayrollQboIntegrationStatus;
  label: string;
  description: string;
}> = [
  { value: "", label: "Select...", description: "" },
  {
    value: "fully-integrated",
    label: "Yes — fully integrated",
    description: "Journal entries sync automatically from the payroll provider into QBO.",
  },
  {
    value: "partially-integrated",
    label: "Partially — some manual entry",
    description: "Some payroll JEs sync automatically, but part of the process still needs manual entry.",
  },
  {
    value: "not-integrated",
    label: "No — not integrated",
    description: "Payroll JEs are entered manually each pay period.",
  },
  {
    value: "unsure",
    label: "Unsure / needs review",
    description: "",
  },
];

const PAYROLL_PAYMENT_METHOD_OPTIONS: Array<{ value: PayrollPaymentMethod; label: string }> = [
  { value: "direct-deposit", label: "Direct Deposit" },
  { value: "paper-check", label: "Paper Check" },
  { value: "cash", label: "Cash" },
  { value: "venmo", label: "Venmo" },
  { value: "zelle", label: "Zelle" },
  { value: "cash-app", label: "Cash App" },
  { value: "other", label: "Other" },
  { value: "unknown", label: "Unknown" },
];

const PAYMENT_PLATFORM_OPTIONS: Array<{ value: PaymentPlatform; label: string }> = [
  { value: "paypal", label: "PayPal" },
  { value: "cash-app", label: "Cash App" },
  { value: "venmo", label: "Venmo" },
  { value: "stripe", label: "Stripe" },
  { value: "airbnb-payouts", label: "Airbnb Payouts" },
  { value: "other", label: "Other" },
  { value: "unknown", label: "Unknown" },
];

const CONTRACTOR_TYPE_OPTIONS: Array<{ value: ContractorType; label: string }> = [
  { value: "cleaner", label: "Cleaner / Turnover" },
  { value: "landscaping", label: "Landscaping / Lawn Care" },
  { value: "handyman", label: "Handyman" },
  { value: "hvac", label: "HVAC" },
  { value: "plumber", label: "Plumber" },
  { value: "electrician", label: "Electrician" },
  { value: "pest-control", label: "Pest Control" },
  { value: "pool-service", label: "Pool Service" },
  { value: "snow-removal", label: "Snow Removal" },
  { value: "property-manager", label: "Property Manager" },
  { value: "locksmith", label: "Locksmith" },
  { value: "painter", label: "Painter" },
  { value: "other", label: "Other" },
  { value: "unknown", label: "Unknown" },
];

const CONTRACTOR_PAY_CADENCE_OPTIONS: Array<{
  value: ContractorPayCadence;
  label: string;
  description: string;
}> = [
  { value: "", label: "Select...", description: "" },
  {
    value: "regular-schedule",
    label: "Regular Schedule",
    description: "Contractors are paid on a set recurring cadence, similar to payroll.",
  },
  {
    value: "per-job-milestone",
    label: "Per Job / Milestone",
    description: "Contractors are paid as individual jobs or milestones are completed.",
  },
  {
    value: "mixed",
    label: "Mix of Both",
    description: "Some contractors are on a regular schedule, others are paid per job.",
  },
  { value: "unsure", label: "Unsure / Needs Review", description: "" },
];

const CONTACT_SOURCE_OPTIONS: Array<{ value: ContactSourceType; label: string }> = [
  { value: "", label: "Select..." },
  { value: "primary-contact", label: "Same as Primary Contact" },
  { value: "business-owner", label: "Business Owner" },
  { value: "custom", label: "Someone Else" },
];

const CUSTOMER_INVOICING_METHOD_OPTIONS: Array<{ value: CustomerInvoicingMethod; label: string }> = [
  { value: "appfolio", label: "AppFolio" },
  { value: "buildium", label: "Buildium" },
  { value: "rentec-direct", label: "Rentec Direct" },
  { value: "tenantcloud", label: "TenantCloud" },
  { value: "quickbooks-invoicing", label: "QuickBooks Invoicing" },
  { value: "paypal", label: "PayPal" },
  { value: "venmo", label: "Venmo" },
  { value: "zelle", label: "Zelle" },
  { value: "cash-app", label: "Cash App" },
  { value: "check-mail", label: "Check / Mail" },
  { value: "other", label: "Other" },
  { value: "unknown", label: "Unknown" },
];

const BANK_OPTIONS: Array<{ value: BankOption; label: string }> = [
  { value: "chase", label: "Chase" },
  { value: "bank-of-america", label: "Bank of America" },
  { value: "wells-fargo", label: "Wells Fargo" },
  { value: "us-bank", label: "US Bank" },
  { value: "pnc", label: "PNC" },
  { value: "truist", label: "Truist" },
  { value: "regions", label: "Regions" },
  { value: "fifth-third", label: "Fifth Third Bank" },
  { value: "mercury", label: "Mercury" },
  { value: "novo", label: "Novo" },
  { value: "relay", label: "Relay" },
  { value: "bluevine", label: "Bluevine" },
  { value: "grasshopper", label: "Grasshopper Bank" },
  { value: "local-community-bank", label: "Local / Community Bank" },
  { value: "other", label: "Other" },
  { value: "unknown", label: "Unknown" },
];

export function formatCurrency(value: number, suffix = "") {
  return `$${value.toLocaleString("en-US")}${suffix}`;
}

function renderPricingBreakdownRows(items: MonthlyRateBreakdownItem[], keyPrefix: string) {
  return items.map((item, index) => (
    <div
      key={`${keyPrefix}-${item.label}`}
      className={`proposal-builder-breakdown-card flex items-center justify-between gap-4 py-2 text-base ${
        index === 0 ? "border-t border-slate-200" : ""
      }`}
    >
      <span className="px-5 text-slate-600">{item.label}</span>
      <span className="px-5 font-medium text-slate-900">{formatCurrency(item.amount)}</span>
    </div>
  ));
}

function calculateInclusiveMonths(startMonth: string, endMonth: string) {
  if (!startMonth || !endMonth) return 0;

  const [startYear, startMonthNumber] = startMonth.split("-").map(Number);
  const [endYear, endMonthNumber] = endMonth.split("-").map(Number);

  if (
    !Number.isFinite(startYear) ||
    !Number.isFinite(startMonthNumber) ||
    !Number.isFinite(endYear) ||
    !Number.isFinite(endMonthNumber)
  ) {
    return 0;
  }

  const startIndex = startYear * 12 + (startMonthNumber - 1);
  const endIndex = endYear * 12 + (endMonthNumber - 1);

  if (endIndex < startIndex) return 0;

  return endIndex - startIndex + 1;
}

function resolveContactSourceValues(
  source: ContactSourceType,
  ownerId: string,
  custom: { firstName: string; lastName: string; email: string; phone: string },
  contactInfo: ContactInfoState,
) {
  if (source === "primary-contact") {
    return resolvePrimaryContact(contactInfo);
  }

  if (source === "business-owner") {
    const owner = contactInfo.owners.find((item) => item.id === ownerId);
    return {
      firstName: owner?.firstName ?? "",
      lastName: owner?.lastName ?? "",
      email: owner?.email ?? "",
      phone: owner?.phone ?? "",
    };
  }

  return custom;
}

function parseCountInput(value: string): CountValue {
  return value === "" ? "" : Number(value) || 0;
}

/**
 * Raw rate while typing: an empty or invalid field stores 0 so the input can
 * be cleared; pricing reads 0 as the $3.00 fallback
 * (`resolvePricePerTransaction`).
 */
export function parsePricePerTransactionInput(value: string) {
  if (value.trim() === "") return 0;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return 0;
  return resolvePricePerTransaction(parsed);
}

function parseMultiplierInput(value: string) {
  if (value === "") return 1;

  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return 1;

  return Math.max(0, parsed);
}

export const DEFAULT_ANNUAL_SAVINGS_PERCENT = 20;
export const ONBOARDING_BASE_FEE = 500;
export const ONBOARDING_FEE_PER_CLEANUP_MONTH = 20;

export function getCleanupMonthCount(assessment: {
  historicalCleanupPeriods: Array<{ startMonth: number; endMonth: number }>;
}) {
  return assessment.historicalCleanupPeriods.reduce(
    (total, period) => total + Math.max(0, period.endMonth - period.startMonth + 1),
    0,
  );
}

export function getStandardOnboardingFee(cleanupMonths: number) {
  return ONBOARDING_BASE_FEE + cleanupMonths * ONBOARDING_FEE_PER_CLEANUP_MONTH;
}

export function getListedOnboardingFee(
  assessment: {
    onboardingFeeOverride?: number | null;
    historicalCleanupPeriods?: Array<{ startMonth: number; endMonth: number }>;
  },
  cleanupMonths = getCleanupMonthCount({
    historicalCleanupPeriods: assessment.historicalCleanupPeriods ?? [],
  }),
) {
  if (typeof assessment.onboardingFeeOverride === "number" && assessment.onboardingFeeOverride > 0) {
    return assessment.onboardingFeeOverride;
  }

  return getStandardOnboardingFee(cleanupMonths);
}

export function getAnnualSavingsPercent(assessment: { annualSavingsPercent?: number }) {
  const value = assessment.annualSavingsPercent;
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return DEFAULT_ANNUAL_SAVINGS_PERCENT;
  }

  return Math.min(100, Math.max(0, value));
}

function parseAnnualSavingsPercentInput(value: string) {
  if (value === "") return 0;

  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return DEFAULT_ANNUAL_SAVINGS_PERCENT;

  return Math.min(100, Math.max(0, parsed));
}

/**
 * Spec 03 sales-tax / project-tracking two-way binding (single source of
 * truth for the live edit paths; load never heals either direction).
 * Ticking the driver turns its existing add-on line ON; turning the add-on
 * OFF unticks its driver in the same update (applyAddonFlagChange), so a
 * stored OFF stays OFF across save/reload and never silently raises the
 * price. Unticking the driver NEVER turns an add-on off, so an add-on the
 * user chose independently (or that was on before the driver existed) is
 * never silently removed. Payroll and mixed books never auto-change
 * headcount or bookSetType; they price a "requires" line.
 */
export function complexityDriverAutoOn(
  selection: ComplexitySelection,
  flags: { offerSalesTaxFiling: boolean; offerProjectTracking: boolean },
): { offerSalesTaxFiling: boolean; offerProjectTracking: boolean } {
  return {
    offerSalesTaxFiling: selection.drivers.sales_tax.checked === true ? true : flags.offerSalesTaxFiling,
    offerProjectTracking: selection.drivers.job_tracking.checked === true ? true : flags.offerProjectTracking,
  };
}

/**
 * Live add-on toggle path: turning the sales-tax / project-tracking
 * add-on OFF unticks its checklist driver in the same state update, so
 * the checklist never prices a row for a line the proposal no longer
 * carries. Turning the add-on ON leaves drivers alone — a ticked driver
 * already implies ON via the live complexity path, and an unticked one
 * must not self-check. The `flag` union is exactly the two add-ons with
 * mapped drivers; nothing else routes through here.
 */
export function applyAddonFlagChange(
  current: AssessmentState,
  flag: "offerSalesTaxFiling" | "offerProjectTracking",
  value: boolean,
): AssessmentState {
  if (value) return { ...current, [flag]: true };
  if (current.complexity === undefined) return { ...current, [flag]: false };
  const driverId = flag === "offerSalesTaxFiling" ? "sales_tax" : "job_tracking";
  return {
    ...current,
    [flag]: false,
    complexity: normalizeComplexitySelection({
      drivers: { ...current.complexity.drivers, [driverId]: { checked: false } },
    }),
  };
}

/**
 * Live complexity edit path: normalize the checklist selection and apply the
 * auto-on rule in the same state update, so ticking sales-tax / job-tracking
 * turns the add-on on immediately (not just on the next reload) and the
 * checklist "Included in <line>" note agrees with pricing in the same render.
 */
export function applyComplexitySelection(current: AssessmentState, next: unknown): AssessmentState {
  const complexity = normalizeComplexitySelection(next);
  return { ...current, complexity, ...complexityDriverAutoOn(complexity, current) };
}

function withComplexityUnknownDefaults(assessment: AssessmentState): AssessmentState {
  // Spec 02: a saved bundle is canonical — companies normalize tolerantly and
  // `accounts` mirrors companies[0].accounts. Legacy snapshots (no `companies`
  // key, or an empty list) keep `companies` unset and price exactly as before.
  const storedCompanies = (assessment as { companies?: unknown }).companies;
  const normalizedBundle =
    storedCompanies === undefined ? undefined : normalizeCompanyBundle(storedCompanies);
  const companies = normalizedBundle && normalizedBundle.length > 0 ? normalizedBundle : undefined;
  // Spec 03: the checklist selection normalizes tolerantly (junk drops to
  // unchecked). Load NEVER heals flags or drivers: a stored add-on OFF
  // stays OFF even when its driver is ticked (the checklist then prices a
  // "Will add <line>" waiting row instead of charging), and a stored ON
  // stays ON. The two-way binding lives in the live edit paths only —
  // driver tick turns the add-on ON (applyComplexitySelection via
  // complexityDriverAutoOn), add-on OFF unticks the driver
  // (applyAddonFlagChange). Payroll and mixed books never auto-change
  // headcount or bookSetType; they price a "requires" line.
  const complexity =
    assessment.complexity === undefined
      ? undefined
      : normalizeComplexitySelection(assessment.complexity);
  // Spec 05: the migration selection normalizes tolerantly (junk drops to
  // no choice). Load never invents one: an absent key stays absent so
  // legacy drafts never gain a migration on load.
  const desktopMigration =
    assessment.desktopMigration === undefined || assessment.desktopMigration === null
      ? assessment.desktopMigration
      : normalizeDesktopMigrationSelection(assessment.desktopMigration);
  return {
    ...assessment,
    accounts: companies ? companies[0].accounts : normalizeAccountInventory(assessment.accounts),
    companies,
    complexity,
    desktopMigration,
    desktopMigrationDefaults:
      assessment.desktopMigrationDefaults === undefined
        ? undefined
        : sanitizeDesktopMigrationDefaults(assessment.desktopMigrationDefaults),
    complexityDriverDefaults:
      assessment.complexityDriverDefaults === undefined
        ? undefined
        : sanitizeComplexityDriverDefaults(assessment.complexityDriverDefaults),
    bundlePricingOptions:
      assessment.bundlePricingOptions === undefined
        ? undefined
        : sanitizeBundlePricingOverride(assessment.bundlePricingOptions),
    bundlePricingDefaults:
      assessment.bundlePricingDefaults === undefined
        ? undefined
        : sanitizeBundlePricingOverride(assessment.bundlePricingDefaults),
    bandOverride: validateBandOverride(assessment.bandOverride).ok
      ? assessment.bandOverride
      : null,
    packageNames: normalizeProposalPackageNames(assessment.packageNames),
    payrollProvider: assessment.payrollProvider || "unknown",
    payCadence: assessment.payCadence || "unknown",
    payrollResponsibleParty: assessment.payrollResponsibleParty || "unknown",
    payrollQboIntegrationStatus: assessment.payrollQboIntegrationStatus || "unsure",
    contractorPayCadence: assessment.contractorPayCadence || "unsure",
    paymentPlatforms: assessment.paymentPlatforms.length ? assessment.paymentPlatforms : ["unknown"],
    payrollPaymentMethods: assessment.payrollPaymentMethods.length ? assessment.payrollPaymentMethods : ["unknown"],
    recurringContractorTypes: assessment.recurringContractorTypes.length ? assessment.recurringContractorTypes : ["unknown"],
    customerInvoicingMethods: assessment.customerInvoicingMethods.length ? assessment.customerInvoicingMethods : ["unknown"],
    banksUsed: assessment.banksUsed.length ? assessment.banksUsed : ["unknown"],
  };
}

function baseAssessment(initialAssessment?: Partial<AssessmentState>) {
  return {
    ...INITIAL_ASSESSMENT,
    ...initialAssessment,
    accounts: normalizeAccountInventory(initialAssessment?.accounts),
    bandOverride: validateBandOverride(initialAssessment?.bandOverride).ok
      ? initialAssessment?.bandOverride ?? null
      : null,
    annualSavingsPercent: getAnnualSavingsPercent({
      annualSavingsPercent:
        typeof initialAssessment?.annualSavingsPercent === "number"
          ? initialAssessment.annualSavingsPercent
          : INITIAL_ASSESSMENT.annualSavingsPercent,
    }),
  };
}

export function mergeStoredAssessment(
  raw: string,
  initialState: ReturnType<typeof baseAssessment>,
): AssessmentState {
  try {
    const parsed = JSON.parse(raw) as Partial<AssessmentState>;
    return withComplexityUnknownDefaults({
      ...initialState,
      ...parsed,
      annualSavingsPercent: getAnnualSavingsPercent({
        annualSavingsPercent:
          typeof parsed.annualSavingsPercent === "number"
            ? parsed.annualSavingsPercent
            : initialState.annualSavingsPercent,
      }),
      budgetLineCount: normalizeBudgetLineCount(parsed.budgetLineCount),
      realEstateOperations: Array.isArray(parsed.realEstateOperations)
        ? parsed.realEstateOperations
        : initialState.realEstateOperations,
      paymentPlatforms: Array.isArray(parsed.paymentPlatforms)
        ? parsed.paymentPlatforms
        : initialState.paymentPlatforms,
      recurringContractorTypes: Array.isArray(parsed.recurringContractorTypes)
        ? parsed.recurringContractorTypes
        : initialState.recurringContractorTypes,
      customerInvoicingMethods: Array.isArray(parsed.customerInvoicingMethods)
        ? parsed.customerInvoicingMethods
        : initialState.customerInvoicingMethods,
      banksUsed: Array.isArray(parsed.banksUsed)
        ? parsed.banksUsed
        : initialState.banksUsed,
      payrollPaymentMethods: Array.isArray(parsed.payrollPaymentMethods)
        ? parsed.payrollPaymentMethods
        : initialState.payrollPaymentMethods,
      historicalCleanupPeriods: Array.isArray(parsed.historicalCleanupPeriods)
        ? parsed.historicalCleanupPeriods
        : initialState.historicalCleanupPeriods,
      // Spec 04: a stored plan passes through untouched; anything else stays
      // absent so legacy drafts never gain a plan on load.
      cleanupPlan:
        parsed.cleanupPlan !== null &&
        typeof parsed.cleanupPlan === "object" &&
        !Array.isArray(parsed.cleanupPlan)
          ? parsed.cleanupPlan
          : initialState.cleanupPlan,
      optionsCatalogOrder: Array.isArray(parsed.optionsCatalogOrder)
        ? parsed.optionsCatalogOrder.filter((id): id is string => typeof id === "string")
        : initialState.optionsCatalogOrder,
      heroMediaButton: normalizeHeroButton(parsed.heroMediaButton, initialState.heroMediaButton),
      heroContinueButton: normalizeHeroButton(
        parsed.heroContinueButton,
        initialState.heroContinueButton,
      ),
      urgencyOffer: normalizeUrgencyOffer(parsed.urgencyOffer),
    });
  } catch {
    return withComplexityUnknownDefaults(initialState);
  }
}

/**
 * The live options-template apply path (OptionsTemplatesToolbar on the
 * Options step). Copies the template's `bundlePricingDefaults` onto the
 * proposal assessment field by field: template-set fields win, template-unset
 * fields keep what the proposal already has, and a template with no defaults
 * at all never wipes existing proposal defaults. The per-proposal
 * `bundlePricingOptions` override is never touched — it always wins at
 * resolution time.
 */
export function applyOptionsTemplateSlice(
  saved: AssessmentState,
  slice: OptionsTemplateAssessmentSlice,
): AssessmentState {
  const savedDefaults = sanitizeBundlePricingOverride(saved.bundlePricingDefaults);
  const templateDefaults = sanitizeBundlePricingDefaults(slice.bundlePricingDefaults);
  const merged = { ...savedDefaults };
  for (const [key, value] of Object.entries(templateDefaults)) {
    if (value !== undefined) {
      (merged as Record<string, number>)[key] = value;
    }
  }
  // Spec 03: same field-by-field merge for the complexity driver defaults —
  // template-set fields win, template-unset fields keep what the proposal has.
  const savedComplexity = sanitizeComplexityDriverDefaults(saved.complexityDriverDefaults);
  const templateComplexity = sanitizeComplexityDriverDefaults(slice.complexityDriverDefaults);
  const mergedComplexity: ComplexityDriverDefaultsPatch = { ...savedComplexity };
  for (const [driverId, entry] of Object.entries(templateComplexity)) {
    if (entry !== undefined) {
      mergedComplexity[driverId as keyof ComplexityDriverDefaultsPatch] = {
        ...mergedComplexity[driverId as keyof ComplexityDriverDefaultsPatch],
        ...entry,
      };
    }
  }
  // Spec 05: same field-by-field merge for the Desktop-migration money
  // defaults — template-set fields win, template-unset fields keep what
  // the proposal has.
  const savedMigration = sanitizeDesktopMigrationDefaults(saved.desktopMigrationDefaults);
  const templateMigration = sanitizeDesktopMigrationDefaults(slice.desktopMigrationDefaults);
  const mergedMigration: Partial<DesktopMigrationPricingOptions> = { ...savedMigration };
  for (const [key, value] of Object.entries(templateMigration)) {
    if (value !== undefined) {
      (mergedMigration as Record<string, number>)[key] = value;
    }
  }
  const next = { ...saved, ...slice };
  if (slice.bundlePricingDefaults !== undefined || saved.bundlePricingDefaults !== undefined) {
    next.bundlePricingDefaults = merged;
  }
  if (slice.complexityDriverDefaults !== undefined || saved.complexityDriverDefaults !== undefined) {
    next.complexityDriverDefaults = mergedComplexity;
  }
  if (slice.desktopMigrationDefaults !== undefined || saved.desktopMigrationDefaults !== undefined) {
    next.desktopMigrationDefaults = mergedMigration;
  }
  return next;
}

function readStoredAssessment(
  storageKey: string,
  initialAssessment?: Partial<AssessmentState>,
  readStorage = true,
): AssessmentState {
  const initialState = baseAssessment(initialAssessment);

  if (typeof window === "undefined" || !readStorage) {
    return withComplexityUnknownDefaults(initialState);
  }

  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return withComplexityUnknownDefaults(initialState);
    return mergeStoredAssessment(raw, initialState);
  } catch {
    return withComplexityUnknownDefaults(initialState);
  }
}

export function hasCatchUpPricingInputs(assessment: {
  booksOverTwoMonthsBehind?: boolean | null;
  cleanupStartMonth?: string;
  cleanupEndMonth?: string;
}) {
  return (
    assessment.booksOverTwoMonthsBehind === true &&
    Boolean(assessment.cleanupStartMonth && assessment.cleanupEndMonth)
  );
}

/**
 * Spec 04 collapsed-section rows for the wrap-up plan. Tolerant of stored
 * snapshots that predate normalization — raw values show through rather
 * than throwing.
 */
/**
 * Spec 05 collapsed-section row for the Desktop → Online migration:
 * "Not selected" on legacy assessments, otherwise "<choice> · $X".
 */
export function desktopMigrationSummaryText(assessment: AssessmentState): string {
  const priced = resolveDesktopMigrationPrice(assessment);
  if (!priced) return "Not selected";
  return `${priced.choiceLabel} · ${formatCurrency(priced.total)}`;
}

/** Read-only extra Desktop file names (beyond the main file) for the builder section. */
export function desktopMigrationExtraFileNames(assessment: AssessmentState): string[] {
  const companies = normalizeCompanyBundle(assessment.companies);
  const flagged = companies.filter((company) => company.fileStatus === "desktop_to_online");
  if (flagged.length === 0) return [];
  const mainIsFlagged = companies[0]?.fileStatus === "desktop_to_online";
  return (mainIsFlagged ? flagged.slice(1) : flagged).map((company) => company.name);
}

/** Names of the flat migration options suppressed by the sized migration. */
export function desktopMigrationSuppressedNames(assessment: AssessmentState): string[] {
  const suppressed = findSuppressedFlatMigrationOptions(
    assessment.additionalOptions,
    assessment.desktopMigration,
  );
  const rows = new Map(
    assessment.additionalOptions
      .filter((option): option is typeof option & { id: string } => typeof option.id === "string")
      .map((option) => [option.id, option.name] as const),
  );
  return suppressed.suppressedIds.map((id) => {
    const name = rows.get(id);
    return typeof name === "string" && name.trim().length > 0 ? name.trim() : id;
  });
}

export function cleanupPlanSummaryRows(plan: CleanupPlan | null | undefined): Array<[string, string]> {
  if (!plan || typeof plan !== "object") return [];
  let wrapUp = plan.wrapUpDate;
  try {
    wrapUp = formatCleanupWrapUpDate(plan.wrapUpDate);
  } catch {
    // Fall through with the raw value.
  }
  let caughtUp = plan.caughtUpThrough || "—";
  try {
    if (plan.caughtUpThrough) caughtUp = formatCleanupCaughtUpThrough(plan.caughtUpThrough);
  } catch {
    // Fall through with the raw value.
  }
  const paymentLabel =
    plan.paymentPlan === "full"
      ? "Pay in full"
      : plan.paymentPlan === "split_50_50"
        ? "50-50"
        : "Monthly installments";
  return [
    ["Caught up through", caughtUp],
    [`Wrap-up date${plan.wrapUpSource === "override" ? " (override)" : ""}`, wrapUp],
    ["Cleanup payment", paymentLabel],
  ];
}

export function useProposalAssessmentDemoState({
  engagementId,
  initialAssessment,
  persist = true,
  syncExternal = false,
}: {
  engagementId?: string;
  initialAssessment?: Partial<AssessmentState>;
  persist?: boolean;
  /**
   * Mirror edits made in another tab. Implies read-only: a mirror never writes
   * back, so two surfaces can never clobber each other or echo.
   */
  syncExternal?: boolean;
} = {}) {
  const storageKey = assessmentStorageKey({ engagementId });
  // A mirror is strictly read-only. Enforcing it here rather than at the call
  // site means no caller can accidentally create a second writer for this key.
  const persistState = persist && !syncExternal;
  const [assessment, setAssessment] = useState<AssessmentState>(() =>
    readStoredAssessment(storageKey, initialAssessment, false),
  );
  const [storageReady, setStorageReady] = useState(!persistState);

  useProposalBuilderStateSync({
    storageKey,
    enabled: syncExternal,
    onExternalValue: (raw) => {
      // A removed key means the draft was reset; fall back to defaults rather
      // than keep rendering a draft that no longer exists.
      setAssessment(
        raw === null
          ? readStoredAssessment(storageKey, initialAssessment, false)
          : mergeStoredAssessment(raw, baseAssessment(initialAssessment)),
      );
    },
  });

  useEffect(() => {
    if (!persistState && !syncExternal) return;
    let cancelled = false;
    let timeoutId: number | undefined;
    // A writer must not read (and then persist) until a saved offer has been
    // loaded into this browser — INCIDENT 2026-12-05, see offerBuilderHydration.
    // On "failed" storage never becomes ready, so nothing is persisted.
    const hydrated = persistState
      ? ensureCurrentOfferBuilderHydrated()
      : Promise.resolve<OfferHydrationStatus>("ready");
    void hydrated.then((status) => {
      if (cancelled || status !== "ready") return;
      timeoutId = window.setTimeout(() => {
        setAssessment(readStoredAssessment(storageKey, initialAssessment, true));
        setStorageReady(true);
      }, 0);
    });
    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
    };
    // Matches the contact-info twin: initialAssessment is a fresh object each
    // render, so including it would re-run this effect on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [persistState, storageKey, syncExternal]);

  useEffect(() => {
    if (!persistState || !storageReady) return;
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(assessment));
      // Assessment edits previously never announced, so nothing could mirror
      // them — not even in the same tab.
      announceProposalBuilderStateChange(storageKey);
    } catch {
      // Ignore localStorage failures in demo mode.
    }
  }, [assessment, persistState, storageKey, storageReady]);

  function updateAssessment<Key extends keyof AssessmentState>(
    key: Key,
    value: AssessmentState[Key],
  ) {
    setAssessment((current) => ({ ...current, [key]: value }));
  }

  function toggleOperation(operation: RealEstateOperation) {
    setAssessment((current) => {
      const exists = current.realEstateOperations.includes(operation);
      return {
        ...current,
        realEstateOperations: exists
          ? current.realEstateOperations.filter((item) => item !== operation)
          : operation === "unknown"
            ? ["unknown"]
            : [...current.realEstateOperations.filter((item) => item !== "unknown"), operation],
      };
    });
  }

  function togglePaymentPlatform(platform: PaymentPlatform) {
    setAssessment((current) => {
      const exists = current.paymentPlatforms.includes(platform);
      return {
        ...current,
        paymentPlatforms: exists
          ? current.paymentPlatforms.length === 1 ? ["unknown"] : current.paymentPlatforms.filter((item) => item !== platform)
          : platform === "unknown"
            ? ["unknown"]
            : [...current.paymentPlatforms.filter((item) => item !== "unknown"), platform],
      };
    });
  }

  function toggleContractorType(contractorType: ContractorType) {
    setAssessment((current) => {
      const exists = current.recurringContractorTypes.includes(contractorType);
      return {
        ...current,
        recurringContractorTypes: exists
          ? current.recurringContractorTypes.length === 1 ? ["unknown"] : current.recurringContractorTypes.filter((item) => item !== contractorType)
          : contractorType === "unknown"
            ? ["unknown"]
            : [...current.recurringContractorTypes.filter((item) => item !== "unknown"), contractorType],
      };
    });
  }

  function toggleCustomerInvoicingMethod(method: CustomerInvoicingMethod) {
    setAssessment((current) => {
      const exists = current.customerInvoicingMethods.includes(method);
      return {
        ...current,
        customerInvoicingMethods: exists
          ? current.customerInvoicingMethods.length === 1 ? ["unknown"] : current.customerInvoicingMethods.filter((item) => item !== method)
          : method === "unknown"
            ? ["unknown"]
            : [...current.customerInvoicingMethods.filter((item) => item !== "unknown"), method],
      };
    });
  }

  function toggleBankUsed(bank: BankOption) {
    setAssessment((current) => {
      const exists = current.banksUsed.includes(bank);
      return {
        ...current,
        banksUsed: exists
          ? current.banksUsed.length === 1 ? ["unknown"] : current.banksUsed.filter((item) => item !== bank)
          : bank === "unknown"
            ? ["unknown"]
            : [...current.banksUsed.filter((item) => item !== "unknown"), bank],
      };
    });
  }

  function togglePayrollPaymentMethod(method: PayrollPaymentMethod) {
    setAssessment((current) => {
      const exists = current.payrollPaymentMethods.includes(method);
      return {
        ...current,
        payrollPaymentMethods: exists
          ? current.payrollPaymentMethods.length === 1 ? ["unknown"] : current.payrollPaymentMethods.filter((item) => item !== method)
          : method === "unknown"
            ? ["unknown"]
            : [...current.payrollPaymentMethods.filter((item) => item !== "unknown"), method],
      };
    });
  }

  function resetAssessment() {
    setAssessment(INITIAL_ASSESSMENT);
  }

  return {
    assessment,
    setAssessment,
    storageReady,
    updateAssessment,
    toggleOperation,
    togglePaymentPlatform,
    toggleContractorType,
    toggleCustomerInvoicingMethod,
    toggleBankUsed,
    togglePayrollPaymentMethod,
    resetAssessment,
  };
}

function hasMonthlyPricingInputs(assessment: AssessmentState) {
  assessment = effectiveAssessment(assessment);
  return Boolean(
    assessment.bookSetType ||
      assessment.transactionBand ||
      assessment.entityType ||
      assessment.taxElection ||
      assessment.booksOverTwoMonthsBehind !== null ||
      assessment.runsPayroll !== null ||
      countValue(assessment.numberOfProperties) > 0 ||
      countValue(assessment.numberOfEntities) > 0 ||
      countValue(assessment.employeesCount) > 0 ||
      countValue(assessment.contractorsCount) > 0 ||
      countValue(assessment.bankAccountsCount) > 0 ||
      countValue(assessment.creditCardsCount) > 0 ||
      countValue(assessment.unconnectedBankAccountsCount) > 0 ||
      countValue(assessment.unconnectedCreditCardsCount) > 0 ||
      countValue(assessment.zeroBalancePlatformCount) > 0 ||
      countValue(assessment.loansCount) > 0 ||
      countValue(assessment.vehicleNotesCount) > 0 ||
      countValue(assessment.linesOfCreditCount) > 0 ||
      countValue(assessment.unconnectedLinesOfCreditCount) > 0 ||
      assessment.realEstateOperations.length > 0 ||
      assessment.paymentPlatforms.length > 0
  );
}

function buildRecommendation(assessment: AssessmentState): RecommendationSummary {
  const cleanupMonths = hasCatchUpPricingInputs(assessment)
    ? calculateInclusiveMonths(assessment.cleanupStartMonth, assessment.cleanupEndMonth)
    : 0;
  const isMixedBooks = assessment.bookSetType === "mixed-books";
  const isOtherBusiness = assessment.bookSetType === "other-business";
  const opsCount = knownRealEstateOperationCount(assessment);
  const hasComplexOperations = hasComplexRealEstateOperations(assessment);
  const txScore = transactionBandScore(assessment.transactionBand);
  const headcount = countValue(assessment.employeesCount) + countValue(assessment.contractorsCount);
  const reconciliationCount = reconciliationAccountCount(assessment);
  const paymentPlatformComplexity = paymentPlatformComplexityCount(assessment);

  let score = 0;
  score += txScore;
  if (countValue(assessment.numberOfProperties) >= 10) score += 2;
  else if (countValue(assessment.numberOfProperties) >= 4) score += 1;
  if (countValue(assessment.numberOfEntities) >= 3) score += 2;
  else if (countValue(assessment.numberOfEntities) >= 2) score += 1;
  if (headcount >= 8) score += 2;
  else if (headcount >= 3) score += 1;
  if (reconciliationCount >= 12) score += 2;
  else if (reconciliationCount >= 6) score += 1;
  if (paymentPlatformComplexity >= 6) score += 2;
  else if (paymentPlatformComplexity >= 2) score += 1;
  if (hasComplexOperations) score += 2;
  else if (opsCount >= 2) score += 1;
  if (isMixedBooks) score += 2;
  if (isOtherBusiness) score += 1;

  let packageId: PackageId = "improve";
  if (score <= 2) packageId = "maintain";
  if (score >= 7) packageId = "grow";

  const servicePath =
    cleanupMonths > 0
      ? "Monthly bookkeeping plus historical catch-up"
      : "Monthly bookkeeping only";

  const confidence =
    isOtherBusiness || isMixedBooks
      ? "Needs human review"
      : packageId === "grow"
        ? "High-complexity fit"
        : packageId === "maintain"
          ? "Simpler monthly fit"
          : "Default recommendation";

  const rationale: string[] = [];
  if (assessment.bookSetType === "real-estate-only") {
    rationale.push("The books appear to be primarily real-estate books, so the REI package path is a fit.");
  }
  if (isMixedBooks) {
    rationale.push("The books are mixed, which usually pushes us toward a more guided package and a custom scope review.");
  }
  if (txScore >= 2) {
    rationale.push(`The transaction profile (${assessment.transactionBand}) suggests a heavier monthly workload.`);
  }
  // When bundled, the per-entity charge is gone, so the rationale must not
  // cite entities as a cost driver — it names the bundle instead.
  const bundleCompanyCount = hasCompanyBundle(assessment)
    ? normalizeCompanyBundle(assessment.companies).length
    : 0;
  if (bundleCompanyCount > 1) {
    rationale.push(`${bundleCompanyCount} companies priced as a bundle.`);
  } else if (countValue(assessment.numberOfEntities) > 1) {
    rationale.push(`${countValue(assessment.numberOfEntities)} entities increase coordination and reporting complexity.`);
  }
  if (countValue(assessment.numberOfProperties) > 0) {
    rationale.push(`${countValue(assessment.numberOfProperties)} properties point toward a portfolio-style bookkeeping scope.`);
  }
  if (reconciliationCount > 0) {
    rationale.push(
      `${reconciliationCount} balance-sheet accounts suggest a heavier reconciliation process each month.`,
    );
  }
  const knownPlatformCount = knownPaymentPlatformCount(assessment);
  if (knownPlatformCount > 0) {
    rationale.push(
      `${knownPlatformCount} payment platform or clearing-channel flows add transfer tracing beyond the bank feeds.`,
    );
  }
  if (hasComplexOperations) {
    rationale.push("The mix of real-estate operations adds complexity beyond a basic monthly close.");
  }
  if (cleanupMonths > 0) {
    rationale.push(`A ${cleanupMonths}-month cleanup window means catch-up work should be framed separately from the monthly tier.`);
  }
  if (rationale.length === 0) {
    rationale.push("The current facts point to a standard monthly bookkeeping recommendation.");
  }

  const watchouts: string[] = [];
  if (isOtherBusiness) {
    watchouts.push("This does not look like a pure real-estate bookkeeping engagement, so the proposal will likely need a custom path.");
  }
  if (isMixedBooks) {
    watchouts.push("Mixed books should be reviewed carefully before assuming a standard REI package fit.");
  }
  if (assessment.taxElection === "unknown") {
    watchouts.push("Tax election is still unknown, so entity complexity may be understated.");
  }
  if (countValue(assessment.employeesCount) > 0 || countValue(assessment.contractorsCount) > 0) {
    watchouts.push("Payroll and contractor activity should be confirmed before final pricing is approved.");
  }
  if (countValue(assessment.zeroBalancePlatformCount) > 0) {
    watchouts.push(
      "Zero-balance pass-through channels still require disbursement tracing even when no platform balance remains on hand.",
    );
  }
  if (
    countValue(assessment.loansCount) > 0 ||
    countValue(assessment.vehicleNotesCount) > 0 ||
    countValue(assessment.linesOfCreditCount) > 0
  ) {
    watchouts.push(
      "Debt-related accounts should be reconciled carefully so liability balances and supporting schedules stay aligned.",
    );
  }

  return { servicePath, packageId, confidence, rationale, watchouts };
}

export function getProposalPricingSnapshotData(assessment: AssessmentState) {
  assessment = effectiveAssessment(assessment);
  // A company bundle replaces the legacy per-entity charge: price the base
  // packages with entities zeroed (no double charge), then set each monthly
  // total to the bundle monthly below. Legacy assessments (no `companies`)
  // take pricingAssessment === assessment, byte-identical to before.
  const bundleActive = hasCompanyBundle(assessment);
  const pricingAssessment = bundleActive ? { ...assessment, numberOfEntities: 0 as const } : assessment;
  const cleanupMonths = hasCatchUpPricingInputs(pricingAssessment)
    ? calculateInclusiveMonths(pricingAssessment.cleanupStartMonth, pricingAssessment.cleanupEndMonth)
    : 0;
  const manualAdjustmentsTotal = 0;
  const recommendation = buildRecommendation(assessment);
  const packagePricing = applyGrowPriceOverride(
    Object.fromEntries(
      PACKAGES.map((pkg) => [
        pkg.id,
        buildPackagePricing(pkg, pricingAssessment, cleanupMonths, manualAdjustmentsTotal),
      ]),
    ) as Record<PackageId, PackagePricingSummary>,
  );

  // The one bundle object (F1): per-tier BundlePricing published on the
  // snapshot when active, null for legacy. Every consumer — preview, public
  // payload, agreement route, checkout — reads this object; direct
  // priceCompanyBundle calls are only the fallback for old snapshots.
  const companyBundle: CompanyBundleSnapshot | null = bundleActive
    ? buildCompanyBundleSnapshot({
        companies: assessment.companies,
        baseAssessment: pricingAssessment,
        options: resolveBundlePricingOptions(assessment),
      })
    : null;
  if (companyBundle) {
    for (const pkg of PACKAGES) {
      packagePricing[pkg.id] = { ...packagePricing[pkg.id], monthly: companyBundle[pkg.id].bundleMonthly };
    }
  }

  // Test proposals exercise the complete signing and payment flow with a
  // single-dollar charge (see resolveAmountDueNow). Nothing recurs, so
  // monthly is $0 and the entire one-time total collapses to $1. Complexity
  // lines are stripped with the monthlies so test snapshots stay trivial.
  if (assessment.isTestProposal) {
    for (const pkg of PACKAGES) {
      const priced = {
        ...packagePricing[pkg.id],
        monthly: 0,
        catchUpBase: 0,
        assessmentOneTimeAdjustments: 0,
        totalOneTimeBeforeManual: 1,
        totalOneTime: 1,
      };
      delete priced.complexity;
      delete priced.perTransaction;
      packagePricing[pkg.id] = priced;
    }
  }

  // Spec 05: the one priced migration object, read by checkout, the public
  // payload and the agreement route instead of recomputing. Null for
  // legacy assessments (no choice), so their snapshots stay byte-identical.
  const desktopMigrationPriced = resolveDesktopMigrationPrice(assessment);
  const desktopMigration = desktopMigrationPriced
    ? toPublicDesktopMigration({ lines: desktopMigrationPriced.lines, total: desktopMigrationPriced.total })
    : null;

  return {
    cleanupMonths,
    recommendation,
    packagePricing,
    companyBundle,
    ...(desktopMigration ? { desktopMigration } : {}),
    hasCatchUpPricing: hasCatchUpPricingInputs(assessment),
  };
}

/**
 * Persisted `pricing` for a snapshot: per-tier monthlies plus the one bundle
 * object when a bundle is active. Legacy snapshots carry no `companyBundle`
 * key, so their stored JSON is byte-identical to before.
 */
export function getProposalPricingSnapshotPricing(assessment: AssessmentState) {
  const { packagePricing, companyBundle, desktopMigration } = getProposalPricingSnapshotData(assessment);
  const pricing = companyBundle ? { ...packagePricing, companyBundle } : packagePricing;
  return desktopMigration ? { ...pricing, desktopMigration } : pricing;
}

export function getProposalPricingSnapshotItems(assessment: AssessmentState) {
  const { packagePricing, recommendation } = getProposalPricingSnapshotData(assessment);
  const hasMonthlyPricing = hasMonthlyPricingInputs(assessment);

  return PACKAGES.map((pkg) => ({
    id: pkg.id,
    name: resolveProposalPackageName(assessment.packageNames, pkg.id),
    monthlyLabel: hasMonthlyPricing
      ? formatCurrency(packagePricing[pkg.id].monthly, "/mo")
      : "- /mo",
    isRecommended: hasMonthlyPricing && recommendation.packageId === pkg.id,
  }));
}

export type ProposalPricingSnapshotCleanupCard = {
  amountLabel: string;
  detailRows?: string[];
  /** Per-offer cleanup discount: the one-time total before it (struck through). */
  originalAmountLabel?: string;
  /** "50% off" tag beside the discounted total. */
  discountTag?: string;
};

export function getProposalPricingSnapshotCleanupCard(
  assessment: AssessmentState,
): ProposalPricingSnapshotCleanupCard | undefined {
  const { cleanupMonths, packagePricing, hasCatchUpPricing } =
    getProposalPricingSnapshotData(assessment);

  if (assessment.isTestProposal) {
    return { amountLabel: formatCurrency(1) };
  }

  const maintainPricing = packagePricing.maintain;
  const onboardingFee = assessment.waiveOnboardingFee
    ? 0
    : assessment.onboardingFeeOverride !== null
      ? Math.max(0, assessment.onboardingFeeOverride)
      : getStandardOnboardingFee(getCleanupMonthCount(assessment));
  // Spec 03: commingling + loans/MCA cleanup weight rides its own line, only
  // when cleanup months exist. The monthly complexity money is already inside
  // maintainPricing.monthly (and therefore catchUpBase); this is the extra
  // per-cleanup-month add. Legacy proposals (no selection) add zero.
  const staged = hasCatchUpPricing && cleanupMonths > 0;
  const complexityCleanup = staged ? maintainPricing.complexity : undefined;
  const complexityCleanupPerMonth = complexityCleanup?.cleanupPerMonthTotal ?? 0;
  const complexityCleanupTotal = complexityCleanup?.cleanupTotal ?? 0;
  // Per-offer cleanup discount: off the cleanup estimate (base + complexity
  // add) only — onboarding and the required adjustments are untouched.
  const cleanupDiscount = staged ? readCleanupDiscount(assessment) : null;
  const discountedCleanup = applyCleanupDiscount(maintainPricing.catchUpBase + complexityCleanupTotal, cleanupDiscount);
  const grossOneTime = maintainPricing.totalOneTime + onboardingFee + complexityCleanupTotal;
  const totalOneTime = Math.round((grossOneTime - discountedCleanup.discount) * 100) / 100;

  if (grossOneTime <= 0) return undefined;

  // This total is the one-time value of the deal. Since Tom's 2026-12-07
  // rule the client pays onboarding/discovery and the net cleanup at
  // signing. Label the rows so staff read the same split.
  const detailRows: string[] = [];
  if (staged) {
    detailRows.push(
      `Cleanup (charged at signing): ${formatCurrency(maintainPricing.monthly)} x ${cleanupMonths} ${
        cleanupMonths === 1 ? "month" : "months"
      } = ${formatCurrency(maintainPricing.catchUpBase)}`,
    );
  }
  if (staged && complexityCleanupTotal > 0) {
    const drivers = (complexityCleanup?.lines ?? [])
      .filter((line) => line.cleanupPerMonth > 0)
      .map((line) => line.label)
      .join(", ");
    detailRows.push(
      `Complexity cleanup add (${drivers}, charged at signing): ${formatCurrency(complexityCleanupPerMonth)} x ${cleanupMonths} ${
        cleanupMonths === 1 ? "month" : "months"
      } = ${formatCurrency(complexityCleanupTotal)}`,
    );
  }
  if (cleanupDiscount && discountedCleanup.discount > 0) {
    detailRows.push(
      `${cleanupDiscount.label} (${cleanupDiscountTag(cleanupDiscount)}): -${formatCurrency(discountedCleanup.discount)}; cleanup estimate ${formatCurrency(discountedCleanup.gross)} → ${formatCurrency(discountedCleanup.net)}`,
    );
  }
  if (maintainPricing.assessmentOneTimeAdjustments > 0) {
    detailRows.push(`${formatCurrency(maintainPricing.assessmentOneTimeAdjustments)} required adjustments`);
  }
  if (onboardingFee > 0) {
    detailRows.push(
      `${staged ? "Onboarding + Discovery" : "Onboarding"} (due at signing): ${formatCurrency(onboardingFee)}`,
    );
  }

  const discountLabels: { originalAmountLabel?: string; discountTag?: string } =
    cleanupDiscount && discountedCleanup.discount > 0
      ? { originalAmountLabel: formatCurrency(grossOneTime), discountTag: cleanupDiscountTag(cleanupDiscount) }
      : {};
  return {
    amountLabel: formatCurrency(totalOneTime),
    ...discountLabels,
    detailRows,
  };
}

/**
 * Which existing pricing lines are active, for the Spec 03 complexity
 * checklist display ("Included in <line>" vs "will add <line>") and the
 * staff "Why this price" computation. Shared by the checklist section, the
 * per-company checklist, and the preview.
 */
export function complexityExistingPresence(assessment: AssessmentState) {
  return {
    salesTaxAddon: assessment.offerSalesTaxFiling,
    projectTrackingAddon: assessment.offerProjectTracking,
    mixedBooks: assessment.bookSetType === "mixed-books",
    staffingHeadcount: countValue(assessment.employeesCount) + countValue(assessment.contractorsCount),
  };
}

function complexityChecklistSummary(assessment: AssessmentState): string {
  if (!hasComplexitySelection(assessment.complexity)) return "None";
  const normalized = normalizeComplexitySelection(assessment.complexity);
  const labels = Object.fromEntries(complexityDriverDefs().map((def) => [def.id, def.label]));
  const checked = COMPLEXITY_DRIVER_IDS.filter((id) => normalized.drivers[id].checked === true);
  return checked.map((id) => labels[id]).join(", ") || "None";
}

export default function ProposalCreationWorkspaceDemo({
  step = "scale",
}: {
  step?: ProposalAssessmentStep;
}) {
  const {
    assessment,
    setAssessment,
    updateAssessment,
    togglePaymentPlatform,
    toggleContractorType,
    toggleCustomerInvoicingMethod,
    toggleBankUsed,
    togglePayrollPaymentMethod,
  } = useProposalAssessmentDemoState();
  const pricingAssessment = effectiveAssessment(assessment);
  const normalizedCompanies = normalizeCompanyBundle(assessment.companies);
  const hasAccountInventory = assessment.accounts.some((account) => account.status === "open");

  function handleCompaniesChange(next: CompanyEntry[] | undefined) {
    const normalized = next === undefined ? undefined : normalizeCompanyBundle(next);
    const active = normalized && normalized.length > 0 ? normalized : undefined;
    setAssessment((current) => ({
      ...current,
      companies: active,
      // The main inventory stays the source of truth for the proposal-level
      // fields, so a bundle edit never leaves the two mirrors diverged.
      accounts: active ? active[0].accounts : current.accounts,
    }));
  }

  function handleMainAccountsChange(accounts: AccountEntry[]) {
    setAssessment((current) => {
      const synced = withSyncedMainAccounts(normalizeCompanyBundle(current.companies), accounts);
      return {
        ...current,
        accounts,
        companies: synced.length > 0 ? synced : current.companies,
      };
    });
  }
  const isScaleStep = step === "scale";
  const isComplexityStep = step === "complexity";
  const isAdjustmentsStep = step === "adjustments";
  const showRealEstateFields =
    assessment.bookSetType === "real-estate-only" ||
    assessment.bookSetType === "mixed-books";
  const needsHistoricalCleanup = assessment.booksOverTwoMonthsBehind === true;
  function setHistoricalCleanupPeriods(periods: HistoricalCleanupPeriod[]) {
    const sortedStarts = periods
      .map((period) => `${period.year}-${String(period.startMonth).padStart(2, "0")}`)
      .sort();
    const sortedEnds = periods
      .map((period) => `${period.year}-${String(period.endMonth).padStart(2, "0")}`)
      .sort();

    // Spec 04: configuring periods is explicit staff interaction, so a plan
    // is created on first configuration and refreshed after that. Loading a
    // draft never reaches this function (see cleanupPlanState.ts).
    setAssessment((current) => ({
      ...current,
      historicalCleanupPeriods: periods,
      cleanupStartMonth: sortedStarts[0] ?? "",
      cleanupEndMonth: sortedEnds.at(-1) ?? "",
      cleanupPlan: nextCleanupPlanOnPeriodsChange(current.cleanupPlan, periods, {
        booksOverTwoMonthsBehind: current.booksOverTwoMonthsBehind === true,
      }),
    }));
  }

  // Spec 04: answering "behind" with periods present configures cleanup, so a
  // missing plan is created; answering otherwise drops the plan — without
  // cleanup there is nothing to wrap up.
  function setBooksOverTwoMonthsBehind(value: boolean | null) {
    setAssessment((current) => {
      const next = { ...current, booksOverTwoMonthsBehind: value };
      if (value === true && !current.cleanupPlan && current.historicalCleanupPeriods.length > 0) {
        next.cleanupPlan = ensureCleanupPlan(current.cleanupPlan, current.historicalCleanupPeriods);
      }
      if (value !== true) {
        next.cleanupPlan = null;
      }
      return next;
    });
  }

  function addHistoricalCleanupPeriod() {
    const earliestYear = Math.min(
      ...assessment.historicalCleanupPeriods.map((period) => period.year),
      CURRENT_YEAR + 1,
    );
    const year = earliestYear - 1;
    setHistoricalCleanupPeriods([
      ...assessment.historicalCleanupPeriods,
      { id: `cleanup-${year}-${Date.now()}`, year, startMonth: 1, endMonth: 12, platform: "qbo", purchasedOrSoldPropertiesCount: 0 },
    ]);
  }
  const selectedPayrollQboIntegrationStatus = PAYROLL_QBO_INTEGRATION_STATUS_OPTIONS.find(
    (option) => option.value === assessment.payrollQboIntegrationStatus,
  );
  const selectedContractorPayCadence = CONTRACTOR_PAY_CADENCE_OPTIONS.find(
    (option) => option.value === assessment.contractorPayCadence,
  );
  const { contactInfo } = useProposalContactInfoDemoState();
  const resolvedAdminAssistantContact = resolveContactSourceValues(
    assessment.adminAssistantContactSource,
    assessment.adminAssistantContactOwnerId,
    {
      firstName: assessment.adminAssistantFirstName,
      lastName: assessment.adminAssistantLastName,
      email: assessment.adminAssistantEmail,
      phone: assessment.adminAssistantPhone,
    },
    contactInfo,
  );
  const resolvedPayrollContact = resolveContactSourceValues(
    assessment.payrollContactSource,
    assessment.payrollContactOwnerId,
    {
      firstName: assessment.payrollContactFirstName,
      lastName: assessment.payrollContactLastName,
      email: assessment.payrollContactEmail,
      phone: assessment.payrollContactPhone,
    },
    contactInfo,
  );
  const { packagePricing } = getProposalPricingSnapshotData(assessment);
  const maintainPricing = packagePricing.maintain;
  const { baseItems: maintainBaseItems, adjustmentItems: maintainAdjustmentItems } =
    getMonthlyRateBreakdown(MAINTAIN_PACKAGE, pricingAssessment, maintainPricing.complexityLevel);
  const maintainBaseMonthlyTotal = maintainBaseItems.reduce((sum, item) => sum + item.amount, 0);
  // Per-transaction rule basis for the Adjustments hint (null = band pricing).
  const maintainPerTransactionBasis = perTransactionBasis(pricingAssessment);
  const labelFor = (options: readonly { value: string; label: string }[], value: string) =>
    value ? options.find((option) => option.value === value)?.label ?? value : "Not set";
  const selectedLabels = (options: readonly { value: string; label: string }[], values: string[]) =>
    values.map((value) => labelFor(options, value)).join(", ") || "Not set";
  const yesNo = (value: boolean | null) => value === true ? "Yes" : value === false ? "No" : "Unknown";
  const contactSummary = (contact: { firstName: string; lastName: string; email: string; phone: string }) =>
    [formatPersonName(contact.firstName, contact.lastName), contact.email, contact.phone].filter(Boolean).join(" · ");
  const summaries: Record<string, Array<[string, string]>> = {
    "Portfolio Scale": [
      ["Properties", String(assessment.numberOfProperties)],
      ["Book set", labelFor(BOOK_SET_OPTIONS, assessment.bookSetType)],
    ],
    "Companies": normalizedCompanies.length > 0
      ? normalizedCompanies.map(
          (company, index): [string, string] => [
            index === 0 ? "Main company" : `Company ${index + 1}`,
            company.name + (company.ownQboFile ? "" : " (shares the main file)"),
          ],
        )
      : [["Entities", String(assessment.numberOfEntities)]],
    "Monthly Activity": [
      ["Average monthly volume", labelFor(TRANSACTION_BANDS, pricingAssessment.transactionBand)],
      ["Books over two months behind", yesNo(assessment.booksOverTwoMonthsBehind)],
    ],
    "Historical Cleanup": [
      ["Cleanup periods", assessment.historicalCleanupPeriods.map((period) =>
        `${MONTH_OPTIONS[period.startMonth - 1]}–${MONTH_OPTIONS[period.endMonth - 1]} ${period.year} · ${bookkeepingPlatformLabel(period.platform)} · ${period.purchasedOrSoldPropertiesCount || 0} properties bought/sold`,
      ).join("\n")],
      ...cleanupPlanSummaryRows(assessment.cleanupPlan),
      ["Ongoing platform", bookkeepingPlatformLabel(assessment.ongoingBookkeepingPlatform)],
      ["Platform migration", assessment.platformMigrationEnabled ? `Enabled · ${assessment.platformMigrationEffectiveMonth || "Date not set"}` : "Not enabled"],
    ],
    "Desktop → Online migration": [
      ["Migration", desktopMigrationSummaryText(assessment)],
    ],
    "Connected Accounts": [
      ["Bank accounts", String(pricingAssessment.bankAccountsCount)],
      ["Credit cards", String(pricingAssessment.creditCardsCount)],
      ["Lines of credit", String(pricingAssessment.linesOfCreditCount)],
    ],
    "Unconnected Accounts That Require Reconciliation": [
      ["Bank accounts", String(assessment.unconnectedBankAccountsCount)],
      ["Credit cards", String(assessment.unconnectedCreditCardsCount)],
      ["Lines of credit", String(assessment.unconnectedLinesOfCreditCount)],
    ],
    "Payment Platforms / Clearing Channels": [
      ["Platforms in use", selectedLabels(PAYMENT_PLATFORM_OPTIONS, assessment.paymentPlatforms)],
      ["Pass through accounts", String(assessment.zeroBalancePlatformCount)],
    ],
    "Additional Liabilities": [
      ["Loans", String(pricingAssessment.loansCount)],
      ["Vehicle / equipment notes", String(pricingAssessment.vehicleNotesCount)],
    ],
    "Payroll & Contractors": [
      ["W-2 employees", String(assessment.employeesCount)],
      ["Contractors", String(assessment.contractorsCount)],
      ["Runs payroll", yesNo(assessment.runsPayroll)],
      ...(assessment.runsPayroll ? [
        ["Payroll provider", labelFor(PAYROLL_PROVIDER_OPTIONS, assessment.payrollProvider)],
        ["Pay cadence", labelFor(PAY_CADENCE_OPTIONS, assessment.payCadence)],
        ["Payroll responsibility", labelFor(PAYROLL_RESPONSIBLE_PARTY_OPTIONS, assessment.payrollResponsibleParty)],
        ["QBO integration", labelFor(PAYROLL_QBO_INTEGRATION_STATUS_OPTIONS, assessment.payrollQboIntegrationStatus)],
        ["Payment methods", selectedLabels(PAYROLL_PAYMENT_METHOD_OPTIONS, assessment.payrollPaymentMethods)],
        ["Payroll contact", contactSummary(resolvedPayrollContact)],
      ] as Array<[string, string]> : []),
      ["Contractor types", selectedLabels(CONTRACTOR_TYPE_OPTIONS, assessment.recurringContractorTypes)],
      ["Contractor pay cadence", labelFor(CONTRACTOR_PAY_CADENCE_OPTIONS, assessment.contractorPayCadence)],
      ["Admin assistant", assessment.hasAdminAssistant ? contactSummary(resolvedAdminAssistantContact) || "Yes · contact not set" : yesNo(assessment.hasAdminAssistant)],
    ],
    "Customer Invoicing & Banking": [
      ["Invoicing methods", selectedLabels(CUSTOMER_INVOICING_METHOD_OPTIONS, assessment.customerInvoicingMethods)],
      ["Accepts tips for contractors", yesNo(assessment.acceptsTipsForContractors)],
      ...(assessment.acceptsTipsForContractors ? [["Tips liability account", yesNo(assessment.hasTipsLiabilityAccount)] as [string, string]] : []),
      ["Banks used", selectedLabels(BANK_OPTIONS, assessment.banksUsed)],
      ["Delegate access", yesNo(assessment.banksAllowDelegateAccess)],
    ],
    "Complexity Checklist": [
      ["Checked drivers", complexityChecklistSummary(assessment)],
    ],
    "Required Adjustments": [
      ["Calculated adjustments", maintainAdjustmentItems.map((item) => `${item.label}: ${formatCurrency(item.amount, "/mo")}`).join("\n") || "No adjustments applied"],
      ...(maintainPerTransactionBasis
        ? [["Price per transaction", `$${maintainPerTransactionBasis.rate.toFixed(2)}`] as [string, string]]
        : []),
      ["Adjusted monthly rate", formatCurrency(maintainPricing.monthly, "/mo")],
      ["Discretionary multiplier", `${assessment.discretionaryMultiplier}x`],
      ...(assessment.discretionaryMultiplier !== 1 ? [["Override reason", assessment.discretionaryMultiplierNote] as [string, string]] : []),
      ["Annual savings", `${assessment.annualSavingsPercent}%`],
      ["Onboarding fee", assessment.waiveOnboardingFee ? "Waived" : assessment.onboardingFeeOverride === null ? "Calculated" : formatCurrency(assessment.onboardingFeeOverride)],
      ...(readCleanupDiscount(assessment)
        ? [["Cleanup discount", `${cleanupDiscountTag(readCleanupDiscount(assessment)!)} (${readCleanupDiscount(assessment)!.label})`] as [string, string]]
        : []),
    ],
    "Internal Assessment Notes": [["Notes", assessment.assessmentNotes]],
  };

  return (
    <main className="min-h-screen">
      <section className="w-full px-5 py-6 lg:px-8">
        <div>
          <ProposalAppDemoHeader
            currentStep={
              isScaleStep ? "scale" : isComplexityStep ? "complexity" : "adjustments"
            }
          />

          <div className="mt-4 grid gap-6 xl:grid-cols-[minmax(0,1fr)_280px] 2xl:grid-cols-[minmax(0,1fr)_300px]">
            <div className="space-y-3">
              {isScaleStep || isComplexityStep || isAdjustmentsStep ? null : (
                <p className="mb-3 px-1 text-base font-semibold text-slate-500">Assessment</p>
              )}
              <section className="proposal-builder-card overflow-hidden rounded-[1.5rem] border border-slate-300 shadow-sm">
                {isScaleStep && showRealEstateFields ? (
                  <AssessmentCardSection
                    title="Portfolio Scale"
                    assessment={assessment}
                    onCancel={setAssessment}
                    summary={summaries["Portfolio Scale"]}
                  >
                    {showRealEstateFields ? (
                      <div className="max-w-[280px]">
                        <FieldLabel label="Number of Properties">
                          <input
                            type="number"
                            min={0}
                            value={assessment.numberOfProperties}
                            onChange={(event) => updateAssessment("numberOfProperties", parseCountInput(event.target.value))}
                            className={INPUT_CLASS_NAME}
                          />
                        </FieldLabel>
                      </div>
                    ) : (
                      <p className="text-base text-slate-500">Property count does not apply to the selected book-set type.</p>
                    )}
                  </AssessmentCardSection>
                ) : null}

                {isScaleStep ? (
                  <AssessmentCardSection
                    title="Companies"
                    assessment={assessment}
                    onCancel={setAssessment}
                    summary={summaries["Companies"]}
                  >
                    <CompanyBundleEditor
                      companies={assessment.companies ?? []}
                      companyName={assessment.companyName}
                      mainAccounts={assessment.accounts}
                      baseAssessment={pricingAssessment}
                      bundleOptions={resolveBundlePricingOptions(assessment)}
                      storedBundleOptions={assessment.bundlePricingOptions ?? {}}
                      newFileSetupSource={describeNewFileSetupCharge(assessment).source}
                      legacyEntitiesField={
                        <div className="max-w-[280px]">
                          <FieldLabel label="Number of Entities">
                            <input
                              type="number"
                              min={0}
                              value={assessment.numberOfEntities}
                              onChange={(event) => updateAssessment("numberOfEntities", parseCountInput(event.target.value))}
                              className={INPUT_CLASS_NAME}
                            />
                          </FieldLabel>
                        </div>
                      }
                      onCompaniesChange={handleCompaniesChange}
                      onBundleOptionsChange={(options) => updateAssessment("bundlePricingOptions", options)}
                    />
                  </AssessmentCardSection>
                ) : null}

                {isComplexityStep ? (
                  <AssessmentCardSection
                    title="Connected Accounts"
                    assessment={assessment}
                    onCancel={setAssessment}
                    summary={summaries["Connected Accounts"]}
                  >
                    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                      <FieldLabel label="Bank Accounts">
                        <input
                          type="number"
                          min={0}
                          value={pricingAssessment.bankAccountsCount}
                          disabled={hasAccountInventory}
                          onChange={(event) =>
                            updateAssessment(
                              "bankAccountsCount",
                              parseCountInput(event.target.value),
                            )
                          }
                          className={INPUT_CLASS_NAME}
                        />
                      </FieldLabel>
                      <FieldLabel label="Credit Cards">
                        <input
                          type="number"
                          min={0}
                          value={pricingAssessment.creditCardsCount}
                          disabled={hasAccountInventory}
                          onChange={(event) =>
                            updateAssessment(
                              "creditCardsCount",
                              parseCountInput(event.target.value),
                            )
                          }
                          className={INPUT_CLASS_NAME}
                        />
                      </FieldLabel>
                      <FieldLabel label="Lines of Credit">
                        <input
                          type="number"
                          min={0}
                          value={pricingAssessment.linesOfCreditCount}
                          disabled={hasAccountInventory}
                          onChange={(event) =>
                            updateAssessment(
                              "linesOfCreditCount",
                              parseCountInput(event.target.value),
                            )
                          }
                          className={INPUT_CLASS_NAME}
                        />
                      </FieldLabel>
                    </div>
                  </AssessmentCardSection>
                ) : null}

                {isComplexityStep ? (
                  <AssessmentCardSection
                    title="Unconnected Accounts That Require Reconciliation"
                    assessment={assessment}
                    onCancel={setAssessment}
                    summary={summaries["Unconnected Accounts That Require Reconciliation"]}
                  >
                    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                      <FieldLabel label="Bank Accounts">
                        <input
                          type="number"
                          min={0}
                          value={assessment.unconnectedBankAccountsCount}
                          onChange={(event) =>
                            updateAssessment(
                              "unconnectedBankAccountsCount",
                              parseCountInput(event.target.value),
                            )
                          }
                          className={INPUT_CLASS_NAME}
                        />
                      </FieldLabel>
                      <FieldLabel label="Credit Cards">
                        <input
                          type="number"
                          min={0}
                          value={assessment.unconnectedCreditCardsCount}
                          onChange={(event) =>
                            updateAssessment(
                              "unconnectedCreditCardsCount",
                              parseCountInput(event.target.value),
                            )
                          }
                          className={INPUT_CLASS_NAME}
                        />
                      </FieldLabel>
                      <FieldLabel label="Lines of Credit">
                        <input
                          type="number"
                          min={0}
                          value={assessment.unconnectedLinesOfCreditCount}
                          onChange={(event) =>
                            updateAssessment(
                              "unconnectedLinesOfCreditCount",
                              parseCountInput(event.target.value),
                            )
                          }
                          className={INPUT_CLASS_NAME}
                        />
                      </FieldLabel>
                    </div>
                  </AssessmentCardSection>
                ) : null}

                {isComplexityStep ? (
                  <AssessmentCardSection
                    title="Payment Platforms / Clearing Channels"
                    assessment={assessment}
                    onCancel={setAssessment}
                    summary={summaries["Payment Platforms / Clearing Channels"]}
                  >
                    <FieldLabel label="Platforms in Use" className="mt-4">
                      <div className="flex flex-wrap gap-3">
                        {PAYMENT_PLATFORM_OPTIONS.map((platform) => {
                          const selected = assessment.paymentPlatforms.includes(platform.value);
                          return (
                            <button
                              key={platform.value}
                              type="button"
                              onClick={() => togglePaymentPlatform(platform.value)}
                              className={`proposal-builder-option rounded-full border px-4 py-2 text-base font-semibold transition ${
                                selected
                                  ? "border-brandnavy bg-brandnavy text-white"
                                  : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                              }`}
                            >
                              {platform.label}
                            </button>
                          );
                        })}
                      </div>
                    </FieldLabel>

                    <div className="mt-4 max-w-[280px]">
                      <FieldLabel label="Pass Through Accounts">
                        <input
                          type="number"
                          min={0}
                          value={assessment.zeroBalancePlatformCount}
                          onChange={(event) =>
                            updateAssessment(
                              "zeroBalancePlatformCount",
                              parseCountInput(event.target.value),
                            )
                          }
                          className={INPUT_CLASS_NAME}
                        />
                      </FieldLabel>
                    </div>
                  </AssessmentCardSection>
                ) : null}

                {isComplexityStep ? (
                  <AssessmentCardSection
                    title="Additional Liabilities"
                    assessment={assessment}
                    onCancel={setAssessment}
                    summary={summaries["Additional Liabilities"]}
                  >
                    <div className="grid gap-4 md:grid-cols-2">
                      <FieldLabel label="Loans">
                        <input
                          type="number"
                          min={0}
                          value={pricingAssessment.loansCount}
                          disabled={hasAccountInventory}
                          onChange={(event) =>
                            updateAssessment("loansCount", parseCountInput(event.target.value))
                          }
                          className={INPUT_CLASS_NAME}
                        />
                      </FieldLabel>
                      <FieldLabel label="Vehicle / Equipment Notes">
                        <input
                          type="number"
                          min={0}
                          value={pricingAssessment.vehicleNotesCount}
                          disabled={hasAccountInventory}
                          onChange={(event) =>
                            updateAssessment(
                              "vehicleNotesCount",
                              parseCountInput(event.target.value),
                            )
                          }
                          className={INPUT_CLASS_NAME}
                        />
                      </FieldLabel>
                    </div>
                  </AssessmentCardSection>
                ) : null}

                {isComplexityStep ? (
                  <AssessmentCardSection
                    title="Payroll & Contractors"
                    assessment={assessment}
                    onCancel={setAssessment}
                    summary={summaries["Payroll & Contractors"]}
                  >
                    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                      <label className="grid gap-2">
                        <span className={FIELD_LABEL_CLASS}>Number of W-2 Employees</span>
                        <input
                          type="number"
                          min={0}
                          value={assessment.employeesCount}
                          onChange={(event) =>
                            updateAssessment(
                              "employeesCount",
                              parseCountInput(event.target.value),
                            )
                          }
                          className={INPUT_CLASS_NAME}
                        />
                      </label>
                      <label className="grid gap-2">
                        <span className={FIELD_LABEL_CLASS}>Number of Contractors</span>
                        <input
                          type="number"
                          min={0}
                          value={assessment.contractorsCount}
                          onChange={(event) =>
                            updateAssessment(
                              "contractorsCount",
                              parseCountInput(event.target.value),
                            )
                          }
                          className={INPUT_CLASS_NAME}
                        />
                      </label>
                      <FieldLabel label="Do They Run Payroll?">
                        <div className="flex h-[50px] items-center gap-6 rounded-2xl border border-slate-200 bg-white px-4 shadow-sm">
                          <label className="inline-flex items-center gap-2 text-base font-medium text-slate-700">
                            <input
                              type="radio"
                              name="runs-payroll"
                              checked={assessment.runsPayroll === true}
                              onChange={() => updateAssessment("runsPayroll", true)}
                              className="h-4 w-4 border-slate-300 text-brandnavy focus:ring-brandnavy"
                            />
                            Yes
                          </label>
                          <label className="inline-flex items-center gap-2 text-base font-medium text-slate-700">
                            <input
                              type="radio"
                              name="runs-payroll"
                              checked={assessment.runsPayroll === false}
                              onChange={() => updateAssessment("runsPayroll", false)}
                              className="h-4 w-4 border-slate-300 text-brandnavy focus:ring-brandnavy"
                            />
                            No
                          </label>
                          <label className="inline-flex items-center gap-2 text-base font-medium text-slate-700">
                            <input
                              type="radio"
                              name="runs-payroll"
                              checked={assessment.runsPayroll === null}
                              onChange={() => updateAssessment("runsPayroll", null)}
                              className="h-4 w-4 border-slate-300 text-brandnavy focus:ring-brandnavy"
                            />
                            Unknown
                          </label>
                        </div>
                      </FieldLabel>
                      {assessment.runsPayroll ? (
                        <>
                          <FieldLabel label="Payroll Provider">
                            <select
                              value={assessment.payrollProvider}
                              onChange={(event) =>
                                updateAssessment(
                                  "payrollProvider",
                                  event.target.value as PayrollProvider,
                                )
                              }
                              className={INPUT_CLASS_NAME}
                            >
                              {PAYROLL_PROVIDER_OPTIONS.map((option) => (
                                <option key={option.value} value={option.value}>
                                  {option.label}
                                </option>
                              ))}
                            </select>
                          </FieldLabel>
                          <FieldLabel label="How Often Do You Pay People?">
                            <select
                              value={assessment.payCadence}
                              onChange={(event) =>
                                updateAssessment("payCadence", event.target.value as PayCadence)
                              }
                              className={INPUT_CLASS_NAME}
                            >
                              {PAY_CADENCE_OPTIONS.map((option) => (
                                <option key={option.value} value={option.value}>
                                  {option.label}
                                </option>
                              ))}
                            </select>
                          </FieldLabel>
                          <FieldLabel label="Who Runs / Oversees Payroll?">
                            <select
                              value={assessment.payrollResponsibleParty}
                              onChange={(event) =>
                                updateAssessment(
                                  "payrollResponsibleParty",
                                  event.target.value as PayrollResponsibleParty,
                                )
                              }
                              className={INPUT_CLASS_NAME}
                            >
                              {PAYROLL_RESPONSIBLE_PARTY_OPTIONS.map((option) => (
                                <option key={option.value} value={option.value}>
                                  {option.label}
                                </option>
                              ))}
                            </select>
                          </FieldLabel>
                          <FieldLabel label="Is Payroll Integrated With QBO?">
                            <select
                              value={assessment.payrollQboIntegrationStatus}
                              onChange={(event) =>
                                updateAssessment(
                                  "payrollQboIntegrationStatus",
                                  event.target.value as PayrollQboIntegrationStatus,
                                )
                              }
                              className={INPUT_CLASS_NAME}
                            >
                              {PAYROLL_QBO_INTEGRATION_STATUS_OPTIONS.map((option) => (
                                <option key={option.value} value={option.value}>
                                  {option.label}
                                </option>
                              ))}
                            </select>
                          </FieldLabel>
                        </>
                      ) : null}
                    </div>

                    {assessment.runsPayroll ? (
                      <>
                        {selectedPayrollQboIntegrationStatus?.description ? (
                          <p className="mt-2 text-base text-slate-500">
                            {selectedPayrollQboIntegrationStatus.description}
                          </p>
                        ) : null}

                        <div className="mt-4">
                          <FieldLabel label="How Are Payments Made to Employees / Contractors?">
                            <div className="flex flex-wrap gap-3">
                              {PAYROLL_PAYMENT_METHOD_OPTIONS.map((method) => {
                                const selected = assessment.payrollPaymentMethods.includes(
                                  method.value,
                                );
                                return (
                                  <button
                                    key={method.value}
                                    type="button"
                                    onClick={() => togglePayrollPaymentMethod(method.value)}
                                  className={`proposal-builder-option rounded-full border px-4 py-2 text-base font-semibold transition ${
                                      selected
                                        ? "border-brandnavy bg-brandnavy text-white"
                                        : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                                    }`}
                                  >
                                    {method.label}
                                  </button>
                                );
                              })}
                            </div>
                          </FieldLabel>
                        </div>

                        <ContactSourcePicker
                          label="Payroll Contact — Get From"
                          source={assessment.payrollContactSource}
                          ownerId={assessment.payrollContactOwnerId}
                          custom={{
                            firstName: assessment.payrollContactFirstName,
                            lastName: assessment.payrollContactLastName,
                            email: assessment.payrollContactEmail,
                            phone: assessment.payrollContactPhone,
                          }}
                          resolved={resolvedPayrollContact}
                          owners={contactInfo.owners}
                          onSourceChange={(value) =>
                            updateAssessment("payrollContactSource", value)
                          }
                          onOwnerIdChange={(value) =>
                            updateAssessment("payrollContactOwnerId", value)
                          }
                          onFirstNameChange={(value) =>
                            updateAssessment("payrollContactFirstName", value)
                          }
                          onLastNameChange={(value) =>
                            updateAssessment("payrollContactLastName", value)
                          }
                          onEmailChange={(value) => updateAssessment("payrollContactEmail", value)}
                          onPhoneChange={(value) => updateAssessment("payrollContactPhone", value)}
                        />
                      </>
                    ) : null}

                    <div className="mt-4">
                      <FieldLabel label="Recurring Contractor Types">
                        <div className="flex flex-wrap gap-3">
                          {CONTRACTOR_TYPE_OPTIONS.map((contractorType) => {
                            const selected = assessment.recurringContractorTypes.includes(
                              contractorType.value,
                            );
                            return (
                              <button
                                key={contractorType.value}
                                type="button"
                                onClick={() => toggleContractorType(contractorType.value)}
                                className={`proposal-builder-option rounded-full border px-4 py-2 text-base font-semibold transition ${
                                  selected
                                    ? "border-brandnavy bg-brandnavy text-white"
                                    : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                                }`}
                              >
                                {contractorType.label}
                              </button>
                            );
                          })}
                        </div>
                      </FieldLabel>
                    </div>

                    <div className="mt-4 max-w-[420px]">
                      <FieldLabel label="How Are Contractors Typically Paid?">
                        <select
                          value={assessment.contractorPayCadence}
                          onChange={(event) =>
                            updateAssessment(
                              "contractorPayCadence",
                              event.target.value as ContractorPayCadence,
                            )
                          }
                          className={INPUT_CLASS_NAME}
                        >
                          {CONTRACTOR_PAY_CADENCE_OPTIONS.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                      </FieldLabel>
                      {selectedContractorPayCadence?.description ? (
                        <p className="mt-2 text-base text-slate-500">
                          {selectedContractorPayCadence.description}
                        </p>
                      ) : null}
                    </div>

                    <div className="mt-4 max-w-[420px]">
                      <FieldLabel label="Do They Have an Admin Assistant Who Provides Requested Documentation?">
                        <div className="flex h-[50px] items-center gap-6 rounded-2xl border border-slate-200 bg-white px-4 shadow-sm">
                          <label className="inline-flex items-center gap-2 text-base font-medium text-slate-700">
                            <input
                              type="radio"
                              name="has-admin-assistant"
                              checked={assessment.hasAdminAssistant === true}
                              onChange={() => updateAssessment("hasAdminAssistant", true)}
                              className="h-4 w-4 border-slate-300 text-brandnavy focus:ring-brandnavy"
                            />
                            Yes
                          </label>
                          <label className="inline-flex items-center gap-2 text-base font-medium text-slate-700">
                            <input
                              type="radio"
                              name="has-admin-assistant"
                              checked={assessment.hasAdminAssistant === false}
                              onChange={() => updateAssessment("hasAdminAssistant", false)}
                              className="h-4 w-4 border-slate-300 text-brandnavy focus:ring-brandnavy"
                            />
                            No
                          </label>
                          <label className="inline-flex items-center gap-2 text-base font-medium text-slate-700">
                            <input
                              type="radio"
                              name="has-admin-assistant"
                              checked={assessment.hasAdminAssistant === null}
                              onChange={() => updateAssessment("hasAdminAssistant", null)}
                              className="h-4 w-4 border-slate-300 text-brandnavy focus:ring-brandnavy"
                            />
                            Unknown
                          </label>
                        </div>
                      </FieldLabel>
                    </div>

                    {assessment.hasAdminAssistant ? (
                      <ContactSourcePicker
                        label="Admin Assistant Contact — Get From"
                        source={assessment.adminAssistantContactSource}
                        ownerId={assessment.adminAssistantContactOwnerId}
                        custom={{
                          firstName: assessment.adminAssistantFirstName,
                          lastName: assessment.adminAssistantLastName,
                          email: assessment.adminAssistantEmail,
                          phone: assessment.adminAssistantPhone,
                        }}
                        resolved={resolvedAdminAssistantContact}
                        owners={contactInfo.owners}
                        onSourceChange={(value) =>
                          updateAssessment("adminAssistantContactSource", value)
                        }
                        onOwnerIdChange={(value) =>
                          updateAssessment("adminAssistantContactOwnerId", value)
                        }
                        onFirstNameChange={(value) =>
                          updateAssessment("adminAssistantFirstName", value)
                        }
                        onLastNameChange={(value) =>
                          updateAssessment("adminAssistantLastName", value)
                        }
                        onEmailChange={(value) => updateAssessment("adminAssistantEmail", value)}
                        onPhoneChange={(value) => updateAssessment("adminAssistantPhone", value)}
                      />
                    ) : null}
                  </AssessmentCardSection>
                ) : null}

                {isComplexityStep ? (
                  <AssessmentCardSection
                    title="Customer Invoicing & Banking"
                    assessment={assessment}
                    onCancel={setAssessment}
                    summary={summaries["Customer Invoicing & Banking"]}
                  >
                    <FieldLabel label="How Do They Invoice Their Customers?">
                      <div className="flex flex-wrap gap-3">
                        {CUSTOMER_INVOICING_METHOD_OPTIONS.map((method) => {
                          const selected = assessment.customerInvoicingMethods.includes(
                            method.value,
                          );
                          return (
                            <button
                              key={method.value}
                              type="button"
                              onClick={() => toggleCustomerInvoicingMethod(method.value)}
                            className={`proposal-builder-option rounded-full border px-4 py-2 text-base font-semibold transition ${
                                selected
                                  ? "border-brandnavy bg-brandnavy text-white"
                                  : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                              }`}
                            >
                              {method.label}
                            </button>
                          );
                        })}
                      </div>
                    </FieldLabel>

                    <div className="mt-4 max-w-[420px]">
                      <FieldLabel label="Do They Accept Tips That Must Be Passed on to Contractors?">
                        <div className="flex h-[50px] items-center gap-6 rounded-2xl border border-slate-200 bg-white px-4 shadow-sm">
                          <label className="inline-flex items-center gap-2 text-base font-medium text-slate-700">
                            <input
                              type="radio"
                              name="accepts-tips-for-contractors"
                              checked={assessment.acceptsTipsForContractors === true}
                              onChange={() => updateAssessment("acceptsTipsForContractors", true)}
                              className="h-4 w-4 border-slate-300 text-brandnavy focus:ring-brandnavy"
                            />
                            Yes
                          </label>
                          <label className="inline-flex items-center gap-2 text-base font-medium text-slate-700">
                            <input
                              type="radio"
                              name="accepts-tips-for-contractors"
                              checked={assessment.acceptsTipsForContractors === false}
                              onChange={() => updateAssessment("acceptsTipsForContractors", false)}
                              className="h-4 w-4 border-slate-300 text-brandnavy focus:ring-brandnavy"
                            />
                            No
                          </label>
                          <label className="inline-flex items-center gap-2 text-base font-medium text-slate-700">
                            <input
                              type="radio"
                              name="accepts-tips-for-contractors"
                              checked={assessment.acceptsTipsForContractors === null}
                              onChange={() => updateAssessment("acceptsTipsForContractors", null)}
                              className="h-4 w-4 border-slate-300 text-brandnavy focus:ring-brandnavy"
                            />
                            Unknown
                          </label>
                        </div>
                      </FieldLabel>
                    </div>

                    {assessment.acceptsTipsForContractors ? (
                      <div className="mt-4 max-w-[420px]">
                        <FieldLabel label="Do They Have a Tips Liability Account Set Up? (They Should)">
                          <div className="flex h-[50px] items-center gap-6 rounded-2xl border border-slate-200 bg-white px-4 shadow-sm">
                            <label className="inline-flex items-center gap-2 text-base font-medium text-slate-700">
                              <input
                                type="radio"
                                name="has-tips-liability-account"
                                checked={assessment.hasTipsLiabilityAccount === true}
                                onChange={() => updateAssessment("hasTipsLiabilityAccount", true)}
                                className="h-4 w-4 border-slate-300 text-brandnavy focus:ring-brandnavy"
                              />
                              Yes
                            </label>
                            <label className="inline-flex items-center gap-2 text-base font-medium text-slate-700">
                              <input
                                type="radio"
                                name="has-tips-liability-account"
                                checked={assessment.hasTipsLiabilityAccount === false}
                                onChange={() => updateAssessment("hasTipsLiabilityAccount", false)}
                                className="h-4 w-4 border-slate-300 text-brandnavy focus:ring-brandnavy"
                              />
                              No
                            </label>
                            <label className="inline-flex items-center gap-2 text-base font-medium text-slate-700">
                              <input
                                type="radio"
                                name="has-tips-liability-account"
                                checked={assessment.hasTipsLiabilityAccount === null}
                                onChange={() => updateAssessment("hasTipsLiabilityAccount", null)}
                                className="h-4 w-4 border-slate-300 text-brandnavy focus:ring-brandnavy"
                              />
                              Unknown
                            </label>
                          </div>
                        </FieldLabel>
                        {assessment.hasTipsLiabilityAccount === false ? (
                          <p className="mt-2 text-base text-slate-500">
                            Without a tips liability account, tips collected on behalf of
                            contractors are hard to track separately from revenue — this should be
                            set up as part of the engagement.
                          </p>
                        ) : null}
                      </div>
                    ) : null}

                    <div className="mt-4">
                      <FieldLabel label="Banks Used">
                        <div className="flex flex-wrap gap-3">
                          {BANK_OPTIONS.map((bank) => {
                            const selected = assessment.banksUsed.includes(bank.value);
                            return (
                              <button
                                key={bank.value}
                                type="button"
                                onClick={() => toggleBankUsed(bank.value)}
                                className={`proposal-builder-option rounded-full border px-4 py-2 text-base font-semibold transition ${
                                  selected
                                    ? "border-brandnavy bg-brandnavy text-white"
                                    : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                                }`}
                              >
                                {bank.label}
                              </button>
                            );
                          })}
                        </div>
                      </FieldLabel>
                    </div>

                    <div className="mt-4 max-w-[420px]">
                      <FieldLabel label="Do Their Banks Allow Delegate Access?">
                        <div className="flex h-[50px] items-center gap-6 rounded-2xl border border-slate-200 bg-white px-4 shadow-sm">
                          <label className="inline-flex items-center gap-2 text-base font-medium text-slate-700">
                            <input
                              type="radio"
                              name="banks-allow-delegate-access"
                              checked={assessment.banksAllowDelegateAccess === true}
                              onChange={() => updateAssessment("banksAllowDelegateAccess", true)}
                              className="h-4 w-4 border-slate-300 text-brandnavy focus:ring-brandnavy"
                            />
                            Yes
                          </label>
                          <label className="inline-flex items-center gap-2 text-base font-medium text-slate-700">
                            <input
                              type="radio"
                              name="banks-allow-delegate-access"
                              checked={assessment.banksAllowDelegateAccess === false}
                              onChange={() => updateAssessment("banksAllowDelegateAccess", false)}
                              className="h-4 w-4 border-slate-300 text-brandnavy focus:ring-brandnavy"
                            />
                            No
                          </label>
                          <label className="inline-flex items-center gap-2 text-base font-medium text-slate-700">
                            <input
                              type="radio"
                              name="banks-allow-delegate-access"
                              checked={assessment.banksAllowDelegateAccess === null}
                              onChange={() => updateAssessment("banksAllowDelegateAccess", null)}
                              className="h-4 w-4 border-slate-300 text-brandnavy focus:ring-brandnavy"
                            />
                            Unknown
                          </label>
                        </div>
                      </FieldLabel>
                    </div>
                  </AssessmentCardSection>
                ) : null}

                {isComplexityStep ? (
                  <AssessmentCardSection
                    title="Complexity Checklist"
                    assessment={assessment}
                    onCancel={setAssessment}
                    summary={summaries["Complexity Checklist"]}
                  >
                    <ComplexityChecklist
                      selection={assessment.complexity}
                      defaults={assessment.complexityDriverDefaults}
                      existing={complexityExistingPresence(assessment)}
                      paymentPlatforms={assessment.paymentPlatforms}
                      paymentPlatformOptions={PAYMENT_PLATFORM_OPTIONS}
                      onChange={(next) => setAssessment((current) => applyComplexitySelection(current, next))}
                    />
                  </AssessmentCardSection>
                ) : null}

                {isScaleStep ? (
                  <AssessmentCardSection
                    title="Monthly Activity"
                    assessment={assessment}
                    onCancel={setAssessment}
                    summary={summaries["Monthly Activity"]}
                  >
                    <AccountInventoryEditor
                      accounts={assessment.accounts}
                      bandOverride={assessment.bandOverride}
                      onAccountsChange={handleMainAccountsChange}
                      onOverrideChange={(override) => updateAssessment("bandOverride", override)}
                    />
                    <div className="grid gap-4 md:grid-cols-2">
                      <FieldLabel
                        label={
                          <span className="inline-flex items-center gap-1.5">
                            Average Monthly Transaction Volume
                            <span
                              tabIndex={0}
                              className="ui-focus-ring group relative inline-flex cursor-help rounded-full text-slate-400 outline-none transition hover:text-slate-700 focus:text-slate-700"
                              aria-label="How to calculate average monthly transaction volume"
                            >
                              <CircleHelp className="h-3.5 w-3.5" />
                              <span
                                role="tooltip"
                                className="ui-tooltip pointer-events-none absolute bottom-full left-1/2 z-20 mb-2 hidden w-80 -translate-x-1/2 rounded-xl px-3 py-2.5 text-left text-base font-normal normal-case leading-relaxed tracking-normal shadow-xl group-hover:block group-focus:block"
                              >
                                In QBO, open the General Ledger, set the date range, and export it as
                                a CSV. Open the CSV in a spreadsheet or upload it to an AI chatbot to
                                calculate the average monthly transaction count.
                              </span>
                            </span>
                          </span>
                        }
                      >
                        <select
                          value={pricingAssessment.transactionBand}
                          disabled={hasAccountInventory}
                          onChange={(event) =>
                            updateAssessment("transactionBand", event.target.value as TransactionBand)
                          }
                          className={INPUT_CLASS_NAME}
                        >
                          {TRANSACTION_BANDS.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                      </FieldLabel>

                      <FieldLabel label="Books Over Two Months Behind?">
                        <div className="flex h-[50px] items-center gap-6 rounded-2xl border border-slate-200 bg-white px-4 shadow-sm">
                          <label className="inline-flex items-center gap-2 text-base font-medium text-slate-700">
                            <input
                              type="radio"
                              name="books-over-two-months-behind"
                              checked={assessment.booksOverTwoMonthsBehind === true}
                              onChange={() => setBooksOverTwoMonthsBehind(true)}
                              className="h-4 w-4 border-slate-300 text-brandnavy focus:ring-brandnavy"
                            />
                            Yes
                          </label>
                          <label className="inline-flex items-center gap-2 text-base font-medium text-slate-700">
                            <input
                              type="radio"
                              name="books-over-two-months-behind"
                              checked={assessment.booksOverTwoMonthsBehind === false}
                              onChange={() => setBooksOverTwoMonthsBehind(false)}
                              className="h-4 w-4 border-slate-300 text-brandnavy focus:ring-brandnavy"
                            />
                            No
                          </label>
                          <label className="inline-flex items-center gap-2 text-base font-medium text-slate-700">
                            <input
                              type="radio"
                              name="books-over-two-months-behind"
                              checked={assessment.booksOverTwoMonthsBehind === null}
                              onChange={() => setBooksOverTwoMonthsBehind(null)}
                              className="h-4 w-4 border-slate-300 text-brandnavy focus:ring-brandnavy"
                            />
                            Unknown
                          </label>
                        </div>
                      </FieldLabel>
                      <FieldLabel label="Ongoing Bookkeeping Platform">
                        <select
                          value={assessment.ongoingBookkeepingPlatform}
                          onChange={(event) => updateAssessment("ongoingBookkeepingPlatform", event.target.value as BookkeepingPlatform)}
                          className={INPUT_CLASS_NAME}
                        >
                          <option value="qbo">QuickBooks Online</option>
                          <option value="stessa">Stessa</option>
                          <option value="sage">Sage</option>
                        </select>
                      </FieldLabel>
                    </div>
                  </AssessmentCardSection>
                ) : null}

                {isScaleStep && needsHistoricalCleanup ? (
                  <AssessmentCardSection
                    title="Historical Cleanup"
                    assessment={assessment}
                    onCancel={setAssessment}
                    summary={summaries["Historical Cleanup"]}
                  >
                    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                          <div className="space-y-2 md:col-span-2 xl:col-span-4">
                            <div className="flex items-center justify-between gap-4">
                              <div>
                                <p className={FIELD_LABEL_CLASS}>Historical Cleanup Periods</p>
                                <p className="mt-1 text-base text-slate-500">Every selected month includes reconciliation. Current-year cleanup ends with last month; prior years default to January–December.</p>
                              </div>
                              <button
                                type="button"
                                onClick={addHistoricalCleanupPeriod}
                                className="inline-flex items-center gap-1.5 text-base font-semibold text-brandnavy hover:underline"
                              >
                                <Plus className="h-4 w-4" /> Add Year
                              </button>
                            </div>
                            {assessment.historicalCleanupPeriods.map((period) => (
                              <div key={period.id} className="grid gap-2 py-1 md:grid-cols-[110px_140px_1fr_1fr_150px_auto] md:items-end">
                                <FieldLabel label="Year">
                                  <input
                                    type="number"
                                    min={2000}
                                    max={2100}
                                    value={period.year}
                                    onChange={(event) => {
                                      const year = Number(event.target.value) || CURRENT_YEAR;
                                      setHistoricalCleanupPeriods(assessment.historicalCleanupPeriods.map((item) => item.id === period.id ? {
                                        ...item,
                                        year,
                                        endMonth: year === CURRENT_YEAR
                                          ? Math.min(item.endMonth, LAST_COMPLETED_MONTH)
                                          : item.endMonth,
                                      } : item));
                                    }}
                                    className={INPUT_CLASS_NAME}
                                  />
                                </FieldLabel>
                                <FieldLabel label="Platform">
                                  <select
                                    value={period.platform ?? "qbo"}
                                    onChange={(event) => {
                                      const platform = event.target.value as BookkeepingPlatform;
                                      setHistoricalCleanupPeriods(assessment.historicalCleanupPeriods.map((item) => item.id === period.id ? { ...item, platform } : item));
                                    }}
                                    className={INPUT_CLASS_NAME}
                                  >
                                    <option value="qbo">QuickBooks Online</option>
                                    <option value="stessa">Stessa</option>
                                    <option value="sage">Sage</option>
                                  </select>
                                </FieldLabel>
                                <FieldLabel label="Starting Month">
                                  <select
                                    value={period.startMonth}
                                    onChange={(event) => {
                                      const startMonth = Number(event.target.value);
                                      setHistoricalCleanupPeriods(assessment.historicalCleanupPeriods.map((item) => item.id === period.id ? { ...item, startMonth, endMonth: Math.max(item.endMonth, startMonth) } : item));
                                    }}
                                    className={INPUT_CLASS_NAME}
                                  >
                                    {MONTH_OPTIONS.map((month, index) => (
                                      <option
                                        key={month}
                                        value={index + 1}
                                        disabled={period.year === CURRENT_YEAR && index + 1 > LAST_COMPLETED_MONTH}
                                      >
                                        {month}
                                      </option>
                                    ))}
                                  </select>
                                </FieldLabel>
                                <FieldLabel label="Ending Month">
                                  <select
                                    value={period.endMonth}
                                    onChange={(event) => {
                                      const endMonth = Number(event.target.value);
                                      setHistoricalCleanupPeriods(assessment.historicalCleanupPeriods.map((item) => item.id === period.id ? { ...item, endMonth, startMonth: Math.min(item.startMonth, endMonth) } : item));
                                    }}
                                    className={INPUT_CLASS_NAME}
                                  >
                                    {MONTH_OPTIONS.map((month, index) => (
                                      <option
                                        key={month}
                                        value={index + 1}
                                        disabled={period.year === CURRENT_YEAR && index + 1 > LAST_COMPLETED_MONTH}
                                      >
                                        {month}
                                      </option>
                                    ))}
                                  </select>
                                </FieldLabel>
                                <FieldLabel label="Properties Bought / Sold">
                                  <input
                                    type="number"
                                    min={0}
                                    value={period.purchasedOrSoldPropertiesCount ?? ""}
                                    onChange={(event) => {
                                      const purchasedOrSoldPropertiesCount = parseCountInput(event.target.value);
                                      setHistoricalCleanupPeriods(assessment.historicalCleanupPeriods.map((item) => item.id === period.id ? { ...item, purchasedOrSoldPropertiesCount } : item));
                                    }}
                                    className={INPUT_CLASS_NAME}
                                  />
                                </FieldLabel>
                                <button
                                  type="button"
                                  disabled={assessment.historicalCleanupPeriods.length === 1}
                                  onClick={() => setHistoricalCleanupPeriods(assessment.historicalCleanupPeriods.filter((item) => item.id !== period.id))}
                                  aria-label={`Remove ${period.year} cleanup period`}
                                  className="grid h-10 w-10 place-items-center text-slate-400 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-30"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              </div>
                            ))}
                            <div className="md:col-span-2 xl:col-span-4">
                              <CleanupWrapUpCard
                                plan={assessment.cleanupPlan ?? null}
                                periods={assessment.historicalCleanupPeriods}
                                onCreatePlan={() => updateAssessment("cleanupPlan", ensureCleanupPlan(assessment.cleanupPlan, assessment.historicalCleanupPeriods))}
                                onWrapUpChange={(dateISO) => {
                                  if (!assessment.cleanupPlan) return;
                                  updateAssessment("cleanupPlan", setCleanupWrapUpOverride(assessment.cleanupPlan, dateISO, assessment.historicalCleanupPeriods));
                                }}
                                onResetWrapUp={() => {
                                  if (!assessment.cleanupPlan) return;
                                  updateAssessment("cleanupPlan", resetCleanupWrapUp(assessment.cleanupPlan, assessment.historicalCleanupPeriods));
                                }}
                                onPaymentPlanChange={(paymentPlan) => {
                                  if (!assessment.cleanupPlan) return;
                                  updateAssessment("cleanupPlan", setCleanupPaymentPlan(assessment.cleanupPlan, paymentPlan, assessment.historicalCleanupPeriods));
                                }}
                              />
                            </div>
                          </div>
                          <FieldLabel label="Platform Change">
                            <label className="flex h-[50px] items-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 text-base font-medium text-slate-700 shadow-sm">
                              <input
                                type="checkbox"
                                checked={assessment.platformMigrationEnabled}
                                onChange={(event) => updateAssessment("platformMigrationEnabled", event.target.checked)}
                                className="h-4 w-4 rounded border-slate-300 text-brandnavy focus:ring-brandnavy"
                              />
                              Move books to a new platform
                            </label>
                          </FieldLabel>
                          {assessment.platformMigrationEnabled ? (
                            <FieldLabel label="Platform Change Date">
                              <input
                                type="month"
                                value={assessment.platformMigrationEffectiveMonth}
                                onChange={(event) => updateAssessment("platformMigrationEffectiveMonth", event.target.value)}
                                className={INPUT_CLASS_NAME}
                              />
                            </FieldLabel>
                          ) : null}
                    </div>
                  </AssessmentCardSection>
                ) : null}

                {isScaleStep ? (
                  <AssessmentCardSection
                    title="QuickBooks Desktop → Online migration"
                    assessment={assessment}
                    onCancel={setAssessment}
                    summary={summaries["Desktop → Online migration"]}
                  >
                    <DesktopMigrationEditor
                      selection={assessment.desktopMigration}
                      extraFileNames={desktopMigrationExtraFileNames(assessment)}
                      suppressedNames={desktopMigrationSuppressedNames(assessment)}
                      priced={resolveDesktopMigrationPrice(assessment)}
                      onChange={(next) => updateAssessment("desktopMigration", next)}
                    />
                  </AssessmentCardSection>
                ) : null}

                {isAdjustmentsStep ? (
                  <>
                    <AssessmentCardSection
                      title={`Monthly Base (${resolveProposalPackageName(assessment.packageNames, "maintain")})`}
                      assessment={assessment}
                      onCancel={setAssessment}
                      readOnly
                    >
                      <p className="mb-3 text-base font-semibold text-slate-800">{formatCurrency(maintainBaseMonthlyTotal, "/mo")}</p>
                      {renderPricingBreakdownRows(maintainBaseItems, "maintain-base")}
                    </AssessmentCardSection>

                    <AssessmentCardSection
                      title="Required Adjustments"
                      assessment={assessment}
                      onCancel={setAssessment}
                      summary={summaries["Required Adjustments"]}
                    >
                          {maintainAdjustmentItems.length > 0 ? (
                            renderPricingBreakdownRows(maintainAdjustmentItems, "maintain-adjustment")
                          ) : (
                            <p className="border-t border-slate-200 px-5 py-3 text-base text-slate-500">
                              No adjustments applied.
                            </p>
                          )}
                          <div className="grid gap-4 border-t border-slate-200 px-5 py-4 md:grid-cols-[220px_minmax(0,1fr)]">
                            <FieldLabel label="Discretionary Multiplier">
                              <div className="relative">
                                <input
                                  type="number"
                                  min={0}
                                  step="0.05"
                                  value={assessment.discretionaryMultiplier}
                                  onChange={(event) =>
                                    updateAssessment(
                                      "discretionaryMultiplier",
                                      parseMultiplierInput(event.target.value),
                                    )
                                  }
                                  className={`${INPUT_CLASS_NAME} pr-10`}
                                />
                                <span className="pointer-events-none absolute inset-y-0 right-3 inline-flex items-center text-base font-semibold text-slate-400">
                                  x
                                </span>
                              </div>
                            </FieldLabel>
                            {assessment.discretionaryMultiplier !== 1 ? (
                              <FieldLabel label="Why are we overriding the standard rate?">
                                <input
                                  value={assessment.discretionaryMultiplierNote}
                                  onChange={(event) =>
                                    updateAssessment(
                                      "discretionaryMultiplierNote",
                                      event.target.value,
                                    )
                                  }
                                  className={INPUT_CLASS_NAME}
                                />
                              </FieldLabel>
                            ) : (
                              <div />
                            )}
                          </div>
                          <div className="grid gap-4 border-t border-slate-200 px-5 py-4 md:grid-cols-[220px_minmax(0,1fr)]">
                            <FieldLabel label="Price per transaction">
                              <div className="relative">
                                <span className="pointer-events-none absolute inset-y-0 left-3 inline-flex items-center text-base font-semibold text-slate-400">
                                  $
                                </span>
                                <input
                                  type="number"
                                  min={0.01}
                                  step="0.25"
                                  aria-label="Price per transaction"
                                  value={assessment.pricePerTransaction || ""}
                                  placeholder={DEFAULT_PRICE_PER_TRANSACTION.toFixed(2)}
                                  onChange={(event) =>
                                    updateAssessment(
                                      "pricePerTransaction",
                                      parsePricePerTransactionInput(event.target.value),
                                    )
                                  }
                                  className={`${INPUT_CLASS_NAME} pl-8`}
                                />
                              </div>
                            </FieldLabel>
                            <p className="self-center text-sm text-slate-500">
                              {maintainPerTransactionBasis
                                ? `Maintain = ${maintainPerTransactionBasis.monthlyTransactions.toLocaleString("en-US")} average transactions per month × the rate${
                                    maintainPerTransactionBasis.amount < maintainPerTransactionBasis.minimum
                                      ? `, raised to the ${formatCurrency(maintainPerTransactionBasis.minimum, "/mo")} minimum`
                                      : ""
                                  }. The multiplier applies after.`
                                : "Used once the account inventory lists an open account. Until then the monthly price uses the transaction band."}
                            </p>
                          </div>
                          <div className="grid gap-4 border-t border-slate-200 px-5 py-4 md:grid-cols-[220px_minmax(0,1fr)]">
                            <FieldLabel label="Annual Savings">
                              <div className="relative">
                                <input
                                  type="number"
                                  min={0}
                                  max={100}
                                  step={1}
                                  value={assessment.annualSavingsPercent}
                                  onChange={(event) =>
                                    updateAssessment(
                                      "annualSavingsPercent",
                                      parseAnnualSavingsPercentInput(event.target.value),
                                    )
                                  }
                                  className={`${INPUT_CLASS_NAME} pr-10`}
                                />
                                <span className="pointer-events-none absolute inset-y-0 right-3 inline-flex items-center text-base font-semibold text-slate-400">
                                  %
                                </span>
                              </div>
                            </FieldLabel>
                            <p className="self-end text-base text-slate-500">
                              Discount applied to monthly recurring services when the client chooses a 12-month agreement. Default 20%.
                            </p>
                          </div>
                          <div className="border-t border-slate-200 px-5 py-4">
                            <FieldLabel label="Onboarding Fee Override">
                              <input
                                type="number"
                                min={0}
                                step={1}
                                placeholder="Use standard calculated fee"
                                value={assessment.onboardingFeeOverride ?? ""}
                                onChange={(event) => {
                                  const value = event.target.value;
                                  updateAssessment("onboardingFeeOverride", value === "" ? null : Math.max(0, Number(value) || 0));
                                }}
                                className={INPUT_CLASS_NAME}
                              />
                            </FieldLabel>
                            <p className="mt-2 text-base text-slate-500">Leave blank for the calculated fee. If waived, this amount is shown with a strikethrough on the proposal.</p>
                            <div className="mt-4 grid gap-4 md:grid-cols-2">
                              <FieldLabel label="Cleanup discount %">
                                <div className="relative">
                                  <input
                                    type="number"
                                    min={0}
                                    max={100}
                                    step={1}
                                    placeholder="0"
                                    value={assessment.cleanupDiscountPercent || ""}
                                    onChange={(event) => {
                                      updateAssessment("cleanupDiscountPercent", normalizeCleanupDiscountPercent(event.target.value));
                                    }}
                                    className={`${INPUT_CLASS_NAME} pr-10`}
                                  />
                                  <span className="pointer-events-none absolute inset-y-0 right-3 inline-flex items-center text-base font-semibold text-slate-400">
                                    %
                                  </span>
                                </div>
                              </FieldLabel>
                              <FieldLabel label="Discount label (shown to the client)">
                                <input
                                  type="text"
                                  maxLength={CLEANUP_DISCOUNT_LABEL_MAX_LENGTH}
                                  placeholder={DEFAULT_CLEANUP_DISCOUNT_LABEL}
                                  value={assessment.cleanupDiscountLabel ?? ""}
                                  onChange={(event) => {
                                    updateAssessment("cleanupDiscountLabel", event.target.value);
                                  }}
                                  className={INPUT_CLASS_NAME}
                                />
                              </FieldLabel>
                              <FieldLabel label="Discount expires (shown on the tag)">
                                <input
                                  type="date"
                                  value={assessment.cleanupDiscountExpires ?? ""}
                                  onChange={(event) => {
                                    updateAssessment("cleanupDiscountExpires", event.target.value);
                                  }}
                                  className={INPUT_CLASS_NAME}
                                />
                              </FieldLabel>
                            </div>
                            <p className="mt-2 text-base text-slate-500">Takes this percent off the historical cleanup (catch-up) estimate only, for every package. Monthly service, onboarding and add-ons do not change. The proposal shows the original struck through. 0 = no discount.</p>
                            <label className="mt-3 flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-base font-medium text-slate-700">
                              <input
                                type="checkbox"
                                checked={assessment.waiveOnboardingFee}
                                onChange={(event) => {
                                  const checked = event.target.checked;
                                  updateAssessment("waiveOnboardingFee", checked);
                                  if (checked && assessment.onboardingFeeOverride === null) {
                                    updateAssessment(
                                      "onboardingFeeOverride",
                                      getStandardOnboardingFee(getCleanupMonthCount(assessment)),
                                    );
                                  }
                                }}
                                className="h-4 w-4 rounded border-slate-300 text-brandnavy focus:ring-brandnavy"
                              />
                              <span><span className="block">Waive onboarding fee</span><span className="block text-base font-normal text-slate-500">Keeps the amount above and strikes it through on the proposal.</span></span>
                            </label>
                            {(() => {
                              const storedPlan = readCleanupPlan(assessment.cleanupPlan);
                              const wrapMonth = storedPlan && getCleanupMonthCount(assessment) > 0
                                ? serviceStartMonthForPlan(storedPlan)
                                : null;
                              // With a cleanup plan the start month is the
                              // wrap-up month: read-only, no override — unless
                              // staff starts monthly service now, alongside
                              // the cleanup (Tom, 2026-12-05). Then the month
                              // is editable and the first month is due at
                              // signing. Unchecked (the default), a stale
                              // explicit month stays stored but is ignored
                              // everywhere (checkout, display, agreement).
                              if (wrapMonth) {
                                const alongside = assessment.monthlyAlongsideCleanup === true;
                                const alongsideToggle = (
                                  <label className="mt-3 flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-base font-medium text-slate-700">
                                    <input
                                      type="checkbox"
                                      checked={alongside}
                                      onChange={(event) => {
                                        const checked = event.target.checked;
                                        updateAssessment("monthlyAlongsideCleanup", checked);
                                        if (checked && !isServiceStartMonth(assessment.serviceStartMonth)) {
                                          updateAssessment("serviceStartMonth", currentServiceStartMonth());
                                        }
                                      }}
                                      className="h-4 w-4 rounded border-slate-300 text-brandnavy focus:ring-brandnavy"
                                    />
                                    <span><span className="block">Start monthly service now, alongside the cleanup</span><span className="block text-base font-normal text-slate-500">The first month is due at signing with onboarding and the cleanup. Cleanup pricing does not change.</span></span>
                                  </label>
                                );
                                if (alongside) {
                                  const alongsideMonth = isServiceStartMonth(assessment.serviceStartMonth)
                                    ? assessment.serviceStartMonth
                                    : currentServiceStartMonth();
                                  return (<>
                                    {alongsideToggle}
                                    <FieldLabel label="Service starts">
                                      <input
                                        type="month"
                                        value={alongsideMonth}
                                        onChange={(event) => {
                                          // Never clear the month while the option is on.
                                          if (isServiceStartMonth(event.target.value)) {
                                            updateAssessment("serviceStartMonth", event.target.value);
                                          }
                                        }}
                                        className={INPUT_CLASS_NAME}
                                      />
                                    </FieldLabel>
                                    <p className="mt-2 text-base text-slate-500">
                                      {`Starts on the 1st, full first month. Client sees: ${monthlyAlongsideStartText(alongsideMonth, { prepaidAnnual: false })}`}
                                    </p>
                                  </>);
                                }
                                return (<>
                                  {alongsideToggle}
                                  <FieldLabel label="Service starts">
                                    <input
                                      type="month"
                                      value={wrapMonth}
                                      disabled
                                      aria-readonly="true"
                                      className={`${INPUT_CLASS_NAME} cursor-not-allowed opacity-70`}
                                    />
                                  </FieldLabel>
                                  <p className="mt-2 text-base text-slate-500">
                                    {`From cleanup wrap-up (${formatServiceStartMonth(wrapMonth)}). Service always starts here while a cleanup plan is set.`}
                                  </p>
                                </>);
                              }
                              const explicitMonth = isServiceStartMonth(assessment.serviceStartMonth)
                                ? assessment.serviceStartMonth
                                : null;
                              const shownMonth = explicitMonth ?? normalizeServiceStartMonth(null);
                              return (<>
                                <FieldLabel label="Service starts">
                                  <input
                                    type="month"
                                    value={shownMonth}
                                    onChange={(event) => {
                                      updateAssessment("serviceStartMonth", event.target.value);
                                    }}
                                    className={INPUT_CLASS_NAME}
                                  />
                                </FieldLabel>
                                <p className="mt-2 text-base text-slate-500">
                                  {"Defaults to the 1st of next month."}
                                </p>
                                {explicitMonth ? (
                                  <button
                                    type="button"
                                    onClick={() => updateAssessment("serviceStartMonth", "")}
                                    className="mt-2 text-sm font-semibold text-brandnavy underline underline-offset-2"
                                  >
                                    {"Reset to the default"}
                                  </button>
                                ) : null}
                              </>);
                            })()}
                            <FieldLabel label="Credit for work already paid">
                              <input
                                type="number"
                                min={0}
                                step="0.01"
                                placeholder="0"
                                value={assessment.firstPaymentCredit || ""}
                                onChange={(event) => {
                                  updateAssessment("firstPaymentCredit", Math.max(0, Number(event.target.value) || 0));
                                }}
                                className={INPUT_CLASS_NAME}
                              />
                            </FieldLabel>
                            <p className="mt-2 text-base text-slate-500">Shown as its own line under Due today and deducted from the amount charged. Never takes the total below $0.</p>
                            <FieldLabel label="Reason for this credit (shown to the client)">
                              <input
                                type="text"
                                maxLength={500}
                                placeholder="e.g. Credit for October work already paid"
                                value={assessment.firstPaymentCreditReason ?? ""}
                                onChange={(event) => {
                                  updateAssessment("firstPaymentCreditReason", event.target.value);
                                }}
                                className={INPUT_CLASS_NAME}
                              />
                            </FieldLabel>
                            <label className="mt-3 flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-base font-medium text-slate-700">
                              <input
                                type="checkbox"
                                checked={assessment.showOriginalOneTimePrices !== false}
                                onChange={(event) => {
                                  updateAssessment("showOriginalOneTimePrices", event.target.checked);
                                }}
                                className="h-4 w-4 rounded border-slate-300 text-brandnavy focus:ring-brandnavy"
                              />
                              <span><span className="block">Show original price with strikethrough</span><span className="block text-base font-normal text-slate-500">Uncheck to hide the struck-through original on one-time services.</span></span>
                            </label>
                          </div>
                    </AssessmentCardSection>

                    <AssessmentCardSection
                      title="Internal Assessment Notes"
                      assessment={assessment}
                      onCancel={setAssessment}
                      summary={summaries["Internal Assessment Notes"]}
                    >
                          <textarea
                            rows={2}
                            value={assessment.assessmentNotes}
                            onChange={(event) =>
                              updateAssessment("assessmentNotes", event.target.value)
                            }
                            className="ui-focus-ring-inset min-h-[84px] w-full resize-none border-0 border-t border-slate-200 bg-white px-4 py-3 text-base text-slate-900 shadow-none outline-none transition focus:border-brandnavy focus:outline-none focus:ring-0"
                          />
                    </AssessmentCardSection>

                    <AssessmentCardSection
                      title="Test Proposal"
                      assessment={assessment}
                      onCancel={setAssessment}
                      readOnly
                    >
                      <label className="flex items-center gap-2 text-base font-medium text-slate-700">
                        <input
                          type="checkbox"
                          checked={assessment.isTestProposal}
                          onChange={(event) => updateAssessment("isTestProposal", event.target.checked)}
                          className="h-4 w-4 rounded border-slate-300 text-brandnavy focus:ring-brandnavy"
                        />
                        <span>Mark as a $1 test proposal</span>
                      </label>
                    </AssessmentCardSection>
                  </>
                ) : null}
              </section>

            </div>
            <PricingSnapshotSidebar
              items={getProposalPricingSnapshotItems(assessment)}
              cleanupCard={getProposalPricingSnapshotCleanupCard(assessment)}
              hideLabel={isScaleStep || isComplexityStep || isAdjustmentsStep}
            />
          </div>
        </div>
      </section>
    </main>
  );
}

function FieldLabel({
  label,
  className,
  children,
}: {
  label: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <label className={["grid gap-2", className].filter(Boolean).join(" ")}>
      <span className={FIELD_LABEL_CLASS}>{label}</span>
      {children}
    </label>
  );
}

function ContactSourcePicker({
  label,
  source,
  ownerId,
  custom,
  resolved,
  owners,
  onSourceChange,
  onOwnerIdChange,
  onFirstNameChange,
  onLastNameChange,
  onEmailChange,
  onPhoneChange,
}: {
  label: string;
  source: ContactSourceType;
  ownerId: string;
  custom: { firstName: string; lastName: string; email: string; phone: string };
  resolved: { firstName: string; lastName: string; email: string; phone: string };
  owners: OwnerContact[];
  onSourceChange: (value: ContactSourceType) => void;
  onOwnerIdChange: (value: string) => void;
  onFirstNameChange: (value: string) => void;
  onLastNameChange: (value: string) => void;
  onEmailChange: (value: string) => void;
  onPhoneChange: (value: string) => void;
}) {
  const isCustom = source === "custom" || source === "";

  return (
    <div className="mt-4">
      <div className="max-w-[280px]">
        <FieldLabel label={label}>
          <select
            value={source}
            onChange={(event) => onSourceChange(event.target.value as ContactSourceType)}
            className={INPUT_CLASS_NAME}
          >
            {CONTACT_SOURCE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </FieldLabel>
      </div>

      {source === "business-owner" ? (
        <div className="mt-3 max-w-[280px]">
          <FieldLabel label="Business Owner">
            <select
              value={ownerId}
              onChange={(event) => onOwnerIdChange(event.target.value)}
              className={INPUT_CLASS_NAME}
            >
              {owners.map((owner) => (
                <option key={owner.id} value={owner.id}>
                  {formatPersonName(owner.firstName, owner.lastName) || "Unnamed owner"}
                </option>
              ))}
            </select>
          </FieldLabel>
        </div>
      ) : null}

      <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <FieldLabel label="First Name">
          <input
            value={isCustom ? custom.firstName : resolved.firstName}
            onChange={(event) => onFirstNameChange(event.target.value)}
            className={INPUT_CLASS_NAME}
            readOnly={!isCustom}
          />
        </FieldLabel>
        <FieldLabel label="Last Name">
          <input
            value={isCustom ? custom.lastName : resolved.lastName}
            onChange={(event) => onLastNameChange(event.target.value)}
            className={INPUT_CLASS_NAME}
            readOnly={!isCustom}
          />
        </FieldLabel>
        <FieldLabel label="Email">
          <input
            type="email"
            value={isCustom ? custom.email : resolved.email}
            onChange={(event) => onEmailChange(event.target.value)}
            className={INPUT_CLASS_NAME}
            readOnly={!isCustom}
          />
        </FieldLabel>
        <FieldLabel label="Phone">
          <input
            value={isCustom ? custom.phone : resolved.phone}
            onChange={(event) => onPhoneChange(event.target.value)}
            className={INPUT_CLASS_NAME}
            readOnly={!isCustom}
          />
        </FieldLabel>
      </div>
    </div>
  );
}
