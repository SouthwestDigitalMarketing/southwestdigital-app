import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("../who/actions", () => ({
  getOfferBuilderContextAction: async () => null,
  saveOfferDraftAction: async () => undefined,
  syncOfferContactsAction: async () => undefined,
}));

import CompanyBundleEditor, {
  type CompanyBundleEditorProps,
} from "./CompanyBundleEditor";
import {
  useProposalAssessmentDemoState,
  type AssessmentState,
} from "./ProposalCreationWorkspaceDemo";
import { effectiveAssessment } from "./effectiveAssessment";
import {
  DEFAULT_HOUSEHOLD_PRICING_OPTIONS,
  resolveBundlePricingOptions,
  resolveHouseholdPricingOptions,
  type CompanyEntry,
  type HouseholdPricingOptions,
} from "@/lib/quotes/companyBundle";

function freshAssessment(): AssessmentState {
  let state: AssessmentState;
  function Capture() {
    state = useProposalAssessmentDemoState({ persist: false }).assessment;
    return null;
  }
  renderToStaticMarkup(createElement(Capture));
  return state!;
}

function company(overrides: Partial<CompanyEntry> & { id: string }): CompanyEntry {
  return {
    name: "",
    ownQboFile: true,
    fileStatus: "existing",
    locationsCount: 0,
    propertiesCount: 0,
    accounts: [],
    complexity: null,
    ...overrides,
  };
}

function editorProps(props: Partial<CompanyBundleEditorProps> = {}): CompanyBundleEditorProps {
  const fresh = freshAssessment();
  return {
    companies: [],
    companyName: "Acme LLC",
    mainAccounts: [],
    baseAssessment: effectiveAssessment(fresh),
    bundleOptions: resolveBundlePricingOptions({}),
    storedBundleOptions: {},
    newFileSetupSource: "placeholder",
    householdOptions: resolveHouseholdPricingOptions({}),
    storedHouseholdOptions: {},
    suppressedPersonalBooksNames: [],
    legacyEntitiesField: createElement("span", { id: "legacy-entities" }, "legacy entities input"),
    onCompaniesChange: () => {},
    onBundleOptionsChange: () => {},
    onHouseholdOptionsChange: () => {},
    ...props,
  };
}

function editorHtml(props: Partial<CompanyBundleEditorProps> = {}) {
  return renderToStaticMarkup(createElement(CompanyBundleEditor, editorProps(props)));
}

