import { describe, expect, it, vi } from "vitest";

vi.mock("../who/actions", () => ({
  getOfferBuilderContextAction: async () => null,
  saveOfferDraftAction: async () => undefined,
  syncOfferContactsAction: async () => undefined,
}));

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  applyOptionsTemplateSlice,
  qboSubscriptionSummaryText,
  syncQboSubscriptionDefaults,
  type AssessmentState,
} from "./ProposalCreationWorkspaceDemo";
import QboSubscriptionEditor, {
  qboSuggestionSignalsForCompany,
  suggestQboPlanForCompany,
} from "./QboSubscriptionEditor";
import QboSubscriptionSummary from "./QboSubscriptionSummary";
import type { CompanyEntry } from "@/lib/quotes/companyBundle";
import { priceQboSubscription } from "@/lib/quotes/qboSubscription";
import {
  buildProposalCheckoutSummary,
  parseStoredProposalCheckout,
} from "@/lib/engagements/proposalCheckout";
import {
  DEFAULT_BOOKKEEPING_AGREEMENT_TEMPLATE,
  renderAgreementTemplate,
} from "@/lib/agreements/template";
import { scanPromiseRisks } from "@/lib/quotes/promiseCheck";

function company(overrides: Partial<CompanyEntry> & { id: string; name: string }): CompanyEntry {
  return {
    ownQboFile: true,
    fileStatus: "existing",
    locationsCount: 0,
    propertiesCount: 0,
    accounts: [],
    complexity: null,
    ...overrides,
  };
}

function assessment(overrides: Partial<AssessmentState>): AssessmentState {
  return overrides as AssessmentState;
}

describe("QBO suggestion with new inputs", () => {
  const main = { inventory: false, jobTracking: false };
  const base = company({ id: "c1", name: "Acme LLC" });

  it("suggests Simple Start with no signals", () => {
    expect(suggestQboPlanForCompany({ company: base, mainDrivers: main })).toBe("simple_start");
  });

  it("bumps to Essentials above 1 user, Plus above 3, Advanced above 5", () => {
    const users = (userCount: number) =>
      suggestQboPlanForCompany({
        company: base,
        mainDrivers: main,
        selection: { billing: "client_pays_intuit", plan: null, userCount },
      });
    expect(users(1)).toBe("simple_start");
    expect(users(2)).toBe("essentials");
    expect(users(4)).toBe("plus");
    expect(users(6)).toBe("advanced");
  });

  it("suggests Plus from inventory, job tracking, locations, or class reporting", () => {
    expect(
      suggestQboPlanForCompany({ company: base, mainDrivers: { inventory: true, jobTracking: false } }),
    ).toBe("plus");
    expect(
      suggestQboPlanForCompany({ company: base, mainDrivers: { inventory: false, jobTracking: true } }),
    ).toBe("plus");
    expect(
      suggestQboPlanForCompany({
        company: company({ id: "c1", name: "Acme", locationsCount: 2 }),
        mainDrivers: main,
      }),
    ).toBe("plus");
    expect(
      suggestQboPlanForCompany({
        company: base,
        mainDrivers: main,
        selection: { billing: "client_pays_intuit", plan: null, classReporting: true },
      }),
    ).toBe("plus");
  });

  it("suggests Advanced from advanced needs, and reads the company's own complexity first", () => {
    expect(
      suggestQboPlanForCompany({
        company: base,
        mainDrivers: main,
        selection: { billing: "client_pays_intuit", plan: null, advancedNeeds: true },
      }),
    ).toBe("advanced");
    const withOwn = company({
      id: "c1",
      name: "Acme",
      complexity: {
        drivers: {
          inventory_cogs: { checked: true },
          job_tracking: { checked: false },
        },
      },
    });
    expect(suggestQboPlanForCompany({ company: withOwn, mainDrivers: main })).toBe("plus");
  });

  it("ignores payroll: no payroll input reaches the suggestion signals", () => {
    const signals = qboSuggestionSignalsForCompany({ company: base, mainDrivers: main });
    expect(signals).not.toHaveProperty("payroll");
    expect(signals).toEqual({
      inventory: false,
      jobTracking: false,
      locationsCount: 0,
      classReporting: false,
      userCount: null,
      advancedNeeds: false,
    });
  });
});

