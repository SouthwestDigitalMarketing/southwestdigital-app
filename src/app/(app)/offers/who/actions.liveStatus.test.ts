import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  staff: vi.fn(),
  quoteFindFirst: vi.fn(),
  revisionFindFirst: vi.fn(),
  discountFindMany: vi.fn(),
  revalidate: vi.fn(),
  lock: vi.fn(),
  txQuoteFindFirst: vi.fn(),
  txQuoteUpdate: vi.fn(),
  txQuoteCount: vi.fn(),
  txQuoteClientCreate: vi.fn(),
  txQuoteClientUpdate: vi.fn(),
  txRevisionFindFirst: vi.fn(),
  txRevisionCreate: vi.fn(),
  txRevisionUpdate: vi.fn(),
  txRevisionUpdateMany: vi.fn(),
  origin: vi.fn(),
  capabilities: vi.fn(),
  supersede: vi.fn(),
  Conflict: class extends Error {},
}));

vi.mock("@/lib/quotes/access", () => ({ requireQuoteStaffOrThrow: mocks.staff }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    quote: { findFirst: mocks.quoteFindFirst },
    quoteRevision: { findFirst: mocks.revisionFindFirst },
    brandDiscount: { findMany: mocks.discountFindMany },
    $transaction: (fn: (tx: unknown) => unknown) =>
      fn({
        quote: { findFirst: mocks.txQuoteFindFirst, update: mocks.txQuoteUpdate, count: mocks.txQuoteCount },
        quoteClient: { create: mocks.txQuoteClientCreate, update: mocks.txQuoteClientUpdate },
        quoteRevision: {
          findFirst: mocks.txRevisionFindFirst,
          create: mocks.txRevisionCreate,
          update: mocks.txRevisionUpdate,
          updateMany: mocks.txRevisionUpdateMany,
        },
      }),
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidate }));
vi.mock("@/lib/quotes/materializeProposalCatalog", () => ({
  materializeProposalCatalog: vi.fn(async (_brandId: string, value: unknown) => value),
}));
vi.mock("@/lib/agreements/materialize", () => ({
  materializeAgreementTemplate: vi.fn(async (_brandId: string, value: unknown) => value),
}));
vi.mock("@/lib/engagements/fromOffer", () => ({ ensureQuoteEngagement: vi.fn() }));
vi.mock("@/lib/database/schemaCapabilities", () => ({
  getSchemaCapabilities: (...args: unknown[]) => mocks.capabilities(...args),
}));
vi.mock("@/lib/quotes/mutationLock", () => ({
  lockQuoteMutation: (...args: unknown[]) => mocks.lock(...args),
  QuoteMutationConflictError: mocks.Conflict,
}));
vi.mock("@/lib/quotes/acceptedCopy", () => ({
  resolveBrandProposalOrigin: (...args: unknown[]) => mocks.origin(...args),
}));
vi.mock("@/lib/quotes/clientInfo", () => ({
  quoteClientDetailsFromSnapshot: vi.fn(() => ({ name: "Acme", email: "a@acme.test", company: "Acme" })),
  quoteContactSummaryFromSnapshot: vi.fn(() => ({ contactId: null })),
}));
vi.mock("@/lib/quotes/supersedeReplaced", () => ({
  supersedeReplacedQuoteOnWrite: (...args: unknown[]) => mocks.supersede(...args),
}));

import {
  getOfferLiveStatusAction,
  publishOfferChangesAction,
  saveOfferBuilderStateAction,
} from "./actions";

const SENT_AT = new Date("2026-02-01T00:00:00.000Z");
const PUBLISHED_AT = new Date("2026-01-15T00:00:00.000Z");

function draftSnapshot() {
  return {
    kind: "consulting",
    contactInfo: { primary: "Acme" },
    assessment: { tier: "a" },
    pricing: { total: 5 },
  };
}

function existingRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "quote",
    kind: "consulting",
    status: "draft",
    clientId: "client",
    client: { name: "Acme", email: "a@acme.test", company: "Acme" },
    snapshotJson: draftSnapshot(),
    publishedSnapshotJson: null,
    publicToken: null,
    publishedAt: null,
    firstSentAt: null,
    engagement: null,
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.staff.mockResolvedValue({ brand: { id: "brand" }, dataContext: {} });
  mocks.capabilities.mockResolvedValue({ quoteRevisions: true, quoteEngagement: false });
  mocks.origin.mockResolvedValue({ origin: "https://firm.example.test", allowedHosts: ["firm.example.test"] });
  mocks.lock.mockResolvedValue({});
  // By default the locked re-read sees the same row as the pre-tx read (no
  // interleaving). Interleaving tests override this per test.
  mocks.txQuoteFindFirst.mockImplementation(async () => {
    const results = mocks.quoteFindFirst.mock.results;
    const last = results[results.length - 1];
    return last && last.type === "return" ? await last.value : null;
  });
  mocks.txQuoteCount.mockResolvedValue(1);
  mocks.txQuoteClientUpdate.mockResolvedValue({ id: "client" });
  mocks.txRevisionFindFirst.mockResolvedValue(null);
  mocks.revisionFindFirst.mockResolvedValue(null);
  mocks.discountFindMany.mockResolvedValue([]);
});

describe("saveOfferBuilderStateAction pre-send save", () => {
  it("publishes on first save: token, published == draft, revision 1, no expiry/promo, no supersede", async () => {
    mocks.quoteFindFirst.mockResolvedValue(existingRow());
    const status = await saveOfferBuilderStateAction("quote", { assessment: { tier: "a" } });

    expect(status.state).toBe("live");
    const live = status as { state: "live"; publishedAt: string; version: number; clientUrl: string; staffUrl: string };
    expect(live.version).toBe(1);
    expect(typeof live.publishedAt).toBe("string");
    expect(mocks.txQuoteUpdate).toHaveBeenCalledOnce();
    const data = mocks.txQuoteUpdate.mock.calls[0][0].data as Record<string, unknown>;
    expect(typeof data.publicToken).toBe("string");
    expect(data.publishedSnapshotJson).toEqual(data.snapshotJson);
    expect(data).not.toHaveProperty("expiresAt");
    expect(data.snapshotJson).not.toHaveProperty("proposalPromoExpiresAt");
    expect(mocks.txRevisionCreate).toHaveBeenCalledOnce();
    expect(mocks.txRevisionCreate.mock.calls[0][0].data.version).toBe(1);
    expect(mocks.supersede).not.toHaveBeenCalled();
    expect(live.clientUrl).toBe(`https://firm.example.test/proposal/${data.publicToken}`);
    expect(live.staffUrl).toBe(`${live.clientUrl}?internal=1`);
  });

  it("second pre-send save updates the latest revision in place (no new revision)", async () => {
    mocks.quoteFindFirst.mockResolvedValue(existingRow({
      publicToken: "tok",
      publishedAt: PUBLISHED_AT,
      publishedSnapshotJson: draftSnapshot(),
    }));
    mocks.txRevisionFindFirst.mockResolvedValue({ id: "rev1", version: 1 });
    const status = await saveOfferBuilderStateAction("quote", { assessment: { tier: "b" } });

    expect(status).toMatchObject({ state: "live", version: 1 });
    expect(mocks.txRevisionCreate).not.toHaveBeenCalled();
    expect(mocks.txRevisionUpdate).toHaveBeenCalledOnce();
    expect(mocks.txRevisionUpdate.mock.calls[0][0]).toMatchObject({ where: { id: "rev1" } });
    expect(mocks.txRevisionUpdate.mock.calls[0][0].data).toHaveProperty("publishedAt");
    const data = mocks.txQuoteUpdate.mock.calls[0][0].data as Record<string, unknown>;
    expect(data.publicToken).toBe("tok");
    expect(data).not.toHaveProperty("expiresAt");
    expect(mocks.supersede).not.toHaveBeenCalled();
  });
});

