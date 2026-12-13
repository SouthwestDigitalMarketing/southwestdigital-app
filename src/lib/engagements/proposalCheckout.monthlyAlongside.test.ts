// Owner decision (Tom, 2026-12-05): a bookkeeping proposal can start monthly
// service on a chosen month WHILE the historical cleanup runs. Kevin Moore's
// offer is the worked example: Maintain $1,218 / Improve $1,525 / Grow $1,830,
// 11 cleanup months (onboarding $720, cleanup $13,398), start 2026-12-01.
// Since Tom's 2026-12-07 rule the cleanup is also charged at signing.
import { describe, expect, it } from "vitest";
import { renderAgreementTemplate, DEFAULT_BOOKKEEPING_AGREEMENT_TEMPLATE } from "@/lib/agreements/template";
import { cleanupExtensionClauseText } from "@/lib/quotes/cleanupPlan";
import { proposalPaymentSchedule } from "@/lib/quotes/paymentSchedule";
import {
  monthlyAlongsideStartText,
  readMonthlyAlongsideCleanup,
  resolveServiceStartMonth,
} from "@/lib/quotes/serviceStart";
import { buildAcceptedPayment } from "./acceptedPayment";
import {
  applyOnboardingWaiver,
  buildProposalCheckoutSummary,
  parseStoredProposalCheckout,
  type ProposalCheckoutTier,
} from "./proposalCheckout";

const TODAY = "2026-12-05";

const kevinPlan = {
  caughtUpThrough: "2026-11",
  startDate: "2026-12-19",
  wrapUpDate: "2027-04-19",
  wrapUpSource: "default",
  paymentPlan: "monthly",
} as const;

function kevinSnapshot(extra: Record<string, unknown> = {}) {
  return {
    assessment: {
      annualSavingsPercent: 20,
      waiveOnboardingFee: false,
      onboardingFeeOverride: null,
      historicalCleanupPeriods: [{ year: 2026, startMonth: 1, endMonth: 11 }],
      additionalOptions: [],
      cleanupPlan: kevinPlan,
      ...extra,
    },
    pricing: {
      maintain: { monthly: 1218 },
      improve: { monthly: 1525 },
      grow: { monthly: 1830 },
    },
  };
}

const alongside = { monthlyAlongsideCleanup: true, serviceStartMonth: "2026-12" };

function select(tier: ProposalCheckoutTier, annual = false) {
  return {
    tier,
    hasTwelveMonthAgreement: annual,
    selectedCleanupPeriodKeys: ["2026-1-11"],
    selectedAdditionalOptionIds: [] as string[],
  };
}

describe("monthly alongside cleanup: option reader", () => {
  it("is active only with the flag and a valid month", () => {
    expect(readMonthlyAlongsideCleanup(alongside)).toBe("2026-12");
    expect(readMonthlyAlongsideCleanup({ monthlyAlongsideCleanup: true, serviceStartMonth: "" })).toBeNull();
    expect(readMonthlyAlongsideCleanup({ monthlyAlongsideCleanup: false, serviceStartMonth: "2026-12" })).toBeNull();
    expect(readMonthlyAlongsideCleanup({ serviceStartMonth: "2026-12" })).toBeNull();
    expect(readMonthlyAlongsideCleanup(null)).toBeNull();
  });

  it("the explicit month wins over the wrap-up month only when alongside", () => {
    expect(resolveServiceStartMonth({ hasCleanup: true, plan: kevinPlan, startMonth: "2026-12" })).toBe("2027-04");
    expect(resolveServiceStartMonth({ hasCleanup: true, plan: kevinPlan, startMonth: "2026-12", monthlyAlongsideCleanup: true })).toBe("2026-12");
  });
});

