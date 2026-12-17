import { describe, expect, it } from "vitest";
import {
  buildProposalCheckoutSummary,
  applyOnboardingWaiver,
  parseProposalCheckoutSelection,
  parseStoredProposalCheckout,
  resolveAmountDueNow,
  resolveBundleCheckoutAmounts,
} from "./proposalCheckout";
import {
  buildCompanyBundleSnapshot,
  DEFAULT_BUNDLE_PRICING_OPTIONS,
} from "@/lib/quotes/companyBundle";

const snapshot = {
  assessment: {
    annualSavingsPercent: 20,
    waiveOnboardingFee: false,
    onboardingFeeOverride: null,
    historicalCleanupPeriods: [
      { year: 2026, startMonth: 1, endMonth: 3 },
      { year: 2025, startMonth: 11, endMonth: 12 },
    ],
    additionalOptions: [
      { id: "reporting", monthlyPrice: 75, showInProposal: true, archived: false },
      { id: "hidden", monthlyPrice: 999, showInProposal: false, archived: false },
    ],
  },
  pricing: {
    maintain: { monthly: 300 },
    improve: { monthly: 450 },
    grow: { monthly: 600 },
  },
};

describe("proposal checkout", () => {
  it("rejects a missing or invalid tier", () => {
    expect(parseProposalCheckoutSelection({ tier: "free" })).toBeNull();
  });

  it("charges onboarding plus the first month when cleanup is not selected", () => {
    const result = buildProposalCheckoutSummary(snapshot, {
      tier: "maintain",
      hasTwelveMonthAgreement: false,
      selectedCleanupPeriodKeys: [],
      selectedAdditionalOptionIds: ["reporting", "hidden", "made-up"],
    });
    expect(result.recurringMonthlyTotal).toBe(375);
    expect(result.onboardingFee).toBe(500);
    expect(result.amountDueNow).toBe(875);
    expect(result.selectedAdditionalOptionIds).toEqual(["reporting"]);
    expect(result.chargeKind).toBe("onboarding_and_first_month");
  });

  it("charges a required one-time add-on even when the client's selection leaves it out", () => {
    const withRequired = {
      ...snapshot,
      assessment: {
        ...snapshot.assessment,
        additionalOptions: [
          ...snapshot.assessment.additionalOptions,
          { id: "migration", monthlyPrice: 1000, billingCadence: "one-time", required: true, showInProposal: true, archived: false },
        ],
      },
    };
    const result = buildProposalCheckoutSummary(withRequired, {
      tier: "maintain",
      hasTwelveMonthAgreement: false,
      selectedCleanupPeriodKeys: [],
      selectedAdditionalOptionIds: [],
    });
    expect(result.selectedAdditionalOptionIds).toEqual(["migration"]);
    expect(result.amountDueNow).toBe(500 + 1000 + 300);
  });

  it("waives onboarding only when the client chooses an add-on marked to waive it (Tom, 2026-12-13)", () => {
    const withMigration = {
      ...snapshot,
      assessment: {
        ...snapshot.assessment,
        onboardingFeeOverride: 395,
        additionalOptions: [
          ...snapshot.assessment.additionalOptions,
          { id: "migration", monthlyPrice: 595, billingCadence: "one-time", waivesOnboardingFee: true, showInProposal: true, archived: false },
        ],
      },
    };
    const pick = (ids: string[]) => buildProposalCheckoutSummary(withMigration, {
      tier: "maintain",
      hasTwelveMonthAgreement: false,
      selectedCleanupPeriodKeys: [],
      selectedAdditionalOptionIds: ids,
    });
    const chosen = pick(["migration"]);
    expect(chosen.onboardingFee).toBe(0);
    expect(chosen.amountDueNow).toBe(595 + 300);
    const declined = pick([]);
    expect(declined.onboardingFee).toBe(395);
    expect(declined.amountDueNow).toBe(395 + 300);
  });

  it("charges onboarding, discovery and the cleanup at signing, deferring the monthly charge (Tom, 2026-12-07)", () => {
    const result = buildProposalCheckoutSummary(snapshot, {
      tier: "improve",
      hasTwelveMonthAgreement: true,
      selectedCleanupPeriodKeys: ["2026-1-3", "invalid"],
      selectedAdditionalOptionIds: [],
    });
    expect(result.recurringMonthlyTotal).toBe(360);
    expect(result.cleanupTotal).toBe(900);
    expect(result.onboardingFee).toBe(560);
    expect(result.amountDueNow).toBe(560 + 900);
    expect(result.oneTimeTotal).toBe(560);
    expect(result.cleanupMonths).toBe(3);
    expect(result.cleanupMonthlyRate).toBe(300);
    expect(result.paymentScheduleVersion).toBe(2);
    expect(result.selectedCleanupPeriodKeys).toEqual(["2026-1-3"]);
    expect(result.chargeKind).toBe("onboarding_and_cleanup");
    expect(result.cleanupPaidAtSigning).toBe(true);
    expect(result).not.toHaveProperty("cleanupInstallments");
    expect(parseStoredProposalCheckout(JSON.parse(JSON.stringify(result)))).toEqual(result);
  });

  it("charges a selected one-time add-on now instead of adding it to MRR", () => {
    const oneTimeSnapshot = {
      ...snapshot,
      assessment: {
        ...snapshot.assessment,
        additionalOptions: [
          ...snapshot.assessment.additionalOptions,
          { id: "sales-tax", monthlyPrice: 650, billingCadence: "one-time", showInProposal: true, archived: false },
        ],
      },
    };
    const result = buildProposalCheckoutSummary(oneTimeSnapshot, {
      tier: "maintain",
      hasTwelveMonthAgreement: false,
      selectedCleanupPeriodKeys: [],
      selectedAdditionalOptionIds: ["sales-tax"],
    });
    expect(result.recurringMonthlyTotal).toBe(300);
    expect(result.oneTimeTotal).toBe(1150);
    expect(result.amountDueNow).toBe(1450);
  });

  it("subtracts only onboarding when a promotion waives it", () => {
    expect(resolveAmountDueNow({
      checkout: { amountDueNow: 875, onboardingFee: 500 },
      onboardingWaived: true,
      isTestProposal: false,
    })).toBe(375);
  });

  it("freezes an onboarding waiver into the checkout summary", () => {
    const original = buildProposalCheckoutSummary(snapshot, {
      tier: "maintain",
      hasTwelveMonthAgreement: false,
      selectedCleanupPeriodKeys: [],
      selectedAdditionalOptionIds: [],
    });
    const waived = applyOnboardingWaiver(original);
    expect(waived.onboardingFee).toBe(0);
    expect(waived.oneTimeTotal).toBe(0);
    expect(waived.amountDueNow).toBe(300);
    expect(waived.chargeKind).toBe("first_month");
    expect(waived.selectionHash).not.toBe(original.selectionHash);
  });

  it("forces an explicitly marked test proposal to one dollar", () => {
    expect(resolveAmountDueNow({
      checkout: { amountDueNow: 875, onboardingFee: 500 },
      onboardingWaived: false,
      isTestProposal: true,
    })).toBe(1);
  });

  it("accepts zero recurring pricing for a test proposal", () => {
    const result = buildProposalCheckoutSummary({
      ...snapshot,
      isTestProposal: true,
      assessment: { ...snapshot.assessment, isTestProposal: true },
      pricing: {
        maintain: { monthly: 0 },
        improve: { monthly: 0 },
        grow: { monthly: 0 },
      },
    }, {
      tier: "grow",
      hasTwelveMonthAgreement: true,
      selectedCleanupPeriodKeys: ["2026-1-3"],
      selectedAdditionalOptionIds: ["reporting"],
    });

    expect(result).toMatchObject({
      baseMonthlyTotal: 0,
      recurringMonthlyTotal: 0,
      cleanupTotal: 0,
      onboardingFee: 0,
      oneTimeTotal: 1,
      amountDueNow: 1,
      chargeKind: "onboarding",
      cleanupMonths: 0,
      additionalOneTimeTotal: 0,
      selectedCleanupPeriodKeys: [],
      selectedAdditionalOptionIds: [],
    });
  });

  it("a discovery waiver still charges the cleanup at signing", () => {
    const original = buildProposalCheckoutSummary(snapshot, {
      tier: "improve", hasTwelveMonthAgreement: false,
      selectedCleanupPeriodKeys: ["2026-1-3"], selectedAdditionalOptionIds: [],
    });
    const waived = applyOnboardingWaiver(original);
    expect(waived.amountDueNow).toBe(900);
    expect(waived.oneTimeTotal).toBe(0);
    expect(waived.cleanupTotal).toBe(900);
    expect(waived.cleanupPaidAtSigning).toBe(true);
    expect(waived.chargeKind).toBe("onboarding_and_cleanup");
    expect(parseStoredProposalCheckout(JSON.parse(JSON.stringify(waived)))).toEqual(waived);
  });

  it("a waiver re-caps a credit against the cleanup still due", () => {
    const original = buildProposalCheckoutSummary({
      ...snapshot,
      assessment: { ...snapshot.assessment, firstPaymentCredit: 1000, firstPaymentCreditReason: "Paid cleanup deposit" },
    }, {
      tier: "improve", hasTwelveMonthAgreement: false,
      selectedCleanupPeriodKeys: ["2026-1-3"], selectedAdditionalOptionIds: [],
    });
    // 560 onboarding + 900 cleanup = 1,460 before the 1,000 credit.
    expect(original).toMatchObject({ amountDueBeforeCredit: 1460, creditApplied: 1000, amountDueNow: 460 });
    const waived = applyOnboardingWaiver(original);
    // 900 cleanup left; the credit re-caps to 900 and 100 carries over.
    expect(waived).toMatchObject({ amountDueBeforeCredit: 900, creditApplied: 900, amountDueNow: 0, creditRemaining: 100 });
  });

  it("keeps a pre-2026-12-07 waived cleanup checkout's chargeKind and amount", () => {
    const legacy = {
      tier: "improve" as const, tierLabel: "Improve", hasTwelveMonthAgreement: false,
      selectedCleanupPeriodKeys: ["2026-1-3"], selectedAdditionalOptionIds: [],
      baseMonthlyTotal: 450, recurringMonthlyTotal: 450, cleanupTotal: 900,
      onboardingFee: 560, oneTimeTotal: 560, amountDueNow: 560,
      chargeKind: "onboarding_and_discovery" as const, selectionHash: "legacy",
      paymentScheduleVersion: 2 as const, cleanupMonths: 3, cleanupMonthlyRate: 300,
      additionalOneTimeTotal: 0, prepaidMonths: 1, includedServices: [],
    };
    const waived = applyOnboardingWaiver(legacy);
    expect(waived.amountDueNow).toBe(0);
    expect(waived.chargeKind).toBe("onboarding_and_discovery");
  });

  it("keeps legacy signed cleanup amounts when reading stored checkout", () => {
    const saved = {
      tier: "improve", tierLabel: "Improve", hasTwelveMonthAgreement: true,
      selectedCleanupPeriodKeys: ["2026-1-3"], selectedAdditionalOptionIds: [],
      baseMonthlyTotal: 450, recurringMonthlyTotal: 360, cleanupTotal: 900,
      onboardingFee: 560, oneTimeTotal: 1460, amountDueNow: 1460,
      chargeKind: "onboarding_and_cleanup", selectionHash: "original-signed-hash",
    };
    expect(parseStoredProposalCheckout(saved)).toEqual(saved);
  });

  it("freezes included support descriptions with the selected package", () => {
    const result = buildProposalCheckoutSummary({ ...snapshot, assessment: {
      ...snapshot.assessment, bonuses: [
        { id: "priority", name: "Priority Client Support", description: "Same-business-day responses.", defaultPackageIds: ["improve"] },
        { id: "standard", name: "Standard Client Support", description: "1–2 business days.", defaultPackageIds: ["maintain"] },
      ],
    } }, { tier: "improve", hasTwelveMonthAgreement: false, selectedCleanupPeriodKeys: [], selectedAdditionalOptionIds: [] });
    // The frozen record uses the name the client saw on the proposal.
    expect(result.includedServices).toEqual([{ name: "Fast-Lane Support", description: "Same-business-day responses." }]);
  });
});

