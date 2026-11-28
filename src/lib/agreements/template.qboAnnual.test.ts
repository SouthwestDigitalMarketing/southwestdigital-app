import { describe, expect, it } from "vitest";
import { DEFAULT_BOOKKEEPING_AGREEMENT_TEMPLATE, renderAgreementTemplate } from "./template";

const base = {
  brandName: "Southwest",
  clientName: "Example LLC",
  paymentScheduleVersion: 2 as const,
  agreementTerm: "12-month" as const,
  recurringMonthlyTotal: 300,
  amountDueNow: 3600,
};

describe("12-month total wording with a QuickBooks line", () => {
  it("says the billed QuickBooks line is not discounted", () => {
    const text = renderAgreementTemplate(DEFAULT_BOOKKEEPING_AGREEMENT_TEMPLATE, {
      ...base,
      qboLines: [{ companyName: "Example LLC", planLabel: "Plus", billing: "billed_by_us", amountMonthly: 98, discountPct: 30 }],
    } as Parameters<typeof renderAgreementTemplate>[1]);
    expect(text).toContain("discounted annual rate");
    expect(text).toContain("The QuickBooks subscription inside this total is billed at its own rate and is not discounted.");
  });
  it("is unchanged without a billed QuickBooks line", () => {
    const text = renderAgreementTemplate(DEFAULT_BOOKKEEPING_AGREEMENT_TEMPLATE, base);
    expect(text).not.toContain("QuickBooks subscription inside this total");
  });
});
