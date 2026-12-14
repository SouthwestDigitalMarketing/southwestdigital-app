import { describe, expect, it } from "vitest";
import { centralInstant, deadlineConfigValue, deadlineDateOf, deadlineTimeOf, isTimedDeadline } from "./deadlineTime";
import { getUrgencyExpiresAt } from "@/app/(app)/offers/builder/urgencyOffer";

describe("timed discount deadlines", () => {
  it("reads Fri. Dec. 18, 2026 at 5:00 PM as Conroe time (CST, UTC-6)", () => {
    expect(centralInstant("2026-12-18", "17:00")?.toISOString()).toBe("2026-12-18T23:00:00.000Z");
  });

  it("handles daylight time (CDT, UTC-5)", () => {
    expect(centralInstant("2026-07-03", "17:00")?.toISOString()).toBe("2026-07-03T22:00:00.000Z");
  });

  it("keeps midnight-stored dates as whole days", () => {
    expect(isTimedDeadline(new Date("2026-12-19T00:00:00.000Z"))).toBe(false);
    expect(isTimedDeadline(new Date("2026-12-19T06:00:00.000Z"))).toBe(false);
    expect(deadlineConfigValue(new Date("2026-12-19T00:00:00.000Z"))).toBe("2026-12-19");
    expect(deadlineTimeOf(new Date("2026-12-19T00:00:00.000Z"))).toBe("");
  });

  it("round-trips a timed deadline for the form and the offer", () => {
    const stored = new Date("2026-12-18T23:00:00.000Z");
    expect(deadlineDateOf(stored)).toBe("2026-12-18");
    expect(deadlineTimeOf(stored)).toBe("17:00");
    const config = {
      enabled: true, deadlineMode: "date" as const, durationDays: 14, deadlineDate: deadlineConfigValue(stored),
      kind: "onboarding-waiver" as const, percent: 10, amount: 250, title: "", details: "",
    };
    expect(getUrgencyExpiresAt(config)?.toISOString()).toBe("2026-12-18T23:00:00.000Z");
  });
});
