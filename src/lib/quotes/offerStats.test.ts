import { describe, expect, it } from "vitest";
import { aggregateOfferStats, parseOfferStatsPeriod, periodStart, type OfferStatsRow } from "./offerStats";

const now = new Date("2026-12-04T12:00:00Z");
const daysAgo = (d: number) => new Date(now.getTime() - d * 24 * 60 * 60 * 1000);

const row = (overrides: Partial<OfferStatsRow> = {}): OfferStatsRow => ({
  status: "draft",
  createdAt: daysAgo(1),
  publishedAt: null,
  firstSentAt: null,
  firstViewedAt: null,
  engagement: null,
  monthly: 0,
  oneTime: 0,
  ...overrides,
});
const signed = (signedAt: Date, extra: Record<string, unknown> = {}) => ({
  status: "SIGNED",
  signedAt,
  onboardingFeeStatus: "REQUIRED",
  onboardingData: null as unknown,
  ...extra,
});

describe("periods", () => {
  it("defaults to 90 days", () => {
    expect(parseOfferStatsPeriod(undefined)).toBe("90d");
    expect(parseOfferStatsPeriod("junk")).toBe("90d");
    expect(parseOfferStatsPeriod("ytd")).toBe("ytd");
  });

  it("computes period starts", () => {
    expect(periodStart("all", now)).toBeNull();
    expect(periodStart("ytd", now)?.toISOString()).toBe("2026-01-01T00:00:00.000Z");
    expect(periodStart("30d", now)?.getTime()).toBe(daysAgo(30).getTime());
  });
});

describe("aggregateOfferStats", () => {
  const rows: OfferStatsRow[] = [
    // Draft, never published.
    row({ createdAt: daysAgo(2) }),
    // Published, not sent, waiting (status still draft).
    row({ createdAt: daysAgo(5), publishedAt: daysAgo(4), monthly: 300 }),
    // Sent and viewed, waiting.
    row({
      status: "sent",
      createdAt: daysAgo(10),
      publishedAt: daysAgo(10),
      firstSentAt: daysAgo(9),
      firstViewedAt: daysAgo(8),
      monthly: 500,
    }),
    // Sent 20 days ago, signed 10 days ago, paid 9 days ago.
    row({
      status: "completed",
      createdAt: daysAgo(21),
      publishedAt: daysAgo(21),
      firstSentAt: daysAgo(20),
      firstViewedAt: daysAgo(19),
      monthly: 400,
      oneTime: 1000,
      engagement: signed(daysAgo(10), {
        onboardingFeeStatus: "PAID",
        onboardingData: { proposalAcceptance: { payment: { paidAt: daysAgo(9).toISOString() } } },
      }),
    }),
    // Old win: sent 200 days ago, signed 196 days ago.
    row({
      status: "accepted",
      createdAt: daysAgo(200),
      publishedAt: daysAgo(200),
      firstSentAt: daysAgo(200),
      firstViewedAt: daysAgo(199),
      monthly: 250,
      engagement: signed(daysAgo(196)),
    }),
    // Archived after being sent; never viewed.
    row({
      status: "archived",
      createdAt: daysAgo(40),
      publishedAt: daysAgo(40),
      firstSentAt: daysAgo(40),
      monthly: 999,
    }),
  ];

  it("counts events inside 30 days", () => {
    const stats = aggregateOfferStats(rows, "30d", now);
    expect(stats.made).toBe(4);
    expect(stats.sent).toBe(3);
    expect(stats.viewed).toBe(2);
    expect(stats.accepted).toBe(1);
    expect(stats.paid).toBe(1);
    expect(stats.viewedRate).toBeCloseTo(2 / 3);
    expect(stats.acceptedRate).toBeCloseTo(1 / 3);
    expect(stats.monthlyWon).toBe(400);
    expect(stats.oneTimeWon).toBe(1000);
    expect(stats.avgDaysToAccept).toBeCloseTo(10);
  });

  it("keeps money waiting independent of the period", () => {
    for (const period of ["30d", "90d", "ytd", "all"] as const) {
      const stats = aggregateOfferStats(rows, period, now);
      expect(stats.monthlyWaiting).toBe(800);
      expect(stats.waitingCount).toBe(2);
    }
  });

  it("widens with all time", () => {
    const stats = aggregateOfferStats(rows, "all", now);
    expect(stats.made).toBe(6);
    expect(stats.sent).toBe(5);
    expect(stats.accepted).toBe(2);
    expect(stats.monthlyWon).toBe(650);
    expect(stats.acceptedRate).toBeCloseTo(2 / 5);
    expect(stats.avgDaysToAccept).toBeCloseTo((10 + 4) / 2);
  });

  it("returns null rates and averages with nothing sent", () => {
    const stats = aggregateOfferStats([row()], "90d", now);
    expect(stats.sent).toBe(0);
    expect(stats.viewedRate).toBeNull();
    expect(stats.acceptedRate).toBeNull();
    expect(stats.avgDaysToAccept).toBeNull();
  });

  it("counts an accepted offer with no signature date only under all time", () => {
    const noDate = [row({ status: "accepted", createdAt: daysAgo(3), publishedAt: daysAgo(3), monthly: 100 })];
    expect(aggregateOfferStats(noDate, "30d", now).accepted).toBe(0);
    expect(aggregateOfferStats(noDate, "all", now).accepted).toBe(1);
  });

  it("falls back to the signature date for paid offers with no payment date", () => {
    const paid = [
      row({ status: "completed", publishedAt: daysAgo(50), engagement: signed(daysAgo(45), { onboardingFeeStatus: "PAID" }) }),
    ];
    expect(aggregateOfferStats(paid, "30d", now).paid).toBe(0);
    expect(aggregateOfferStats(paid, "90d", now).paid).toBe(1);
  });
});
