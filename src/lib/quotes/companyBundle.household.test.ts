import { describe, expect, it } from "vitest";
import {
  buildCompanyBundleSnapshot,
  companyBundleFeeLines,
  DEFAULT_BUNDLE_PRICING_OPTIONS,
  DEFAULT_HOUSEHOLD_PRICING_OPTIONS,
  findSuppressedFlatPersonalBooksOptions,
  hasCompanyBundle,
  householdStandaloneMonthly,
  isFlatPersonalBooksOption,
  normalizeCompanyBundle,
  priceCompanyBundle,
  resolveHouseholdPricingOptions,
  toPublicCompanyBundleMap,
  type BundlePricingOptions,
  type CompanyEntry,
} from "./companyBundle";
import type { AccountEntry } from "./accountInventory";

function account(id: string, status: "open" | "closed" = "open"): AccountEntry {
  return { id, kind: "checking", label: id, monthlyTransactions: 10, status, basis: "measured" };
}

function company(overrides: Partial<CompanyEntry> = {}): CompanyEntry {
  return {
    id: "main",
    name: "Main Co",
    ownQboFile: true,
    fileStatus: "existing",
    locationsCount: 0,
    propertiesCount: 0,
    accounts: [],
    complexity: null,
    ...overrides,
  };
}

function household(id: string, name: string, accountCount: number): CompanyEntry {
  return company({
    id,
    name,
    kind: "household",
    accounts: Array.from({ length: accountCount }, (_, i) => account(`${id}-a${i + 1}`)),
  });
}

const OPTIONS: BundlePricingOptions = { ...DEFAULT_BUNDLE_PRICING_OPTIONS };

describe("spec 09 household standalone math", () => {
  it("charges base plus per open account, rounded up to $5", () => {
    // 175 + 3 × 8 = 199 → 200.
    expect(householdStandaloneMonthly(household("h", "Family", 3), DEFAULT_HOUSEHOLD_PRICING_OPTIONS)).toBe(200);
    // No accounts: the bare base.
    expect(householdStandaloneMonthly(household("h", "Family", 0), DEFAULT_HOUSEHOLD_PRICING_OPTIONS)).toBe(175);
  });

  it("ignores closed accounts", () => {
    const entry = household("h", "Family", 2);
    entry.accounts.push(account("closed-1", "closed"));
    // 175 + 2 × 8 = 191 → 195; the closed row adds nothing.
    expect(householdStandaloneMonthly(entry, DEFAULT_HOUSEHOLD_PRICING_OPTIONS)).toBe(195);
  });

  it("resolves override, then template, then code defaults", () => {
    expect(resolveHouseholdPricingOptions({})).toEqual(DEFAULT_HOUSEHOLD_PRICING_OPTIONS);
    expect(
      resolveHouseholdPricingOptions({ template: { householdPerAccountMonthly: 5 } }),
    ).toEqual({ householdBaseMonthly: 175, householdPerAccountMonthly: 5, householdSetupOneTime: 100 });
    expect(
      resolveHouseholdPricingOptions({
        override: { householdBaseMonthly: 200 },
        template: { householdBaseMonthly: 100, householdPerAccountMonthly: 5 },
      }),
    ).toEqual({ householdBaseMonthly: 200, householdPerAccountMonthly: 5, householdSetupOneTime: 100 });
  });

  it("keeps stored junk out of the resolution chain", () => {
    expect(
      resolveHouseholdPricingOptions({ override: { householdBaseMonthly: NaN }, template: { householdBaseMonthly: -3 } }),
    ).toEqual(DEFAULT_HOUSEHOLD_PRICING_OPTIONS);
  });
});

