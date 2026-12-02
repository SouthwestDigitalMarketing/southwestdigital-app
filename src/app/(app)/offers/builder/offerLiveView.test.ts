import { describe, expect, it } from "vitest";
import {
  autosaveIndicatorText,
  clientProposalPath,
  clientUrlFromStatus,
  finalizeStatusLine,
  formatClientSeenDate,
  hasLiveUrls,
  offerPreviewRedirectTarget,
  shouldShowUpdateButton,
  staffProposalPath,
  staffUrlFromStatus,
  unlinkedButtonLabel,
} from "./offerLiveView";
import type { OfferLiveStatus } from "@/lib/quotes/offerLiveStatus";

const LIVE: OfferLiveStatus = {
  state: "live",
  publishedAt: "2026-11-30T18:00:00.000Z",
  version: 1,
  clientUrl: "https://proposals.example/proposal/abc",
  staffUrl: "https://proposals.example/proposal/abc?internal=1",
};

const SENT_BEHIND: OfferLiveStatus = {
  state: "sent",
  publishedAt: "2026-11-30T18:00:00.000Z",
  version: 3,
  clientUrl: "https://proposals.example/proposal/abc",
  staffUrl: "https://proposals.example/proposal/abc?internal=1",
  firstSentAt: "2026-11-29T18:00:00.000Z",
  draftDiffers: true,
};

const SENT_CURRENT: OfferLiveStatus = { ...SENT_BEHIND, draftDiffers: false };

describe("offer live links", () => {
  it("returns null links before the first server save", () => {
    expect(clientUrlFromStatus(null)).toBeNull();
    expect(staffUrlFromStatus(null)).toBeNull();
    expect(clientUrlFromStatus({ state: "new" })).toBeNull();
    expect(staffUrlFromStatus({ state: "new" })).toBeNull();
    expect(hasLiveUrls(null)).toBe(false);
    expect(hasLiveUrls({ state: "new" })).toBe(false);
  });

  it("returns the client and staff urls once live or sent", () => {
    expect(clientUrlFromStatus(LIVE)).toBe("https://proposals.example/proposal/abc");
    expect(staffUrlFromStatus(LIVE)).toBe("https://proposals.example/proposal/abc?internal=1");
    expect(clientUrlFromStatus(SENT_BEHIND)).toContain("/proposal/abc");
    expect(staffUrlFromStatus(SENT_BEHIND)).toContain("?internal=1");
    expect(hasLiveUrls(LIVE)).toBe(true);
    expect(hasLiveUrls(SENT_CURRENT)).toBe(true);
  });

  it("passes frozen urls through (may be null) for the Locked state", () => {
    expect(clientUrlFromStatus({ state: "frozen", clientUrl: null, staffUrl: null })).toBeNull();
    expect(
      staffUrlFromStatus({
        state: "frozen",
        clientUrl: "https://proposals.example/proposal/abc",
        staffUrl: "https://proposals.example/proposal/abc?internal=1",
      }),
    ).toContain("?internal=1");
  });

  it("builds staff and client paths from a token", () => {
    expect(staffProposalPath("abc")).toBe("/proposal/abc?internal=1");
    expect(clientProposalPath("abc")).toBe("/proposal/abc");
  });
});

describe("finalize status line", () => {
  it("shows Saving… before the first server save", () => {
    expect(finalizeStatusLine(null)).toBe("Saving…");
    expect(finalizeStatusLine({ state: "new" })).toBe("Saving…");
  });

  it("shows the live line for unsent quotes", () => {
    expect(finalizeStatusLine(LIVE)).toBe("Live — the client link shows every change");
  });

  it("shows the sent line with the Chicago date and time", () => {
    const line = finalizeStatusLine(SENT_BEHIND);
    expect(line).toContain("Sent — client sees the version from ");
    expect(line).toContain("November 30, 2026");
    // 18:00 UTC is noon in Chicago (CST, late November).
    expect(line).toContain("12:00 PM");
  });

  it("shows Locked for frozen quotes", () => {
    expect(finalizeStatusLine({ state: "frozen", clientUrl: null, staffUrl: null })).toBe("Locked");
  });
});

describe("formatClientSeenDate", () => {
  it("falls back to a dateless label for missing or invalid timestamps", () => {
    expect(formatClientSeenDate(null)).toBe("the sent version");
    expect(formatClientSeenDate("not-a-date")).toBe("the sent version");
  });
});

describe("update button visibility", () => {
  it("shows only when sent and the draft differs", () => {
    expect(shouldShowUpdateButton(null)).toBe(false);
    expect(shouldShowUpdateButton({ state: "new" })).toBe(false);
    expect(shouldShowUpdateButton(LIVE)).toBe(false);
    expect(shouldShowUpdateButton(SENT_CURRENT)).toBe(false);
    expect(shouldShowUpdateButton(SENT_BEHIND)).toBe(true);
    expect(shouldShowUpdateButton({ state: "frozen", clientUrl: null, staffUrl: null })).toBe(false);
  });
});

describe("autosave indicator", () => {
  it("is quiet when idle and single-line otherwise", () => {
    expect(autosaveIndicatorText("idle")).toBe("");
    expect(autosaveIndicatorText("saving")).toBe("Saving…");
    expect(autosaveIndicatorText("retrying")).toBe("Not saved — retrying");
  });

  it("shows unsaved changes while dirty and idle", () => {
    expect(autosaveIndicatorText("idle", true)).toBe("Unsaved changes");
    expect(autosaveIndicatorText("saving", true)).toBe("Saving…");
  });
});

describe("unlinked header button label", () => {
  it("shows Saving… while a save may still land", () => {
    expect(unlinkedButtonLabel(null, false)).toBe("Saving…");
    expect(unlinkedButtonLabel({ state: "new" }, false)).toBe("Saving…");
    expect(unlinkedButtonLabel(LIVE, false)).toBe("Saving…");
  });

  it("shows the frozen label when no link will ever come", () => {
    expect(unlinkedButtonLabel(null, true)).toBe("Locked — no proposal link");
    expect(unlinkedButtonLabel({ state: "new" }, true)).toBe("Locked — no proposal link");
    expect(unlinkedButtonLabel({ state: "frozen", clientUrl: null, staffUrl: null }, false)).toBe(
      "Locked — no proposal link",
    );
  });
});

describe("offer-preview redirect target", () => {
  it("sends a known token to its staff link and anything else to /offers", () => {
    expect(offerPreviewRedirectTarget("abc")).toBe("/proposal/abc?internal=1");
    expect(offerPreviewRedirectTarget(null)).toBe("/offers");
    expect(offerPreviewRedirectTarget(undefined)).toBe("/offers");
    expect(offerPreviewRedirectTarget("")).toBe("/offers");
  });
});