describe("monthly alongside cleanup: due today (shared schedule)", () => {
  const base = { cleanupMonths: 11, cleanupMonthlyRate: 1218, onboardingFee: 720, additionalOneTimeTotal: 0, cleanupPlan: kevinPlan };

  it.each([
    ["maintain", 1218, 15336],
    ["improve", 1525, 15643],
    ["grow", 1830, 15948],
  ])("%s: onboarding + first month + cleanup due today", (_tier, monthly, due) => {
    const result = proposalPaymentSchedule({ ...base, recurringMonthlyTotal: monthly, ...alongside });
    expect(result.recurringDueNow).toBe(monthly);
    expect(result.amountDueNow).toBe(due);
    expect(result.cleanupTotal).toBe(13398);
    expect(result.cleanupDueNow).toBe(13398);
    expect(result.monthlyAlongsideCleanup).toBe(true);
    expect("monthlyStartText" in result && result.monthlyStartText).toBe(
      "Monthly service starts December 1, 2026; your first month is due today. Cleanup runs alongside and is billed as shown.",
    );
  });

  it("default (option off): onboarding + cleanup, no service today", () => {
    const off = proposalPaymentSchedule({ ...base, recurringMonthlyTotal: 1218 });
    expect(off.amountDueNow).toBe(720 + 13398);
    expect(off.recurringDueNow).toBe(0);
    expect(off).not.toHaveProperty("monthlyAlongsideCleanup");
    // A month without the flag, or the flag without a month, changes nothing.
    expect(proposalPaymentSchedule({ ...base, recurringMonthlyTotal: 1218, serviceStartMonth: "2026-12" }).amountDueNow).toBe(14118);
    expect(proposalPaymentSchedule({ ...base, recurringMonthlyTotal: 1218, monthlyAlongsideCleanup: true }).amountDueNow).toBe(14118);
  });

  it("is ignored without cleanup (no-cleanup already charges the first month)", () => {
    const noCleanup = proposalPaymentSchedule({ ...base, cleanupMonths: 0, recurringMonthlyTotal: 1218 });
    const flagged = proposalPaymentSchedule({ ...base, cleanupMonths: 0, recurringMonthlyTotal: 1218, monthlyAlongsideCleanup: true });
    expect(flagged.amountDueNow).toBe(noCleanup.amountDueNow);
    expect(flagged).not.toHaveProperty("monthlyAlongsideCleanup");
  });

  it("annual term prepays the year alongside cleanup", () => {
    const annual = proposalPaymentSchedule({ ...base, recurringMonthlyTotal: 974.4, annualPrepay: true, ...alongside });
    expect(annual.recurringDueNow).toBe(11692.8);
    // 720 onboarding + 11,692.80 prepaid year + 13,398 cleanup.
    expect(annual.amountDueNow).toBe(25810.8);
  });
});

describe("monthly alongside cleanup: checkout (what Stripe charges)", () => {
  it("Kevin Maintain: $15,336 due today (cleanup included), start frozen at 2026-12", () => {
    const on = buildProposalCheckoutSummary(kevinSnapshot(alongside), select("maintain"), { todayISO: TODAY });
    const off = buildProposalCheckoutSummary(kevinSnapshot(), select("maintain"), { todayISO: TODAY });
    expect(on.onboardingFee).toBe(720);
    expect(on.cleanupTotal).toBe(13398);
    expect(on.amountDueNow).toBe(15336);
    expect(on.serviceStartMonth).toBe("2026-12");
    expect(on.monthlyAlongsideCleanup).toBe(true);
    // The plan is identical with and without the option; no installments.
    expect(on.cleanupPlan).toEqual(off.cleanupPlan);
    expect(on).not.toHaveProperty("cleanupInstallments");
    expect(off).not.toHaveProperty("cleanupInstallments");
    // Option off: onboarding + cleanup, no service today.
    expect(off.amountDueNow).toBe(14118);
    expect(off.serviceStartMonth).toBe("2027-04");
    expect(off).not.toHaveProperty("monthlyAlongsideCleanup");
  });

  it.each([
    ["improve", 15643],
    ["grow", 15948],
  ] as const)("Kevin %s: due today includes that package's first month", (tier, due) => {
    expect(buildProposalCheckoutSummary(kevinSnapshot(alongside), select(tier), { todayISO: TODAY }).amountDueNow).toBe(due);
  });

  it("a past start month is allowed; only the first month is due today", () => {
    const past = buildProposalCheckoutSummary(
      kevinSnapshot({ ...alongside, serviceStartMonth: "2026-10" }),
      select("maintain"),
      { todayISO: TODAY },
    );
    expect(past.serviceStartMonth).toBe("2026-10");
    expect(past.amountDueNow).toBe(15336);
  });

  it("no cleanup selected: the option is inert and nothing is stored", () => {
    const result = buildProposalCheckoutSummary(
      kevinSnapshot(alongside),
      { ...select("maintain"), selectedCleanupPeriodKeys: [] },
      { todayISO: TODAY },
    );
    expect(result).not.toHaveProperty("monthlyAlongsideCleanup");
    expect(result.amountDueNow).toBe(1718); // $500 onboarding without cleanup months + first month
  });

  it("payment-intent amount equals the displayed due-today", () => {
    const checkout = buildProposalCheckoutSummary(kevinSnapshot(alongside), select("maintain"), { todayISO: TODAY });
    // What the client page shows (ProposalPaymentPlan reads the same schedule).
    const displayed = proposalPaymentSchedule({
      cleanupMonths: 11, cleanupMonthlyRate: 1218, onboardingFee: 720, recurringMonthlyTotal: 1218,
      additionalOneTimeTotal: 0, cleanupPlan: kevinPlan, ...alongside,
    }).amountDueNow;
    const stored = parseStoredProposalCheckout(JSON.parse(JSON.stringify(checkout)));
    expect(stored?.monthlyAlongsideCleanup).toBe(true);
    expect(stored?.amountDueNow).toBe(displayed);
    // Stripe amount is frozen from the stored checkout at signing.
    expect(buildAcceptedPayment(checkout, false)?.amountInCents).toBe(Math.round(displayed * 100));
    expect(buildAcceptedPayment(checkout, false)?.amountInCents).toBe(1533600);
  });

  it("an onboarding waiver leaves the first month and the cleanup due", () => {
    const checkout = buildProposalCheckoutSummary(kevinSnapshot(alongside), select("maintain"), { todayISO: TODAY });
    const waived = applyOnboardingWaiver(checkout);
    expect(waived.amountDueNow).toBe(1218 + 13398);
    expect(waived.chargeKind).toBe("onboarding_and_cleanup");
    expect(waived.monthlyAlongsideCleanup).toBe(true);
  });

  it("legacy stored checkouts parse without the flag", () => {
    const off = buildProposalCheckoutSummary(kevinSnapshot(), select("maintain"), { todayISO: TODAY });
    const parsed = parseStoredProposalCheckout(JSON.parse(JSON.stringify(off)));
    expect(parsed).not.toHaveProperty("monthlyAlongsideCleanup");
  });
});

