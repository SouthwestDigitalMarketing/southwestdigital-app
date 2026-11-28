import { describe, expect, it } from "vitest";
import {
  buildCompanyBundleSnapshot,
  companyBundleFeeLines,
  DEFAULT_BUNDLE_PRICING_OPTIONS,
  DEFAULT_HOUSEHOLD_PRICING_OPTIONS,
  findSuppressedFlatPersonalBooksOptions,
  hasCompanyBundle,
  hasPricedHousehold,
  householdStandaloneMonthly,
  isFlatPersonalBooksOption,
  isHouseholdMain,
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

describe("spec 09 round 2: household main ignores locations and business drivers", () => {
  it("bills $0 locations for a household main with a stale locationsCount", () => {
    // Business main with 2 locations prices 250 + 2 × 25 = 300; toggling
    // that same row to household must drop the locations charge entirely.
    const businessMain = priceCompanyBundle({
      companies: [company({ locationsCount: 2 })],
      packageId: "maintain",
      baseAssessment: {},
      options: OPTIONS,
    });
    expect(businessMain.locationsMonthly).toBe(50);
    const toggled = priceCompanyBundle({
      companies: [{ ...company({ locationsCount: 2 }), kind: "household" as const }],
      packageId: "maintain",
      baseAssessment: {},
      options: OPTIONS,
    });
    expect(toggled.locationsMonthly).toBe(0);
    // Bare household base, no accounts: 175 on every tier.
    expect(toggled.bundleMonthly).toBe(175);
    expect(toggled.setupTotal).toBe(0);
    expect(companyBundleFeeLines(toggled).some((line) => line.kind === "locations")).toBe(false);
  });

  it("ignores stale properties and complexity selections on household rows", () => {
    const plain = priceCompanyBundle({
      companies: [household("h", "Family", 2)],
      packageId: "maintain",
      baseAssessment: {},
      options: OPTIONS,
    });
    const withBusinessDrivers = priceCompanyBundle({
      companies: [{
        ...household("h", "Family", 2),
        locationsCount: 3,
        propertiesCount: 5,
        complexity: { salesTaxFiling: true },
      }],
      packageId: "maintain",
      baseAssessment: { numberOfProperties: 9 },
      options: OPTIONS,
    });
    expect(withBusinessDrivers.bundleMonthly).toBe(plain.bundleMonthly);
    expect(withBusinessDrivers.locationsMonthly).toBe(0);
  });

  it("publishes a zero locations count for a household main", () => {
    const companies = [{ ...company({ locationsCount: 2 }), kind: "household" as const }];
    const snapshot = buildCompanyBundleSnapshot({ companies, baseAssessment: {}, options: OPTIONS });
    const publicMap = toPublicCompanyBundleMap(companies, snapshot);
    expect(publicMap!.maintain.locationsCount).toBe(0);
    expect(publicMap!.maintain.locationsMonthly).toBe(0);
  });
});

describe("spec 09 round 2: household fee-line disclosure", () => {
  it("discloses the bundle discount on the non-main household monthly line", () => {
    const companies = [company(), household("h", "Arnett Family", 3)];
    const priced = priceCompanyBundle({ companies, packageId: "maintain", baseAssessment: {}, options: OPTIONS });
    const labels = companyBundleFeeLines(priced).map((line) => line.label);
    expect(labels).toContain("Personal books — Arnett Family (bundle, 20% off)");
    // The undiscounted main household still reads plain.
    const mainPriced = priceCompanyBundle({
      companies: [household("h", "Solo Family", 1), company({ id: "b", name: "Biz Co" })],
      packageId: "maintain",
      baseAssessment: {},
      options: OPTIONS,
    });
    expect(companyBundleFeeLines(mainPriced).map((line) => line.label)).toContain("Personal books — Solo Family");
  });

  it("labels a household setup as a personal-books file setup", () => {
    const companies = [
      company(),
      { ...household("h", "Arnett Family", 1), fileStatus: "new_file" as const },
      company({ id: "b", name: "Biz Co", fileStatus: "new_file" }),
    ];
    const labels = companyBundleFeeLines(
      priceCompanyBundle({ companies, packageId: "maintain", baseAssessment: {}, options: OPTIONS }),
    ).map((line) => line.label);
    expect(labels).toContain("Personal books — Arnett Family: new QuickBooks file setup");
    expect(labels).toContain("Biz Co — new QuickBooks file setup");
  });

  it("labels a household Desktop migration as a personal-books migration", () => {
    const companies = [
      { ...household("h", "Arnett Family", 1), fileStatus: "desktop_to_online" as const },
      company({ id: "b", name: "Beta", fileStatus: "desktop_to_online" }),
    ];
    const labels = companyBundleFeeLines(
      priceCompanyBundle({ companies, packageId: "maintain", baseAssessment: {}, options: OPTIONS }),
    ).map((line) => line.label);
    expect(labels).toContain("Personal books — Arnett Family — Desktop → Online migration (priced separately)");
    expect(labels).toContain("Beta — Desktop → Online migration (priced separately)");
  });

  it("labels a household tag as a shared file, never a location", () => {
    const companies = [
      company(),
      company({ id: "b", name: "Beta" }),
      { ...household("h", "Family", 2), ownQboFile: false },
    ];
    const priced = priceCompanyBundle({ companies, packageId: "maintain", baseAssessment: {}, options: OPTIONS });
    expect(priced.perCompany[2].discountedMonthly).toBe(0);
    const tag = companyBundleFeeLines(priced).find((line) => line.companyName === "Family");
    expect(tag).toMatchObject({ kind: "tag", amount: 0 });
    expect(tag?.label).toBe("Personal books — Family (shared file)");
  });
});

describe("spec 09 round 2: only a priced household suppresses the flat option", () => {
  const flat = { id: "personal", name: "Personal", monthlyPrice: 250 };

  it("classifies priced vs tag-only households", () => {
    expect(hasPricedHousehold([company()])).toBe(false);
    expect(hasPricedHousehold([household("h", "Family", 1)])).toBe(true);
    expect(hasPricedHousehold([company(), household("h", "Family", 1)])).toBe(true);
    expect(
      hasPricedHousehold([company(), { ...household("h", "Family", 1), ownQboFile: false }]),
    ).toBe(false);
  });

  it("leaves the flat option selectable when the only household is a $0 tag", () => {
    const companies = [company(), company({ id: "b", name: "Beta" }), { ...household("h", "Family", 2), ownQboFile: false }];
    expect(findSuppressedFlatPersonalBooksOptions(companies, [flat])).toEqual({ suppressedIds: [], note: "" });
  });

  it("still suppresses for a priced household main or added file", () => {
    expect(
      findSuppressedFlatPersonalBooksOptions([{ ...company(), kind: "household" }], [flat]).suppressedIds,
    ).toEqual(["personal"]);
    expect(
      findSuppressedFlatPersonalBooksOptions([company(), household("h", "Family", 1)], [flat]).suppressedIds,
    ).toEqual(["personal"]);
  });
});

describe("spec 09 round 3: household-main predicate for the complexity gate", () => {
  it("is true only when the first row is a household", () => {
    expect(isHouseholdMain([])).toBe(false);
    expect(isHouseholdMain([company()])).toBe(false);
    expect(isHouseholdMain([{ ...company(), kind: "household" }])).toBe(true);
    expect(isHouseholdMain([company(), household("h", "Family", 1)])).toBe(false);
    // A $0 shared-file tag as the only row still normalizes to a main row.
    expect(isHouseholdMain([{ ...household("h", "Family", 1), ownQboFile: false }])).toBe(true);
  });
});

describe("spec 09 round 2: explicit household money falls through on negatives", () => {
  it("falls back to the code default instead of flooring a negative to 0", () => {
    const entry = household("h", "Family", 1);
    // 175 + 8 = 183 → 185 with the default base; flooring -100 to 0 would
    // price 0 + 8 = 8 → 10.
    expect(
      householdStandaloneMonthly(entry, { ...DEFAULT_HOUSEHOLD_PRICING_OPTIONS, householdBaseMonthly: -100 }),
    ).toBe(185);
    expect(
      householdStandaloneMonthly(entry, { ...DEFAULT_HOUSEHOLD_PRICING_OPTIONS, householdPerAccountMonthly: NaN }),
    ).toBe(185);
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