describe("saveOfferBuilderStateAction sent save", () => {
  function sentRow(snapshot: unknown, published: unknown) {
    return existingRow({
      status: "sent",
      firstSentAt: SENT_AT,
      publishedAt: PUBLISHED_AT,
      publicToken: "tok",
      snapshotJson: snapshot,
      publishedSnapshotJson: published,
    });
  }

  it("writes draft only; unchanged save reports draftDiffers=false", async () => {
    const snapshot = draftSnapshot();
    mocks.quoteFindFirst.mockResolvedValue(sentRow(snapshot, JSON.parse(JSON.stringify(snapshot))));
    mocks.revisionFindFirst.mockResolvedValue({ version: 2, snapshotJson: snapshot });
    const status = await saveOfferBuilderStateAction("quote", { assessment: { tier: "a" } });

    expect(status).toMatchObject({
      state: "sent",
      version: 2,
      publishedAt: PUBLISHED_AT.toISOString(),
      firstSentAt: SENT_AT.toISOString(),
      draftDiffers: false,
    });
    const data = mocks.txQuoteUpdate.mock.calls[0][0].data as Record<string, unknown>;
    expect(data).toHaveProperty("snapshotJson");
    expect(data).not.toHaveProperty("publishedSnapshotJson");
    expect(data).not.toHaveProperty("publishedAt");
    expect(data).not.toHaveProperty("expiresAt");
    expect(mocks.txRevisionCreate).not.toHaveBeenCalled();
  });

  it("edited draft reports draftDiffers=true", async () => {
    const published = draftSnapshot();
    mocks.quoteFindFirst.mockResolvedValue(sentRow(draftSnapshot(), published));
    mocks.revisionFindFirst.mockResolvedValue({ version: 2, snapshotJson: published });
    const status = await saveOfferBuilderStateAction("quote", { assessment: { tier: "changed" } });

    expect(status).toMatchObject({ state: "sent", draftDiffers: true });
  });

  it("sent-but-never-published recovers by publishing once, still reports sent", async () => {
    mocks.quoteFindFirst.mockResolvedValue(existingRow({ status: "sent", firstSentAt: SENT_AT }));
    const status = await saveOfferBuilderStateAction("quote", {});

    expect(status).toMatchObject({ state: "sent", draftDiffers: false });
    const data = mocks.txQuoteUpdate.mock.calls[0][0].data as Record<string, unknown>;
    expect(typeof data.publicToken).toBe("string");
    expect(data.publishedSnapshotJson).toEqual(data.snapshotJson);
  });

  it("sent quote with a revoked link saves the draft only and stays unlinked", async () => {
    const published = draftSnapshot();
    mocks.quoteFindFirst.mockResolvedValue(existingRow({
      status: "sent",
      firstSentAt: SENT_AT,
      publishedAt: PUBLISHED_AT,
      publicToken: null,
      publishedSnapshotJson: published,
    }));
    const status = await saveOfferBuilderStateAction("quote", { assessment: { tier: "changed" } });

    expect(status).toEqual({ state: "new", linkRevoked: true });
    const data = mocks.txQuoteUpdate.mock.calls[0][0].data as Record<string, unknown>;
    expect(data).toHaveProperty("snapshotJson");
    expect(data).not.toHaveProperty("publicToken");
    expect(data).not.toHaveProperty("publishedSnapshotJson");
    expect(data).not.toHaveProperty("publishedAt");
    expect(mocks.txRevisionCreate).not.toHaveBeenCalled();
    expect(mocks.txRevisionUpdate).not.toHaveBeenCalled();
  });

  it("unsent quote with a revoked link does not re-open it on save", async () => {
    mocks.quoteFindFirst.mockResolvedValue(existingRow({
      publishedAt: PUBLISHED_AT,
      publicToken: null,
      publishedSnapshotJson: draftSnapshot(),
    }));
    const status = await saveOfferBuilderStateAction("quote", { assessment: { tier: "b" } });

    expect(status).toEqual({ state: "new", linkRevoked: true });
    const data = mocks.txQuoteUpdate.mock.calls[0][0].data as Record<string, unknown>;
    expect(data).not.toHaveProperty("publicToken");
    expect(data).not.toHaveProperty("publishedSnapshotJson");
  });

  it("sent-but-never-published backstop preserves the send's promo stamp", async () => {
    const stamped = { ...draftSnapshot(), proposalPromoExpiresAt: "2026-03-01T00:00:00.000Z" };
    mocks.quoteFindFirst.mockResolvedValue(existingRow({
      status: "sent",
      firstSentAt: SENT_AT,
      snapshotJson: stamped,
    }));
    const status = await saveOfferBuilderStateAction("quote", {});

    expect(status).toMatchObject({ state: "sent", draftDiffers: false });
    const data = mocks.txQuoteUpdate.mock.calls[0][0].data as Record<string, unknown>;
    expect(data.publishedSnapshotJson).toEqual(data.snapshotJson);
    expect(data.snapshotJson).toMatchObject({ proposalPromoExpiresAt: "2026-03-01T00:00:00.000Z" });
  });
});

