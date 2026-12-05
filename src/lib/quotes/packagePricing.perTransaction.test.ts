import { describe, expect, it } from "vitest";
import type { AccountEntry } from "./accountInventory";
import {
  applyGrowPriceOverride,
  buildPackagePricing,
  DEFAULT_PRICE_PER_TRANSACTION,
  emptyPackagePricingInputs,
  getMonthlyRateBreakdown,
  IMPROVE_PRICE_MULTIPLIER_FROM_MAINTAIN,
  PACKAGE_PRICING,
  perTransactionBasis,
  perTransactionWhyText,
  resolvePricePerTransaction,
  toPublicPerTransactionWhy,
  type PackageId,
  type PackagePricingInputs,
  type PackagePricingSummary,
} from "./packagePricing";

/**
 * Per-transaction rule (Tom, 2026-12-05): Maintain = round(rate x average
 * monthly transactions), floored at the $250 base package, multiplier
 * after; Improve = ceil5(Maintain x 1.25) (the engine's existing tier
 * anchor); Grow = ceil5(Maintain x 1.5). Literals are hand-computed.
 */
function account(id: string, monthlyTransactions: number, status: AccountEntry["status"] = "open"): AccountEntry {
  return { id, kind: "checking", label: id, monthlyTransactions, status, basis: "measured" };
}

function inputs(overrides: Partial<PackagePricingInputs> = {}): PackagePricingInputs {
  return { ...emptyPackagePricingInputs(), pricePerTransaction: 3, ...overrides };
}

function priceAll(assessment: PackagePricingInputs, cleanupMonths = 0): Record<PackageId, PackagePricingSummary> {
  return applyGrowPriceOverride({
    grow: buildPackagePricing(PACKAGE_PRICING.grow, assessment, cleanupMonths, 0),
    improve: buildPackagePricing(PACKAGE_PRICING.improve, assessment, cleanupMonths, 0),
    maintain: buildPackagePricing(PACKAGE_PRICING.maintain, assessment, cleanupMonths, 0),
  });
}

// Kevin Moore's offer: 406 average transactions per month across the inventory.
const KEVIN_ACCOUNTS = [account("operating", 300), account("card", 106)];

describe("per-transaction pricing rule", () => {
  it("uses the engine's existing tier ratios: Improve x1.25, Grow x1.5", () => {
    expect(DEFAULT_PRICE_PER_TRANSACTION).toBe(3);
    expect(IMPROVE_PRICE_MULTIPLIER_FROM_MAINTAIN).toBe(1.25);
  });

  it("prices 406 transactions x $3.00 = $1,218 Maintain, $1,525 Improve, $1,830 Grow", () => {
    const priced = priceAll(inputs({ accounts: KEVIN_ACCOUNTS }));
    expect(priced.maintain.monthly).toBe(1218);
    expect(priced.improve.monthly).toBe(1525); // ceil5(1218 x 1.25 = 1522.5)
    expect(priced.grow.monthly).toBe(1830); // ceil5(1218 x 1.5 = 1827)
    expect(priced.maintain.perTransaction).toEqual({
      rate: 3,
      monthlyTransactions: 406,
      amount: 1218,
      minimum: 250,
      base: 1218,
      monthly: 1218,
    });
    expect(priced.grow.perTransaction?.monthly).toBe(1830);
    expect(priced.improve.perTransaction?.monthly).toBe(1525);
  });

  it("derives the 11-month cleanup estimate from the new monthly", () => {
    const priced = priceAll(inputs({ accounts: KEVIN_ACCOUNTS }), 11);
    expect(priced.maintain.catchUpBase).toBe(13398); // 1218 x 11
    expect(priced.maintain.assessmentOneTimeAdjustments).toBe(0);
    expect(priced.maintain.totalOneTimeBeforeManual).toBe(13400); // ceil5, as before
    expect(priced.improve.catchUpBase).toBe(16775); // 1525 x 11
    expect(priced.grow.catchUpBase).toBe(20100); // ceil5(13398 x 1.5)
  });

  it("floors the Maintain monthly at the $250 base package", () => {
    const priced = priceAll(inputs({ accounts: [account("tiny", 40)] }));
    expect(priced.maintain.perTransaction).toMatchObject({ amount: 120, minimum: 250, base: 250 });
    expect(priced.maintain.monthly).toBe(250);
    expect(priced.improve.monthly).toBe(315); // ceil5(250 x 1.25 = 312.5)
    expect(priced.grow.monthly).toBe(375);
    expect(getMonthlyRateBreakdown(PACKAGE_PRICING.maintain, inputs({ accounts: [account("tiny", 40)] }), "standard")).toEqual({
      baseItems: [
        { label: "Average transactions per month 40 × $3.00 =", amount: 120 },
        { label: "Minimum monthly (base package $250)", amount: 130 },
      ],
      adjustmentItems: [],
    });
  });

  it("falls back to the old band logic when there is no open account inventory", () => {
    const legacyBand = { ...emptyPackagePricingInputs(), transactionBand: "500-999", bankAccountsCount: 3 };
    const withRate = { ...legacyBand, pricePerTransaction: 3, accounts: [account("closed", 900, "closed")] };
    expect(perTransactionBasis(withRate)).toBeNull();
    expect(priceAll(withRate)).toEqual(priceAll(legacyBand));
    expect(priceAll(withRate).maintain.monthly).toBe(400);
    expect(priceAll(withRate).maintain.perTransaction).toBeUndefined();
  });

  it("keeps a pre-rule snapshot (no rate key) on band pricing even with an inventory", () => {
    const preRule: PackagePricingInputs = { ...emptyPackagePricingInputs(), accounts: KEVIN_ACCOUNTS, transactionBand: "100-499" };
    expect(perTransactionBasis(preRule)).toBeNull();
    expect(priceAll(preRule).maintain.monthly).toBe(320);
  });

  it("applies the discretionary multiplier after the per-transaction amount", () => {
    const assessment = inputs({ accounts: KEVIN_ACCOUNTS, discretionaryMultiplier: 1.1 });
    const priced = priceAll(assessment);
    expect(priced.maintain.monthly).toBe(1340); // round(1218 x 1.1 = 1339.8)
    expect(priced.improve.monthly).toBe(1675); // ceil5(1340 x 1.25)
    expect(priced.grow.monthly).toBe(2010); // ceil5(1340 x 1.5)
    expect(getMonthlyRateBreakdown(PACKAGE_PRICING.maintain, assessment, "standard")).toEqual({
      baseItems: [{ label: "Average transactions per month 406 × $3.00 =", amount: 1218 }],
      adjustmentItems: [{ label: "Discretionary multiplier (1.10x)", amount: 122 }],
    });
  });

  it("replaces the add-on breakdown lines and ignores complexity-driver monthlies", () => {
    const assessment = inputs({
      accounts: KEVIN_ACCOUNTS,
      numberOfProperties: 12,
      employeesCount: 4,
      bookSetType: "mixed-books",
      complexity: { drivers: { inventory_cogs: { checked: true } } },
    });
    // The same selection does price a driver under band pricing...
    expect(
      buildPackagePricing(PACKAGE_PRICING.maintain, { ...assessment, pricePerTransaction: undefined }, 0, 0)
        .complexity?.monthlyTotal,
    ).toBe(95);
    // ...but the per-transaction monthly is the whole Maintain price.
    const priced = priceAll(assessment);
    expect(priced.maintain.monthly).toBe(1218);
    expect(priced.maintain.complexity).toBeUndefined();
    expect(getMonthlyRateBreakdown(PACKAGE_PRICING.maintain, assessment, "complex").baseItems).toEqual([
      { label: "Average transactions per month 406 × $3.00 =", amount: 1218 },
    ]);
  });

  it("resolves the per-offer rate, with $3.00 as the fallback", () => {
    expect(resolvePricePerTransaction(undefined)).toBe(3);
    expect(resolvePricePerTransaction(0)).toBe(3);
    expect(resolvePricePerTransaction(-2)).toBe(3);
    expect(resolvePricePerTransaction("abc")).toBe(3);
    expect(resolvePricePerTransaction("2.5")).toBe(2.5);
    expect(resolvePricePerTransaction(2.499)).toBe(2.5);
    expect(priceAll(inputs({ accounts: KEVIN_ACCOUNTS, pricePerTransaction: 2.5 })).maintain.monthly).toBe(1015);
  });
});

