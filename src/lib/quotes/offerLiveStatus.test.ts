import { describe, expect, it } from "vitest";
import {
  buildProposalUrls,
  canonicalizeSnapshot,
  snapshotsDiffer,
} from "./offerLiveStatus";

describe("offerLiveStatus canonical compare", () => {
  it("ignores key order", () => {
    expect(
      snapshotsDiffer({ a: 1, b: { c: 2, d: 3 } }, { b: { d: 3, c: 2 }, a: 1 }),
    ).toBe(false);
  });

  it("an unchanged save after publish reports draftDiffers=false", () => {
    const draft = { kind: "consulting", assessment: { tier: "a" }, pricing: { total: 5 } };
    const published = JSON.parse(JSON.stringify(draft)) as unknown;
    expect(snapshotsDiffer(draft, published)).toBe(false);
  });

  it("ignores exactly the publish/send-managed keys", () => {
    const draft = { kind: "consulting", proposalPromoExpiresAt: "2026-02-01T00:00:00.000Z" };
    const published = {
      kind: "consulting",
      proposalPromoExpiresAt: null,
      proposalSendClaim: { id: "claim", state: "sent" },
    };
    expect(snapshotsDiffer(draft, published)).toBe(false);
    expect(snapshotsDiffer({ ...draft, assessment: { tier: "b" } }, published)).toBe(true);
  });

  it("still compares staff-written validity and replace-link keys", () => {
    expect(
      snapshotsDiffer({ proposalValidityDays: 30 }, { proposalValidityDays: 14 }),
    ).toBe(true);
    expect(
      snapshotsDiffer({ replacesQuoteId: "old" }, { replacesQuoteId: "other" }),
    ).toBe(true);
    expect(
      snapshotsDiffer({ replacedByQuoteId: "new" }, {}),
    ).toBe(true);
  });

  it("canonicalize is stable for nested structures", () => {
    expect(canonicalizeSnapshot({ b: [3, 2], a: 1 })).toBe(
      canonicalizeSnapshot({ a: 1, b: [3, 2] }),
    );
  });

  it("builds client and staff urls from the brand origin", () => {
    expect(buildProposalUrls("https://firm.example.test/", "tok 1")).toEqual({
      clientUrl: "https://firm.example.test/proposal/tok%201",
      staffUrl: "https://firm.example.test/proposal/tok%201?internal=1",
    });
  });
});
