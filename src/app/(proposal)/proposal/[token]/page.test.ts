import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  HOURLY_PUBLIC_PROP_KEYS,
  PRIVATE_SENTINEL,
  sentinelBookkeepingSnapshot,
  sentinelCatalogRows,
  sentinelHourlySnapshot,
} from "@/lib/quotes/publicProposalSentinel";

const mocks = vi.hoisted(() => ({
  headersGet: vi.fn(),
  auth: vi.fn(),
  resolvePublicBrand: vi.fn(),
  getBrandAccessDecision: vi.fn(),
  getSchemaCapabilities: vi.fn(),
  quoteFindFirst: vi.fn(),
  quoteUpdateMany: vi.fn(),
  quoteRevisionFindFirst: vi.fn(),
  brandDiscountFindMany: vi.fn(),
  engagementFindFirst: vi.fn(),
  catalogServiceFindMany: vi.fn(),
  ensureQuoteEngagement: vi.fn(),
  supersede: vi.fn(),
}));

vi.mock("next/headers", () => ({
  headers: async () => ({ get: mocks.headersGet }),
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
}));
vi.mock("@/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/brands/resolve", () => ({ resolvePublicBrand: mocks.resolvePublicBrand }));
vi.mock("@/lib/brands/repository", () => ({ getBrandAccessDecision: mocks.getBrandAccessDecision }));
vi.mock("@/lib/database/schemaCapabilities", () => ({ getSchemaCapabilities: mocks.getSchemaCapabilities }));
vi.mock("@/lib/engagements/fromOffer", () => ({ ensureQuoteEngagement: mocks.ensureQuoteEngagement }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    quote: { findFirst: mocks.quoteFindFirst, updateMany: mocks.quoteUpdateMany },
    quoteRevision: { findFirst: mocks.quoteRevisionFindFirst },
    brandDiscount: { findMany: mocks.brandDiscountFindMany },
    engagement: { findFirst: mocks.engagementFindFirst },
    catalogService: { findMany: mocks.catalogServiceFindMany },
  },
}));

vi.mock("@/lib/quotes/sendExpiry", () => ({
  supersedeReplacedOnFirstSend: (...args: unknown[]) => mocks.supersede(...args),
}));

import PublicProposalPage from "./page";
import StaffVersionFollower, { shouldMountStaffVersionFollower } from "./StaffVersionFollower";

const brand = {
  id: "brand",
  slug: "firm",
  name: "Southwest",
  status: "ACTIVE",
  theme: { accentColor: "#d79b3b" },
  toolLinks: [],
};

function quoteRow(snapshot: unknown) {
  return {
    id: "quote",
    publishedSnapshotJson: snapshot,
    publishedAt: new Date("2026-01-01T00:00:00Z"),
    firstViewedAt: new Date("2026-01-02T00:00:00Z"),
    firstSentAt: new Date("2026-01-01T00:00:00Z"),
    sentAt: new Date("2026-01-01T00:00:00Z"),
    lastSentAt: new Date("2026-01-01T00:00:00Z"),
    status: "sent",
    offerCode: "OFF-1",
    engagementId: "eng",
    expiresAt: null,
    engagement: { signedAt: null },
  };
}