describe("saveOfferBuilderStateAction stale-read interleavings", () => {
  it("a pre-send save in flight across a send takes the sent branch with no published overwrite", async () => {
    const stamped = { ...draftSnapshot(), proposalPromoExpiresAt: "2026-03-01T00:00:00.000Z" };
    // Pre-tx read: still unsent. Locked re-read: the send committed first.
    mocks.quoteFindFirst.mockResolvedValue(existingRow());
    mocks.txQuoteFindFirst.mockResolvedValue(existingRow({
      status: "sent",
      firstSentAt: SENT_AT,
      publishedAt: PUBLISHED_AT,
      publicToken: "tok",
      snapshotJson: stamped,
      publishedSnapshotJson: stamped,
    }));
    mocks.revisionFindFirst.mockResolvedValue({ version: 2, snapshotJson: stamped });
    const status = await saveOfferBuilderStateAction("quote", { assessment: { tier: "a" } });

    expect(status).toMatchObject({
      state: "sent",
      publishedAt: PUBLISHED_AT.toISOString(),
      firstSentAt: SENT_AT.toISOString(),
    });
    const data = mocks.txQuoteUpdate.mock.calls[0][0].data as Record<string, unknown>;
    expect(data).toHaveProperty("snapshotJson");
    expect(data).not.toHaveProperty("publishedSnapshotJson");
    expect(data).not.toHaveProperty("publishedAt");
    expect(data).not.toHaveProperty("publicToken");
    expect(data).not.toHaveProperty("expiresAt");
    // The send's promo stamp survives the draft write instead of being
    // clobbered by the stale pre-send materialization.
    expect(data.snapshotJson).toMatchObject({ proposalPromoExpiresAt: "2026-03-01T00:00:00.000Z" });
    expect(mocks.txRevisionCreate).not.toHaveBeenCalled();
  });

  it("concurrent first saves reuse the token the winner stored", async () => {
    mocks.quoteFindFirst.mockResolvedValue(existingRow());
    mocks.txQuoteFindFirst.mockResolvedValue(existingRow({ publicToken: "winner-token" }));
    const status = await saveOfferBuilderStateAction("quote", { assessment: { tier: "a" } });

    expect(status).toMatchObject({
      state: "live",
      clientUrl: "https://firm.example.test/proposal/winner-token",
    });
    const data = mocks.txQuoteUpdate.mock.calls[0][0].data as Record<string, unknown>;
    expect(data.publicToken).toBe("winner-token");
    expect(data.publishedSnapshotJson).toEqual(data.snapshotJson);
  });
});

describe("saveOfferBuilderStateAction frozen and archived", () => {
  it("frozen save returns frozen with zero writes", async () => {
    mocks.quoteFindFirst.mockResolvedValue(existingRow({ status: "accepted", publicToken: "tok" }));
    const status = await saveOfferBuilderStateAction("quote", {});

    expect(status).toMatchObject({
      state: "frozen",
      clientUrl: "https://firm.example.test/proposal/tok",
      staffUrl: "https://firm.example.test/proposal/tok?internal=1",
    });
    expect(mocks.lock).not.toHaveBeenCalled();
    expect(mocks.txQuoteUpdate).not.toHaveBeenCalled();
  });

  it("frozen save without a token returns frozen with null urls", async () => {
    mocks.quoteFindFirst.mockResolvedValue(existingRow({ status: "accepted" }));
    expect(await saveOfferBuilderStateAction("quote", {})).toEqual({
      state: "frozen",
      clientUrl: null,
      staffUrl: null,
    });
  });

  it("a frozen conflict inside the lock returns frozen instead of throwing", async () => {
    mocks.quoteFindFirst.mockResolvedValue(existingRow({ publicToken: "tok" }));
    mocks.lock.mockRejectedValueOnce(
      new mocks.Conflict("Signed offers and accepted or paid offers are frozen. Duplicate the offer to propose a new agreement."),
    );
    const status = await saveOfferBuilderStateAction("quote", {});
    expect(status).toMatchObject({ state: "frozen" });
  });

  it("archived keeps today's error", async () => {
    mocks.quoteFindFirst.mockResolvedValue(existingRow({ status: "archived" }));
    await expect(saveOfferBuilderStateAction("quote", {})).rejects.toThrow("archived");
  });
});

