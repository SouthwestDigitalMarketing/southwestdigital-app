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
  getProposalPricingSnapshotData,
  personalBooksSuppressedNames,
  useProposalAssessmentDemoState,
  type AssessmentState,
} from "./ProposalCreationWorkspaceDemo";
import type { OptionsTemplateAssessmentSlice } from "@/lib/quotes/optionsTemplates";
import {
  companyBundleFeeLines,
  DEFAULT_BUNDLE_PRICING_OPTIONS,
  type CompanyEntry,
} from "@/lib/quotes/companyBundle";
import { agreementWhatsIncluded } from "@/lib/quotes/proposalServices";

function freshAssessment(): AssessmentState {
  let state: AssessmentState;
  function Capture() {
    state = useProposalAssessmentDemoState({ persist: false }).assessment;
    return null;
  }
  renderToStaticMarkup(createElement(Capture));
  return state!;
}

function business(id: string, name: string, overrides: Partial<CompanyEntry> = {}): CompanyEntry {
  return {
    id, name, ownQboFile: true, fileStatus: "existing",
    locationsCount: 0, propertiesCount: 0, accounts: [], complexity: null,
    ...overrides,
  };
}

function household(id: string, name: string, count = 2): CompanyEntry {
  return {
    ...business(id, name, { kind: "household" }),
    accounts: Array.from({ length: count }, (_, i) => ({
      id: `${id}-a${i + 1}`,
      kind: "checking",
      label: `${id}-a${i + 1}`,
      monthlyTransactions: 10,
      status: "open",
      basis: "measured",
    })),
  };
}

const flatPersonalOption = {
  id: "personal",
  name: "Personal books",
  description: "Books for the family.",
  monthlyPrice: 250,
  showInProposal: true as const,
  archived: false as const,
  billingCadence: "monthly" as const,
  packageIds: ["grow", "improve", "maintain"] as ("grow" | "improve" | "maintain")[],
};

describe("spec 09 wiring: business + household family bundle", () => {
  it("prices a household main-only proposal from household money, not the business package", () => {
    const fresh = freshAssessment();
    const assessment: AssessmentState = { ...fresh, companies: [household("h", "Solo Family", 3)] };
    const data = getProposalPricingSnapshotData(assessment);
    // 175 + 3 x 8 = 199, rounded up to 200 on every tier.
    expect(data.packagePricing.maintain.monthly).toBe(200);
    expect(data.packagePricing.grow.monthly).toBe(200);
    expect(data.companyBundle?.maintain.bundleMonthly).toBe(200);
    expect(data.companyBundle?.maintain.perCompany).toHaveLength(1);
  });

  it("discounts the added household file with one monthly total and personal-books fee lines", () => {
    const fresh = freshAssessment();
    const assessment: AssessmentState = {
      ...fresh,
      companies: [business("main", "Biz Co"), household("h", "Arnett Family", 2)],
    };
    const data = getProposalPricingSnapshotData(assessment);
    // Business main 250 + household (175 + 2 x 8 = 191 -> 195) at 20% off
    // (156 -> 160). One total: 250 + 160 = 410.
    expect(data.companyBundle?.maintain.perCompany[1].discountedMonthly).toBe(160);
    expect(data.packagePricing.maintain.monthly).toBe(410);
    expect(data.companyBundle?.maintain.bundleMonthly).toBe(410);
    const lines = companyBundleFeeLines(data.companyBundle!.maintain);
    // Spec 09 round 2: the discounted non-main household discloses the bundle
    // discount exactly like a business row.
    expect(lines.map((line) => line.label)).toContain("Personal books — Arnett Family (bundle, 20% off)");
    expect(lines.find((line) => line.companyName === "Arnett Family")?.amount).toBe(160);
    // One agreement, one monthly total: the fee lines sum to the bundle total.
    const monthly = lines.filter((line) => line.cadence === "monthly").reduce((t, l) => t + l.amount, 0);
    expect(monthly).toBe(data.companyBundle?.maintain.bundleMonthly);
  });

  it("carries household scope with the exclusion line on the agreement copy", () => {
    const fresh = freshAssessment();
    const assessment: AssessmentState = {
      ...fresh,
      companies: [business("main", "Biz Co"), household("h", "Arnett Family", 2)],
    };
    const items = agreementWhatsIncluded(assessment, "maintain");
    // No bonuses on the fresh assessment, so only the household section lands.
    expect(items).toHaveLength(1);
    expect(items?.[0].name).toBe("Personal books — Arnett Family");
    expect(items?.[0].description).toContain("Spending tracking");
    expect(items?.[0].description).toContain("Personal tax preparation is not included.");
  });

  it("exposes suppressed flat personal-books names for the editor note", () => {
    const fresh = freshAssessment();
    expect(
      personalBooksSuppressedNames({
        ...fresh,
        companies: [business("main", "Biz Co"), household("h", "Arnett Family")],
        additionalOptions: [flatPersonalOption],
      }),
    ).toEqual(["Personal books"]);
    expect(
      personalBooksSuppressedNames({ ...fresh, companies: [business("main", "Biz Co")], additionalOptions: [flatPersonalOption] }),
    ).toEqual([]);
  });

  it("keeps legacy snapshots unchanged with no household rows", () => {
    const fresh = freshAssessment();
    const legacy = { ...fresh, numberOfEntities: 2 };
    const data = getProposalPricingSnapshotData(legacy);
    expect(data.companyBundle).toBeNull();
    expect(agreementWhatsIncluded(legacy, "maintain")).toBeNull();
    expect(personalBooksSuppressedNames(legacy)).toEqual([]);
  });
});

