import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("../who/actions", () => ({
  getOfferBuilderContextAction: async () => null,
  saveOfferDraftAction: async () => undefined,
  syncOfferContactsAction: async () => undefined,
}));

import { buildOptions } from "./OfferProposalPreview";
import ProposalPaymentPlan from "./ProposalPaymentPlan";
import {
  getProposalPricingSnapshotCleanupCard,
  useProposalAssessmentDemoState,
  type AssessmentState,
} from "./ProposalCreationWorkspaceDemo";

const kevinPricing = {
  maintain: { monthly: 1218 },
  improve: { monthly: 1830 },
  grow: { monthly: 1830 },
};

const kevinPeriods = [{ id: "p2026", year: 2026, startMonth: 1, endMonth: 11, platform: "qbo" as const }];

const plan = {
  caughtUpThrough: "2026-11",
  startDate: "2026-12-19",
  wrapUpDate: "2027-04-19",
  wrapUpSource: "default",
  paymentPlan: "split_50_50",
} as const;

function renderPlan(props: Record<string, unknown>) {
  return renderToStaticMarkup(createElement(ProposalPaymentPlan, {
    cleanupMonths: 11,
    cleanupMonthlyRate: 1218,
    onboardingFee: 720,
    recurringMonthlyTotal: 1218,
    additionalOneTimeTotal: 0,
    annual: false,
    ...props,
  } as never));
}

function assessmentWith(overrides: Partial<AssessmentState>): AssessmentState {
  let state: AssessmentState;
  function Capture() {
    state = useProposalAssessmentDemoState({ persist: false, initialAssessment: overrides }).assessment;
    return null;
  }
  renderToStaticMarkup(createElement(Capture));
  return state!;
}

describe("proposal payment plan with a cleanup discount", () => {
  it("strikes the original, shows the net with a tag, and charges the net today (Tom, 2026-12-07)", () => {
    const html = renderPlan({ cleanupPlan: plan, cleanupDiscount: { percent: 50, label: "Catch-up discount" } });
    // Only totals are bold in Your pricing (Tom, 2026-12-08).
    expect(html).toContain('line-through">$13,398.00</span>$6,699.00');
    // The tag shows on the card only, not in Due today (Tom, 2026-12-08).
    expect(html).not.toContain(">50% off</span>");
    // Paid at signing: no catch-up breakdown box (Tom, 2026-12-07).
    expect(html).not.toContain("Catch-up total");
    expect(html).not.toContain("due at approval");
    // Today: onboarding 720 + net cleanup 6,699.
    expect(html).toContain("Total due today</dt><dd>$7,419.00</dd>");
  });

  it("frozen pre-2026-12-07 checkouts keep the later estimate and split the net", () => {
    const html = renderPlan({ cleanupPlan: plan, cleanupDiscount: { percent: 50, label: "Catch-up discount" }, cleanupPaidAtSigning: false });
    expect(html).toContain('line-through">$13,398.00</span><strong>$6,699.00</strong>');
    expect(html).toContain("$3,349.50 due at approval and $3,349.50 due when cleanup is complete");
    expect(html).toContain("Total due today</dt><dd>$720.00</dd>");
  });

  it("renders exactly as before without a discount", () => {
    expect(renderPlan({ cleanupPlan: plan, cleanupDiscount: null })).toBe(renderPlan({ cleanupPlan: plan }));
    expect(renderPlan({ cleanupPlan: plan })).not.toContain("line-through");
  });
});

describe("proposal cleanup rows with a cleanup discount", () => {
  it("prices every package's catch-up row at the net with the original and a tag", () => {
    const assessment = {
      historicalCleanupPeriods: kevinPeriods,
      booksOverTwoMonthsBehind: true,
      cleanupStartMonth: "2026-01",
      cleanupEndMonth: "2026-11",
      cleanupDiscountPercent: 50,
      cleanupDiscountLabel: "Catch-up discount",
    } as never;
    const options = buildOptions(assessment, kevinPricing as never, false, true);
    for (const id of ["maintain", "improve", "grow"] as const) {
      const row = options[id].oneTimeRows.find((candidate) => candidate.cleanupPeriodKey === "2026-1-11");
      expect(row).toMatchObject({ price: 6699, originalPrice: 13398, discountTag: "50% off" });
    }
    const plainOptions = buildOptions(
      { historicalCleanupPeriods: kevinPeriods, booksOverTwoMonthsBehind: true, cleanupStartMonth: "2026-01", cleanupEndMonth: "2026-11" } as never,
      kevinPricing as never,
      false,
      true,
    );
    const plainRow = plainOptions.maintain.oneTimeRows.find((candidate) => candidate.cleanupPeriodKey === "2026-1-11");
    expect(plainRow?.price).toBe(13398);
    expect(plainRow).not.toHaveProperty("originalPrice");
    expect(plainRow).not.toHaveProperty("discountTag");
  });
});

describe("builder sidebar with a cleanup discount", () => {
  it("strikes the original one-time total and lists the discount", () => {
    const base = {
      booksOverTwoMonthsBehind: true,
      cleanupStartMonth: "2026-01",
      cleanupEndMonth: "2026-03",
      historicalCleanupPeriods: [],
    };
    const plain = getProposalPricingSnapshotCleanupCard(assessmentWith(base))!;
    const discounted = getProposalPricingSnapshotCleanupCard(assessmentWith({ ...base, cleanupDiscountPercent: 50 }))!;
    expect(plain).not.toHaveProperty("originalAmountLabel");
    expect(discounted.originalAmountLabel).toBe(plain.amountLabel);
    expect(discounted.discountTag).toBe("50% off");
    expect((discounted.detailRows ?? []).some((row) => row.startsWith("Catch-up discount (50% off): -$"))).toBe(true);
    const plainTotal = Number(plain.amountLabel.replace(/[^0-9.]/g, ""));
    const discountedTotal = Number(discounted.amountLabel.replace(/[^0-9.]/g, ""));
    expect(discountedTotal).toBeLessThan(plainTotal);
  });
});
