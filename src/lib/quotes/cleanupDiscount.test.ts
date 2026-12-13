import { describe, expect, it } from "vitest";
import {
  DEFAULT_BOOKKEEPING_AGREEMENT_TEMPLATE,
  renderAgreementTemplate,
} from "@/lib/agreements/template";
import {
  buildProposalCheckoutSummary,
  parseStoredProposalCheckout,
} from "@/lib/engagements/proposalCheckout";
import {
  applyCleanupDiscount,
  cleanupDiscountedTotalText,
  normalizeCleanupDiscountPercent,
  readCleanupDiscount,
} from "./cleanupDiscount";
import { publicCleanupPlanForSnapshot, toPublicBookkeepingProposal } from "./publicProposal";

// Kevin Moore (Tom, 2026-12-05): Maintain $1,218/mo, 2026 Jan–Nov catch-up
// (11 months) = $13,398, 50% off = $6,699. Cleanup is priced at the Maintain
// rate for every package, so Improve and Grow carry the same cleanup.
const kevinPlan = {
  caughtUpThrough: "2026-11",
  startDate: "2026-12-19",
  wrapUpDate: "2027-04-19",
  wrapUpSource: "default",
  paymentPlan: "monthly",
} as const;

function kevinSnapshot(extra: Record<string, unknown> = {}, plan: Record<string, unknown> | null = kevinPlan) {
  return {
    assessment: {
      annualSavingsPercent: 20,
      waiveOnboardingFee: false,
      onboardingFeeOverride: null,
      historicalCleanupPeriods: [{ id: "p2026", year: 2026, startMonth: 1, endMonth: 11 }],
      additionalOptions: [],
      bonuses: [],
      ...(plan ? { cleanupPlan: plan } : {}),
      ...extra,
    },
    pricing: {
      maintain: { monthly: 1218 },
      improve: { monthly: 1830 },
      grow: { monthly: 1830 },
    },
  };
}

function selection(tier: "maintain" | "improve" | "grow") {
  return {
    tier,
    hasTwelveMonthAgreement: false,
    selectedCleanupPeriodKeys: ["2026-1-11"],
    selectedAdditionalOptionIds: [] as string[],
  };
}

describe("cleanup discount helpers", () => {
  it("normalizes the percent to 0–100 with junk as 0", () => {
    expect(normalizeCleanupDiscountPercent(50)).toBe(50);
    expect(normalizeCleanupDiscountPercent("12.345")).toBe(12.35);
    expect(normalizeCleanupDiscountPercent(150)).toBe(100);
    expect(normalizeCleanupDiscountPercent(-5)).toBe(0);
    expect(normalizeCleanupDiscountPercent("abc")).toBe(0);
    expect(normalizeCleanupDiscountPercent(undefined)).toBe(0);
  });

  it("reads no discount at 0 and the default label otherwise", () => {
    expect(readCleanupDiscount({ cleanupDiscountPercent: 0 })).toBeNull();
    expect(readCleanupDiscount({})).toBeNull();
    expect(readCleanupDiscount({ cleanupDiscountPercent: 50 })).toEqual({ percent: 50, label: "Catch-up discount" });
    expect(readCleanupDiscount({ cleanupDiscountPercent: 50, cleanupDiscountLabel: "  Loyalty discount " }))
      .toEqual({ percent: 50, label: "Loyalty discount" });
  });

  it("rounds to cents and keeps gross = discount + net", () => {
    expect(applyCleanupDiscount(13398, 50)).toEqual({ gross: 13398, discount: 6699, net: 6699 });
    expect(applyCleanupDiscount(13398, 0)).toEqual({ gross: 13398, discount: 0, net: 13398 });
    expect(applyCleanupDiscount(13398, 100)).toEqual({ gross: 13398, discount: 13398, net: 0 });
    expect(applyCleanupDiscount(100.01, 33.33)).toEqual({ gross: 100.01, discount: 33.33, net: 66.68 });
  });

  it("writes the client sentence", () => {
    expect(cleanupDiscountedTotalText({ percent: 50, label: "Catch-up discount" }, applyCleanupDiscount(13398, 50)))
      .toBe("$13,398.00, less 50% catch-up discount = $6,699.00");
  });
});

