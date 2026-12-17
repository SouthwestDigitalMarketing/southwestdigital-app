import { describe, expect, it } from "vitest";
import { agentChangeSchema, changedFields } from "./agent-settings";

const ok = { brand: "real-estate-bookkeeper", set: { logoUrl: "https://app.realestatebookkeeper.com/brands/real-estate-bookkeeper/wordmark.png" }, reason: "Logo was clipped", agent: "johnny" };

describe("agentChangeSchema", () => {
  it("accepts a change to one of our own brands' look settings", () => {
    expect(agentChangeSchema.safeParse(ok).success).toBe(true);
    expect(agentChangeSchema.safeParse({ ...ok, set: { accentColor: "#d90500", mode: "light" } }).success).toBe(true);
    expect(agentChangeSchema.safeParse({ ...ok, set: { logoDarkUrl: null } }).success).toBe(true);
  });

  it("refuses other brands, unknown settings, bad values and missing reasons", () => {
    expect(agentChangeSchema.safeParse({ ...ok, brand: "contigo-accounting" }).success).toBe(false);
    expect(agentChangeSchema.safeParse({ ...ok, set: { monthlyMrrGoal: 100000 } }).success).toBe(false);
    expect(agentChangeSchema.safeParse({ ...ok, set: { status: "DELETED" } }).success).toBe(false);
    expect(agentChangeSchema.safeParse({ ...ok, set: { accentColor: "red" } }).success).toBe(false);
    expect(agentChangeSchema.safeParse({ ...ok, set: { logoUrl: "http://example.com/a.png" } }).success).toBe(false);
    expect(agentChangeSchema.safeParse({ ...ok, set: {} }).success).toBe(false);
    expect(agentChangeSchema.safeParse({ ...ok, reason: "" }).success).toBe(false);
    expect(agentChangeSchema.safeParse({ ...ok, extra: 1 }).success).toBe(false);
  });
});

describe("changedFields", () => {
  it("lists only the fields that actually change, with the old value", () => {
    expect(changedFields({ accentColor: "#ffd134", mode: "system" }, { accentColor: "#d90500", mode: "system" })).toEqual({
      accentColor: { from: "#ffd134", to: "#d90500" },
    });
    expect(changedFields({}, { logoDarkUrl: null })).toEqual({});
  });
});
