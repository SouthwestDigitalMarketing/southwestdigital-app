import { describe, expect, it } from "vitest";
import { swapAddOnOrder } from "./addOnOrderList";

describe("swapAddOnOrder", () => {
  const shown = ["job-costing", "budget", "ap", "1099"];

  it("moves a one-time add-on up among the monthly ones", () => {
    const step1 = swapAddOnOrder(shown, "1099", "ap", undefined)!;
    const step2 = swapAddOnOrder(step1, "1099", "budget", undefined)!;
    expect(step2).toEqual(["job-costing", "1099", "budget", "ap"]);
  });

  it("keeps saved ids that are not shown after the shown ones", () => {
    expect(swapAddOnOrder(shown, "budget", "job-costing", ["ar-follow-up", "budget"])).toEqual([
      "budget",
      "job-costing",
      "ap",
      "1099",
      "ar-follow-up",
    ]);
  });

  it("returns null for an id that is not shown", () => {
    expect(swapAddOnOrder(shown, "missing", "ap", undefined)).toBeNull();
  });
});