describe("twelve-month prepaid terms", () => {
  it("discounts add-ons as well as the base, and charges the whole year today", () => {
    const result = buildProposalCheckoutSummary(snapshot, {
      tier: "maintain",
      hasTwelveMonthAgreement: true,
      selectedCleanupPeriodKeys: [],
      selectedAdditionalOptionIds: ["reporting"],
    });
    // (300 base + 75 add-on) less 20% = 300/month, prepaid for a year.
    expect(result.recurringMonthlyTotal).toBe(300);
    expect(result.prepaidMonths).toBe(12);
    expect(result.amountDueNow).toBe(500 + 3600);
  });

  it("leaves a month-to-month term charging one month, with add-ons undiscounted", () => {
    const result = buildProposalCheckoutSummary(snapshot, {
      tier: "maintain",
      hasTwelveMonthAgreement: false,
      selectedCleanupPeriodKeys: [],
      selectedAdditionalOptionIds: ["reporting"],
    });
    expect(result.recurringMonthlyTotal).toBe(375);
    expect(result.prepaidMonths).toBe(1);
    expect(result.amountDueNow).toBe(500 + 375);
  });
});

describe("first-payment credit", () => {
  const sel = (tier: "maintain" | "improve" | "grow") => ({
    tier, hasTwelveMonthAgreement: false, selectedCleanupPeriodKeys: [], selectedAdditionalOptionIds: [],
  });
  const withCredit = (firstPaymentCredit: number, waiveOnboardingFee = true) => ({
    ...snapshot,
    assessment: { ...snapshot.assessment, waiveOnboardingFee, onboardingFeeOverride: 500, firstPaymentCredit },
  });

  it("deducts the credit from the amount charged and records it", () => {
    const result = buildProposalCheckoutSummary(withCredit(800, false), sel("maintain"));
    expect(result.amountDueBeforeCredit).toBe(800);
    expect(result.creditApplied).toBe(800);
    expect(result.amountDueNow).toBe(0);
  });

  it("reduces what a $1,100 first payment charges by the $800 credit", () => {
    const result = buildProposalCheckoutSummary(
      { ...snapshot, assessment: { ...snapshot.assessment, onboardingFeeOverride: 800, firstPaymentCredit: 800 } },
      sel("maintain"),
    );
    expect(result.amountDueBeforeCredit).toBe(1100);
    expect(result.amountDueNow).toBe(300);
  });

  it("never takes the total below zero and caps the recorded credit", () => {
    const result = buildProposalCheckoutSummary(withCredit(5000), sel("maintain"));
    expect(result.amountDueNow).toBe(0);
    expect(result.creditApplied).toBe(result.amountDueBeforeCredit);
  });

  it("leaves a selection with no credit byte-identical to before", () => {
    const plain = buildProposalCheckoutSummary(snapshot, sel("maintain"));
    expect(plain).not.toHaveProperty("creditApplied");
    const zero = buildProposalCheckoutSummary(withCredit(0, false), { ...sel("maintain") });
    expect(zero).not.toHaveProperty("creditApplied");
  });

  it("re-caps the credit when a later waiver shrinks the amount due", () => {
    const built = buildProposalCheckoutSummary(withCredit(600, false), sel("maintain"));
    // maintain $300 + $500 onboarding = $800 before credit, $200 due
    expect(built.amountDueNow).toBe(200);
    const waived = applyOnboardingWaiver(built);
    expect(waived.amountDueBeforeCredit).toBe(300);
    expect(waived.creditApplied).toBe(300);
    expect(waived.amountDueNow).toBe(0);
  });

  it("round-trips through stored checkout parsing", () => {
    const built = buildProposalCheckoutSummary(withCredit(100, false), sel("maintain"));
    const parsed = parseStoredProposalCheckout(JSON.parse(JSON.stringify(built)));
    expect(parsed?.creditApplied).toBe(100);
    expect(parsed?.amountDueNow).toBe(700);
  });
});