describe("QBO default selection decision", () => {
  it("defaults new proposals to client_pays_intuit with the suggested plan", () => {
    const next = syncQboSubscriptionDefaults(
      assessment({
        companies: [company({ id: "c1", name: "Acme LLC", locationsCount: 1 })],
        complexity: undefined,
      }),
    );
    expect(next.qboSubscriptions).toEqual({
      c1: { billing: "client_pays_intuit", plan: "plus" },
    });
    // Informational only: the default changes no totals.
    const priced = priceQboSubscription({
      companies: next.companies,
      selections: next.qboSubscriptions,
      options: {},
    });
    expect(priced.billedMonthlyTotal).toBe(0);
    expect(priced.lines).toHaveLength(1);
  });

  it("skips shared-file tags but prices household files", () => {
    const next = syncQboSubscriptionDefaults(
      assessment({
        companies: [
          company({ id: "main", name: "Acme LLC" }),
          company({ id: "tag", name: "LA Location", ownQboFile: false }),
          company({ id: "home", name: "Smith Household", kind: "household" }),
        ],
      }),
    );
    expect(Object.keys(next.qboSubscriptions ?? {}).sort()).toEqual(["home", "main"]);
  });

  it("preserves staff selections and never runs on load-shaped legacy assessments", () => {
    const withStaff = syncQboSubscriptionDefaults(
      assessment({
        companies: [company({ id: "c1", name: "Acme LLC" })],
        qboSubscriptions: { c1: { billing: "billed_by_us", plan: "advanced" } },
      }),
    );
    expect(withStaff.qboSubscriptions).toEqual({
      c1: { billing: "billed_by_us", plan: "advanced" },
    });
    const legacy = syncQboSubscriptionDefaults(assessment({}));
    expect(legacy).not.toHaveProperty("qboSubscriptions");
    const noCompanies = syncQboSubscriptionDefaults(assessment({ companies: undefined }));
    expect(noCompanies.qboSubscriptions).toBeUndefined();
  });

  it("summarizes one row per priced company, Not selected for legacy", () => {
    expect(qboSubscriptionSummaryText(assessment({}))).toBe("Not selected");
    expect(
      qboSubscriptionSummaryText(
        assessment({
          companies: [
            company({ id: "c1", name: "Acme LLC" }),
            company({ id: "c2", name: "Beta Inc" }),
          ],
          qboSubscriptions: {
            c1: { billing: "billed_by_us", plan: "plus" },
            c2: { billing: "client_pays_intuit", plan: "essentials" },
          },
        }),
      ),
    ).toBe("Acme LLC: Plus · billed by us; Beta Inc: Essentials · client pays Intuit");
  });
});

describe("QBO builder editor", () => {
  it("renders per-company billing, suggestion, inputs, and estimate", () => {
    const html = renderToStaticMarkup(
      createElement(QboSubscriptionEditor, {
        companies: [company({ id: "c1", name: "Acme LLC" })],
        selections: { c1: { billing: "billed_by_us", plan: "plus" } },
        mainDrivers: { inventory: false, jobTracking: false },
        options: {
          simpleStartMonthly: 38,
          essentialsMonthly: 85,
          plusMonthly: 140,
          advancedMonthly: 340,
          billedByUsDiscountPct: 30,
        },
        onChange: () => undefined,
      }),
    );
    expect(html).toContain("Acme LLC");
    expect(html).toContain("Client pays Intuit directly");
    expect(html).toContain("We bill it — 30% off list");
    expect(html).toContain("Suggested plan: Simple Start");
    expect(html).toContain("Number of QuickBooks users");
    expect(html).toContain("Class / location reporting");
    expect(html).toContain("Advanced needs");
    // Plus billed by us: $140 × 70% = $98.
    expect(html).toContain("About $98/month (estimate).");
    expect(html).toContain("Prices last checked 2026-11-27");
  });

  it("renders nothing without own-file companies", () => {
    const html = renderToStaticMarkup(
      createElement(QboSubscriptionEditor, {
        companies: [],
        selections: {},
        mainDrivers: { inventory: false, jobTracking: false },
        options: {
          simpleStartMonthly: 38,
          essentialsMonthly: 85,
          plusMonthly: 140,
          advancedMonthly: 340,
          billedByUsDiscountPct: 30,
        },
        onChange: () => undefined,
      }),
    );
    expect(html).toBe("");
  });
});