describe("per-transaction Why this price", () => {
  const names = { maintainName: "Maintain" };

  it("states the Maintain math in one line", () => {
    const why = toPublicPerTransactionWhy(priceAll(inputs({ accounts: KEVIN_ACCOUNTS })))!;
    expect(why).toEqual({
      monthlyTransactions: 406,
      rate: 3,
      amount: 1218,
      minimum: 250,
      monthlyByTier: { maintain: 1218, improve: 1525, grow: 1830 },
    });
    expect(perTransactionWhyText({ why, tier: "maintain", tierName: "Maintain", ...names })).toBe(
      "406 transactions a month × $3.00 = $1,218/mo for Maintain.",
    );
    expect(perTransactionWhyText({ why, tier: "improve", tierName: "Improve", ...names })).toBe(
      "406 transactions a month × $3.00 = $1,218/mo for Maintain. Improve builds on Maintain with more service: $1,525/mo.",
    );
  });

  it("names the minimum and the adjusted price so the line matches the charge", () => {
    const floor = toPublicPerTransactionWhy(priceAll(inputs({ accounts: [account("tiny", 40)] })))!;
    expect(perTransactionWhyText({ why: floor, tier: "maintain", tierName: "Maintain", ...names })).toBe(
      "40 transactions a month × $3.00 = $120, so Maintain uses our $250/mo minimum.",
    );
    const adjusted = toPublicPerTransactionWhy(
      priceAll(inputs({ accounts: KEVIN_ACCOUNTS, discretionaryMultiplier: 1.1 })),
    )!;
    expect(perTransactionWhyText({ why: adjusted, tier: "maintain", tierName: "Maintain", ...names })).toBe(
      "406 transactions a month × $3.00 = $1,218. Maintain is $1,340/mo for your setup.",
    );
  });

  it("publishes nothing for band-priced or malformed pricing", () => {
    expect(toPublicPerTransactionWhy(priceAll(emptyPackagePricingInputs()))).toBeNull();
    expect(toPublicPerTransactionWhy({ maintain: { monthly: 1, perTransaction: { rate: "x" } } })).toBeNull();
    expect(toPublicPerTransactionWhy(null)).toBeNull();
  });
});
