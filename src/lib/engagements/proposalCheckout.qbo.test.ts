import { describe, expect, it } from "vitest";

import {
  applyOnboardingWaiver,
  buildProposalCheckoutSummary,
  parseStoredProposalCheckout,
} from "./proposalCheckout";

const BASE_SNAPSHOT = {
  assessment: {
    annualSavingsPercent: 20,
    waiveOnboardingFee: false,
    onboardingFeeOverride: null,
    historicalCleanupPeriods: [],
    additionalOptions: [],
    companies: [{ id: "c1", name: "Acme LLC", ownQboFile: true }],
    qboSubscriptions: {
      c1: { billing: "billed_by_us", plan: "plus" },
    },
  },
  pricing: {
    maintain: { monthly: 300 },
    improve: { monthly: 450 },
    grow: { monthly: 600 },
  },
};

const SEL = {
  tier: "maintain" as const,
  hasTwelveMonthAgreement: false,
  selectedCleanupPeriodKeys: [],
  selectedAdditionalOptionIds: [],
};

describe("QBO subscription checkout", () => {
  it("adds the billed-by-us line to the monthly obligation as its own frozen line", () => {
    const result = buildProposalCheckoutSummary(BASE_SNAPSHOT, SEL);
    // Plus list $140 × (1 − 30%) = $98 on top of the $300 fee.
    expect(result.recurringMonthlyTotal).toBe(398);
    expect(result.qboLines).toHaveLength(1);
    expect(result.qboLines![0]).toMatchObject({
      companyId: "c1",
      companyName: "Acme LLC",
      plan: "plus",
      listMonthly: 140,
      chargedMonthly: 98,
      billing: "billed_by_us",
    });
    expect(result.amountDueNow).toBe(500 + 398);
  });

  it("excludes the QBO pass-through from the 12-month prepay discount", () => {
    const result = buildProposalCheckoutSummary(BASE_SNAPSHOT, {
      ...SEL,
      hasTwelveMonthAgreement: true,
    });
    // Annual rule: our fee × 12 × discount + QBO × 12 undiscounted.
    const ourFeeAnnual = 300 * 12 * 0.8;
    const qboAnnual = 98 * 12;
    expect(result.recurringMonthlyTotal).toBe(240 + 98);
    expect(result.amountDueNow).toBe(500 + ourFeeAnnual + qboAnnual);
  });

  it("never puts client_pays_intuit lines in totals", () => {
    const snapshot = {
      ...BASE_SNAPSHOT,
      assessment: {
        ...BASE_SNAPSHOT.assessment,
        qboSubscriptions: { c1: { billing: "client_pays_intuit", plan: "essentials" } },
      },
    };
    const result = buildProposalCheckoutSummary(snapshot, SEL);
    expect(result.recurringMonthlyTotal).toBe(300);
    expect(result.amountDueNow).toBe(500 + 300);
    expect(result.qboLines).toHaveLength(1);
    expect(result.qboLines![0]).toMatchObject({ chargedMonthly: 0, listMonthly: 85 });
  });

  it("leaves legacy snapshots without QBO selections byte-identical", () => {
    const legacy = {
      assessment: {
        annualSavingsPercent: 20,
        waiveOnboardingFee: false,
        onboardingFeeOverride: null,
        historicalCleanupPeriods: [],
        additionalOptions: [],
      },
      pricing: {
        maintain: { monthly: 300 },
        improve: { monthly: 450 },
        grow: { monthly: 600 },
      },
    };
    const result = buildProposalCheckoutSummary(legacy, SEL);
    expect(result.recurringMonthlyTotal).toBe(300);
    expect(result).not.toHaveProperty("qboLines");
    expect(parseStoredProposalCheckout(JSON.parse(JSON.stringify(result)))).toEqual(result);
  });

  it("round-trips frozen QBO lines through stored checkout parsing", () => {
    const built = buildProposalCheckoutSummary(BASE_SNAPSHOT, SEL);
    expect(parseStoredProposalCheckout(JSON.parse(JSON.stringify(built)))).toEqual(built);
  });

  it("keeps frozen QBO lines through an onboarding waiver without re-pricing", () => {
    const built = buildProposalCheckoutSummary(BASE_SNAPSHOT, SEL);
    const waived = applyOnboardingWaiver(built);
    expect(waived.qboLines).toEqual(built.qboLines);
    expect(waived.recurringMonthlyTotal).toBe(398);
  });

  it("drops malformed stored QBO lines and still parses as a no-QBO checkout", () => {
    const built = buildProposalCheckoutSummary(BASE_SNAPSHOT, SEL);
    const stored = JSON.parse(JSON.stringify(built));
    stored.qboLines = [{ companyId: "c1", plan: "hyper-advanced" }];
    const parsed = parseStoredProposalCheckout(stored);
    expect(parsed).not.toBeNull();
    expect(parsed).not.toHaveProperty("qboLines");
    expect(parsed!.recurringMonthlyTotal).toBe(398);
  });
});
