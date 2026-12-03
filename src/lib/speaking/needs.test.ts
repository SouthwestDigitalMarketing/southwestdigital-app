import { describe, expect, it } from "vitest";
import { readNeeds } from "./needs";

describe("readNeeds", () => {
  it("keeps known, non-empty answers and drops the rest", () => {
    expect(readNeeds({ members: "Owners", struggles: "  ", other: "x" })).toEqual({ members: "Owners" });
    expect(readNeeds(null)).toEqual({});
    expect(readNeeds(["members"])).toEqual({});
  });
});
