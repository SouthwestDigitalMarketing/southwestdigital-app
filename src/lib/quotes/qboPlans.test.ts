import { describe, expect, it } from "vitest";
import { parseQboPlanChoices, qboDiscountedPrice, qboPlan, qboPlansFor } from "./qboPlans";

describe("QuickBooks plan choices", () => {
  it("prices the first 12 months at 30% off list", () => {
    expect(qboDiscountedPrice(qboPlan("simple-start"))).toBe(26.6);
    expect(qboDiscountedPrice(qboPlan("plus"))).toBe(98);
  });

  it("lists Plus first for a real estate business, Simple Start first otherwise", () => {
    expect(qboPlansFor("real-estate").map((plan) => plan.id)).toEqual(["plus", "simple-start"]);
    expect(qboPlansFor("general").map((plan) => plan.id)).toEqual(["simple-start", "plus"]);
  });

  it("keeps only known plans for selected add-ons", () => {
    expect(parseQboPlanChoices({ dm: "plus", other: "plus", dm2: "advanced" }, ["dm", "dm2"])).toEqual({ dm: "plus" });
    expect(parseQboPlanChoices(null, ["dm"])).toEqual({});
  });
});
