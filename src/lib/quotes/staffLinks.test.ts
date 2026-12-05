import { describe, expect, it } from "vitest";
import { proposalNeedsStaffAccess, staffProposalHref } from "./staffLinks";

describe("staffProposalHref", () => {
  it("adds internal=1", () => {
    expect(staffProposalHref("/proposal/tok")).toBe("/proposal/tok?internal=1");
    expect(staffProposalHref("https://x/proposal/tok?a=1")).toBe("https://x/proposal/tok?a=1&internal=1");
  });
  it("adds staffPreview only when staff access is needed", () => {
    expect(staffProposalHref("/proposal/tok", { staffAccess: true })).toBe("/proposal/tok?internal=1&staffPreview=1");
  });
});

describe("proposalNeedsStaffAccess", () => {
  const now = new Date("2026-12-05T12:00:00Z");
  it("archived, rejected and expired need staff access", () => {
    expect(proposalNeedsStaffAccess({ status: "archived" }, now)).toBe(true);
    expect(proposalNeedsStaffAccess({ status: "rejected" }, now)).toBe(true);
    expect(proposalNeedsStaffAccess({ status: "draft", expiresAt: new Date("2026-12-01T00:00:00Z") }, now)).toBe(true);
  });
  it("live offers do not", () => {
    expect(proposalNeedsStaffAccess({ status: "sent", expiresAt: new Date("2027-01-01T00:00:00Z") }, now)).toBe(false);
    expect(proposalNeedsStaffAccess({ status: "draft", expiresAt: null }, now)).toBe(false);
  });
});
