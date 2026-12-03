import { describe, expect, it } from "vitest";
import {
  FUNNEL, callList, checkOpportunity, daysLate, deadlineSoon, dueFollowUps, funnelStatus, funnelStep, normalizeAdmission, normalizeCategory,
  normalizeFormat, normalizeIntent, normalizeRegion, normalizeStatus,
  opportunitySchema, parseDay, parseEventDate, talksThisWeek, weekStart,
} from "./fields";

describe("normalizeFormat (Donna's 2026-12-02 research wording)", () => {
  it.each([
    ["in_person", "in_person"],
    ["virtual", "virtual"],
    ["hybrid", "hybrid"],
    ["virtual (zoom)", "virtual"],
    ["mostly virtual", "virtual"],
    ["virtual cle webinars", "virtual"],
    ["in_person (organized via skool)", "in_person"],
    ["in_person / cle", "in_person"],
    ["in_person + webcasts", "hybrid"],
    ["in_person/virtual", "hybrid"],
    ["in_person/online/hybrid (tbd)", "hybrid"],
    ["virtual + annual in_person conference", "hybrid"],
    ["cle virtual; social events in_person", "hybrid"],
    ["online (facebook) with occasional meetups", "hybrid"],
    ["in_person + separate virtual group", "hybrid"],
    ["not published", null],
    ["", null],
  ])("%s → %s", (raw, expected) => {
    expect(normalizeFormat(raw)).toBe(expected);
  });
});

describe("enums", () => {
  it("accepts spaced or hyphenated statuses and maps unknown categories to other", () => {
    expect(normalizeStatus("Talking")).toBe("talking");
    expect(normalizeStatus("Follow-up")).toBe("contacted");
    expect(normalizeStatus("follow up")).toBe("contacted");
    expect(normalizeStatus("replied")).toBe("talking");
    expect(normalizeStatus("maybe")).toBeNull();
    expect(normalizeCategory("Civic club")).toBe("civic_club");
    expect(normalizeCategory("church")).toBe("other");
  });
});

describe("days and times (Central)", () => {
  it("reads wall time as Central, including across daylight saving", () => {
    expect(parseEventDate("2026-12-09 12:00")?.toISOString()).toBe("2026-12-09T18:00:00.000Z");
    expect(parseEventDate("2026-07-09T12:30")?.toISOString()).toBe("2026-07-09T17:30:00.000Z");
    expect(parseEventDate("2026-12-09")?.toISOString()).toBe("2026-12-09T18:00:00.000Z");
    expect(parseEventDate("2026-12-09T18:00:00Z")?.toISOString()).toBe("2026-12-09T18:00:00.000Z");
    expect(parseEventDate("2026-02-30 12:00")).toBeNull();
    expect(parseEventDate("next tuesday")).toBeNull();
  });
  it("keeps only real YYYY-MM-DD days", () => {
    expect(parseDay("2026-12-03")).toBe("2026-12-03");
    expect(parseDay("2026-12-03T09:00")).toBe("2026-12-03");
    expect(parseDay("12/03/2026")).toBeNull();
  });
  it("weeks run Monday to Sunday", () => {
    expect(weekStart("2026-12-02")).toBe("2026-11-30"); // Wednesday
    expect(weekStart("2026-11-30")).toBe("2026-11-30"); // Monday
    expect(weekStart("2026-12-06")).toBe("2026-11-30"); // Sunday
  });
  it("counts days late", () => {
    expect(daysLate("2026-12-02", "2026-12-02")).toBe(0);
    expect(daysLate("2026-11-28", "2026-12-02")).toBe(4);
  });
});

