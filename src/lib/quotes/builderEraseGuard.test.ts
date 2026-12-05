import { describe, expect, it } from "vitest";
import {
  assertBuilderSaveKeepsOffer,
  builderSaveWouldEraseOffer,
  builderSnapshotHasContent,
} from "./builderEraseGuard";

// INCIDENT 2026-12-05: blank builder defaults overwrote a populated offer.
const populated = {
  kind: "bookkeeping",
  contactInfo: {
    companyName: "Acme Holdings LLC",
    owners: [{ id: "owner-1", firstName: "Jane", lastName: "Doe", email: "jane@acme.test" }],
  },
  assessment: { accounts: [{ id: "a1" }, { id: "a2" }], companyName: "Acme Holdings LLC", clientName: "Jane Doe" },
};
const blank = {
  contactInfo: { companyName: "", owners: [{ id: "owner-1", firstName: "", lastName: "", email: "" }] },
  assessment: { accounts: [], companyName: "", clientName: "" },
};

describe("builderSaveWouldEraseOffer", () => {
  it("refuses blank defaults over a populated offer", () => {
    expect(builderSaveWouldEraseOffer(populated, blank)).toBe(true);
    expect(() => assertBuilderSaveKeepsOffer(populated, blank)).toThrow(/erase the saved offer/);
  });

  it("refuses when only accounts were stored", () => {
    expect(builderSaveWouldEraseOffer({ assessment: { accounts: [{ id: "a1" }] } }, blank)).toBe(true);
  });

  it("refuses when only a company name was stored", () => {
    expect(builderSaveWouldEraseOffer({ contactInfo: { companyName: "Acme" } }, blank)).toBe(true);
  });

  it("allows normal edits", () => {
    // Removing one account.
    expect(builderSaveWouldEraseOffer(populated, {
      ...populated,
      assessment: { ...populated.assessment, accounts: [{ id: "a1" }] },
    })).toBe(false);
    // Removing every account but keeping the company.
    expect(builderSaveWouldEraseOffer(populated, {
      contactInfo: populated.contactInfo,
      assessment: { accounts: [] },
    })).toBe(false);
    // Renaming the company.
    expect(builderSaveWouldEraseOffer(populated, {
      contactInfo: { ...populated.contactInfo, companyName: "Acme Group" },
      assessment: populated.assessment,
    })).toBe(false);
    // Accounts kept on a bundled company only.
    expect(builderSaveWouldEraseOffer(populated, {
      contactInfo: blank.contactInfo,
      assessment: { accounts: [], companies: [{ name: "", accounts: [{ id: "a1" }] }] },
    })).toBe(false);
  });

  it("allows a brand-new offer (nothing stored)", () => {
    expect(builderSaveWouldEraseOffer({ kind: "bookkeeping", contactIds: ["c1"] }, blank)).toBe(false);
    expect(builderSaveWouldEraseOffer(null, blank)).toBe(false);
    expect(() => assertBuilderSaveKeepsOffer(undefined, blank)).not.toThrow();
  });

  it("treats a missing incoming blob as keeping the stored one", () => {
    expect(builderSaveWouldEraseOffer(populated, {})).toBe(false);
    expect(builderSaveWouldEraseOffer(populated, { assessment: blank.assessment })).toBe(false);
  });

  it("detects content", () => {
    expect(builderSnapshotHasContent(populated)).toBe(true);
    expect(builderSnapshotHasContent(blank)).toBe(false);
    expect(builderSnapshotHasContent({ contactInfo: "[redacted]" })).toBe(false);
  });
});