describe("spec 09 household bundle pricing", () => {
  it("prices a household main row by kind, not the business package price", () => {
    // Household main with 2 accounts: 175 + 16 = 191 → 195. Business second
    // with no accounts: standalone 250, 20% off → 200.
    const companies = [household("h", "Arnett Family", 2), company({ id: "b", name: "Biz Co" })];
    const priced = priceCompanyBundle({ companies, packageId: "maintain", baseAssessment: {}, options: OPTIONS });
    expect(priced.perCompany[0].standaloneMonthly).toBe(195);
    expect(priced.perCompany[0].discountedMonthly).toBe(195);
    expect(priced.perCompany[0].discountPct).toBe(0);
    expect(priced.perCompany[1].discountedMonthly).toBe(200);
    expect(priced.bundleMonthly).toBe(395);
    expect(priced.discountTotal).toBe(50);
  });

  it("prices a household as the only company and activates the bundle", () => {
    const companies = [household("h", "Solo Family", 1)];
    expect(hasCompanyBundle({ companies })).toBe(true);
    const snapshot = buildCompanyBundleSnapshot({ companies, baseAssessment: {}, options: OPTIONS });
    expect(snapshot).not.toBeNull();
    // 175 + 8 = 183 → 185 on every tier.
    expect(snapshot!.maintain.bundleMonthly).toBe(185);
    expect(snapshot!.improve.bundleMonthly).toBe(185);
    expect(snapshot!.grow.bundleMonthly).toBe(185);
  });

  it("applies the existing 2nd+ discount to non-main households too", () => {
    // Household second with 3 accounts: standalone 200, 20% off → 160.
    const companies = [company(), household("h", "Arnett Family", 3)];
    const priced = priceCompanyBundle({ companies, packageId: "maintain", baseAssessment: {}, options: OPTIONS });
    expect(priced.perCompany[1].standaloneMonthly).toBe(200);
    expect(priced.perCompany[1].discountPct).toBe(20);
    expect(priced.perCompany[1].discountedMonthly).toBe(160);
  });

  it("charges new household files the household setup, not the business one", () => {
    const companies = [
      company(),
      household("h", "Arnett Family", 1),
      company({ id: "b", name: "Biz Co", fileStatus: "new_file" }),
    ];
    const priced = priceCompanyBundle({
      companies: [
        { ...companies[0] },
        { ...companies[1], fileStatus: "new_file" },
        companies[2],
      ],
      packageId: "maintain",
      baseAssessment: {},
      options: OPTIONS,
    });
    expect(priced.perCompany[1].setupOneTime).toBe(100);
    expect(priced.perCompany[2].setupOneTime).toBe(150);
  });

  it("reads per-proposal and template household money off the assessment", () => {
    const companies = [household("h", "Family", 1)];
    const fromOverride = priceCompanyBundle({
      companies,
      packageId: "maintain",
      baseAssessment: { householdPricingOptions: { householdBaseMonthly: 200 } },
      options: OPTIONS,
    });
    // 200 + 8 = 208 → 210.
    expect(fromOverride.perCompany[0].standaloneMonthly).toBe(210);
    const fromTemplate = priceCompanyBundle({
      companies,
      packageId: "maintain",
      baseAssessment: { householdPricingDefaults: { householdPerAccountMonthly: 10 } },
      options: OPTIONS,
    });
    // 175 + 10 = 185.
    expect(fromTemplate.perCompany[0].standaloneMonthly).toBe(185);
    const explicit = priceCompanyBundle({
      companies,
      packageId: "maintain",
      baseAssessment: { householdPricingOptions: { householdBaseMonthly: 1 } },
      options: OPTIONS,
      householdOptions: { ...DEFAULT_HOUSEHOLD_PRICING_OPTIONS, householdBaseMonthly: 300 },
    });
    // 300 + 8 = 308 → 310: the explicit options win over the assessment.
    expect(explicit.perCompany[0].standaloneMonthly).toBe(310);
  });

  it("prices a household tag as a $0 tag like any other tag", () => {
    const companies = [company(), company({ id: "b", name: "Biz Co" }), household("h", "Family", 2)];
    const tagged = [companies[0], companies[1], { ...companies[2], ownQboFile: false }];
    const priced = priceCompanyBundle({ companies: tagged, packageId: "maintain", baseAssessment: {}, options: OPTIONS });
    expect(priced.perCompany[2].discountedMonthly).toBe(0);
    expect(priced.perCompany[2].setupOneTime).toBe(0);
  });

  it("labels household fee lines as personal books", () => {
    const companies = [household("h", "Arnett Family", 1), company({ id: "b", name: "Biz Co" })];
    const priced = priceCompanyBundle({ companies, packageId: "maintain", baseAssessment: {}, options: OPTIONS });
    const labels = companyBundleFeeLines(priced).map((line) => line.label);
    expect(labels).toContain("Personal books — Arnett Family");
    expect(labels).toContain("Biz Co — monthly bookkeeping (bundle, 20% off)");
  });

  it("marks household rows with kind in the public payload", () => {
    const companies = [company(), household("h", "Arnett Family", 1)];
    const snapshot = buildCompanyBundleSnapshot({ companies, baseAssessment: {}, options: OPTIONS });
    const publicMap = toPublicCompanyBundleMap(companies, snapshot);
    expect(publicMap!.maintain.companies[1]).toMatchObject({ name: "Arnett Family", kind: "household" });
    expect(publicMap!.maintain.companies[0]).not.toHaveProperty("kind");
  });
});

