import { beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToString } from "react-dom/server";

const mocks = vi.hoisted(() => ({
  autosave: vi.fn(),
  searchParams: vi.fn(),
  router: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: (...args: unknown[]) => mocks.router(...args),
  useSearchParams: (...args: unknown[]) => mocks.searchParams(...args),
}));
vi.mock("lucide-react", () => ({
  Check: () => null,
  Copy: () => null,
  ExternalLink: () => null,
  LogOut: () => null,
  Save: () => null,
}));
vi.mock("./ProposalAppDemoStepper", () => ({ default: () => null }));
vi.mock("@/components/Modal", () => ({ Modal: () => null }));
vi.mock("./ProposalBuilderStorage", () => ({
  CONTACT_INFO_STORAGE_KEY: "contact",
  readProposalBuilderLocalState: () => ({}),
  subscribeToProposalBuilderState: () => () => {},
}));
vi.mock("./ProposalContactInfoState", () => ({
  formatPersonName: () => "",
  resolvePrimaryContact: () => ({}),
}));
vi.mock("../who/actions", () => ({ getOfferBuilderContextAction: vi.fn(async () => null) }));
vi.mock("./offerBuilderSave", () => ({ saveOfferBuilderNow: vi.fn(async () => {}) }));
vi.mock("./useOfferAutosave", () => ({ useOfferAutosave: (...args: unknown[]) => mocks.autosave(...args) }));

import ProposalAppDemoHeader from "./ProposalAppDemoHeader";

const LIVE = {
  state: "live",
  publishedAt: "2026-11-30T18:00:00.000Z",
  version: 1,
  clientUrl: "https://proposals.example/proposal/abc",
  staffUrl: "https://proposals.example/proposal/abc?internal=1",
};

function snapshot(live: unknown, frozen: boolean) {
  return {
    live,
    phase: "idle",
    frozen,
    dirty: false,
    saveNow: () => {},
    refresh: () => {},
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.router.mockReturnValue({ push: vi.fn() });
  mocks.searchParams.mockReturnValue({ get: (key: string) => (key === "offer" ? "q1" : null) });
});

describe("ProposalAppDemoHeader link buttons", () => {
  it("shows Saving… and disabled buttons before the first save", () => {
    mocks.autosave.mockReturnValue(snapshot(null, false));
    const html = renderToString(createElement(ProposalAppDemoHeader, { currentStep: "cover" }));
    expect(html).toContain("Saving…");
    expect(html).not.toContain("Locked — no proposal link");
    const buttons = html.match(/<button[^>]*>Saving…<\/button>/g) ?? [];
    expect(buttons.length).toBeGreaterThanOrEqual(1);
    expect(buttons.every((button) => /\sdisabled[\s=>]/.test(button))).toBe(true);
  });

  it("shows the frozen label and disabled buttons on a frozen quote with no link", () => {
    mocks.autosave.mockReturnValue(
      snapshot({ state: "frozen", clientUrl: null, staffUrl: null }, true),
    );
    const html = renderToString(createElement(ProposalAppDemoHeader, { currentStep: "cover" }));
    expect(html).toContain("Locked — no proposal link");
    expect(html).not.toContain("Saving…");
    expect(html).not.toContain("Open proposal");
    // Both link buttons stay disabled.
    const openButton = html.match(/<button[^>]*>Locked — no proposal link<\/button>/g) ?? [];
    expect(openButton.length).toBeGreaterThanOrEqual(1);
    expect(openButton.every((button) => /\sdisabled[\s=>]/.test(button))).toBe(true);
  });

  it("opens links once live", () => {
    mocks.autosave.mockReturnValue(snapshot(LIVE, false));
    const html = renderToString(createElement(ProposalAppDemoHeader, { currentStep: "cover" }));
    expect(html).toContain("Open proposal");
    expect(html).not.toContain("Saving…");
    expect(html).not.toContain("Locked — no proposal link");
  });
});