describe("publishOfferChangesAction stays the full Update publish", () => {
  it("refuses a pre-send call instead of stamping an expiry early", async () => {
    mocks.quoteFindFirst.mockResolvedValue(existingRow());
    await expect(publishOfferChangesAction("quote", {})).rejects.toThrow("Only sent offers");
    expect(mocks.txQuoteUpdate).not.toHaveBeenCalled();
    expect(mocks.supersede).not.toHaveBeenCalled();
  });

  it("mints a new revision, stamps expiry, and supersedes on send of a sent quote", async () => {
    const published = draftSnapshot();
    mocks.quoteFindFirst.mockResolvedValue(existingRow({
      status: "sent",
      firstSentAt: SENT_AT,
      publishedAt: PUBLISHED_AT,
      publicToken: "tok",
      snapshotJson: published,
      publishedSnapshotJson: published,
    }));
    mocks.txRevisionFindFirst.mockResolvedValue({ version: 2 });
    const result = await publishOfferChangesAction("quote", {});

    expect(result).toMatchObject({ publicPath: "/proposal/tok", version: 3 });
    expect(mocks.txRevisionCreate.mock.calls[0][0].data.version).toBe(3);
    const data = mocks.txQuoteUpdate.mock.calls[0][0].data as Record<string, unknown>;
    expect(data.expiresAt).toBeInstanceOf(Date);
    expect(mocks.supersede).toHaveBeenCalledOnce();
  });

  it("reuses a concurrently stored token instead of minting a second one", async () => {
    const published = draftSnapshot();
    mocks.quoteFindFirst.mockResolvedValue(existingRow({
      status: "sent",
      firstSentAt: SENT_AT,
      publishedAt: PUBLISHED_AT,
      publicToken: null,
      snapshotJson: published,
      publishedSnapshotJson: published,
    }));
    // A parallel send committed first: the in-tx re-read sees its token.
    mocks.txQuoteFindFirst.mockResolvedValue({ publicToken: "send-winner" });
    mocks.txRevisionFindFirst.mockResolvedValue({ version: 2 });
    const result = await publishOfferChangesAction("quote", {});

    expect(result).toMatchObject({ publicPath: "/proposal/send-winner", version: 3 });
    const data = mocks.txQuoteUpdate.mock.calls[0][0].data as Record<string, unknown>;
    expect(data.publicToken).toBe("send-winner");
  });
});

describe("getOfferLiveStatusAction", () => {
  it("returns new before the first save and writes nothing", async () => {
    mocks.quoteFindFirst.mockResolvedValue(existingRow());
    expect(await getOfferLiveStatusAction("quote")).toEqual({ state: "new" });
    expect(mocks.txQuoteUpdate).not.toHaveBeenCalled();
    expect(mocks.origin).not.toHaveBeenCalled();
  });

  it("returns live for an unsent published quote", async () => {
    mocks.quoteFindFirst.mockResolvedValue(existingRow({
      publicToken: "tok",
      publishedAt: PUBLISHED_AT,
      publishedSnapshotJson: draftSnapshot(),
    }));
    mocks.revisionFindFirst.mockResolvedValue({ version: 1, snapshotJson: draftSnapshot() });
    expect(await getOfferLiveStatusAction("quote")).toMatchObject({
      state: "live",
      version: 1,
      publishedAt: PUBLISHED_AT.toISOString(),
      clientUrl: "https://firm.example.test/proposal/tok",
      staffUrl: "https://firm.example.test/proposal/tok?internal=1",
    });
  });

  it("returns sent with draftDiffers for a sent quote", async () => {
    const published = draftSnapshot();
    mocks.quoteFindFirst.mockResolvedValue(existingRow({
      status: "sent",
      firstSentAt: SENT_AT,
      publishedAt: PUBLISHED_AT,
      publicToken: "tok",
      snapshotJson: { ...draftSnapshot(), assessment: { tier: "edited" } },
      publishedSnapshotJson: published,
    }));
    mocks.revisionFindFirst.mockResolvedValue({ version: 4, snapshotJson: published });
    expect(await getOfferLiveStatusAction("quote")).toMatchObject({
      state: "sent",
      version: 4,
      firstSentAt: SENT_AT.toISOString(),
      draftDiffers: true,
    });
  });

  it("returns frozen for a frozen quote and archived throws", async () => {
    mocks.quoteFindFirst.mockResolvedValue(existingRow({ status: "accepted", publicToken: "tok" }));
    expect(await getOfferLiveStatusAction("quote")).toMatchObject({ state: "frozen" });

    mocks.quoteFindFirst.mockResolvedValue(existingRow({ status: "archived" }));
    await expect(getOfferLiveStatusAction("quote")).rejects.toThrow("archived");
  });
});

