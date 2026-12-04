import { describe, expect, it } from "vitest";
import {
  offerListTab,
  offerMoneyTotals,
  offerOpenTarget,
  offerWasAccepted,
  parseOfferTab,
  type OfferTabInput,
} from "./offerTabs";

const at = new Date("2026-11-01T12:00:00Z");
const base = (overrides: Partial<OfferTabInput> = {}): OfferTabInput => ({
  status: "draft",
  publishedAt: null,
  firstSentAt: null,
  engagement: null,
  ...overrides,
});
const engagement = (overrides: Partial<NonNullable<OfferTabInput["engagement"]>> = {}) => ({
  status: "DRAFT",
  signedAt: null,
  onboardingFeeStatus: "REQUIRED",
  onboardingData: null,
  ...overrides,
});

describe("offerListTab", () => {
  it("puts a never-published draft in Drafts", () => {
    expect(offerListTab(base())).toBe("drafts");
  });

  it("puts a published-but-unsent offer with status draft in Waiting", () => {
    expect(offerListTab(base({ publishedAt: at }))).toBe("waiting");
  });

  it("puts a draft-status offer with a first send in Waiting", () => {
    expect(offerListTab(base({ firstSentAt: at }))).toBe("waiting");
  });

  it("puts sent offers in Waiting", () => {
    expect(offerListTab(base({ status: "sent", publishedAt: at, firstSentAt: at }))).toBe("waiting");
  });

  it("puts accepted and completed statuses in Accepted", () => {
    expect(offerListTab(base({ status: "accepted", publishedAt: at }))).toBe("accepted");
    expect(offerListTab(base({ status: "completed", publishedAt: at }))).toBe("accepted");
  });

  it("puts a signed engagement in Accepted even while status says sent", () => {
    expect(
      offerListTab(base({ status: "sent", publishedAt: at, engagement: engagement({ signedAt: at }) })),
    ).toBe("accepted");
  });

  it("puts a paid engagement in Accepted", () => {
    expect(
      offerListTab(base({ status: "sent", publishedAt: at, engagement: engagement({ onboardingFeeStatus: "PAID" }) })),
    ).toBe("accepted");
  });

  it("treats a recorded proposal acceptance as accepted", () => {
    const input = base({
      status: "sent",
      publishedAt: at,
      engagement: engagement({ onboardingData: { proposalAcceptance: { acceptedAt: at.toISOString() } } }),
    });
    expect(offerListTab(input)).toBe("accepted");
  });

  it("does not treat a waived fee alone as accepted", () => {
    expect(
      offerListTab(base({ status: "sent", publishedAt: at, engagement: engagement({ onboardingFeeStatus: "WAIVED" }) })),
    ).toBe("waiting");
  });

  it("puts archived and rejected offers in Archived, even when signed", () => {
    expect(offerListTab(base({ status: "archived" }))).toBe("archived");
    expect(offerListTab(base({ status: "rejected", publishedAt: at }))).toBe("archived");
    expect(offerListTab(base({ status: "archived", engagement: engagement({ signedAt: at }) }))).toBe("archived");
    expect(offerWasAccepted(base({ status: "archived", engagement: engagement({ signedAt: at }) }))).toBe(true);
  });
});

describe("parseOfferTab", () => {
  it("defaults to overview", () => {
    expect(parseOfferTab({})).toBe("overview");
    expect(parseOfferTab({ tab: "nope" })).toBe("overview");
  });

  it("accepts explicit tabs", () => {
    expect(parseOfferTab({ tab: "drafts" })).toBe("drafts");
    expect(parseOfferTab({ tab: "archived", status: "draft" })).toBe("archived");
  });

  it("maps old links onto tabs", () => {
    expect(parseOfferTab({ archived: "1" })).toBe("archived");
    expect(parseOfferTab({ status: "sent" })).toBe("waiting");
    expect(parseOfferTab({ status: "completed" })).toBe("accepted");
    expect(parseOfferTab({ bucket: "draft" })).toBe("drafts");
  });
});

describe("offerOpenTarget", () => {
  const input = {
    id: "q1",
    kind: "bookkeeping",
    snapshot: {},
    publicToken: "tok",
    frozen: false,
  };

  it("opens published offers in staff preview in a new tab", () => {
    expect(offerOpenTarget({ ...input, stage: "READY" })).toEqual({
      href: "/proposal/tok?staffPreview=1",
      newTab: true,
    });
    expect(offerOpenTarget({ ...input, stage: "SIGNED", frozen: true }).href).toBe("/proposal/tok?staffPreview=1");
  });

  it("opens drafts in the editor, even with a token", () => {
    const target = offerOpenTarget({ ...input, stage: "DRAFT" });
    expect(target.newTab).toBe(false);
    expect(target.href).not.toContain("/proposal/");
    expect(target.href).toContain("q1");
  });

  it("opens frozen offers without a public link on the record page", () => {
    expect(offerOpenTarget({ ...input, publicToken: null, stage: "SIGNED", frozen: true })).toEqual({
      href: "/offers/q1",
      newTab: false,
    });
  });
});

describe("offerMoneyTotals", () => {
  it("prefers the pricing snapshot", () => {
    expect(
      offerMoneyTotals({
        snapshotJson: { pricing: { maintain: { monthly: 450, totalOneTime: 900 } } },
        lineItems: [{ amount: 10, billingType: "RECURRING" }],
        totalRecurring: 1,
        totalOneTime: 1,
      }),
    ).toEqual({ monthly: 450, oneTime: 900 });
  });

  it("falls back to line items, then stored totals", () => {
    expect(
      offerMoneyTotals({
        snapshotJson: {},
        lineItems: [
          { amount: "100", billingType: "recurring" },
          { amount: 50, billingType: "RECURRING" },
        ],
        totalRecurring: 1,
        totalOneTime: "300",
      }),
    ).toEqual({ monthly: 150, oneTime: 300 });
  });
});
