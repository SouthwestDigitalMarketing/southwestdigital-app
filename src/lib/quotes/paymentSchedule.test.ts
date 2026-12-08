import { describe, expect, it } from "vitest";
import { proposalPaymentSchedule } from "./paymentSchedule";

describe("proposal payment schedule", () => {
  const input = { cleanupMonths: 3, cleanupMonthlyRate: 300, onboardingFee: 560, recurringMonthlyTotal: 360, additionalOneTimeTotal: 65 };
  it("charges the cleanup at signing with onboarding and one-time items (Tom, 2026-12-07)", () => {
    expect(proposalPaymentSchedule(input)).toEqual({
      hasCleanup: true, prepaidMonths: 1, cleanupTotal: 900, oneTimeTotal: 625,
      recurringDueNow: 0, firstMonthDueNow: 0, amountDueBeforeCredit: 1525, creditApplied: 0, amountDueNow: 1525, annualTotal: 4320,
      cleanupDueNow: 900,
    });
  });
  it("keeps frozen pre-2026-12-07 terms out of today's payment on request", () => {
    expect(proposalPaymentSchedule({ ...input, legacyCleanupNotDueToday: true })).toEqual({
      hasCleanup: true, prepaidMonths: 1, cleanupTotal: 900, oneTimeTotal: 625,
      recurringDueNow: 0, firstMonthDueNow: 0, amountDueBeforeCredit: 625, creditApplied: 0, amountDueNow: 625, annualTotal: 4320,
    });
  });
  it("deducts a credit from today's payment (cleanup included) and floors it at zero", () => {
    expect(proposalPaymentSchedule({ ...input, creditApplied: 100 })).toMatchObject({ creditApplied: 100, amountDueNow: 1425 });
    expect(proposalPaymentSchedule({ ...input, creditApplied: 9999 })).toMatchObject({ creditApplied: 1525, amountDueNow: 0 });
  });
  it("charges a single month on a month-to-month term", () => {
    expect(proposalPaymentSchedule({ ...input, cleanupMonths: 0, onboardingFee: 500 })).toMatchObject({
      prepaidMonths: 1, recurringDueNow: 360, amountDueNow: 925, cleanupTotal: 0, annualTotal: 4320,
    });
  });
  it("adds no cleanupDueNow key without cleanup months (legacy shape)", () => {
    const result = proposalPaymentSchedule({ ...input, cleanupMonths: 0, cleanupComplexityAdd: 500, cleanupDiscount: 50 });
    expect("cleanupDueNow" in result).toBe(false);
    expect(result).toEqual(proposalPaymentSchedule({ ...input, cleanupMonths: 0 }));
  });
  it("prepays the full year on a 12-month term", () => {
    expect(proposalPaymentSchedule({ ...input, cleanupMonths: 0, onboardingFee: 500, annualPrepay: true })).toMatchObject({
      prepaidMonths: 12,
      recurringDueNow: 4320,
      // onboarding 500 + one-time 65 + twelve months 4320
      amountDueNow: 4885,
    });
  });
  it("charges no service up front on an annual term when cleanup comes first, but charges the cleanup", () => {
    expect(proposalPaymentSchedule({ ...input, annualPrepay: true })).toMatchObject({
      hasCleanup: true, prepaidMonths: 12, recurringDueNow: 0, cleanupDueNow: 900, amountDueNow: 1525,
    });
  });
  it("uses the rounded monthly bill for all twelve months", () => {
    expect(proposalPaymentSchedule({ ...input, recurringMonthlyTotal: 333.333 })).toMatchObject({ annualTotal: 3999.96 });
  });
});

describe("cleanup charged at signing (Tom, 2026-12-07)", () => {
  const input = { cleanupMonths: 3, cleanupMonthlyRate: 300, onboardingFee: 560, recurringMonthlyTotal: 360, additionalOneTimeTotal: 65 };
  it("adds the complexity add before the discount, exactly like applyCleanupDiscount", () => {
    // (900 + 150) x 50% = 525
    expect(proposalPaymentSchedule({ ...input, cleanupComplexityAdd: 150, cleanupDiscount: { percent: 50, label: "Catch-up discount" } })).toMatchObject({
      cleanupTotal: 900, cleanupDueNow: 525, amountDueBeforeCredit: 1150, amountDueNow: 1150,
    });
  });
  it("rounds the discount in whole cents", () => {
    // 1000 x 33.33% = 333.30 off -> 666.70
    expect(proposalPaymentSchedule({ ...input, cleanupMonths: 1, cleanupMonthlyRate: 1000, cleanupDiscount: 33.33 })).toMatchObject({
      cleanupDueNow: 666.7, amountDueNow: 1291.7,
    });
  });
  it("a 100% discount charges nothing for the cleanup", () => {
    expect(proposalPaymentSchedule({ ...input, cleanupDiscount: 100 })).toMatchObject({ cleanupDueNow: 0, amountDueNow: 625 });
  });
  it("caps the first-payment credit at onboarding + one-time + cleanup", () => {
    expect(proposalPaymentSchedule({ ...input, cleanupComplexityAdd: 150, creditApplied: 5000 })).toMatchObject({
      amountDueBeforeCredit: 1675, creditApplied: 1675, amountDueNow: 0,
    });
  });
  it("adds the first month alongside the cleanup", () => {
    expect(proposalPaymentSchedule({
      ...input, monthlyAlongsideCleanup: true, serviceStartMonth: "2026-12",
    })).toMatchObject({ recurringDueNow: 360, cleanupDueNow: 900, amountDueNow: 1885, monthlyAlongsideCleanup: true });
  });
  it("adds the prepaid year alongside the cleanup on an annual term", () => {
    expect(proposalPaymentSchedule({
      ...input, annualPrepay: true, monthlyAlongsideCleanup: true, serviceStartMonth: "2026-12",
    })).toMatchObject({ prepaidMonths: 12, recurringDueNow: 4320, cleanupDueNow: 900, amountDueNow: 5845 });
  });
  it("real numbers: $898 maintain, 11 months, 50% off, onboarding waived, monthly alongside from 2026-12", () => {
    expect(proposalPaymentSchedule({
      cleanupMonths: 11, cleanupMonthlyRate: 898, onboardingFee: 0, recurringMonthlyTotal: 898, additionalOneTimeTotal: 0,
      cleanupDiscount: 50, monthlyAlongsideCleanup: true, serviceStartMonth: "2026-12",
    })).toMatchObject({ cleanupTotal: 9878, cleanupDueNow: 4939, recurringDueNow: 898, amountDueNow: 5837 });
  });
});
