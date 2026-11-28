import { describe, expect, it } from "vitest";

import {
  buildOptionsTemplateSnapshot,
  parseOptionsTemplateSnapshot,
  parseQboSubscriptionDefaultsInputs,
  QBO_PRICES_LAST_CHECKED,
  reconcileOptionsTemplateSnapshot,
} from "./optionsTemplates";
import { resolveQboSubscriptionOptions } from "./qboSubscription";

describe("options template QBO defaults", () => {
  it("pins the Intuit list-price check date", () => {
    expect(QBO_PRICES_LAST_CHECKED).toBe("2026-11-27");
  });

  it("keeps version 1 with an additive-optional QBO partial", () => {
    const snapshot = buildOptionsTemplateSnapshot({
      optionsCatalogOrder: [],
      additionalOptions: [],
      bonuses: [],
      bonusPackageSelections: {},
      qboSubscriptionDefaults: { plusMonthly: 150 },
    });
    expect(snapshot.version).toBe(1);
    expect(snapshot.qboSubscriptionDefaults).toEqual({ plusMonthly: 150 });
    expect(
      resolveQboSubscriptionOptions({ template: snapshot.qboSubscriptionDefaults }).plusMonthly,
    ).toBe(150);
  });

  it("parses pre-Spec-10 snapshots without the key (legacy still parses)", () => {
    const parsed = parseOptionsTemplateSnapshot({
      version: 1,
      productKind: "bookkeeping",
      optionsCatalogOrder: [],
      additionalOptions: [],
      bonuses: [],
      bonusPackageSelections: {},
    });
    expect(parsed?.qboSubscriptionDefaults).toEqual({});
    expect(resolveQboSubscriptionOptions({ template: parsed?.qboSubscriptionDefaults }).plusMonthly).toBe(
      140,
    );
  });

  it("never drops QBO defaults during reconcile", () => {
    const parsed = parseOptionsTemplateSnapshot(
      buildOptionsTemplateSnapshot({
        optionsCatalogOrder: [],
        additionalOptions: [],
        bonuses: [],
        bonusPackageSelections: {},
        qboSubscriptionDefaults: { essentialsMonthly: 80 },
      }),
    );
    const reconciled = reconcileOptionsTemplateSnapshot(parsed!, []);
    expect(reconciled.slice.qboSubscriptionDefaults).toEqual(
      parsed?.qboSubscriptionDefaults,
    );
  });

  it("blank-deletes QBO inputs and rejects junk", () => {
    expect(
      parseQboSubscriptionDefaultsInputs({
        simpleStartMonthly: "",
        essentialsMonthly: "  ",
        plusMonthly: "150",
        billedByUsDiscountPct: "",
      }),
    ).toEqual({ plusMonthly: 150 });
    expect(parseQboSubscriptionDefaultsInputs({ plusMonthly: "abc" })).toBeNull();
    expect(parseQboSubscriptionDefaultsInputs({ plusMonthly: "-5" })).toBeNull();
    // The discount clamps like the bundle discount, it never stores above 100.
    expect(
      parseQboSubscriptionDefaultsInputs({ billedByUsDiscountPct: "120" }),
    ).toEqual({ billedByUsDiscountPct: 100 });
  });
});