describe("spec 09 wiring: householdPricingDefaults reach the proposal via template apply", () => {
  const slice: OptionsTemplateAssessmentSlice = {
    optionsCatalogOrder: [],
    additionalOptions: [],
    bonuses: [],
    bonusPackageSelections: {},
    householdPricingDefaults: { householdBaseMonthly: 200 },
  };

  it("copies template household defaults onto the proposal without touching the override", () => {
    const fresh = freshAssessment();
    const applied = applyOptionsTemplateSlice(
      { ...fresh, companies: [household("h", "Fam", 0)] },
      slice,
    );
    expect(applied.householdPricingDefaults).toEqual({ householdBaseMonthly: 200 });
    // 200 base, no accounts: 200 even.
    expect(getProposalPricingSnapshotData(applied).packagePricing.maintain.monthly).toBe(200);
  });

  it("lets the per-proposal override still win over the template default", () => {
    const fresh = freshAssessment();
    const applied = applyOptionsTemplateSlice(
      {
        ...fresh,
        companies: [household("h", "Fam", 0)],
        householdPricingOptions: { householdBaseMonthly: 150 },
      },
      slice,
    );
    expect(applied.householdPricingOptions).toEqual({ householdBaseMonthly: 150 });
    expect(getProposalPricingSnapshotData(applied).packagePricing.maintain.monthly).toBe(150);
  });

  it("keeps existing proposal household defaults when the applied template has none", () => {
    const fresh = freshAssessment();
    const applied = applyOptionsTemplateSlice(
      {
        ...fresh,
        companies: [household("h", "Fam", 0)],
        householdPricingDefaults: { householdSetupOneTime: 90 },
      },
      { optionsCatalogOrder: [], additionalOptions: [], bonuses: [], bonusPackageSelections: {} },
    );
    expect(applied.householdPricingDefaults).toEqual({ householdSetupOneTime: 90 });
  });

  it("uses bundle defaults, not household money, for business-only proposals", () => {
    const fresh = freshAssessment();
    const applied = applyOptionsTemplateSlice(
      { ...fresh, companies: [business("main", "Biz Co"), business("b", "Beta")] },
      { ...slice, bundlePricingDefaults: { additionalCompanyDiscountPct: 10 } },
    );
    expect(DEFAULT_BUNDLE_PRICING_OPTIONS.additionalCompanyDiscountPct).toBe(20);
    // Main 250 + Beta (250 at 10% off = 225).
    expect(getProposalPricingSnapshotData(applied).packagePricing.maintain.monthly).toBe(475);
  });
});