describe("company bundle checkout", () => {
  const bundleCompanies = [
    { id: "main", name: "Main Co", ownQboFile: true, fileStatus: "existing", locationsCount: 0, propertiesCount: 0, accounts: [] },
    { id: "b", name: "B Co", ownQboFile: true, fileStatus: "new_file", locationsCount: 0, propertiesCount: 0, accounts: [] },
  ];
  // Bundle monthlies baked by the P1 snapshot wiring (empty files, defaults):
  // maintain 250 + 200, improve 250 + 200, grow 375 + 300; setup 150.
  const bundleSnapshot = {
    assessment: {
      annualSavingsPercent: 20,
      waiveOnboardingFee: false,
      onboardingFeeOverride: null,
      historicalCleanupPeriods: [],
      additionalOptions: [],
      companies: bundleCompanies,
    },
    pricing: {
      maintain: { monthly: 450 },
      improve: { monthly: 450 },
      grow: { monthly: 675 },
    },
  };
  const sel = (tier: "maintain" | "improve" | "grow") => ({
    tier, hasTwelveMonthAgreement: false, selectedCleanupPeriodKeys: [], selectedAdditionalOptionIds: [],
  });

  it("returns null bundle amounts for a legacy snapshot", () => {
    expect(resolveBundleCheckoutAmounts(snapshot, "maintain")).toBeNull();
    expect(resolveBundleCheckoutAmounts(null, "maintain")).toBeNull();
  });

  it("charges the published bundle monthly and the one-time setup today", () => {
    const resolved = resolveBundleCheckoutAmounts(bundleSnapshot, "maintain");
    expect(resolved).toEqual({ bundleMonthly: 450, setupTotal: 150 });
    const result = buildProposalCheckoutSummary(bundleSnapshot, sel("maintain"));
    expect(result.baseMonthlyTotal).toBe(450);
    expect(result.recurringMonthlyTotal).toBe(450);
    expect(result.additionalOneTimeTotal).toBe(150);
    expect(result.onboardingFee).toBe(500);
    expect(result.oneTimeTotal).toBe(650);
    expect(result.amountDueNow).toBe(1100);
    expect(result.chargeKind).toBe("onboarding_and_first_month");
    expect(parseStoredProposalCheckout(JSON.parse(JSON.stringify(result)))).toEqual(result);
  });

  it("prices each tier from that tier's bundle monthly", () => {
    const grow = buildProposalCheckoutSummary(bundleSnapshot, sel("grow"));
    expect(grow.baseMonthlyTotal).toBe(675);
    expect(grow.additionalOneTimeTotal).toBe(150);
    expect(grow.amountDueNow).toBe(500 + 150 + 675);
  });

  it("recomputes server-side when published pricing predates the bundle wiring", () => {
    const stale = {
      ...bundleSnapshot,
      pricing: {
        maintain: { monthly: 999 },
        improve: { monthly: 999 },
        grow: { monthly: 999 },
      },
    };
    expect(resolveBundleCheckoutAmounts(stale, "maintain")).toEqual({ bundleMonthly: 450, setupTotal: 150 });
    const result = buildProposalCheckoutSummary(stale, sel("maintain"));
    expect(result.baseMonthlyTotal).toBe(450);
    expect(result.amountDueNow).toBe(500 + 150 + 450);
  });

  it("reads the selected tier from the snapshot bundle object", () => {
    const companyBundle = buildCompanyBundleSnapshot({
      companies: bundleCompanies,
      baseAssessment: bundleSnapshot.assessment,
      options: DEFAULT_BUNDLE_PRICING_OPTIONS,
    });
    const withObject = {
      ...bundleSnapshot,
      pricing: { ...bundleSnapshot.pricing, companyBundle },
    };
    expect(resolveBundleCheckoutAmounts(withObject, "grow")).toEqual({ bundleMonthly: 675, setupTotal: 150 });
    const result = buildProposalCheckoutSummary(withObject, sel("grow"));
    expect(result.baseMonthlyTotal).toBe(675);
    expect(result.amountDueNow).toBe(500 + 150 + 675);
  });

  it("reads the per-proposal bundle override from options, never hard-coded", () => {
    const overridden = {
      ...bundleSnapshot,
      assessment: {
        ...bundleSnapshot.assessment,
        bundlePricingOptions: { additionalCompanyDiscountPct: 50, locationMonthlyCharge: 25, newFileSetupCharge: 150 },
      },
      pricing: {
        maintain: { monthly: 375 },
        improve: { monthly: 375 },
        grow: { monthly: 565 },
      },
    };
    expect(resolveBundleCheckoutAmounts(overridden, "maintain")).toEqual({ bundleMonthly: 375, setupTotal: 150 });
  });
});

