import { describe, expect, it } from "vitest";

import {
  publicQboSubscriptionForSnapshot,
  toPublicBookkeepingProposal,
} from "./publicProposal";

const PRICING = {
  maintain: { monthly: 500 },
  improve: { monthly: 600 },
  grow: { monthly: 750 },
};

describe("public QBO subscription block", () => {
  it("publishes the whitelisted shape only", () => {
    const snapshot = {
      assessment: {
        companies: [
          { id: "c1", name: "Acme LLC", ownQboFile: true },
          { id: "c2", name: "Smith Household", ownQboFile: true, kind: "household" },
        ],
        qboSubscriptions: {
          c1: { billing: "billed_by_us", plan: "plus" },
          c2: { billing: "client_pays_intuit", plan: "simple_start" },
          // Junk the schema would strip anyway: never published raw.
          secret: "PRIVATE",
        },
        qboSubscriptionOptions: { plusMonthly: 150 },
      },
      pricing: PRICING,
    };
    const result = toPublicBookkeepingProposal(snapshot);
    expect(result.qboSubscription).toEqual([
      {
        companyId: "c1",
        companyName: "Acme LLC",
        plan: "plus",
        planLabel: "Plus",
        listMonthly: 150,
        chargedMonthly: 105,
        billing: "billed_by_us",
        estimate: true,
      },
      {
        companyId: "c2",
        companyName: "Smith Household",
        plan: "simple_start",
        planLabel: "Simple Start",
        listMonthly: 38,
        chargedMonthly: 0,
        billing: "client_pays_intuit",
        estimate: true,
      },
    ]);
    expect(JSON.stringify(result)).not.toContain("PRIVATE");
  });

  it("labels every figure an estimate and nothing else crosses", () => {
    const lines = publicQboSubscriptionForSnapshot({
      assessment: {
        companies: [{ id: "c1", name: "Acme LLC", ownQboFile: true }],
        qboSubscriptions: { c1: { billing: "billed_by_us", plan: "advanced" } },
      },
      pricing: PRICING,
    });
    expect(lines).toHaveLength(1);
    expect(Object.keys(lines![0]).sort()).toEqual(
      ["billing", "chargedMonthly", "companyId", "companyName", "estimate", "listMonthly", "plan", "planLabel"],
    );
    expect(lines![0].estimate).toBe(true);
  });

  it("returns null for legacy snapshots without QBO selections", () => {
    expect(
      publicQboSubscriptionForSnapshot({ assessment: {}, pricing: PRICING }),
    ).toBeNull();
    const result = toPublicBookkeepingProposal({
      assessment: { introHeadline: "Legacy plan" },
      pricing: PRICING,
    });
    expect(result).not.toHaveProperty("qboSubscription");
  });
});