describe("QBO options-template apply path", () => {
  it("merges QBO defaults field by field without touching the per-proposal override", () => {
    const saved = assessment({
      qboSubscriptionDefaults: { plusMonthly: 150 },
      qboSubscriptionOptions: { essentialsMonthly: 90 },
    });
    const next = applyOptionsTemplateSlice(saved, {
      optionsCatalogOrder: [],
      additionalOptions: [],
      bonuses: [],
      bonusPackageSelections: {},
      qboSubscriptionDefaults: { plusMonthly: 145, advancedMonthly: 350 },
    });
    // Template-set fields win; saved-only fields stay; the per-proposal
    // override is never touched.
    expect(next.qboSubscriptionDefaults).toEqual({ plusMonthly: 145, advancedMonthly: 350 });
    expect(next.qboSubscriptionOptions).toEqual({ essentialsMonthly: 90 });
  });

  it("leaves the key absent when neither side carries QBO defaults", () => {
    const next = applyOptionsTemplateSlice(assessment({}), {
      optionsCatalogOrder: [],
      additionalOptions: [],
      bonuses: [],
      bonusPackageSelections: {},
    });
    expect(next).not.toHaveProperty("qboSubscriptionDefaults");
  });
});

describe("QBO proposal and public lines", () => {
  it("renders billed lines in the monthly total and client-pays lines outside it", () => {
    const billed = renderToStaticMarkup(
      createElement(QboSubscriptionSummary, {
        lines: [
          { companyName: "Acme LLC", planLabel: "Plus", billing: "billed_by_us", amountMonthly: 98, discountPct: 30 },
        ],
      }),
    );
    expect(billed).toContain(
      "QuickBooks Plus for Acme LLC (billed by us, 30% off list): about $98/month (estimate)",
    );
    expect(billed).toContain("$98/mo");
    expect(billed).toContain("QuickBooks prices are set by Intuit and may change.");
    const info = renderToStaticMarkup(
      createElement(QboSubscriptionSummary, {
        lines: [
          { companyName: "Beta Inc", planLabel: "Essentials", billing: "client_pays_intuit", amountMonthly: 85, discountPct: 0 },
        ],
      }),
    );
    expect(info).toContain(
      "You pay Intuit directly for QuickBooks Essentials for Beta Inc, about $85/month (estimate)",
    );
    expect(info).toContain("Not in our total");
  });

  it("renders nothing for legacy proposals without lines", () => {
    expect(renderToStaticMarkup(createElement(QboSubscriptionSummary, { lines: null }))).toBe("");
    expect(renderToStaticMarkup(createElement(QboSubscriptionSummary, { lines: [] }))).toBe("");
  });
});

describe("QBO end to end: builder to checkout", () => {
  const snapshot = (qboSubscriptions: unknown) => ({
    assessment: {
      annualSavingsPercent: 20,
      waiveOnboardingFee: false,
      onboardingFeeOverride: null,
      historicalCleanupPeriods: [],
      additionalOptions: [],
      companies: [
        { id: "c1", name: "Acme LLC", ownQboFile: true },
        { id: "c2", name: "Smith Household", ownQboFile: true, kind: "household" },
      ],
      qboSubscriptions,
    },
    pricing: {
      maintain: { monthly: 300 },
      improve: { monthly: 450 },
      grow: { monthly: 600 },
    },
  });
  const sel = {
    tier: "maintain" as const,
    hasTwelveMonthAgreement: false,
    selectedCleanupPeriodKeys: [],
    selectedAdditionalOptionIds: [],
  };

  it("prices billed and informational lines across companies incl. household", () => {
    const result = buildProposalCheckoutSummary(
      snapshot({
        c1: { billing: "billed_by_us", plan: "plus" },
        c2: { billing: "client_pays_intuit", plan: "simple_start" },
      }),
      sel,
    );
    // Plus $140 × 70% = $98 joins our fee; the household client-pays line
    // prices zero into the total but still freezes a line.
    expect(result.recurringMonthlyTotal).toBe(result.baseMonthlyTotal + 98);
    expect(result.qboLines).toHaveLength(2);
    expect(result.qboLines![1]).toMatchObject({
      companyId: "c2",
      companyName: "Smith Household",
      plan: "simple_start",
      chargedMonthly: 0,
      billing: "client_pays_intuit",
    });
    expect(parseStoredProposalCheckout(JSON.parse(JSON.stringify(result)))).toEqual(result);
  });

  it("keeps the annual prepay discount off QBO on multi-company checkouts", () => {
    const result = buildProposalCheckoutSummary(
      snapshot({
        c1: { billing: "billed_by_us", plan: "advanced" },
        c2: { billing: "client_pays_intuit", plan: "essentials" },
      }),
      { ...sel, hasTwelveMonthAgreement: true },
    );
    // Advanced $340 × 70% = $238, undiscounted; our fee carries the 20% off.
    const ourFeeAnnual = Math.round(result.baseMonthlyTotal * 12 * 0.8 * 100) / 100;
    expect(result.recurringMonthlyTotal).toBe(
      Math.round(result.baseMonthlyTotal * 0.8 * 100) / 100 + 238,
    );
    expect(result.amountDueNow).toBe(500 + ourFeeAnnual + 238 * 12);
  });
});

