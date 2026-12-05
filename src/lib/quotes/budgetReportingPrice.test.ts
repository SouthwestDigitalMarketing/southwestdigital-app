import { describe, expect, it } from "vitest";
import {
  budgetReportingMonthlyPrice,
  normalizeBudgetLineCount,
  resolveBudgetReportingPrice,
} from "./budgetReportingPrice";

describe("budget reporting price", () => {
  it("prices unset lines at the $500 minimum", () => {
    expect(budgetReportingMonthlyPrice(null)).toBe(500);
    expect(budgetReportingMonthlyPrice(undefined)).toBe(500);
    expect(resolveBudgetReportingPrice({})).toBe(500);
  });
  it("0 lines -> $500", () => {
    expect(budgetReportingMonthlyPrice(0)).toBe(500);
  });
  it("28 lines -> $670", () => {
    expect(budgetReportingMonthlyPrice(28)).toBe(670);
    expect(resolveBudgetReportingPrice({ budgetLineCount: 28 })).toBe(670);
  });
  it("10 lines -> $500 floor", () => {
    expect(budgetReportingMonthlyPrice(10)).toBe(500);
  });
  it("an explicit override wins", () => {
    expect(
      resolveBudgetReportingPrice({
        budgetLineCount: 28,
        budgetReportingPriceOverride: 150,
      }),
    ).toBe(150);
  });
  it("normalizes line counts", () => {
    expect(normalizeBudgetLineCount("28")).toBe(28);
    expect(normalizeBudgetLineCount(28.7)).toBe(28);
    expect(normalizeBudgetLineCount(-1)).toBeNull();
    expect(normalizeBudgetLineCount("")).toBeNull();
    expect(normalizeBudgetLineCount("abc")).toBeNull();
  });
});