describe("spec 09 flat personal-books identification", () => {
  it("matches by explicit role whatever the name", () => {
    expect(isFlatPersonalBooksOption({ id: "x", name: "Something else", role: "personal-books" })).toBe(true);
    expect(isFlatPersonalBooksOption({ id: "x", name: "Something else", role: "desktop-migration" })).toBe(false);
  });

  it("matches the whole name only", () => {
    expect(isFlatPersonalBooksOption({ id: "x", name: "Personal" })).toBe(true);
    expect(isFlatPersonalBooksOption({ id: "x", name: "Personal books" })).toBe(true);
    expect(isFlatPersonalBooksOption({ id: "x", name: "  personal BOOKS  " })).toBe(true);
    expect(isFlatPersonalBooksOption({ id: "x", name: "Personal finance coaching" })).toBe(false);
    expect(isFlatPersonalBooksOption({ id: "x", name: "My personal books" })).toBe(false);
    expect(isFlatPersonalBooksOption({ id: "x", name: "" })).toBe(false);
    expect(isFlatPersonalBooksOption(null)).toBe(false);
  });

  it("suppresses flat rows only when a household exists", () => {
    const flat = { id: "personal", name: "Personal", monthlyPrice: 250 };
    expect(findSuppressedFlatPersonalBooksOptions([company()], [flat])).toEqual({ suppressedIds: [], note: "" });
    const found = findSuppressedFlatPersonalBooksOptions([company(), household("h", "Family", 1)], [flat]);
    expect(found.suppressedIds).toEqual(["personal"]);
    expect(found.note).toContain('"Personal"');
  });
});

describe("spec 09 legacy byte-identical", () => {
  it("leaves legacy rows without a kind key end to end", () => {
    const raw = [company(), company({ id: "b", name: "Beta" })];
    const normalized = normalizeCompanyBundle(raw);
    for (const entry of normalized) expect(entry).not.toHaveProperty("kind");
    const priced = priceCompanyBundle({ companies: raw, packageId: "maintain", baseAssessment: {}, options: OPTIONS });
    expect(priced.bundleMonthly).toBe(450);
    const publicMap = toPublicCompanyBundleMap(raw, buildCompanyBundleSnapshot({ companies: raw, baseAssessment: {}, options: OPTIONS }));
    for (const row of publicMap!.maintain.companies) expect(row).not.toHaveProperty("kind");
    const labels = companyBundleFeeLines(priced).map((line) => line.label);
    expect(labels).toContain("Main Co — monthly bookkeeping");
    expect(labels).toContain("Beta — monthly bookkeeping (bundle, 20% off)");
  });
});
