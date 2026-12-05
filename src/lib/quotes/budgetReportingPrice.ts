/**
 * Budget Setup & Tracking add-on (catalogue offerKey "budget-reporting").
 *
 * Owner decision (Tom, 2026-12-05): monthly price = $250 + $15 per budget
 * line, never less than $500/mo. A "budget line" is one of the client's
 * income or expense (P&L) accounts with activity in the last 12 months.
 * The builder has no QuickBooks connection, so the count is typed in per
 * offer (`assessment.budgetLineCount`). No count yet = the $500 minimum.
 * An explicit `budgetReportingPriceOverride` still wins over the formula.
 *
 * Example: 28 lines -> 250 + 15 x 28 = $670/mo; 10 lines -> $400 -> $500 floor.
 */
export const BUDGET_REPORTING_BASE_MONTHLY = 250;
export const BUDGET_REPORTING_PER_LINE_MONTHLY = 15;
export const BUDGET_REPORTING_MINIMUM_MONTHLY = 500;

export const BUDGET_REPORTING_OFFER_KEY = "budget-reporting";

export const BUDGET_LINE_COUNT_HELP =
  `Count the client's income and expense (P&L) accounts with activity in the last 12 months. ` +
  `Price = $${BUDGET_REPORTING_BASE_MONTHLY} + $${BUDGET_REPORTING_PER_LINE_MONTHLY} per line, ` +
  `minimum $${BUDGET_REPORTING_MINIMUM_MONTHLY}/mo.`;

/** A usable budget line count, or null when unset/invalid. */
export function normalizeBudgetLineCount(value: unknown): number | null {
  if (typeof value === "string" && value.trim() !== "") value = Number(value);
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0)
    return null;
  return Math.floor(value);
}

/** Formula price for a line count; unset lines price at the minimum. */
export function budgetReportingMonthlyPrice(
  budgetLineCount: number | null | undefined,
): number {
  const lines = normalizeBudgetLineCount(budgetLineCount);
  if (lines == null) return BUDGET_REPORTING_MINIMUM_MONTHLY;
  return Math.max(
    BUDGET_REPORTING_MINIMUM_MONTHLY,
    BUDGET_REPORTING_BASE_MONTHLY + BUDGET_REPORTING_PER_LINE_MONTHLY * lines,
  );
}

/** Override wins; otherwise the line-count formula. */
export function resolveBudgetReportingPrice(assessment: {
  budgetLineCount?: number | null;
  budgetReportingPriceOverride?: number | null;
}): number {
  return (
    assessment.budgetReportingPriceOverride ??
    budgetReportingMonthlyPrice(assessment.budgetLineCount)
  );
}
