import { describe, expect, it } from "vitest";
import { parseCsv, readOpportunityCsv } from "./csv";

const HEADER = '"id","organization","category","format","city","meeting_cadence","meeting_day_time","venue","audience","how_they_book","contact_name","contact_email","contact_phone","contact_form_url","source_url","channel","status","priority","talk_title","event_date","last_contact_at","next_follow_up","follow_up_count","lead_source","leads_generated","clients_won","notes"';

function line(values: Partial<Record<string, string>>) {
  const columns = HEADER.replace(/"/g, "").split(",");
  return columns.map((column) => `"${(values[column] ?? "").replace(/"/g, '""')}"`).join(",");
}

describe("parseCsv", () => {
  it("handles quotes, commas, newlines in a field, CRLF and a BOM", () => {
    expect(parseCsv('﻿a,b\r\n"x, y","line 1\nline ""2"""\r\n\r\n')).toEqual([["a", "b"], ["x, y", 'line 1\nline "2"']]);
  });
});

describe("readOpportunityCsv (Donna's column names)", () => {
  it("maps a row, normalizes format and keeps the original wording in notes", () => {
    const csv = [HEADER, line({
      id: "5F0C9A7E-1B2C-4D3E-8F90-123456789ABC", organization: "Rotary Club of Conroe", category: "civic_club",
      format: "in_person + webcasts", city: "Conroe", contact_email: "chair@example.org", status: "researching",
      priority: "1", next_follow_up: "2026-12-03", follow_up_count: "0", audience: "Owners, ~40", notes: "Tuesday lunch",
    })].join("\n");
    const { rows, problems } = readOpportunityCsv(csv);
    expect(problems).toEqual([]);
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe("5f0c9a7e-1b2c-4d3e-8f90-123456789abc");
    expect(rows[0].input).toMatchObject({
      organization: "Rotary Club of Conroe", category: "civic_club", format: "hybrid", city: "Conroe", priority: 1,
      nextFollowUp: "2026-12-03", contactEmail: "chair@example.org", status: "researching",
    });
    expect(rows[0].input.notes).toBe("Tuesday lunch\nFormat (as researched): in_person + webcasts");
  });

  it("keeps unknown columns in notes and ignores created_at/updated_at", () => {
    const { rows } = readOpportunityCsv("organization,city,fee,created_at\nBNI Conroe,Conroe,$0,2026-12-02T10:00:00Z\n");
    expect(rows[0].input.notes).toBe("fee: $0");
  });

  it("skips bad rows with the line and reason, and keeps the good ones", () => {
    const csv = [HEADER,
      line({ organization: "Good", status: "researching" }),
      line({ organization: "", status: "researching" }),
      line({ organization: "Bad status", status: "maybe" }),
      line({ organization: "Bad day", next_follow_up: "12/03/2026" }),
      line({ organization: "Booked, no date", status: "booked" }),
      line({ organization: "Odd link", source_url: "ftp://x" }),
    ].join("\n");
    const { rows, problems } = readOpportunityCsv(csv);
    expect(rows.map((row) => row.input.organization)).toEqual(["Good", "Odd link"]);
    expect(rows[1].input.sourceUrl).toBeUndefined();
    expect(rows[1].input.notes).toBe("Source (as researched): ftp://x");
    expect(problems.map((problem) => problem.line)).toEqual([3, 4, 5, 6]);
    expect(problems[1].error).toMatch(/status/);
    expect(problems[3].error).toMatch(/date/);
  });

  it("reads Central event times and a blank channel", () => {
    const { rows } = readOpportunityCsv([HEADER, line({ organization: "Chamber", status: "booked", event_date: "2026-12-09 12:00" })].join("\n"));
    expect(rows[0].input.eventDate?.toISOString()).toBe("2026-12-09T18:00:00.000Z");
    expect(rows[0].input.channel).toBeNull();
  });

  it("needs an organization column and a row", () => {
    expect(() => readOpportunityCsv("city\nConroe")).toThrow(/organization/);
    expect(() => readOpportunityCsv(HEADER)).toThrow(/at least one row/);
  });

  it("keeps research rows Donna wrote loosely (2026-12-02 seed: 131 of 154 were rejected before)", () => {
    const csv = [HEADER, line({
      organization: "Freewyld Foundry", contact_email: "foundry@freewyld.com (general inbox)", contact_form_url: "not published",
      contact_phone: "281-886-3166 (Sarah Lernor); 832-851-5804 (Ashley Rust)", source_url: "see https://example.org/speakers.",
      meeting_day_time: "Second Tuesday of every month at 11:30 AM, except December when the group meets for a holiday social instead of a program",
    })].join("\n");
    const { rows, problems } = readOpportunityCsv(csv);
    expect(problems).toEqual([]);
    expect(rows[0].input.contactFormUrl).toBeUndefined();
    expect(rows[0].input).toMatchObject({ contactEmail: "foundry@freewyld.com", contactPhone: "281-886-3166", sourceUrl: "https://example.org/speakers" });
    expect(rows[0].input.notes).toContain("Contact email (as researched): foundry@freewyld.com (general inbox)");
    expect(rows[0].input.notes).toContain("Contact phone (as researched): 281-886-3166 (Sarah Lernor); 832-851-5804 (Ashley Rust)");
    expect(rows[0].input.notes).not.toContain("not published");
  });
});

describe("phase 2 research columns (Donna's research-expansion.csv)", () => {
  const header = "organization,city,region,engagement_intent,next_event_date,application_deadline,speaker_admission,cost,contact_phone,introduced_by,audience_fit,recording";
  it("reads the Silver Fox row: soft fields kept, odd wording moved to notes", () => {
    const line = `"Silver Fox Advisors - Lunch & Learns",Houston,houston,both,"2026-12-05 6:00 PM (40th Anniversary, not a Lunch & Learn)",none published,not published,"About $60/seat",713.467.5900,Giorgio Villani,5,unknown`;
    const { rows, problems } = readOpportunityCsv(`${header}\n${line}\n`);
    expect(problems).toEqual([]);
    const input = rows[0].input;
    expect(input).toMatchObject({ region: "houston", intent: "both", applicationDeadline: null, speakerAdmission: null, costNotes: "About $60/seat", contactPhone: "713.467.5900", introducedBy: "Giorgio Villani", audienceFit: 5, recording: null });
    expect(input.nextEventAt?.toISOString()).toBe("2026-12-06T00:00:00.000Z");
    expect(input.notes).toContain("Next event (as researched): 2026-12-05 6:00 PM (40th Anniversary, not a Lunch & Learn)");
  });
  it("guesses the region from the city and never rejects a row for research wording", () => {
    const { rows, problems } = readOpportunityCsv(`${header}\nRotary,Conroe,,pitch-to-speak,soon,2027-01-15,Free for speakers,,,,9,maybe\n`);
    expect(problems).toEqual([]);
    expect(rows[0].input).toMatchObject({ region: "conroe_montgomery", intent: "pitch", applicationDeadline: "2027-01-15", speakerAdmission: "free", audienceFit: null, recording: null });
    expect(rows[0].input.notes).toContain("Next event (as researched): soon");
    expect(rows[0].input.notes).toContain("Audience fit (as researched): 9");
  });
});
