import { describe, expect, it } from "vitest";
import { orderOptionalAddOns } from "./optionalAddOnOrder";

describe("orderOptionalAddOns", () => {
  it("lists monthly add-ons before one-time ones, keeping the staff order within each", () => {
    const rows = [
      { id: "1099", billEvery: undefined },
      { id: "job-costing", billEvery: "1 Month" },
      { id: "budget", billEvery: "1 Month" },
      { id: "setup", billEvery: undefined },
      { id: "ap", billEvery: "1 Month" },
    ];
    expect(orderOptionalAddOns(rows).map((row) => row.id)).toEqual([
      "job-costing",
      "budget",
      "ap",
      "1099",
      "setup",
    ]);
  });

  it("leaves an all-monthly list as it is", () => {
    const rows = [
      { id: "b", billEvery: "1 Month" },
      { id: "a", billEvery: "1 Month" },
    ];
    expect(orderOptionalAddOns(rows).map((row) => row.id)).toEqual(["b", "a"]);
  });
});