// INCIDENT 2026-12-05: empty builder defaults were autosaved and republished
// over a populated offer. The server now refuses that shape of write.
describe("saveOfferBuilderStateAction erase guard", () => {
  const populated = {
    kind: "bookkeeping",
    contactInfo: {
      companyName: "Acme Holdings LLC",
      owners: [{ id: "owner-1", firstName: "Jane", lastName: "Doe", email: "jane@acme.test" }],
    },
    assessment: { accounts: [{ id: "a1", name: "Chase checking" }], companyName: "Acme Holdings LLC" },
  };
  const blankDefaults = {
    contactInfo: {
      companyName: "",
      owners: [{ id: "owner-1", firstName: "", lastName: "", email: "" }],
    },
    assessment: { accounts: [], companyName: "", clientName: "" },
  };

  it("refuses blank defaults over a populated offer: no write, no publish", async () => {
    mocks.quoteFindFirst.mockResolvedValue(existingRow({
      snapshotJson: populated,
      publicToken: "tok",
      publishedAt: PUBLISHED_AT,
      publishedSnapshotJson: populated,
    }));
    await expect(saveOfferBuilderStateAction("quote", blankDefaults)).rejects.toThrow(/erase the saved offer/);
    expect(mocks.lock).not.toHaveBeenCalled();
    expect(mocks.txQuoteUpdate).not.toHaveBeenCalled();
    expect(mocks.txRevisionCreate).not.toHaveBeenCalled();
    expect(mocks.txRevisionUpdate).not.toHaveBeenCalled();
  });

  it("refuses when the locked re-read is populated even if the first read was not", async () => {
    mocks.quoteFindFirst.mockResolvedValue(existingRow({ snapshotJson: { kind: "bookkeeping" } }));
    mocks.txQuoteFindFirst.mockResolvedValue(existingRow({ snapshotJson: populated }));
    await expect(saveOfferBuilderStateAction("quote", blankDefaults)).rejects.toThrow(/erase the saved offer/);
    expect(mocks.txQuoteUpdate).not.toHaveBeenCalled();
    expect(mocks.txRevisionCreate).not.toHaveBeenCalled();
  });

  it("still saves a normal edit (every account removed, company kept)", async () => {
    mocks.quoteFindFirst.mockResolvedValue(existingRow({ snapshotJson: populated }));
    const status = await saveOfferBuilderStateAction("quote", {
      contactInfo: populated.contactInfo,
      assessment: { accounts: [], companyName: "Acme Holdings LLC" },
    });
    expect(status.state).toBe("live");
    expect(mocks.txQuoteUpdate).toHaveBeenCalledOnce();
  });

  it("still saves the first save of a brand-new offer", async () => {
    mocks.quoteFindFirst.mockResolvedValue(existingRow({ snapshotJson: { kind: "bookkeeping", contactIds: ["c1"] } }));
    const status = await saveOfferBuilderStateAction("quote", blankDefaults);
    expect(status.state).toBe("live");
    expect(mocks.txQuoteUpdate).toHaveBeenCalledOnce();
  });

  it("publishOfferChangesAction refuses blank defaults over a sent offer", async () => {
    mocks.quoteFindFirst.mockResolvedValue(existingRow({
      status: "sent",
      firstSentAt: SENT_AT,
      publishedAt: PUBLISHED_AT,
      publicToken: "tok",
      snapshotJson: populated,
    }));
    await expect(publishOfferChangesAction("quote", blankDefaults)).rejects.toThrow(/erase the saved offer/);
    expect(mocks.txQuoteUpdate).not.toHaveBeenCalled();
    expect(mocks.txRevisionCreate).not.toHaveBeenCalled();
  });
});
