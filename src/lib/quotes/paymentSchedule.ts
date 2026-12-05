// Shared by card previews and server checkout. Estimates are never added to
// today's payment.
//
// A 12-month agreement is prepaid: today's payment covers the whole year of
// recurring service at the discounted rate, not one month of it. The caller
// passes the already-discounted effective monthly rate (base plus recurring
// add-ons), and this decides whether today buys 1 month or 12.
//
// Cleanup is the exception: when there is cleanup, recurring service has not
// started yet, so no service is charged today on either term — unless the
// offer starts monthly service alongside the cleanup (`monthlyAlongsideCleanup`
// with a start month), in which case today charges it exactly as without
// cleanup.
//
// Spec 04: passing a cleanupPlan switches the monthly-start text to the fixed
// wrap-up-date rule and exposes the cleanup installment schedule. Without a
// plan the result is byte-identical to the legacy shape above.
import { buildCleanupInstallments, monthlyStartText } from "./cleanupPlan";
import type { CleanupInstallment, CleanupPlan } from "./cleanupPlan";
import { isServiceStartMonth, monthlyAlongsideStartText } from "./serviceStart";

export const ANNUAL_PREPAID_MONTHS = 12;

export type ProposalPaymentScheduleResult = {
  hasCleanup: boolean;
  prepaidMonths: number;
  cleanupTotal: number;
  oneTimeTotal: number;
  /** Recurring service charged today: one month, or the prepaid year. */
  recurringDueNow: number;
  /** Kept for callers that label a single month; equals recurringDueNow on monthly terms. */
  firstMonthDueNow: number;
  amountDueBeforeCredit: number;
  creditApplied: number;
  amountDueNow: number;
  annualTotal: number;
  /**
   * Spec 06 service start month passthrough. Present only when the caller
   * passed a valid "YYYY-MM" — math is untouched, and without one the
   * result stays byte-identical to the legacy shape above.
   */
  serviceStartMonth?: string;
  /**
   * Monthly service runs alongside the cleanup from `serviceStartMonth`, so
   * the first month (or prepaid year) is due today with onboarding. Present
   * only when active; absent keeps the legacy shape byte-identical.
   */
  monthlyAlongsideCleanup?: true;
};

export type ProposalPaymentScheduleWithCleanupPlan = ProposalPaymentScheduleResult & {
  monthlyStartText: string;
  cleanupInstallments: CleanupInstallment[];
};

export function proposalPaymentSchedule(input: {
  cleanupMonths: number;
  cleanupMonthlyRate: number;
  onboardingFee: number;
  recurringMonthlyTotal: number;
  additionalOneTimeTotal: number;
  /** A 12-month agreement; today's payment prepays the year of recurring service. */
  annualPrepay?: boolean;
  /** Dollars already paid (work already paid for) credited against today's payment; never takes it below 0. */
  creditApplied?: number;
  /** Spec 04 cleanup plan snapshot; absent on legacy quotes (legacy output unchanged). */
  cleanupPlan?: CleanupPlan | null;
  /** Spec 06 service start month passthrough; math is untouched. */
  serviceStartMonth?: string | null;
  /**
   * Owner decision (Tom, 2026-12-05): start monthly service on
   * `serviceStartMonth` while the cleanup runs. With cleanup and a valid
   * month, today's payment adds the first month (or the prepaid year) on top
   * of onboarding, exactly as without cleanup. Cleanup pricing and
   * installments are unchanged. Ignored without cleanup or a valid month.
   */
  monthlyAlongsideCleanup?: boolean;
}): ProposalPaymentScheduleResult | ProposalPaymentScheduleWithCleanupPlan {
  const money = (value: number) => Math.round(Math.max(0, value) * 100) / 100;
  const hasCleanup = input.cleanupMonths > 0;
  const prepaidMonths = input.annualPrepay ? ANNUAL_PREPAID_MONTHS : 1;
  const startMonth = isServiceStartMonth(input.serviceStartMonth) ? input.serviceStartMonth : null;
  const alongside = hasCleanup && input.monthlyAlongsideCleanup === true && startMonth !== null;
  const recurringDueNow = hasCleanup && !alongside ? 0 : money(input.recurringMonthlyTotal * prepaidMonths);
  const oneTimeTotal = money(input.onboardingFee + input.additionalOneTimeTotal);
  const amountDueBeforeCredit = money(oneTimeTotal + recurringDueNow);
  const creditApplied = Math.min(money(input.creditApplied ?? 0), amountDueBeforeCredit);
  const cleanupTotal = money(input.cleanupMonthlyRate * input.cleanupMonths);
  const base = {
    hasCleanup,
    prepaidMonths,
    cleanupTotal,
    oneTimeTotal,
    /** Recurring service charged today: one month, or the prepaid year. */
    recurringDueNow,
    /** Kept for callers that label a single month; equals recurringDueNow on monthly terms. */
    firstMonthDueNow: recurringDueNow,
    amountDueBeforeCredit,
    creditApplied,
    amountDueNow: money(amountDueBeforeCredit - creditApplied),
    annualTotal: money(money(input.recurringMonthlyTotal) * ANNUAL_PREPAID_MONTHS),
  };
  // Spec 06 passthrough only: spread when a valid month was passed, so
  // legacy calls (absent or junk) return byte-identical results.
  const withStart = {
    ...base,
    ...(startMonth ? { serviceStartMonth: startMonth } : {}),
    ...(alongside ? { monthlyAlongsideCleanup: true as const } : {}),
  };
  if (!input.cleanupPlan) return startMonth ? withStart : base;
  const cleanupInstallments: CleanupInstallment[] = buildCleanupInstallments(
    Math.round(cleanupTotal * 100),
    input.cleanupPlan,
  );
  return {
    ...withStart,
    monthlyStartText: alongside && startMonth
      ? monthlyAlongsideStartText(startMonth, { prepaidAnnual: input.annualPrepay === true })
      : monthlyStartText({
          hasCleanup,
          plan: input.cleanupPlan,
          prepaidAnnual: input.annualPrepay === true,
        }),
    cleanupInstallments,
  };
}

export const CLEANUP_APPROVAL_TEXT = "After discovery, we confirm the cleanup scope, price, and payment milestones for your written approval before cleanup begins. The cleanup estimate is not charged today.";
export const CLEANUP_MONTHLY_START_TEXT = "Monthly service and billing begin on the start date confirmed with you after approved cleanup is complete. Your first monthly payment is not due today.";
export const NO_CLEANUP_MONTHLY_START_TEXT = "Today's payment includes your first month. We confirm your service start date during onboarding; the next monthly payment is due one month after that date.";
export const ANNUAL_PREPAID_START_TEXT = "Today's payment covers your first 12 months of service in full. We confirm your service start date during onboarding; your next payment is due 12 months after that date.";
export const ANNUAL_PREPAID_CLEANUP_START_TEXT = "Your 12 months of service are billed on the start date confirmed with you after approved cleanup is complete. The annual service payment is not due today.";
