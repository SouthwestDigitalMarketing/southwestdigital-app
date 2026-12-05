import { describe, expect, it } from "vitest";
import { aggregateOfferAddOnStats, type OfferAddOnStatsRow } from "./offerAddOnStats";

const now = new Date("2026-12-04T12:00:00Z");
const daysAgo = (d: number) => new Date(now.getTime() - d * 24 * 60 * 60 * 1000);

const option = (id: string, price: number, extra: Record<string, unknown> = {}) => ({
  id,
  name: id.toUpperCase(),
  description: "",
  monthlyPrice: price,
  showInProposal: true,
  archived: false,
  billingCadence: "monthly",
  packageIds: ["maintain", "improve", "grow"],
  ...extra,
});

const snapshot = (additionalOptions: unknown[]) => ({ assessment: { additionalOptions, bonuses: [] } });

const acceptance = (tier: string, ids: string[]) => ({
  proposalAcceptance: { selection: { tier, selectedAdditionalOptionIds: ids } },
});

const row = (overrides: Partial<OfferAddOnStatsRow> = {}): OfferAddOnStatsRow => ({
  status: "sent",
  publishedAt: daysAgo(10),
  firstSentAt: daysAgo(10),
  engagement: null,
  snapshot: snapshot([option("budget-reporting", 670), option("sales-tax-filing", 650)]),
  ...overrides,
});

const signedRow = (signedAt: Date, onboardingData: unknown, overrides: Partial<OfferAddOnStatsRow> = {}) =>
  row({
    status: "accepted",
    engagement: { status: "SIGNED", signedAt, onboardingFeeStatus: "PAID", onboardingData },
    ...overrides,
  });

const byId = (result: ReturnType<typeof aggregateOfferAddOnStats>, id: string) =>
  result.addOns.find((item) => item.id === id);

describe("aggregateOfferAddOnStats", () => {
  it("counts offered, picked, rate and revenue", () => {
    const result = aggregateOfferAddOnStats(
      [
        row(),
        signedRow(daysAgo(5), acceptance("improve", ["budget-reporting"])),
        signedRow(daysAgo(4), acceptance("maintain", [])),
      ],
      "30d",
      now,
    );
    const budget = byId(result, "budget-reporting")!;
    expect(budget).toMatchObject({ offered: 3, picked: 1, revenue: 670, unknown: 0, cadence: "monthly" });
    expect(budget.pickRate).toBeCloseTo(1 / 3);
    expect(byId(result, "sales-tax-filing")).toMatchObject({ offered: 3, picked: 0, pickRate: 0, revenue: 0 });
    expect(result.unknownOffers).toBe(0);
  });

  it("skips hidden, archived, unpriced and required add-ons", () => {
    const result = aggregateOfferAddOnStats(
      [
        row({
          snapshot: snapshot([
            option("hidden", 100, { showInProposal: false }),
            option("archived", 100, { archived: true }),
            option("nopackages", 100, { packageIds: [] }),
            option("required", 100, { required: true }),
            option("shown", 100),
          ]),
        }),
      ],
      "all",
      now,
    );
    expect(result.addOns.map((item) => item.id)).toEqual(["shown"]);
  });

  it("only counts a pick the selected tier could buy", () => {
    const result = aggregateOfferAddOnStats(
      [
        signedRow(daysAgo(2), acceptance("maintain", ["grow-only"]), {
          snapshot: snapshot([option("grow-only", 300, { packageIds: ["grow"] })]),
        }),
      ],
      "30d",
      now,
    );
    expect(byId(result, "grow-only")).toMatchObject({ offered: 1, picked: 0 });
  });

  it("counts one-time add-ons at their one-time price", () => {
    const result = aggregateOfferAddOnStats(
      [
        signedRow(daysAgo(2), acceptance("grow", ["setup"]), {
          snapshot: snapshot([option("setup", 900, { billingCadence: "one-time" })]),
        }),
      ],
      "30d",
      now,
    );
    expect(byId(result, "setup")).toMatchObject({ cadence: "one-time", picked: 1, revenue: 900 });
  });

  it("marks accepted offers without a frozen selection as unknown, out of the rate", () => {
    const result = aggregateOfferAddOnStats(
      [
        row(),
        // Older acceptance: only the mutable builder state, never read as a pick.
        signedRow(daysAgo(3), {
          proposalBuilderState: { services: { tier: "grow", selectedAdditionalOptionIds: ["budget-reporting"] } },
        }),
      ],
      "30d",
      now,
    );
    const budget = byId(result, "budget-reporting")!;
    expect(budget).toMatchObject({ offered: 2, picked: 0, unknown: 1, revenue: 0, pickRate: 0 });
    expect(result.unknownOffers).toBe(1);
  });

  it("applies the period: offered by send date, picked by signature date", () => {
    const result = aggregateOfferAddOnStats(
      [
        // Sent long ago, signed in the period: picked counts, offered does not.
        signedRow(daysAgo(5), acceptance("grow", ["budget-reporting"]), {
          publishedAt: daysAgo(200),
          firstSentAt: daysAgo(200),
        }),
        // Sent and never signed, outside the period: nothing.
        row({ publishedAt: daysAgo(100), firstSentAt: daysAgo(100) }),
        // Draft: never offered.
        row({ publishedAt: null, firstSentAt: null }),
      ],
      "30d",
      now,
    );
    expect(byId(result, "budget-reporting")).toMatchObject({ offered: 0, picked: 1, pickRate: null, revenue: 670 });
  });
});
