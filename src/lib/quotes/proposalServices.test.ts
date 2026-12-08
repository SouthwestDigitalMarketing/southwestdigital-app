import { describe, expect, it } from "vitest";
import {
  includedServicePackages,
  proposalServiceAddOns,
  requiredOneTimeAddOnsForTier,
  serviceIsApplicable,
} from "./proposalServices";
import { buildProposalCheckoutSummary } from "../engagements/proposalCheckout";
import { toPublicBookkeepingProposal } from "./publicProposal";
import {
  buildOptionsTemplateSnapshot,
  type OptionsTemplateBonus,
} from "./optionsTemplates";

const bonus: OptionsTemplateBonus = {
  id: "reporting",
  name: "Reporting",
  description: "Reports",
  archived: false,
  billingCadence: "one-time",
  defaultPackageIds: ["improve", "grow"],
  addOnPackageIds: ["maintain", "improve", "grow"],
  addOnPrice: 65,
};
const assessment = {
  servicesInitialized: true,
  annualSavingsPercent: 20,
  waiveOnboardingFee: true,
  bonuses: [bonus],
  additionalOptions: [],
  bonusPackageSelections: {},
  optionsCatalogOrder: ["reporting"],
};
const snapshot = {
  assessment,
  pricing: {
    maintain: { monthly: 300 },
    improve: { monthly: 450 },
    grow: { monthly: 600 },
  },
};

