import { beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToString } from "react-dom/server";

const mocks = vi.hoisted(() => ({
  autosave: vi.fn(),
  kind: vi.fn(),
  markSent: vi.fn(),
}));

vi.mock("next/link", () => ({ default: ({ children }: { children: unknown }) => children }));
vi.mock("lucide-react", () => ({
  Check: () => null,
  Copy: () => null,
  ExternalLink: () => null,
  MessageSquare: () => null,
  Send: () => null,
}));
vi.mock("./ProposalAppDemoHeader", () => ({ default: () => null }));
vi.mock("./MessageTemplateManager", () => ({ MessageTemplateManager: () => null }));
vi.mock("./ProposalContactInfoState", () => ({
  formatPersonName: (first: string, last: string) => `${first} ${last}`.trim(),
  resolvePrimaryContact: () => ({ firstName: "Ann", lastName: "Owner", email: "ann@acme.test" }),
  useProposalContactInfoDemoState: () => ({
    contactInfo: {
      companyName: "Acme",
      owners: [{ firstName: "Ann", lastName: "Owner", email: "ann@acme.test", phone: "" }],
    },
  }),
}));
vi.mock("@/lib/brands/context", () => ({ useBrand: () => ({ brand: { name: "Bookkeeping Co" } }) }));
vi.mock("../who/actions", () => ({ getOfferKindAction: (...args: unknown[]) => mocks.kind(...args) }));
vi.mock("../actions", () => ({ markQuoteSentAction: (...args: unknown[]) => mocks.markSent(...args) }));
vi.mock("./useOfferAutosave", () => ({ useOfferAutosave: (...args: unknown[]) => mocks.autosave(...args) }));

import ProposalCoverLetterDemo from "./ProposalCoverLetterDemo";

const LIVE = {
  state: "live",
  publishedAt: "2026-11-30T18:00:00.000Z",
  version: 1,
  clientUrl: "https://proposals.example/proposal/abc",
  staffUrl: "https://proposals.example/proposal/abc?internal=1",
};

function sendButtonHtml(html: string): string {
  const match = html.match(/<button[^>]*>Send from your mailbox<\/button>/);
  return match ? match[0] : "";
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.kind.mockResolvedValue(null);
  (globalThis as Record<string, unknown>).window = {
    location: { search: "?offer=q1" },
  };
});

describe("ProposalCoverLetterDemo live status", () => {
  it("shows Saving… with Send disabled before the first save lands", () => {
    mocks.autosave.mockReturnValue({
      live: null,
      phase: "idle",
      frozen: false,
      dirty: false,
      saveNow: () => {},
      refresh: () => {},
    });
    const html = renderToString(createElement(ProposalCoverLetterDemo));
    expect(mocks.autosave).toHaveBeenCalledWith("q1");
    expect(html).toContain("Saving…");
    expect(sendButtonHtml(html)).toMatch(/\sdisabled[\s=>]/);
  });

  it("shows the client link and enables Send as soon as the first save lands", () => {
    mocks.autosave.mockReturnValue({
      live: LIVE,
      phase: "idle",
      frozen: false,
      dirty: false,
      saveNow: () => {},
      refresh: () => {},
    });
    const html = renderToString(createElement(ProposalCoverLetterDemo));
    expect(html).toContain("https://proposals.example/proposal/abc");
    expect(html).not.toContain("Saving…");
    expect(sendButtonHtml(html)).not.toMatch(/\sdisabled[\s=>]/);
  });
});