describe("cleanup charged at signing: real numbers (Tom, 2026-12-07)", () => {
  it("$898 maintain, 11 months, 50% off, onboarding waived, monthly alongside from 2026-12: $5,837 today", () => {
    const result = buildProposalCheckoutSummary({
      assessment: {
        annualSavingsPercent: 20,
        waiveOnboardingFee: true,
        historicalCleanupPeriods: [{ year: 2026, startMonth: 1, endMonth: 11 }],
        additionalOptions: [],
        cleanupDiscountPercent: 50,
        monthlyAlongsideCleanup: true,
        serviceStartMonth: "2026-12",
      },
      pricing: { maintain: { monthly: 898 }, improve: { monthly: 1100 }, grow: { monthly: 1400 } },
    }, {
      tier: "maintain", hasTwelveMonthAgreement: false,
      selectedCleanupPeriodKeys: ["2026-1-11"], selectedAdditionalOptionIds: [],
    }, { todayISO: "2026-12-07" });
    expect(result).toMatchObject({
      onboardingFee: 0,
      cleanupTotalBeforeDiscount: 9878,
      cleanupTotal: 4939,
      amountDueNow: 898 + 4939,
      chargeKind: "onboarding_and_cleanup",
      cleanupPaidAtSigning: true,
      monthlyAlongsideCleanup: true,
    });
    expect(result.amountDueNow).toBe(5837);
    expect(resolveAmountDueNow({ checkout: result, onboardingWaived: true, isTestProposal: false })).toBe(5837);
  });
});
