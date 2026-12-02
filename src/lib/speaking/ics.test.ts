import { describe, expect, it } from "vitest";
import { buildSpeakingIcs, morningLines, readFeedToken, signFeedToken } from "./ics";

const now = new Date("2026-12-02T14:00:00Z"); // 8 AM Central

describe("morningLines (Tom, 2026-12-02: one morning line)", () => {
  it("rolls overdue follow-ups into today and counts talks by Central day", () => {
    const lines = morningLines(
      [
        { status: "researching", nextFollowUp: "2026-11-28" },
        { status: "contacted", nextFollowUp: "2026-12-02" },
        { status: "follow_up", nextFollowUp: "2026-12-03" },
        { status: "booked", nextFollowUp: "2026-12-02" },
        { status: "declined", nextFollowUp: "2026-12-02" },
        { status: "researching", nextFollowUp: "2027-06-01" },
      ],
      [{ eventDate: new Date("2026-12-03T18:00:00Z") }, { eventDate: new Date("2026-12-01T18:00:00Z") }],
      "2026-12-02",
    );
    expect(lines).toEqual([
      { date: "2026-12-02", summary: "Speaking: 2 follow-ups" },
      { date: "2026-12-03", summary: "Speaking: 1 follow-up, 1 talk" },
    ]);
  });
});

describe("buildSpeakingIcs", () => {
  const ics = buildSpeakingIcs({
    brandName: "Bookkeeping Conroe",
    appUrl: "https://app.example.com",
    now,
    followUps: [{ status: "researching", nextFollowUp: "2026-12-02" }],
    talks: [{
      id: "t1", organization: "Rotary Club of Conroe; Noon, Tuesdays", eventDate: new Date("2026-12-09T18:00:00Z"), eventMinutes: 30,
      venue: "Lone Star Convention Center, 9055 Airport Rd, Conroe TX — the long room at the back past the kitchen", virtualLink: null,
      talkTitle: "Clean books for landlords", contactName: "Pat Chair",
    }],
  });

  it("is valid iCalendar with CRLF lines no longer than 75 octets", () => {
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    for (const line of ics.split("\r\n")) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
  });

  it("has the morning line as an all-day event and the talk as a timed one", () => {
    const unfolded = ics.replace(/\r\n /g, "");
    expect(unfolded).toContain("DTSTART;VALUE=DATE:20261202\r\nDTEND;VALUE=DATE:20261203\r\nSUMMARY:Speaking: 1 follow-up");
    expect(unfolded).toContain("UID:speaking-talk-t1@swapp");
    expect(unfolded).toContain("DTSTART:20261209T180000Z\r\nDTEND:20261209T183000Z");
    expect(unfolded).toContain("SUMMARY:Speaking: Rotary Club of Conroe\\; Noon\\, Tuesdays");
    expect(unfolded).toContain("URL:https://app.example.com/speaking/opportunities/t1");
  });
});

describe("feed token", () => {
  const secret = "test-secret";
  it("round-trips and rejects tampering, other secrets and version 0", () => {
    const token = signFeedToken("brand1", "user1", 3, secret);
    expect(readFeedToken(token, secret)).toEqual({ brandId: "brand1", userId: "user1", version: 3 });
    expect(readFeedToken(token.replace("brand1", "brand2"), secret)).toBeNull();
    expect(readFeedToken(token.replace(".3.", ".4."), secret)).toBeNull();
    expect(readFeedToken(token, "other")).toBeNull();
    expect(readFeedToken(signFeedToken("brand1", "user1", 0, secret), secret)).toBeNull();
    expect(readFeedToken("garbage", secret)).toBeNull();
  });
});
