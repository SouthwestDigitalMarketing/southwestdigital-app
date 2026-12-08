import { describe, expect, it } from "vitest";
import { planSummaryLine } from "./planSummary";

describe("planSummaryLine (Tom, 2026-12-08)", () => {
  it("names the plan, the catch-up years and up to two add-ons", () => {
    expect(planSummaryLine("Improve", [2026], ["1099 Preparation & Filing"])).toBe("Improve plan, plus your 2026 catch-up and 1099 Preparation & Filing.");
    expect(planSummaryLine("Grow", [2026, 2025], [])).toBe("Grow plan, plus your 2025 and 2026 catch-up.");
    expect(planSummaryLine("Maintain", [], ["A", "B", "C", "D"])).toBe("Maintain plan, plus A, B and 2 more add-ons.");
    expect(planSummaryLine("Maintain", [2026], ["A", "B", "C"])).toBe("Maintain plan, plus your 2026 catch-up, A, B and 1 more add-on.");
    expect(planSummaryLine("Improve", [], [])).toBe("Improve plan.");
  });
});