describe("checkout with a cleanup discount (Kevin Moore)", () => {
  it.each(["maintain", "improve", "grow"] as const)("%s: cleanup 13,398 -> 6,699, charged at signing", (tier) => {
    const result = buildProposalCheckoutSummary(
      kevinSnapshot({ cleanupDiscountPercent: 50 }),
      selection(tier),
      { todayISO: "2026-12-05" },
    );
    expect(result.cleanupMonths).toBe(11);
    expect(result.cleanupMonthlyRate).toBe(1218);
    expect(result.cleanupTotal).toBe(6699);
    expect(result.cleanupTotalBeforeDiscount).toBe(13398);
    expect(result.cleanupDiscountPercent).toBe(50);
    expect(result.cleanupDiscountLabel).toBe("Catch-up discount");
    // Tom, 2026-12-07: the net cleanup is paid at signing; no installments.
    expect(result).not.toHaveProperty("cleanupInstallments");
    expect(result.cleanupPaidAtSigning).toBe(true);
    expect(result.chargeKind).toBe("onboarding_and_cleanup");
    // Onboarding (500 + 11 × 20) is unaffected; today adds the net cleanup.
    expect(result.onboardingFee).toBe(720);
    expect(result.amountDueNow).toBe(720 + 6699);
    // Round-trips through the stored-checkout parser.
    expect(parseStoredProposalCheckout(JSON.parse(JSON.stringify(result)))).toMatchObject({
      cleanupTotal: 6699,
      cleanupTotalBeforeDiscount: 13398,
      cleanupDiscountPercent: 50,
      cleanupDiscountLabel: "Catch-up discount",
    });
  });

  it("charges the same net at signing whatever payment plan the snapshot names", () => {
    for (const paymentPlan of ["split_50_50", "full"] as const) {
      const result = buildProposalCheckoutSummary(
        kevinSnapshot({ cleanupDiscountPercent: 50 }, { ...kevinPlan, paymentPlan }),
        selection("maintain"),
        { todayISO: "2026-12-05" },
      );
      expect(result).not.toHaveProperty("cleanupInstallments");
      expect(result.amountDueNow).toBe(720 + 6699);
    }
  });

  it("0% is byte-identical to an offer without the field", () => {
    const without = buildProposalCheckoutSummary(kevinSnapshot(), selection("maintain"), { todayISO: "2026-12-05" });
    const zero = buildProposalCheckoutSummary(
      kevinSnapshot({ cleanupDiscountPercent: 0, cleanupDiscountLabel: "" }),
      selection("maintain"),
      { todayISO: "2026-12-05" },
    );
    expect(zero).toEqual(without);
    expect(zero.selectionHash).toBe(without.selectionHash);
    expect(zero.cleanupTotal).toBe(13398);
    expect(zero).not.toHaveProperty("cleanupDiscountPercent");
    expect(zero).not.toHaveProperty("cleanupTotalBeforeDiscount");
  });

  it("100% nets the cleanup to $0", () => {
    const result = buildProposalCheckoutSummary(
      kevinSnapshot({ cleanupDiscountPercent: 100 }),
      selection("maintain"),
      { todayISO: "2026-12-05" },
    );
    expect(result.cleanupTotal).toBe(0);
    expect(result.cleanupTotalBeforeDiscount).toBe(13398);
    expect(result).not.toHaveProperty("cleanupInstallments");
    expect(result.amountDueNow).toBe(720);
  });

  it("discounts the complexity cleanup add with the rest of the estimate", () => {
    const snapshot = kevinSnapshot({ cleanupDiscountPercent: 50 });
    const result = buildProposalCheckoutSummary(
      { ...snapshot, pricing: { ...snapshot.pricing, maintain: { monthly: 1218, complexity: { cleanupPerMonthTotal: 40 } } } },
      selection("maintain"),
      { todayISO: "2026-12-05" },
    );
    expect(result.complexityCleanupAdd).toBe(440);
    expect(result.cleanupTotalBeforeDiscount).toBe(13838);
    expect(result.cleanupTotal).toBe(6919);
    expect(result.amountDueNow).toBe(720 + 6919);
  });

  it("leaves stored (accepted) checkouts without the keys untouched", () => {
    const legacy = buildProposalCheckoutSummary(kevinSnapshot(), selection("maintain"), { todayISO: "2026-12-05" });
    expect(parseStoredProposalCheckout(JSON.parse(JSON.stringify(legacy)))).toEqual(legacy);
  });
});

describe("public payload with a cleanup discount", () => {
  it("whitelists the normalized discount only when active, through to the select-route checkout", () => {
    const discounted = toPublicBookkeepingProposal(kevinSnapshot({ cleanupDiscountPercent: 50 }));
    expect(discounted.assessment).toMatchObject({ cleanupDiscountPercent: 50, cleanupDiscountLabel: "Catch-up discount" });
    const plain = toPublicBookkeepingProposal(kevinSnapshot({ cleanupDiscountPercent: 0 }));
    expect(plain.assessment).not.toHaveProperty("cleanupDiscountPercent");
    expect(plain.assessment).not.toHaveProperty("cleanupDiscountLabel");
    // The select route rebuilds checkout from the public assessment.
    const checkout = buildProposalCheckoutSummary(
      { assessment: { ...discounted.assessment, cleanupPlan: kevinPlan }, pricing: discounted.pricing },
      selection("grow"),
      { todayISO: "2026-12-05" },
    );
    expect(checkout.cleanupTotal).toBe(6699);
  });

  it("cuts the public installment preview from the net and carries the gross", () => {
    const plan = publicCleanupPlanForSnapshot(kevinSnapshot({ cleanupDiscountPercent: 50 }))!;
    expect(plan.installments.reduce((total, item) => total + item.amountCents, 0)).toBe(669900);
    expect(plan.totalBeforeDiscountCents).toBe(1339800);
    expect(publicCleanupPlanForSnapshot(kevinSnapshot())).not.toHaveProperty("totalBeforeDiscountCents");
  });
});

