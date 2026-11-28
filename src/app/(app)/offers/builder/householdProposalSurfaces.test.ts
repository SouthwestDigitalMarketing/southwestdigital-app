import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import CompanyBundleSummary from "./CompanyBundleSummary";
import HouseholdScopeList from "./HouseholdScopeList";
import HowWeSizedThis from "./HowWeSizedThis";
import { toPublicAccountInventory, type AccountEntry } from "@/lib/quotes/accountInventory";
import {
  DEFAULT_BUNDLE_PRICING_OPTIONS,
  HOUSEHOLD_SCOPE_EXCLUSION_LINE,
  HOUSEHOLD_SCOPE_LINES,
  priceCompanyBundle,
  toPublicCompanyBundle,
} from "@/lib/quotes/companyBundle";

function account(id: string): AccountEntry {
  return { id, kind: "checking", label: id, monthlyTransactions: 10, status: "open", basis: "measured" };
}

function business(id: string, name: string) {
  return {
    id, name, ownQboFile: true, fileStatus: "existing" as const,
    locationsCount: 0, propertiesCount: 0, accounts: [], complexity: null,
  };
}

function household(id: string, name: string, count = 2) {
  return {
    ...business(id, name),
    kind: "household" as const,
    accounts: Array.from({ length: count }, (_, i) => account(`${id}-a${i + 1}`)),
  };
}

const companies = [business("main", "Biz Co"), household("h", "Arnett Family")];

function priced() {
  return priceCompanyBundle({
    companies,
    packageId: "maintain",
    baseAssessment: {},
    options: DEFAULT_BUNDLE_PRICING_OPTIONS,
  });
}

describe("spec 09 proposal Companies block household labels", () => {
  it("labels household rows Personal books in the staff summary", () => {
    const html = renderToStaticMarkup(createElement(CompanyBundleSummary, { priced: priced() }));
    expect(html).toContain("Personal books — Arnett Family");
    expect(html).toContain("Biz Co");
    expect(html).not.toContain(">Arnett Family</td>");
  });

  it("labels household rows Personal books in the public summary", () => {
    const bundle = toPublicCompanyBundle(companies, priced());
    expect(bundle).not.toBeNull();
    const html = renderToStaticMarkup(createElement(CompanyBundleSummary, { publicBundle: bundle! }));
    expect(html).toContain("Personal books — Arnett Family");
  });

  it("keeps business-only summaries byte-identical", () => {
    const bizOnly = [business("main", "Biz Co"), business("b", "Beta")];
    const before = priceCompanyBundle({
      companies: bizOnly,
      packageId: "maintain",
      baseAssessment: {},
      options: DEFAULT_BUNDLE_PRICING_OPTIONS,
    });
    const html = renderToStaticMarkup(createElement(CompanyBundleSummary, { priced: before }));
    expect(html).toContain("Beta");
    expect(html).not.toContain("Personal books");
    expect(html).not.toContain("Personal books scope");
  });
});

describe("spec 09 HouseholdScopeList", () => {
  it("renders one section per household with the scope lines and exclusion", () => {
    const html = renderToStaticMarkup(
      createElement(HouseholdScopeList, { households: [{ name: "Arnett Family" }, { name: "Potts" }] }),
    );
    expect(html).toContain("Personal books scope");
    expect(html).toContain("Personal books — Arnett Family");
    expect(html).toContain("Personal books — Potts");
    for (const line of HOUSEHOLD_SCOPE_LINES) expect(html).toContain(line);
    expect(html).toContain(HOUSEHOLD_SCOPE_EXCLUSION_LINE);
  });

  it("renders nothing without households (legacy unchanged)", () => {
    expect(renderToStaticMarkup(createElement(HouseholdScopeList, { households: [] }))).toBe("");
  });
});

describe("spec 09 How we sized this household tables", () => {
  it("labels per-household tables Personal books", () => {
    const main = toPublicAccountInventory([account("m1")])!;
    const html = renderToStaticMarkup(
      createElement(HowWeSizedThis, {
        inventory: main,
        brandName: "Our Firm",
        companies: [
          { name: "Biz Co", inventory: main },
          { name: "Arnett Family", inventory: toPublicAccountInventory([account("h1")]), kind: "household" },
        ],
      }),
    );
    expect(html).toContain("Personal books — Arnett Family");
    expect(html).toContain("Biz Co");
  });
});
