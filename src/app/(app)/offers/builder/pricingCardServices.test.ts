import { describe, expect, it } from "vitest";
import { pricingCardServices, sharedIncludedServiceKeys } from "./pricingCardServices";

const row = (id: string, serviceName: string, price = 0) => ({ id, serviceName, price });
const tier = (name: string, recurring: ReturnType<typeof row>[], oneTime: ReturnType<typeof row>[] = []) => ({
  name,
  recurringRows: recurring,
  oneTimeRows: oneTime,
});

const maintain = tier("Maintain", [row("standard-client-support", "Standard Client Support"), row("monthly-bookkeeping", "Monthly Bookkeeping")], [row("maintain-bonus-doublehq-client-portal", "DoubleHQ Client Portal")]);
const improve = tier("Improve", [row("priority-client-support", "Priority Client Support"), row("monthly-bookkeeping", "Monthly Bookkeeping"), row("cash-flow-analysis", "Cash Flow Analysis")], [row("improve-bonus-doublehq-client-portal", "DoubleHQ Client Portal")]);
const grow = tier("Grow", [row("concierge-client-support", "Concierge Client Support"), row("monthly-bookkeeping", "Monthly Bookkeeping"), row("cash-flow-analysis", "Cash Flow Analysis"), row("cfo-pack", "CFO Pack")], [row("grow-bonus-doublehq-client-portal", "DoubleHQ Client Portal")]);

describe("sharedIncludedServiceKeys", () => {
  it("keeps only services on every package, matching bonus rows across tiers", () => {
    expect([...sharedIncludedServiceKeys([grow, improve, maintain])].sort()).toEqual(["doublehq-client-portal", "monthly-bookkeeping"]);
  });

  it("never counts support levels, even when every package has the same one", () => {
    const support = row("standard-client-support", "Standard Client Support");
    expect(sharedIncludedServiceKeys([tier("A", [support]), tier("B", [support])]).size).toBe(0);
  });

  it("shares nothing with fewer than two packages", () => {
    expect(sharedIncludedServiceKeys([grow]).size).toBe(0);
  });

  it("ignores paid one-time rows and onboarding", () => {
    const a = tier("A", [], [row("setup", "Setup", 100), row("onboarding", "Onboarding")]);
    const b = tier("B", [], [row("setup", "Setup", 100), row("onboarding", "Onboarding")]);
    expect(sharedIncludedServiceKeys([a, b]).size).toBe(0);
  });
});

describe("pricingCardServices", () => {
  it("still lists what a tier adds over the one below", () => {
    expect(pricingCardServices(grow, improve).includedRows.map((r) => r.id)).toEqual(["concierge-client-support", "cfo-pack"]);
  });
});
