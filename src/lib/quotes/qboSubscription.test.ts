import { describe, expect, it } from "vitest";

import {
  DEFAULT_QBO_SUBSCRIPTION_OPTIONS,
  QBO_PLAN_USER_CAPS,
  normalizeQboSubscriptionSelection,
  priceQboSubscription,
  qboChargedMonthly,
  qboLineLabel,
  resolveQboSubscriptionOptions,
  sanitizeQboSubscriptionDefaults,
  suggestQboPlan,
  toPublicQboSubscription,
} from "./qboSubscription";
import { scanPromiseRisks } from "./promiseCheck";

const BASE = {
  inventory: false,
  jobTracking: false,
  locationsCount: 0,
  classReporting: false,
  userCount: null as number | null,
  advancedNeeds: false,
};

describe("suggestQboPlan", () => {
  it("suggests Simple Start with no signals", () => {
    expect(suggestQboPlan(BASE)).toBe("simple_start");
  });

  it("suggests Essentials when users exceed the Simple Start cap", () => {
    expect(suggestQboPlan({ ...BASE, userCount: QBO_PLAN_USER_CAPS.simple_start + 1 })).toBe("essentials");
    expect(suggestQboPlan({ ...BASE, userCount: QBO_PLAN_USER_CAPS.simple_start })).toBe("simple_start");
  });

  it("suggests Plus for inventory, job tracking, locations, or class reporting", () => {
    expect(suggestQboPlan({ ...BASE, inventory: true })).toBe("plus");
    expect(suggestQboPlan({ ...BASE, jobTracking: true })).toBe("plus");
    expect(suggestQboPlan({ ...BASE, locationsCount: 2 })).toBe("plus");
    expect(suggestQboPlan({ ...BASE, classReporting: true })).toBe("plus");
  });

  it("suggests Plus when users exceed the Essentials cap", () => {
    expect(suggestQboPlan({ ...BASE, userCount: QBO_PLAN_USER_CAPS.essentials + 1 })).toBe("plus");
    expect(suggestQboPlan({ ...BASE, userCount: QBO_PLAN_USER_CAPS.essentials })).toBe("essentials");
  });

  it("suggests Advanced for advanced needs or users above the Plus cap", () => {
    expect(suggestQboPlan({ ...BASE, advancedNeeds: true })).toBe("advanced");
    expect(
      suggestQboPlan({ ...BASE, userCount: QBO_PLAN_USER_CAPS.plus + 1 }),
    ).toBe("advanced");
    expect(suggestQboPlan({ ...BASE, userCount: QBO_PLAN_USER_CAPS.plus })).toBe("plus");
  });

  it("keeps Advanced as the top plan above its own cap", () => {
    expect(
      suggestQboPlan({ ...BASE, userCount: QBO_PLAN_USER_CAPS.advanced + 1 }),
    ).toBe("advanced");
  });

  it("ignores payroll: the same answers suggest the same plan either way", () => {
    const withPayroll = { ...BASE, inventory: true, payroll: true, payrollHistory: true };
    expect(suggestQboPlan(withPayroll)).toBe(suggestQboPlan({ ...BASE, inventory: true }));
    expect(suggestQboPlan({ ...BASE, payroll: true } as typeof BASE)).toBe("simple_start");
  });
});

describe("resolveQboSubscriptionOptions", () => {
  it("resolves the code list prices by default", () => {
    expect(resolveQboSubscriptionOptions({})).toEqual(DEFAULT_QBO_SUBSCRIPTION_OPTIONS);
    expect(DEFAULT_QBO_SUBSCRIPTION_OPTIONS).toEqual({
      simpleStartMonthly: 38,
      essentialsMonthly: 85,
      plusMonthly: 140,
      advancedMonthly: 340,
      billedByUsDiscountPct: 30,
    });
  });

  it("lets the override win over the template field by field", () => {
    expect(
      resolveQboSubscriptionOptions({
        override: { plusMonthly: 150 },
        template: { plusMonthly: 145, essentialsMonthly: 80 },
      }),
    ).toEqual({ ...DEFAULT_QBO_SUBSCRIPTION_OPTIONS, plusMonthly: 150, essentialsMonthly: 80 });
  });

  it("clamps the discount to 0–100", () => {
    expect(
      resolveQboSubscriptionOptions({ override: { billedByUsDiscountPct: 120 } }).billedByUsDiscountPct,
    ).toBe(100);
  });

  it("drops junk instead of storing it", () => {
    expect(sanitizeQboSubscriptionDefaults({ plusMonthly: "x", essentialsMonthly: -5 })).toEqual({});
    expect(sanitizeQboSubscriptionDefaults(null)).toEqual({});
  });
});

describe("30% pass-through math", () => {
  it("charges list × (1 − 30%) to the cent", () => {
    const options = resolveQboSubscriptionOptions({});
    expect(qboChargedMonthly("simple_start", "billed_by_us", options)).toBe(26.6);
    expect(qboChargedMonthly("essentials", "billed_by_us", options)).toBe(59.5);
    expect(qboChargedMonthly("plus", "billed_by_us", options)).toBe(98);
    expect(qboChargedMonthly("advanced", "billed_by_us", options)).toBe(238);
  });

  it("charges 0 for client_pays_intuit lines", () => {
    const options = resolveQboSubscriptionOptions({});
    expect(qboChargedMonthly("plus", "client_pays_intuit", options)).toBe(0);
  });
});