describe("agreement fee schedule with a cleanup discount", () => {
  const input = {
    brandName: "Bookkeeping Conroe",
    clientName: "Kevin Moore",
    selectedTierLabel: "Maintain",
    onboardingFee: 720,
    hasCleanup: true,
    recurringMonthlyTotal: 1218,
    cleanupTotal: 6699,
    amountDueNow: 720,
    agreementTerm: "month-to-month" as const,
    paymentScheduleVersion: 2 as const,
    cleanupMonths: 11,
    cleanupMonthlyRate: 1218,
    additionalOneTimeTotal: 0,
    includeVolumeClause: false,
    date: new Date("2026-12-05T12:00:00Z"),
  };

  it("shows original, discount and net on the estimate line", () => {
    const text = renderAgreementTemplate(DEFAULT_BOOKKEEPING_AGREEMENT_TEMPLATE, {
      ...input,
      cleanupDiscountPercent: 50,
      cleanupDiscountLabel: "Catch-up discount",
      cleanupTotalBeforeDiscount: 13398,
    });
    expect(text).toContain(
      "Estimated Cleanup (not due today): 11 months × $1,218.00 = $13,398.00, less 50% catch-up discount = $6,699.00",
    );
  });

  it("names the net installments with a plan", () => {
    const text = renderAgreementTemplate(DEFAULT_BOOKKEEPING_AGREEMENT_TEMPLATE, {
      ...input,
      cleanupDiscountPercent: 50,
      cleanupPlan: { ...kevinPlan, paymentPlan: "split_50_50" },
    });
    expect(text).toContain(
      "Estimated Cleanup (not due today): 11 months × $1,218.00 = $13,398.00, less 50% catch-up discount = $6,699.00. Cleanup is split into two payments: $3,349.50 due at approval and $3,349.50 due when cleanup is complete.",
    );
  });

  it("puts the discount on the total line when a complexity add is itemized", () => {
    const text = renderAgreementTemplate(DEFAULT_BOOKKEEPING_AGREEMENT_TEMPLATE, {
      ...input,
      cleanupTotal: 6919,
      complexityCleanupAdd: 440,
      cleanupDiscountPercent: 50,
      cleanupTotalBeforeDiscount: 13838,
    });
    expect(text).toContain("Estimated Cleanup (not due today): 11 months × $1,218.00 = $13,398.00");
    expect(text).toContain("Complexity adjustment: $440.00");
    expect(text).toContain("Estimated Cleanup Total: $13,838.00, less 50% catch-up discount = $6,919.00");
  });

  it("renders exactly as before at 0%", () => {
    const base = renderAgreementTemplate(DEFAULT_BOOKKEEPING_AGREEMENT_TEMPLATE, { ...input, cleanupTotal: 13398 });
    const zero = renderAgreementTemplate(DEFAULT_BOOKKEEPING_AGREEMENT_TEMPLATE, {
      ...input,
      cleanupTotal: 13398,
      cleanupDiscountPercent: 0,
      cleanupDiscountLabel: null,
      cleanupTotalBeforeDiscount: null,
    });
    expect(zero).toBe(base);
    expect(base).toContain("Estimated Cleanup (not due today): 11 months × $1,218.00 = $13,398.00");
    expect(base).not.toContain("discount");
  });
});

describe("cleanup discount expiry tag (Tom, 2026-12-07)", () => {
  it("adds the expiry to the tag and leaves the price alone", async () => {
    const { cleanupDiscountTag: tag, readCleanupDiscount: read, applyCleanupDiscount: apply } = await import("./cleanupDiscount");
    const discount = read({ cleanupDiscountPercent: 50, cleanupDiscountExpires: "2026-12-15" })!;
    expect(tag(discount)).toBe("50% off · expires Dec 15th");
    expect(apply(9878, discount).net).toBe(4939);
    expect(tag(read({ cleanupDiscountPercent: 50, cleanupDiscountExpires: "2026-12-01" })!)).toBe("50% off · expires Dec 1st");
    expect(tag(read({ cleanupDiscountPercent: 50, cleanupDiscountExpires: "2026-12-12" })!)).toBe("50% off · expires Dec 12th");
    expect(tag(read({ cleanupDiscountPercent: 50, cleanupDiscountExpires: "2026-02-30" })!)).toBe("50% off");
    expect(tag(read({ cleanupDiscountPercent: 50, cleanupDiscountExpires: "" })!)).toBe("50% off");
  });
});