describe("CompanyBundleEditor household rows", () => {
  it("offers a Business / Personal (household) kind toggle on the main row and each added row", () => {
    const html = editorHtml({
      companies: [company({ id: "main", name: "Main Co" }), company({ id: "b", name: "Beta" })],
    });
    expect(html.match(/Personal \(household\)/g)?.length).toBeGreaterThanOrEqual(2);
  });

  it("hides business-only fields on household rows but keeps their own inventory", () => {
    const html = editorHtml({
      companies: [
        company({ id: "main", name: "Main Co" }),
        company({ id: "h", name: "Arnett Family", kind: "household" }),
      ],
    });
    // The business main file keeps its locations input; the household row
    // hides the added properties input plus the complexity checklist.
    expect(html).toContain("Locations in the main file");
    expect(html).not.toContain("Properties in this file");
    expect(html).not.toContain("Complexity drivers for this file");
    // The Spec 03 personal-spending driver lives in that checklist, so a
    // household row never shows it (it prices business commingling, not
    // personal books).
    expect(html).not.toContain("Personal spending in the business");
    // The household still edits its own account inventory.
    expect(html).toContain("Arnett Family");
    expect(html).toContain("Account inventory");
  });

  it("keeps business rows exactly as before when no household is present", () => {
    const html = editorHtml({
      companies: [company({ id: "main", name: "Main Co" }), company({ id: "b", name: "Beta" })],
    });
    expect(html).toContain("Properties in this file");
    expect(html).toContain("Complexity drivers for this file");
    expect(html).not.toContain("Household pricing (per-proposal override)");
  });

  it("hides the main locations input for a household main row", () => {
    const html = editorHtml({
      companies: [company({ id: "main", name: "Main Co", kind: "household" })],
    });
    expect(html).toContain("Personal (household)");
    expect(html).not.toContain("Locations in the main file");
    expect(html).toContain("locations and business drivers do not apply");
  });

  it("shows the collapsed household pricing override fields with code defaults", () => {
    const html = editorHtml({
      companies: [company({ id: "main", name: "Main Co" }), company({ id: "h", name: "Fam", kind: "household" })],
    });
    expect(html).toContain("Household pricing (per-proposal override)");
    expect(html).toContain(`value="${DEFAULT_HOUSEHOLD_PRICING_OPTIONS.householdBaseMonthly}"`);
    expect(html).toContain(`value="${DEFAULT_HOUSEHOLD_PRICING_OPTIONS.householdPerAccountMonthly}"`);
    expect(html).toContain(`value="${DEFAULT_HOUSEHOLD_PRICING_OPTIONS.householdSetupOneTime}"`);
  });

  it("patches one stored household field at a time and deletes on blank", () => {
    const fresh = freshAssessment();
    const seen: Array<Partial<HouseholdPricingOptions>> = [];
    const tree = CompanyBundleEditor(
      editorProps({
        companies: [company({ id: "main", name: "Main Co" }), company({ id: "h", name: "Fam", kind: "household" })],
        baseAssessment: effectiveAssessment(fresh),
        householdOptions: resolveHouseholdPricingOptions({ override: { householdSetupOneTime: 90 } }),
        storedHouseholdOptions: { householdSetupOneTime: 90 },
        onHouseholdOptionsChange: (patch) => {
          seen.push(patch);
        },
      }),
    );
    const inputs: Array<{ value: number; onChange: (event: { target: { value: string } }) => void }> = [];
    const visit = (node: unknown): void => {
      if (!node || typeof node !== "object") return;
      if (Array.isArray(node)) {
        node.forEach(visit);
        return;
      }
      const element = node as { type?: unknown; props?: Record<string, unknown> };
      if (
        element.type === "input" &&
        typeof element.props?.value === "number" &&
        typeof element.props?.onChange === "function" &&
        typeof element.props?.["aria-label"] !== "string"
      ) {
        inputs.push({
          value: element.props.value as number,
          onChange: element.props.onChange as (event: { target: { value: string } }) => void,
        });
      }
      visit(element.props?.children);
    };
    // Find the household details section by its summary text.
    const details: unknown[] = [];
    const findDetails = (node: unknown): void => {
      if (!node || typeof node !== "object") return;
      if (Array.isArray(node)) {
        node.forEach(findDetails);
        return;
      }
      const element = node as { type?: unknown; props?: Record<string, unknown> };
      if (element.type === "details") details.push(element.props?.children);
      findDetails(element.props?.children);
    };
    findDetails(tree);
    // Two details sections: bundle pricing + household pricing. The household
    // one renders the household base value (175 default).
    const householdSection = details.find((children) =>
      JSON.stringify(children)?.includes("Household pricing"),
    );
    expect(householdSection).toBeDefined();
    visit(householdSection);
    expect(inputs.map((input) => input.value)).toEqual([175, 8, 90]);
    inputs[0].onChange({ target: { value: "200" } });
    expect(seen).toEqual([{ householdSetupOneTime: 90, householdBaseMonthly: 200 }]);
    inputs[2].onChange({ target: { value: "" } });
    expect(seen[1]).toEqual({});
  });

  it("notes a suppressed flat personal-books option with the fixed wording", () => {
    const html = editorHtml({
      companies: [company({ id: "main", name: "Main Co" }), company({ id: "h", name: "Fam", kind: "household" })],
      suppressedPersonalBooksNames: ["Personal books"],
    });
    expect(html).toContain("The flat &#x27;Personal books&#x27; option is replaced by household pricing.");
  });

  it("shows no suppression note without a suppressed option", () => {
    const html = editorHtml({
      companies: [company({ id: "main", name: "Main Co" }), company({ id: "h", name: "Fam", kind: "household" })],
    });
    expect(html).not.toContain("replaced by household pricing");
  });
});