describe("QBO agreement text", () => {
  const base = {
    brandName: "Example",
    clientName: "Client",
    selectedTierLabel: "Maintain",
    onboardingFee: 500,
    hasCleanup: false,
    recurringMonthlyTotal: 398,
    cleanupTotal: 0,
    amountDueNow: 898,
    agreementTerm: "month-to-month" as const,
  };

  it("lists billed lines in the fee section and both modes in scope", () => {
    const text = renderAgreementTemplate(DEFAULT_BOOKKEEPING_AGREEMENT_TEMPLATE, {
      ...base,
      qboLines: [
        { companyName: "Acme LLC", planLabel: "Plus", billing: "billed_by_us", amountMonthly: 98, discountPct: 30 },
        { companyName: "Beta Inc", planLabel: "Essentials", billing: "client_pays_intuit", amountMonthly: 85, discountPct: 30 },
      ],
    });
    expect(text).toContain(
      "QuickBooks Plus for Acme LLC (billed by us, 30% off list): $98.00 per month (estimate)",
    );
    expect(text).toContain("Acme LLC — QuickBooks Plus (billed by us, 30% off list)");
    expect(text).toContain("Beta Inc — QuickBooks Essentials (you pay Intuit directly)");
    expect(text).toContain("Not in our total.");
    expect(text).toContain("QuickBooks prices are set by Intuit and may change.");
  });

  it("never discounts the QBO fee line on a 12-month term", () => {
    const monthly = renderAgreementTemplate(DEFAULT_BOOKKEEPING_AGREEMENT_TEMPLATE, {
      ...base,
      agreementTerm: "month-to-month" as const,
      qboLines: [
        { companyName: "Acme LLC", planLabel: "Plus", billing: "billed_by_us", amountMonthly: 98, discountPct: 30 },
      ],
    });
    const annual = renderAgreementTemplate(DEFAULT_BOOKKEEPING_AGREEMENT_TEMPLATE, {
      ...base,
      agreementTerm: "12-month" as const,
      qboLines: [
        { companyName: "Acme LLC", planLabel: "Plus", billing: "billed_by_us", amountMonthly: 98, discountPct: 30 },
      ],
    });
    const feeLine = "QuickBooks Plus for Acme LLC (billed by us, 30% off list): $98.00 per month (estimate)";
    expect(monthly).toContain(feeLine);
    expect(annual).toContain(feeLine);
  });

  it("renders byte-identical text without QBO lines", () => {
    const without = renderAgreementTemplate(DEFAULT_BOOKKEEPING_AGREEMENT_TEMPLATE, base);
    const empty = renderAgreementTemplate(DEFAULT_BOOKKEEPING_AGREEMENT_TEMPLATE, { ...base, qboLines: [] });
    const undefinedLines = renderAgreementTemplate(DEFAULT_BOOKKEEPING_AGREEMENT_TEMPLATE, {
      ...base,
      qboLines: undefined,
    });
    expect(empty).toBe(without);
    expect(undefinedLines).toBe(without);
  });
});

describe("QBO fixed copy is scanner-clean", () => {
  it("no B-surface QBO sentence trips the Spec 07 promise scanner", () => {
    const fields = [
      {
        where: "qbo",
        text: "QuickBooks Plus for Acme LLC (billed by us, 30% off list): about $98/month (estimate)",
      },
      {
        where: "qbo",
        text: "You pay Intuit directly for QuickBooks Essentials for Beta Inc, about $85/month (estimate).",
      },
      { where: "qbo", text: "QuickBooks prices are set by Intuit and may change." },
      {
        where: "qbo",
        text: "Acme LLC — QuickBooks Plus (billed by us, 30% off list), about $98.00/month (estimate)",
      },
      {
        where: "qbo",
        text: "QuickBooks Plus for Acme LLC (billed by us, 30% off list): $98.00 per month (estimate)",
      },
      {
        where: "qbo",
        text: "QuickBooks Plus for Acme LLC (billed by us), about $98.00/month (estimate). Included in your monthly total above.",
      },
      {
        where: "qbo",
        text: "QuickBooks subscription (estimates — QuickBooks prices are set by Intuit and may change)",
      },
    ];
    expect(scanPromiseRisks(fields)).toEqual([]);
  });
});