describe("priceQboSubscription", () => {
  const companies = [
    { id: "c1", name: "Acme LLC", ownQboFile: true },
    { id: "c2", name: "Smith Household", ownQboFile: true, kind: "household" },
    { id: "c3", name: "Shared tag", ownQboFile: false },
  ];

  it("prices billed_by_us and client_pays_intuit separately", () => {
    const result = priceQboSubscription({
      companies,
      selections: {
        c1: { billing: "billed_by_us", plan: "plus" },
        c2: { billing: "client_pays_intuit", plan: "essentials" },
      },
      options: {},
    });
    expect(result.lines).toHaveLength(2);
    expect(result.lines[0]).toMatchObject({
      companyId: "c1",
      companyName: "Acme LLC",
      plan: "plus",
      listMonthly: 140,
      chargedMonthly: 98,
      billing: "billed_by_us",
    });
    expect(result.lines[1]).toMatchObject({
      companyId: "c2",
      plan: "essentials",
      listMonthly: 85,
      chargedMonthly: 0,
      billing: "client_pays_intuit",
    });
    expect(result.billedMonthlyTotal).toBe(98);
    expect(result.infoMonthlyTotal).toBe(85);
  });

  it("skips shared-file tags, missing selections, and unconfirmed plans", () => {
    const result = priceQboSubscription({
      companies,
      selections: {
        c3: { billing: "billed_by_us", plan: "plus" },
        c1: { billing: "billed_by_us", plan: null },
      },
      options: {},
    });
    expect(result.lines).toEqual([]);
    expect(result.billedMonthlyTotal).toBe(0);
    expect(result.infoMonthlyTotal).toBe(0);
  });

  it("prices nothing for legacy assessments without selections", () => {
    expect(
      priceQboSubscription({ companies, selections: undefined, options: {} }),
    ).toEqual({ lines: [], billedMonthlyTotal: 0, infoMonthlyTotal: 0 });
    expect(
      priceQboSubscription({ companies, selections: {}, options: {} }).lines,
    ).toEqual([]);
  });

  it("honors per-proposal selection overrides over the template", () => {
    const result = priceQboSubscription({
      companies: [{ id: "c1", name: "Acme LLC", ownQboFile: true }],
      selections: {
        c1: {
          billing: "billed_by_us",
          plan: "plus",
          overrides: { plusMonthly: 150 },
        },
      },
      options: { override: {}, template: { plusMonthly: 145 } },
    });
    expect(result.lines[0].listMonthly).toBe(150);
    expect(result.lines[0].chargedMonthly).toBe(105);
  });

  it("normalizes junk selections instead of throwing", () => {
    expect(normalizeQboSubscriptionSelection(null)).toEqual({
      billing: "client_pays_intuit",
      plan: null,
    });
    expect(normalizeQboSubscriptionSelection({ billing: "x", plan: "plus" }).billing).toBe(
      "client_pays_intuit",
    );
  });
});

describe("toPublicQboSubscription", () => {
  it("publishes labels, amounts, billing, and the estimate flag only", () => {
    const priced = priceQboSubscription({
      companies: [{ id: "c1", name: "Acme LLC", ownQboFile: true }],
      selections: { c1: { billing: "billed_by_us", plan: "advanced" } },
      options: {},
    });
    expect(toPublicQboSubscription(priced)).toEqual([
      {
        companyId: "c1",
        companyName: "Acme LLC",
        plan: "advanced",
        planLabel: "Advanced",
        listMonthly: 340,
        chargedMonthly: 238,
        billing: "billed_by_us",
        estimate: true,
      },
    ]);
  });

  it("returns null for legacy results without lines", () => {
    expect(toPublicQboSubscription({ lines: [] })).toBeNull();
    expect(toPublicQboSubscription(null)).toBeNull();
    expect(toPublicQboSubscription({})).toBeNull();
  });
});

describe("QBO fixed copy is scanner-clean", () => {
  it("no QBO label or sentence trips the Spec 07 promise scanner", () => {
    const options = resolveQboSubscriptionOptions({});
    const fields = [
      { where: "qbo", text: qboLineLabel({ companyName: "Acme", plan: "plus", billing: "billed_by_us", amountMonthly: 98 }) },
      { where: "qbo", text: qboLineLabel({ companyName: "Acme", plan: "essentials", billing: "client_pays_intuit", amountMonthly: 85 }) },
      { where: "qbo", text: "QuickBooks prices are set by Intuit and may change." },
      { where: "qbo", text: `QuickBooks ${options.simpleStartMonthly} estimate` },
    ];
    for (const plan of ["simple_start", "essentials", "plus", "advanced"] as const) {
      fields.push({
        where: "qbo",
        text: qboLineLabel({ companyName: "Acme", plan, billing: "billed_by_us", amountMonthly: 1 }),
      });
    }
    expect(scanPromiseRisks(fields)).toEqual([]);
  });
});