describe("monthly alongside cleanup: agreement text", () => {
  function agreement(extra: Record<string, unknown>) {
    const checkout = buildProposalCheckoutSummary(
      kevinSnapshot(extra.monthlyAlongsideCleanup ? alongside : {}),
      select("maintain", extra.annual === true),
      { todayISO: TODAY },
    );
    return renderAgreementTemplate(DEFAULT_BOOKKEEPING_AGREEMENT_TEMPLATE, {
      brandName: "Bookkeeping Conroe",
      clientName: "Kevin Moore",
      selectedTierLabel: "Maintain",
      onboardingFee: checkout.onboardingFee,
      hasCleanup: true,
      recurringMonthlyTotal: checkout.recurringMonthlyTotal,
      cleanupTotal: checkout.cleanupTotal,
      amountDueNow: checkout.amountDueNow,
      agreementTerm: extra.annual === true ? "12-month" : "month-to-month",
      paymentScheduleVersion: 2,
      cleanupMonths: checkout.cleanupMonths,
      cleanupMonthlyRate: checkout.cleanupMonthlyRate,
      cleanupPlan: checkout.cleanupPlan,
      cleanupInstallments: checkout.cleanupInstallments,
      monthlyRate: checkout.recurringMonthlyTotal,
      serviceStartMonth: checkout.serviceStartMonth,
      monthlyAlongsideCleanup: checkout.monthlyAlongsideCleanup === true,
      cleanupPaidAtSigning: checkout.cleanupPaidAtSigning === true,
      date: new Date("2026-12-05T18:00:00Z"),
    });
  }

  it("names the start month, lists the first month due today, and never double-bills past wrap-up", () => {
    const text = agreement({ monthlyAlongsideCleanup: true });
    expect(text).toContain(monthlyAlongsideStartText("2026-12"));
    expect(text).toContain("First Month (due today): $1,218.00");
    expect(text).toContain("Total Due Upon Signing: $15,336.00");
    expect(text).toContain("Cleanup (paid at signing): 11 months × $1,218.00 = $13,398.00");
    expect(text).not.toContain("not due today): 11 months");
    expect(text).not.toContain("Cleanup is paid in");
    expect(text).toContain("your first month of monthly service");
    expect(text).toContain(cleanupExtensionClauseText({ monthlyRate: 1218, brandName: "Bookkeeping Conroe", monthlyAlongside: true }));
    expect(text).toContain("nothing extra is billed beyond your running monthly service");
    expect(text).not.toContain("each month past the wrap-up date is billed at the monthly service rate");
    expect(text).not.toContain("whichever comes first");
    expect(text).toContain("While monthly service is running, this fee is not charged");
  });

  it("annual: the 12-month total is paid today and runs alongside cleanup", () => {
    const text = agreement({ monthlyAlongsideCleanup: true, annual: true });
    expect(text).toContain("Your 12 months of service start December 1, 2026 and are paid in full today.");
    expect(text).toContain("12 Months of Service (due today)");
    expect(text).toContain("runs alongside cleanup");
    expect(text).not.toContain("begins after cleanup is complete");
  });

  it("default (option off) keeps the wrap-up wording", () => {
    const text = agreement({});
    expect(text).toContain("Total Due Upon Signing: $14,118.00");
    expect(text).toContain("whichever comes first");
    expect(text).toContain("each month past the wrap-up date is billed at the monthly service rate");
    expect(text).not.toContain("First Month (due today)");
    expect(text).not.toContain("Cleanup runs alongside");
  });
});