describe("status and the daily list", () => {
  const row = (over: Partial<{ status: string; nextFollowUp: string | null; priority: number; organization: string }>) =>
    ({ status: "researching", nextFollowUp: null, priority: 3, organization: "A", ...over });

  it("a due day never changes the funnel step (Tom: Not contacted must not read as follow-up)", () => {
    expect(funnelStatus(row({ nextFollowUp: "2026-12-02" }))).toBe("researching");
    expect(funnelStatus(row({ status: "follow_up" }))).toBe("contacted");
    expect(funnelStatus(row({ status: "booked", nextFollowUp: "2026-12-01" }))).toBe("booked");
    expect(FUNNEL.map(funnelStep)).toEqual([1, 2, 3, 4, 5]);
    expect(funnelStep("declined")).toBeNull();
  });

  it("an old follow_up row and a talking row are still on the daily list", () => {
    const list = dueFollowUps([row({ status: "follow_up", nextFollowUp: "2026-12-01", organization: "Old" }), row({ status: "talking", nextFollowUp: "2026-12-02", organization: "Chat" })], "2026-12-02");
    expect(list.map((item) => item.organization)).toEqual(["Old", "Chat"]);
  });

  it("lists open rows due today or earlier, best fit first, then oldest", () => {
    const rows = [
      row({ organization: "Later", nextFollowUp: "2026-12-03", priority: 1 }),
      row({ organization: "P3 old", nextFollowUp: "2026-11-20", priority: 3 }),
      row({ organization: "P1 today", nextFollowUp: "2026-12-02", priority: 1 }),
      row({ organization: "P1 old", nextFollowUp: "2026-11-30", priority: 1, status: "contacted" }),
      row({ organization: "Booked", nextFollowUp: "2026-11-30", priority: 1, status: "booked" }),
      row({ organization: "Declined", nextFollowUp: "2026-11-30", priority: 1, status: "declined" }),
      row({ organization: "No date", priority: 1 }),
    ];
    expect(dueFollowUps(rows, "2026-12-02").map((item) => item.organization)).toEqual(["P1 old", "P1 today", "P3 old"]);
  });

  it("counts talks booked this week by their Central date (Tom's goal: 2 a week)", () => {
    const rows = [
      { status: "booked", eventDate: new Date("2026-11-30T15:00:00Z") }, // Mon
      { status: "done", eventDate: new Date("2026-12-07T05:30:00Z") }, // Sun 11:30 PM Central
      { status: "booked", eventDate: new Date("2026-12-07T06:30:00Z") }, // Mon 12:30 AM Central: next week
      { status: "booked", eventDate: new Date("2026-11-30T05:00:00Z") }, // Sun 11 PM Central: last week
      { status: "researching", eventDate: new Date("2026-12-01T15:00:00Z") },
      { status: "booked", eventDate: null },
    ];
    expect(talksThisWeek(rows, "2026-12-02")).toBe(2);
  });
});

describe("opportunitySchema", () => {
  it("drops keys it does not know, so brandId cannot be set", () => {
    const parsed = opportunitySchema.parse({ organization: "Rotary", brandId: "other-brand", id: "x" });
    expect(parsed).not.toHaveProperty("brandId");
    expect(parsed).not.toHaveProperty("id");
    expect(parsed.status).toBe("researching");
    expect(parsed.priority).toBe(3);
  });
  it("rejects bad links and emails", () => {
    expect(opportunitySchema.safeParse({ organization: "A", sourceUrl: "javascript:alert(1)" }).success).toBe(false);
    expect(opportunitySchema.safeParse({ organization: "A", contactEmail: "not an email" }).success).toBe(false);
  });
  it("a booked talk needs its date", () => {
    expect(checkOpportunity(opportunitySchema.parse({ organization: "A", status: "booked" }))).toMatch(/date/);
    expect(checkOpportunity(opportunitySchema.parse({ organization: "A", status: "booked", eventDate: new Date() }))).toBeNull();
  });
});

describe("phase 2 helpers", () => {
  it("reads 12-hour times", () => {
    expect(parseEventDate("2026-12-10 8:00 AM")?.toISOString()).toBe("2026-12-10T14:00:00.000Z");
    expect(parseEventDate("2026-12-10 12:30 pm")?.toISOString()).toBe("2026-12-10T18:30:00.000Z");
    expect(parseEventDate("2026-12-10 13:00 PM")).toBeNull();
  });
  it("orders the call list nearest first, then best fit", () => {
    const row = (organization: string, region: string | null, priority: number) => ({ organization, region, priority, status: "researching", nextFollowUp: "2026-12-03" });
    const list = callList([row("Online show", "online", 1), row("Houston REIA", "houston", 1), row("Conroe Rotary", "conroe_montgomery", 3), row("No area", null, 1), row("Conroe chamber", "conroe_montgomery", 1)], "2026-12-03");
    expect(list.map((item) => item.organization)).toEqual(["Conroe chamber", "Conroe Rotary", "Houston REIA", "Online show", "No area"]);
  });
  it("flags a speaker deadline within three weeks", () => {
    expect(deadlineSoon("2026-12-10", "2026-12-03")).toBe(7);
    expect(deadlineSoon("2027-03-01", "2026-12-03")).toBeNull();
    expect(deadlineSoon("2026-12-01", "2026-12-03")).toBeNull();
  });
  it("normalizes Donna's wording", () => {
    expect(normalizeIntent("attend-to-network")).toBe("attend");
    expect(normalizeRegion("", "Shenandoah / The Woodlands")).toBe("woodlands_spring");
    expect(normalizeAdmission("discounted speaker pass")).toBe("discounted");
  });
});
