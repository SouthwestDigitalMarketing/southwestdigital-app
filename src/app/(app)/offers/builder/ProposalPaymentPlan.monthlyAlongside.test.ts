import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import ProposalPaymentPlan from "./ProposalPaymentPlan";

// Kevin Moore (Tom, 2026-12-05): Maintain $1,218, 11 cleanup months,
// onboarding $720, monthly starts 2026-12 alongside the cleanup.
const base = {
  cleanupMonths: 11,
  cleanupMonthlyRate: 1218,
  onboardingFee: 720,
  recurringMonthlyTotal: 1218,
  additionalOneTimeTotal: 0,
  annual: false,
  showStages: true,
  brandName: "Bookkeeping Conroe",
};

const plan = {
  caughtUpThrough: "2026-11",
  startDate: "2026-12-19",
  wrapUpDate: "2027-04-19",
  wrapUpSource: "default",
  paymentPlan: "monthly",
} as const;

function render(props: Record<string, unknown>) {
  return renderToStaticMarkup(createElement(ProposalPaymentPlan, { ...base, cleanupPlan: plan, ...props } as never));
}

describe("payment plan: monthly alongside cleanup", () => {
  it("Due today adds the first month and every sentence says so", () => {
    const html = render({ serviceStartMonth: "2026-12", monthlyAlongsideCleanup: true, cleanupLengthWeeks: 18 });
    expect(html).toContain("First month of service");
    expect(html).toContain("$1,218.00");
    // 720 onboarding + 1,218 first month + 13,398 cleanup (Tom, 2026-12-07).
    expect(html).toContain("Total due today</dt><dd>$15,336.00");
    expect(html).toContain("Monthly service starts December 1, 2026; your first month is due today. Cleanup runs alongside and is billed as shown.");
    expect(html).not.toContain("18 weeks after you accept, or when cleanup is complete");
    expect(html).not.toContain("whichever comes first");
    // A catch-up paid at signing prints no wrap-up terms box (Tom, 2026-12-07).
    expect(html).not.toContain("nothing extra is billed beyond your running monthly service");
    expect(html).not.toContain("each month past the wrap-up date is billed");
    // The cleanup is paid today: no installments.
    expect(html).toContain('<dt class="flex flex-col"><span>Catch-up</span></dt><dd class="flex flex-col items-end text-right"><span>$13,398.00</span></dd>');
    expect(html).not.toContain("Cleanup is paid in");
  });

  it("default (option off) renders as before", () => {
    const html = render({ serviceStartMonth: "2026-12", cleanupLengthWeeks: 18 });
    expect(html).not.toContain("First month of service");
    expect(html).toContain("Total due today</dt><dd>$14,118.00");
    expect(html).toContain("Monthly service and billing begin about 18 weeks after you accept, or when cleanup is complete, whichever comes first.");
    expect(html).not.toContain("each month past the wrap-up date is billed");
  });

  it("the flag without a month is off", () => {
    const html = render({ monthlyAlongsideCleanup: true });
    expect(html).toContain("Total due today</dt><dd>$14,118.00");
  });
});
