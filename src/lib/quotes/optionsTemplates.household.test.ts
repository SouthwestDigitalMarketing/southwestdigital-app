import { describe, expect, it } from "vitest";
import {
  OPTIONS_TEMPLATE_SNAPSHOT_VERSION,
  buildOptionsTemplateSnapshot,
  parseHouseholdPricingDefaultsInputs,
  parseOptionsTemplateSnapshot,
  reconcileOptionsTemplateSnapshot,
  type OptionsTemplateAssessmentSlice,
} from "./optionsTemplates";
import {
  DEFAULT_HOUSEHOLD_PRICING_OPTIONS,
  resolveHouseholdPricingOptions,
  sanitizeHouseholdPricingDefaults,
} from "./companyBundle";

const slice: OptionsTemplateAssessmentSlice = {
  optionsCatalogOrder: [],
  additionalOptions: [],
  bonuses: [],
  bonusPackageSelections: {},
  householdPricingDefaults: { householdBaseMonthly: 150 },
};

describe("spec 09 household template defaults", () => {
  it("stays at snapshot version 1 with a partial household key", () => {
    const snapshot = buildOptionsTemplateSnapshot(slice);
    expect(snapshot.version).toBe(OPTIONS_TEMPLATE_SNAPSHOT_VERSION);
    expect(snapshot.householdPricingDefaults).toEqual({ householdBaseMonthly: 150 });
    expect(parseOptionsTemplateSnapshot(JSON.parse(JSON.stringify(snapshot)))).toEqual(snapshot);
  });

  it("round-trips the full partial through parse and reconcile", () => {
    const snapshot = buildOptionsTemplateSnapshot({
      ...slice,
      householdPricingDefaults: { householdBaseMonthly: 150, householdPerAccountMonthly: 6, householdSetupOneTime: 80 },
    });
    const parsed = parseOptionsTemplateSnapshot(JSON.parse(JSON.stringify(snapshot)));
    expect(parsed?.householdPricingDefaults).toEqual({
      householdBaseMonthly: 150,
      householdPerAccountMonthly: 6,
      householdSetupOneTime: 80,
    });
    const reconciled = reconcileOptionsTemplateSnapshot(snapshot, []);
    expect(reconciled.slice.householdPricingDefaults).toEqual(parsed?.householdPricingDefaults);
  });

  it("parses pre-09 snapshots without the key and resolves code defaults", () => {
    const legacy = {
      version: 1,
      productKind: "bookkeeping",
      optionsCatalogOrder: [],
      additionalOptions: [],
      bonuses: [],
      bonusPackageSelections: {},
    };
    const parsed = parseOptionsTemplateSnapshot(JSON.parse(JSON.stringify(legacy)));
    expect(parsed?.householdPricingDefaults).toEqual({});
    expect(resolveHouseholdPricingOptions({ template: parsed?.householdPricingDefaults })).toEqual(
      DEFAULT_HOUSEHOLD_PRICING_OPTIONS,
    );
  });

  it("sanitizes household defaults storage-shape", () => {
    expect(sanitizeHouseholdPricingDefaults({ householdBaseMonthly: 150 })).toEqual({ householdBaseMonthly: 150 });
    expect(sanitizeHouseholdPricingDefaults({ householdBaseMonthly: -5, householdSetupOneTime: NaN })).toEqual({});
    expect(sanitizeHouseholdPricingDefaults(undefined)).toEqual({});
  });

  it("parses manager text inputs with blank-means-delete", () => {
    expect(
      parseHouseholdPricingDefaultsInputs({ householdBaseMonthly: "150", householdPerAccountMonthly: "", householdSetupOneTime: "80" }),
    ).toEqual({ householdBaseMonthly: 150, householdSetupOneTime: 80 });
    expect(parseHouseholdPricingDefaultsInputs({})).toEqual({});
    expect(parseHouseholdPricingDefaultsInputs({ householdBaseMonthly: "nope" })).toBeNull();
    expect(parseHouseholdPricingDefaultsInputs({ householdPerAccountMonthly: "-1" })).toBeNull();
  });

  it("keeps the personal-books role and drops unknown roles", () => {
    const snapshot = buildOptionsTemplateSnapshot({
      ...slice,
      additionalOptions: [
        { id: "kept", name: "Personal", description: "", monthlyPrice: 250, showInProposal: true, archived: false, role: "personal-books" },
        { id: "dropped", name: "Other", description: "", monthlyPrice: 10, showInProposal: true, archived: false, role: "other" as never },
      ],
    });
    expect(snapshot.additionalOptions.find((o) => o.id === "kept")?.role).toBe("personal-books");
    expect(snapshot.additionalOptions.find((o) => o.id === "dropped")?.role).toBeUndefined();
    expect(parseOptionsTemplateSnapshot(JSON.parse(JSON.stringify(snapshot)))?.additionalOptions.find((o) => o.id === "kept")?.role).toBe(
      "personal-books",
    );
  });
});