describe("shared service rules", () => {
  it("preserves a saved gap and honors an explicitly empty selection", () => {
    expect(
      includedServicePackages(
        { bonusPackageSelections: { reporting: ["maintain", "grow"] } },
        bonus,
      ),
    ).toEqual(["maintain", "grow"]);
    expect(
      includedServicePackages(
        { bonusPackageSelections: { reporting: [] } },
        bonus,
      ),
    ).toEqual([]);
  });
  it("never offers a paid add-on in a tier where it is included", () => {
    expect(proposalServiceAddOns(assessment)).toEqual([
      expect.objectContaining({
        id: "reporting",
        packageIds: ["maintain"],
        monthlyPrice: 65,
      }),
    ]);
  });
  it.each(["monthly", "one-time"] as const)(
    "charges a hybrid %s add-on once, only in the eligible tier",
    (billingCadence) => {
      const published = {
        ...snapshot,
        assessment: { ...assessment, bonuses: [{ ...bonus, billingCadence }] },
      };
      const selection = {
        tier: "maintain" as const,
        hasTwelveMonthAgreement: true,
        selectedCleanupPeriodKeys: [],
        selectedAdditionalOptionIds: ["reporting", "reporting"],
      };
      const checkout = buildProposalCheckoutSummary(published, selection);
      expect(checkout.selectedAdditionalOptionIds).toEqual(["reporting"]);
      // A 12-month term discounts every recurring line, the add-on included,
      // and prepays the year: (300 + 65) x 0.8 = 292, or 300 x 0.8 = 240 when
      // the add-on is one-time.
      expect(checkout.recurringMonthlyTotal).toBe(
        billingCadence === "monthly" ? 292 : 240,
      );
      expect(checkout.oneTimeTotal).toBe(
        billingCadence === "one-time" ? 65 : 0,
      );
      expect(checkout.amountDueNow).toBe(
        billingCadence === "monthly" ? 292 * 12 : 240 * 12 + 65,
      );
      const included = buildProposalCheckoutSummary(published, {
        ...selection,
        tier: "improve",
      });
      expect(included.selectedAdditionalOptionIds).toEqual([]);
      expect(included.amountDueNow).toBe(360 * 12);
    },
  );
  it("charges one-time add-ons and the cleanup without advancing the recurring bill", () => {
    const checkout = buildProposalCheckoutSummary(
      {
        ...snapshot,
        assessment: {
          ...assessment,
          historicalCleanupPeriods: [
            { year: 2026, startMonth: 1, endMonth: 2 },
          ],
        },
      },
      {
        tier: "maintain",
        hasTwelveMonthAgreement: false,
        selectedCleanupPeriodKeys: ["2026-1-2", "2026-1-2"],
        selectedAdditionalOptionIds: ["reporting"],
      },
    );
    expect(checkout.cleanupTotal).toBe(600);
    // Add-on 65 + cleanup 600, paid at signing (Tom, 2026-12-07).
    expect(checkout.amountDueNow).toBe(665);
    expect(checkout.recurringMonthlyTotal).toBe(300);
  });
  it("rejects unavailable optional tiers even when the browser submits their IDs", () => {
    const published = {
      ...snapshot,
      assessment: {
        ...assessment,
        bonuses: [],
        additionalOptions: [
          {
            id: "grow-only",
            monthlyPrice: 900,
            showInProposal: true,
            packageIds: ["grow"],
          },
          {
            id: "none",
            monthlyPrice: 900,
            showInProposal: true,
            packageIds: [],
          },
          { id: "legacy", monthlyPrice: 10, showInProposal: true },
        ],
      },
    };
    const checkout = buildProposalCheckoutSummary(published, {
      tier: "maintain",
      hasTwelveMonthAgreement: false,
      selectedCleanupPeriodKeys: [],
      selectedAdditionalOptionIds: ["grow-only", "none", "legacy", "legacy"],
    });
    expect(checkout.selectedAdditionalOptionIds).toEqual(["legacy"]);
    expect(checkout.recurringMonthlyTotal).toBe(310);
  });
  it.each([
    { archived: true },
    { applicable: false },
    { addOnPrice: -1 },
    { addOnPrice: NaN },
    { addOnPrice: Infinity },
  ])("excludes invalid or unavailable services: %j", (changes) => {
    expect(
      proposalServiceAddOns({
        ...assessment,
        bonuses: [{ ...bonus, ...changes }],
      }),
    ).toEqual([]);
  });
  it("uses frozen applicability and retains legacy real estate guards", () => {
    expect(serviceIsApplicable({}, { id: "property-reporting-setup" })).toBe(
      false,
    );
    expect(
      serviceIsApplicable(
        {},
        { id: "property-reporting-setup", applicable: true },
      ),
    ).toBe(true);
    expect(
      serviceIsApplicable(
        {},
        { id: "property-reporting-setup", realEstateSpecific: false },
      ),
    ).toBe(true);
  });
  it("drops the legacy new-file line when the bundle already charges per-file setup", () => {
    const fileBonus = {
      ...bonus,
      id: "new-quickbooks-file",
      name: "New QuickBooks Setup",
      defaultPackageIds: ["maintain"],
      addOnPackageIds: ["improve", "grow"],
      addOnPrice: 99,
    };
    const bundled = {
      ...assessment,
      bookSetType: "real-estate-only",
      ongoingBookkeepingPlatform: "qbo",
      bonuses: [fileBonus],
      companies: [
        { id: "main", name: "Main Co", ownQboFile: true, fileStatus: "existing", locationsCount: 0, propertiesCount: 0, accounts: [] },
        { id: "b", name: "Beta", ownQboFile: true, fileStatus: "new_file", locationsCount: 0, propertiesCount: 0, accounts: [] },
      ],
    };
    expect(proposalServiceAddOns(bundled)).toEqual([]);
    // Same catalog line without a new-file company still offers the legacy add-on.
    const noSetup = {
      ...bundled,
      companies: [
        { id: "main", name: "Main Co", ownQboFile: true, fileStatus: "existing", locationsCount: 0, propertiesCount: 0, accounts: [] },
        { id: "b", name: "Beta", ownQboFile: true, fileStatus: "existing", locationsCount: 0, propertiesCount: 0, accounts: [] },
      ],
    };
    expect(proposalServiceAddOns(noSetup)).toEqual([
      expect.objectContaining({ id: "new-quickbooks-file", monthlyPrice: 99 }),
    ]);
    // Legacy proposals (no companies) are untouched.
    expect(proposalServiceAddOns({
      ...assessment,
      bookSetType: "real-estate-only",
      ongoingBookkeepingPlatform: "qbo",
      bonuses: [fileBonus],
    })).toEqual([
      expect.objectContaining({ id: "new-quickbooks-file", monthlyPrice: 99 }),
    ]);
  });
  it("preserves eligibility, cadence and price through templates and the public allowlist", () => {
    const templated = buildOptionsTemplateSnapshot(assessment);
    const published = toPublicBookkeepingProposal({
      ...snapshot,
      assessment: { ...assessment, ...templated },
    });
    expect(published.assessment.servicesInitialized).toBe(true);
    expect(proposalServiceAddOns(published.assessment)).toEqual(
      proposalServiceAddOns(assessment),
    );
  });

  it("lists required one-time add-ons only on tiers that charge them", () => {
    const tiered = {
      additionalOptions: [
        {
          id: "improve-filing",
          name: "Improve Only Filing",
          description: "File once",
          monthlyPrice: 120,
          showInProposal: true,
          archived: false,
          billingCadence: "one-time",
          packageIds: ["improve"],
          required: true,
        },
        {
          id: "monthly-fee",
          name: "Monthly Fee",
          description: "Every month",
          monthlyPrice: 30,
          showInProposal: true,
          archived: false,
          billingCadence: "monthly",
          packageIds: ["improve"],
          required: true,
        },
      ],
      bonuses: [],
      bonusPackageSelections: {},
    };
    // Same tier checkout charges: the line appears.
    expect(
      requiredOneTimeAddOnsForTier(tiered, ["improve-filing"], "improve"),
    ).toEqual([{ name: "Improve Only Filing", price: 120 }]);
    // Another tier checkout does not charge it: no line appears.
    expect(requiredOneTimeAddOnsForTier(tiered, ["improve-filing"], "grow")).toEqual([]);
    expect(requiredOneTimeAddOnsForTier(tiered, ["improve-filing"], "maintain")).toEqual([]);
    // Monthly cadence never lists, and unselected ids never list.
    expect(requiredOneTimeAddOnsForTier(tiered, ["monthly-fee"], "improve")).toEqual([]);
    expect(requiredOneTimeAddOnsForTier(tiered, [], "improve")).toEqual([]);
  });
});