async function renderPage(snapshot: unknown) {
  mocks.headersGet.mockReturnValue("firm.example.test");
  mocks.resolvePublicBrand.mockResolvedValue(brand);
  mocks.getSchemaCapabilities.mockResolvedValue({
    quoteRevisions: true,
    quoteEngagement: true,
    proposalCatalog: true,
    catalogProductKind: true,
    proposalPackageDefaults: true,
    agreementTemplates: true,
  });
  mocks.quoteFindFirst.mockResolvedValue(quoteRow(snapshot));
  mocks.quoteRevisionFindFirst.mockResolvedValue({ snapshotJson: snapshot });
  mocks.brandDiscountFindMany.mockResolvedValue([]);
  mocks.engagementFindFirst.mockResolvedValue({
    status: "active",
    isTestProposal: false,
    signedAt: null,
    onboardingData: {},
    agreementText: "Public hourly agreement",
  });
  mocks.catalogServiceFindMany.mockResolvedValue(sentinelCatalogRows);
  return PublicProposalPage({
    params: Promise.resolve({ token: "token" }),
    searchParams: Promise.resolve({}),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
});

async function openOffer(search: { staffPreview?: string } = {}) {
  mocks.headersGet.mockReturnValue("firm.example.test");
  return PublicProposalPage({
    params: Promise.resolve({ token: "token" }),
    searchParams: Promise.resolve(search),
  });
}

describe("public proposal page lifecycle", () => {
  beforeEach(() => {
    mocks.auth.mockResolvedValue(null);
    mocks.getBrandAccessDecision.mockResolvedValue({ allowed: false });
  });

  it("public offer page notFound for a suspended brand", async () => {
    mocks.resolvePublicBrand.mockResolvedValue(null);
    await expect(openOffer()).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mocks.quoteFindFirst).not.toHaveBeenCalled();
  });

  it("public offer page notFound for a disabled domain", async () => {
    mocks.resolvePublicBrand.mockResolvedValue(null);
    await expect(openOffer()).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mocks.quoteFindFirst).not.toHaveBeenCalled();
  });

  it("public offer page shows the expired message for an expired unsigned quote", async () => {
    mocks.resolvePublicBrand.mockResolvedValue(brand);
    mocks.quoteFindFirst.mockResolvedValue({
      ...quoteRow(sentinelBookkeepingSnapshot()),
      expiresAt: new Date(0),
      engagement: { brandId: "brand", signedAt: null },
    });
    const result = (await openOffer()) as unknown as {
      props: { brandName: string; publicPath: string | null };
    };
    expect(result.props.brandName).toBe("Southwest");
    expect(result.props.publicPath).toBeNull();
  });

  it("public offer page links to the replacement for a superseded quote", async () => {
    mocks.resolvePublicBrand.mockResolvedValue(brand);
    mocks.quoteFindFirst
      .mockResolvedValueOnce({
        ...quoteRow(sentinelBookkeepingSnapshot()),
        expiresAt: new Date(0),
        engagement: { brandId: "brand", signedAt: null },
      })
      .mockResolvedValueOnce({ snapshotJson: { replacedByQuoteId: "new-quote" } })
      .mockResolvedValueOnce({ publicToken: "new-token", publishedAt: new Date() });
    const result = (await openOffer()) as unknown as {
      props: { brandName: string; publicPath: string | null };
    };
    expect(result.props.publicPath).toBe("/proposal/new-token");
  });

  it("public offer page shows the expired message when the replacement is unpublished", async () => {
    mocks.resolvePublicBrand.mockResolvedValue(brand);
    mocks.quoteFindFirst
      .mockResolvedValueOnce({
        ...quoteRow(sentinelBookkeepingSnapshot()),
        expiresAt: new Date(0),
        engagement: { brandId: "brand", signedAt: null },
      })
      .mockResolvedValueOnce({ snapshotJson: { replacedByQuoteId: "new-quote" } })
      .mockResolvedValueOnce({ publicToken: null, publishedAt: null });
    const result = (await openOffer()) as unknown as {
      props: { brandName: string; publicPath: string | null };
    };
    expect(result.props.publicPath).toBeNull();
  });

  it("public offer page renders an expired signed quote instead of redirecting to receipt", async () => {
    mocks.headersGet.mockReturnValue("firm.example.test");
    mocks.resolvePublicBrand.mockResolvedValue(brand);
    mocks.getSchemaCapabilities.mockResolvedValue({
      quoteRevisions: true,
      quoteEngagement: true,
      proposalCatalog: true,
      catalogProductKind: true,
      proposalPackageDefaults: true,
      agreementTemplates: true,
    });
    const snapshot = sentinelBookkeepingSnapshot();
    mocks.quoteFindFirst.mockResolvedValue({
      ...quoteRow(snapshot),
      expiresAt: new Date(0),
      engagement: { signedAt: new Date() },
    });
    mocks.quoteRevisionFindFirst.mockResolvedValue({ snapshotJson: snapshot });
    mocks.brandDiscountFindMany.mockResolvedValue([]);
    mocks.engagementFindFirst.mockResolvedValue({
      status: "SIGNED",
      isTestProposal: false,
      signedAt: new Date(),
      onboardingData: {},
      agreementText: "Stored agreement",
    });
    mocks.catalogServiceFindMany.mockResolvedValue(sentinelCatalogRows);
    // Signed-but-unpaid proposals stay payable after expiry: no redirect, no
    // view stamp (firstViewedAt was already set, and internal/self-heal writes
    // only run for unstamped unsigned views).
    const page = await PublicProposalPage({
      params: Promise.resolve({ token: "token" }),
      searchParams: Promise.resolve({}),
    });
    expect(page).toBeDefined();
    expect(mocks.quoteUpdateMany).not.toHaveBeenCalled();
  });

  it("public offer page notFound for a revoked token", async () => {
    mocks.resolvePublicBrand.mockResolvedValue(brand);
    mocks.quoteFindFirst.mockResolvedValue(null);
    await expect(openOffer()).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("paid-client first view on a completed quote writes no first-view/send stamps", async () => {
    mocks.headersGet.mockReturnValue("firm.example.test");
    mocks.resolvePublicBrand.mockResolvedValue(brand);
    mocks.getSchemaCapabilities.mockResolvedValue({
      quoteRevisions: true,
      quoteEngagement: true,
      proposalCatalog: true,
      catalogProductKind: true,
      proposalPackageDefaults: true,
      agreementTemplates: true,
    });
    const snapshot = sentinelBookkeepingSnapshot();
    mocks.quoteFindFirst.mockResolvedValue({
      ...quoteRow(snapshot),
      status: "completed",
      firstViewedAt: null,
      firstSentAt: null,
      sentAt: null,
      lastSentAt: null,
      engagement: { brandId: "brand", signedAt: new Date() },
    });
    mocks.quoteRevisionFindFirst.mockResolvedValue({ snapshotJson: snapshot });
    mocks.brandDiscountFindMany.mockResolvedValue([]);
    mocks.engagementFindFirst.mockResolvedValue({
      status: "SIGNED",
      isTestProposal: false,
      signedAt: new Date(),
      onboardingData: {},
      agreementText: "Stored agreement",
    });
    mocks.catalogServiceFindMany.mockResolvedValue(sentinelCatalogRows);
    // Completed quotes keep the origin/main stamps: no self-heal write even
    // though firstViewedAt was never set.
    const page = await PublicProposalPage({
      params: Promise.resolve({ token: "token" }),
      searchParams: Promise.resolve({}),
    });
    expect(page).toBeDefined();
    expect(mocks.quoteUpdateMany).not.toHaveBeenCalled();
  });

  it.each([
    ["accepted", { status: "accepted", engagement: { brandId: "brand", signedAt: null } }],
    ["signed", { status: "sent", engagement: { brandId: "brand", signedAt: new Date() } }],
    ["paid", { status: "paid", engagement: { brandId: "brand", signedAt: null } }],
  ])("never-viewed %s quote opened by the client writes nothing and never supersedes", async (_name, frozen) => {
    mocks.headersGet.mockReturnValue("firm.example.test");
    mocks.resolvePublicBrand.mockResolvedValue(brand);
    mocks.getSchemaCapabilities.mockResolvedValue({
      quoteRevisions: true,
      quoteEngagement: true,
      proposalCatalog: true,
      catalogProductKind: true,
      proposalPackageDefaults: true,
      agreementTemplates: true,
    });
    const snapshot = sentinelBookkeepingSnapshot();
    mocks.quoteFindFirst.mockResolvedValue({
      ...quoteRow(snapshot),
      ...frozen,
      firstViewedAt: null,
      firstSentAt: null,
      sentAt: null,
      lastSentAt: null,
    });
    mocks.quoteRevisionFindFirst.mockResolvedValue({ snapshotJson: snapshot });
    mocks.brandDiscountFindMany.mockResolvedValue([]);
    mocks.engagementFindFirst.mockResolvedValue({
      status: "active",
      isTestProposal: false,
      signedAt: null,
      onboardingData: {},
      agreementText: "Public hourly agreement",
    });
    mocks.catalogServiceFindMany.mockResolvedValue(sentinelCatalogRows);
    const page = await PublicProposalPage({
      params: Promise.resolve({ token: "token" }),
      searchParams: Promise.resolve({}),
    });
    expect(page).toBeDefined();
    expect(mocks.quoteUpdateMany).not.toHaveBeenCalled();
    expect(mocks.supersede).not.toHaveBeenCalled();
  });

  it.each([
    ["quote accepted with no engagement", { status: "accepted", engagement: null }],
    ["engagement accepted without signedAt", { status: "draft", engagement: { brandId: "brand", status: "accepted", signedAt: null } }],
    ["engagement signed without signedAt", { status: "draft", engagement: { brandId: "brand", status: "signed", signedAt: null } }],
    ["engagement onboarding fee PAID without signedAt", { status: "draft", engagement: { brandId: "brand", status: "active", signedAt: null, onboardingFeeStatus: "PAID" } }],
    ["engagement proposal accepted in onboardingData without signedAt", { status: "draft", engagement: { brandId: "brand", status: "active", signedAt: null, onboardingData: { proposalAcceptance: { acceptedAt: "2026-02-01T00:00:00.000Z" } } } }],
  ])("never-viewed %s quote opened by the client writes nothing and never supersedes", async (_name, frozen) => {
    mocks.headersGet.mockReturnValue("firm.example.test");
    mocks.resolvePublicBrand.mockResolvedValue(brand);
    mocks.getSchemaCapabilities.mockResolvedValue({
      quoteRevisions: true,
      quoteEngagement: true,
      proposalCatalog: true,
      catalogProductKind: true,
      proposalPackageDefaults: true,
      agreementTemplates: true,
    });
    const snapshot = sentinelBookkeepingSnapshot();
    mocks.quoteFindFirst.mockResolvedValue({
      ...quoteRow(snapshot),
      ...frozen,
      firstViewedAt: null,
      firstSentAt: null,
      sentAt: null,
      lastSentAt: null,
    });
    mocks.quoteRevisionFindFirst.mockResolvedValue({ snapshotJson: snapshot });
    mocks.brandDiscountFindMany.mockResolvedValue([]);
    mocks.engagementFindFirst.mockResolvedValue({
      status: "active",
      isTestProposal: false,
      signedAt: null,
      onboardingData: {},
      agreementText: "Public hourly agreement",
    });
    mocks.catalogServiceFindMany.mockResolvedValue(sentinelCatalogRows);
    const page = await PublicProposalPage({
      params: Promise.resolve({ token: "token" }),
      searchParams: Promise.resolve({}),
    });
    expect(page).toBeDefined();
    expect(mocks.quoteUpdateMany).not.toHaveBeenCalled();
    expect(mocks.supersede).not.toHaveBeenCalled();
  });

  it("first view on a live sent quote still stamps the origin/main self-heal fields", async () => {
    mocks.headersGet.mockReturnValue("firm.example.test");
    mocks.resolvePublicBrand.mockResolvedValue(brand);
    mocks.getSchemaCapabilities.mockResolvedValue({
      quoteRevisions: true,
      quoteEngagement: true,
      proposalCatalog: true,
      catalogProductKind: true,
      proposalPackageDefaults: true,
      agreementTemplates: true,
    });
    const snapshot = sentinelBookkeepingSnapshot();
    mocks.quoteFindFirst.mockResolvedValue({
      ...quoteRow(snapshot),
      status: "sent",
      firstViewedAt: null,
      engagement: { brandId: "brand", signedAt: null },
    });
    mocks.quoteRevisionFindFirst.mockResolvedValue({ snapshotJson: snapshot });
    mocks.brandDiscountFindMany.mockResolvedValue([]);
    mocks.engagementFindFirst.mockResolvedValue({
      status: "active",
      isTestProposal: false,
      signedAt: null,
      onboardingData: {},
      agreementText: "Public hourly agreement",
    });
    mocks.catalogServiceFindMany.mockResolvedValue(sentinelCatalogRows);
    mocks.quoteUpdateMany.mockResolvedValue({ count: 1 });
    const page = await PublicProposalPage({
      params: Promise.resolve({ token: "token" }),
      searchParams: Promise.resolve({}),
    });
    expect(page).toBeDefined();
    expect(mocks.quoteUpdateMany).toHaveBeenCalledTimes(1);
    // Already sent: the self-heal stamps the view but never re-supersedes.
    expect(mocks.supersede).not.toHaveBeenCalled();
  });

  it("staff preview does not revive a revoked token or suspended brand", async () => {
    mocks.auth.mockResolvedValue({
      user: { id: "staff", status: "ACTIVE", platformRole: "MEMBER" },
    });
    mocks.getBrandAccessDecision.mockResolvedValue({ allowed: true });
    mocks.resolvePublicBrand.mockResolvedValue(null);
    await expect(openOffer({ staffPreview: "1" })).rejects.toThrow("NEXT_NOT_FOUND");

    mocks.resolvePublicBrand.mockResolvedValue(brand);
    mocks.quoteFindFirst.mockResolvedValue(null);
    await expect(openOffer({ staffPreview: "1" })).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("first real view on a never-sent quote supersedes the replaced quote exactly once", async () => {
    mocks.headersGet.mockReturnValue("firm.example.test");
    mocks.resolvePublicBrand.mockResolvedValue(brand);
    mocks.getSchemaCapabilities.mockResolvedValue({
      quoteRevisions: true,
      quoteEngagement: true,
      proposalCatalog: true,
      catalogProductKind: true,
      proposalPackageDefaults: true,
      agreementTemplates: true,
    });
    const snapshot = sentinelBookkeepingSnapshot();
    mocks.quoteFindFirst.mockResolvedValue({
      ...quoteRow(snapshot),
      status: "draft",
      firstViewedAt: null,
      firstSentAt: null,
      sentAt: null,
      lastSentAt: null,
      engagement: { brandId: "brand", signedAt: null },
    });
    mocks.quoteRevisionFindFirst.mockResolvedValue({ snapshotJson: snapshot, version: 1 });
    mocks.brandDiscountFindMany.mockResolvedValue([]);
    mocks.engagementFindFirst.mockResolvedValue({
      status: "active",
      isTestProposal: false,
      signedAt: null,
      onboardingData: {},
      agreementText: "Public hourly agreement",
    });
    mocks.catalogServiceFindMany.mockResolvedValue(sentinelCatalogRows);
    mocks.quoteUpdateMany.mockResolvedValue({ count: 1 });
    const page = await PublicProposalPage({
      params: Promise.resolve({ token: "token" }),
      searchParams: Promise.resolve({}),
    });
    expect(page).toBeDefined();
    expect(mocks.quoteUpdateMany).toHaveBeenCalledTimes(1);
    expect(mocks.supersede).toHaveBeenCalledOnce();
    expect(mocks.supersede.mock.calls[0][0]).toMatchObject({
      brandId: "brand",
      quoteId: "quote",
      firstSentAtBefore: null,
    });
  });

  it("an internal staff view never triggers self-heal writes or supersede", async () => {
    mocks.headersGet.mockReturnValue("firm.example.test");
    mocks.resolvePublicBrand.mockResolvedValue(brand);
    mocks.getSchemaCapabilities.mockResolvedValue({
      quoteRevisions: true,
      quoteEngagement: true,
      proposalCatalog: true,
      catalogProductKind: true,
      proposalPackageDefaults: true,
      agreementTemplates: true,
    });
    const snapshot = sentinelBookkeepingSnapshot();
    mocks.quoteFindFirst.mockResolvedValue({
      ...quoteRow(snapshot),
      status: "draft",
      firstViewedAt: null,
      firstSentAt: null,
      sentAt: null,
      lastSentAt: null,
      engagement: { brandId: "brand", signedAt: null },
    });
    mocks.quoteRevisionFindFirst.mockResolvedValue({ snapshotJson: snapshot, version: 1 });
    mocks.brandDiscountFindMany.mockResolvedValue([]);
    mocks.engagementFindFirst.mockResolvedValue({
      status: "active",
      isTestProposal: false,
      signedAt: null,
      onboardingData: {},
      agreementText: "Public hourly agreement",
    });
    mocks.catalogServiceFindMany.mockResolvedValue(sentinelCatalogRows);
    const page = await PublicProposalPage({
      params: Promise.resolve({ token: "token" }),
      searchParams: Promise.resolve({ internal: "1" }),
    });
    expect(page).toBeDefined();
    expect(mocks.quoteUpdateMany).not.toHaveBeenCalled();
    expect(mocks.supersede).not.toHaveBeenCalled();
  });

  it("mounts the staff follower only for internal viewers; client pages never poll", async () => {
    async function renderWith(search: Record<string, string>, cookie: string | null) {
      mocks.headersGet.mockImplementation((name: string) => {
        if (name === "cookie") return cookie;
        if (name === "x-hostname") return "firm.example.test";
        return null;
      });
      mocks.resolvePublicBrand.mockResolvedValue(brand);
      mocks.getSchemaCapabilities.mockResolvedValue({
        quoteRevisions: true,
        quoteEngagement: true,
        proposalCatalog: true,
        catalogProductKind: true,
        proposalPackageDefaults: true,
        agreementTemplates: true,
      });
      const snapshot = sentinelBookkeepingSnapshot();
      mocks.quoteFindFirst.mockResolvedValue(quoteRow(snapshot));
      mocks.quoteRevisionFindFirst.mockResolvedValue({ snapshotJson: snapshot, version: 2 });
      mocks.brandDiscountFindMany.mockResolvedValue([]);
      mocks.engagementFindFirst.mockResolvedValue({
        status: "active",
        isTestProposal: false,
        signedAt: null,
        onboardingData: {},
        agreementText: "Public hourly agreement",
      });
      mocks.catalogServiceFindMany.mockResolvedValue(sentinelCatalogRows);
      return PublicProposalPage({
        params: Promise.resolve({ token: "token" }),
        searchParams: Promise.resolve(search),
      });
    }
    const plain = await renderWith({}, null) as { props: { children?: unknown } };
    expect(findInTree(plain, StaffVersionFollower)).toBeNull();

    const viaQuery = await renderWith({ internal: "1" }, null);
    const followerByQuery = findInTree(viaQuery, StaffVersionFollower) as { props: Record<string, unknown> };
    expect(followerByQuery).not.toBeNull();
    expect(followerByQuery.props).toMatchObject({ token: "token", initialVersion: 2 });

    const viaCookie = await renderWith({}, "swapp_internal_viewer=1");
    expect(findInTree(viaCookie, StaffVersionFollower)).not.toBeNull();
  });
});

function findInTree(element: unknown, type: unknown): unknown {
  if (!element || typeof element !== "object") return null;
  if ((element as { type?: unknown }).type === type) return element;
  const children = (element as { props?: { children?: unknown } }).props?.children;
  if (Array.isArray(children)) {
    for (const child of children) {
      const found = findInTree(child, type);
      if (found) return found;
    }
    return null;
  }
  return children ? findInTree(children, type) : null;
}

describe("staff version follower mount gate", () => {
  it("mounts on the query marker or the cookie, never otherwise", () => {
    expect(shouldMountStaffVersionFollower({ internalParam: "1", cookieHeader: null })).toBe(true);
    expect(shouldMountStaffVersionFollower({ internalParam: undefined, cookieHeader: "swapp_internal_viewer=1" })).toBe(true);
    expect(shouldMountStaffVersionFollower({ internalParam: undefined, cookieHeader: null })).toBe(false);
    expect(shouldMountStaffVersionFollower({ internalParam: "0", cookieHeader: "other=1" })).toBe(false);
  });
});

describe("public proposal page RSC payload", () => {
  it("bookkeeping public page RSC props omit sentinel internals", async () => {
    const el = await renderPage(sentinelBookkeepingSnapshot()) as { props: Record<string, unknown> };
    expect(JSON.stringify(el.props)).not.toContain(PRIVATE_SENTINEL);
    expect(el.props.publicProposal).toEqual(expect.objectContaining({
      contactInfo: expect.objectContaining({
        primaryContact: expect.objectContaining({ email: "alex@example.test" }),
      }),
    }));
  });

  it("hourly public page RSC props omit sentinel internals", async () => {
    const el = await renderPage(sentinelHourlySnapshot()) as { props: Record<string, unknown> };
    expect(JSON.stringify(el.props)).not.toContain(PRIVATE_SENTINEL);
    expect(el.props.contact).toEqual({ name: "Alex Example", email: "alex@example.test" });
    expect(Object.keys(el.props).sort()).toEqual([...HOURLY_PUBLIC_PROP_KEYS].sort());
  });

  it("bookkeeping public page does not pass Partial assessment keys outside the DTO", async () => {
    const el = await renderPage(sentinelBookkeepingSnapshot()) as { props: Record<string, unknown> };
    expect(el.props.publicProposal).toBeDefined();
    expect(el.props).not.toHaveProperty("initialAssessment");
    expect(el.props).not.toHaveProperty("initialContactInfo");
    expect(el.props).not.toHaveProperty("publishedPricing");
    expect(el.props.live).toBe(true);
  });
});
