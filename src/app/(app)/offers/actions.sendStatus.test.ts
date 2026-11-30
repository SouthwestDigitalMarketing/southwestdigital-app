import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  staff: vi.fn(),
  quoteFindFirst: vi.fn(),
  txQuoteUpdate: vi.fn(),
  txQuoteClientCreate: vi.fn(),
  txRevisionFindFirst: vi.fn(),
  txRevisionCreate: vi.fn(),
  txRevisionUpdate: vi.fn(),
  txRevisionUpdateMany: vi.fn(),
  discountFindMany: vi.fn(),
  revalidate: vi.fn(),
  lock: vi.fn(),
  capabilities: vi.fn(),
  engagement: vi.fn(),
  supersede: vi.fn(),
  contactFindFirst: vi.fn(),
}));

vi.mock("@/lib/quotes/access", () => ({ requireQuoteStaffOrThrow: mocks.staff }));
vi.mock("@/lib/tenancy/context", () => ({
  withBrandDataTransaction: (_ctx: unknown, fn: (tx: unknown) => unknown) =>
    fn({ contact: { findFirst: mocks.contactFindFirst } }),
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    quote: { findFirst: mocks.quoteFindFirst },
    brandDiscount: { findMany: mocks.discountFindMany },
    $transaction: (fn: (tx: unknown) => unknown) =>
      fn({
        quote: { update: mocks.txQuoteUpdate },
        quoteClient: { create: mocks.txQuoteClientCreate },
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
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/database/schemaCapabilities", () => ({
  getSchemaCapabilities: (...args: unknown[]) => mocks.capabilities(...args),
}));
vi.mock("@/lib/engagements/fromOffer", () => ({ ensureQuoteEngagement: (...args: unknown[]) => mocks.engagement(...args) }));
vi.mock("@/lib/quotes/mutationLock", () => ({ lockQuoteMutation: (...args: unknown[]) => mocks.lock(...args) }));
vi.mock("@/lib/quotes/sendExpiry", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/quotes/sendExpiry")>();
  return { ...actual, supersedeReplacedOnFirstSend: (...args: unknown[]) => mocks.supersede(...args) };
});

import { reassignQuoteContactAction, setOfferStatusAction } from "./actions";

const NOW = new Date("2026-03-01T00:00:00.000Z");

function statusForm(status: string) {
  const data = new FormData();
  data.set("id", "quote");
  data.set("status", status);
  return data;
}

function reassignForm() {
  const data = new FormData();
  data.set("id", "quote");
  data.set("contactId", "contact");
  return data;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  mocks.staff.mockResolvedValue({ brand: { id: "brand" }, dataContext: {} });
  mocks.capabilities.mockResolvedValue({ quoteRevisions: true, quoteEngagement: false });
  mocks.lock.mockResolvedValue({});
  mocks.txQuoteClientCreate.mockResolvedValue({ id: "client-new" });
  mocks.discountFindMany.mockResolvedValue([]);
  mocks.contactFindFirst.mockResolvedValue({
    id: "contact",
    name: "Bea New",
    firstName: "Bea",
    lastName: "New",
    email: "bea@example.test",
    phoneE164: null,
    phoneNumber: null,
    company: "Acme",
    roleTitle: null,
  });
});

describe("setOfferStatusAction → sent", () => {
  it("never-published quote publishes first: token, stamped published copy, revision 1", async () => {
    mocks.quoteFindFirst.mockResolvedValue({
      id: "quote",
      status: "draft",
      sentAt: null,
      firstSentAt: null,
      publicToken: null,
      expiresAt: null,
      snapshotJson: { kind: "consulting" },
      publishedAt: null,
      engagement: null,
    });
    mocks.txRevisionFindFirst.mockResolvedValue(null);

    await setOfferStatusAction(statusForm("sent"));

    const data = mocks.txQuoteUpdate.mock.calls[0][0].data as Record<string, unknown>;
    expect(data.status).toBe("sent");
    expect(typeof data.publicToken).toBe("string");
    expect(data.publishedAt).toEqual(NOW);
    expect(data.publishedSnapshotJson).toEqual(data.snapshotJson);
    expect(data.snapshotJson).toHaveProperty("proposalPromoExpiresAt");
    expect(mocks.txRevisionCreate).toHaveBeenCalledOnce();
    expect(mocks.txRevisionCreate.mock.calls[0][0].data).toMatchObject({ version: 1 });
    expect(mocks.supersede).toHaveBeenCalledOnce();
    expect(mocks.revalidate).toHaveBeenCalledWith(`/proposal/${data.publicToken}`);
  });

  it("already-published quote sends without touching the published copy or minting a revision", async () => {
    const published = { kind: "consulting" };
    mocks.quoteFindFirst.mockResolvedValue({
      id: "quote",
      status: "draft",
      sentAt: null,
      firstSentAt: null,
      publicToken: "tok",
      expiresAt: null,
      snapshotJson: published,
      publishedAt: new Date("2026-01-15T00:00:00.000Z"),
      engagement: null,
    });

    await setOfferStatusAction(statusForm("sent"));

    const data = mocks.txQuoteUpdate.mock.calls[0][0].data as Record<string, unknown>;
    expect(data.status).toBe("sent");
    expect(data).not.toHaveProperty("publishedSnapshotJson");
    expect(data).not.toHaveProperty("publishedAt");
    expect(data).not.toHaveProperty("publicToken");
    expect(mocks.txRevisionCreate).not.toHaveBeenCalled();
  });
});

describe("reassignQuoteContactAction Spec 11 routing", () => {
  function quoteRow(overrides: Record<string, unknown> = {}) {
    return {
      id: "quote",
      clientId: "client",
      engagementId: null,
      status: "draft",
      engagement: null,
      firstSentAt: null,
      publishedAt: null,
      publicToken: null,
      snapshotJson: { kind: "consulting", contactInfo: { primary: "Old" } },
      client: { name: "Old", email: "old@example.test", company: "Acme" },
      ...overrides,
    };
  }

  it("sent quote writes snapshotJson only: no published copy, no revision, no expiry", async () => {
    mocks.quoteFindFirst.mockResolvedValue(quoteRow({
      status: "sent",
      firstSentAt: new Date("2026-02-01T00:00:00.000Z"),
      publishedAt: new Date("2026-01-15T00:00:00.000Z"),
      publicToken: "tok",
    }));

    await reassignQuoteContactAction(reassignForm());

    expect(mocks.lock).toHaveBeenCalledWith(expect.anything(), "brand", "quote", "edit");
    const data = mocks.txQuoteUpdate.mock.calls[0][0].data as Record<string, unknown>;
    expect(Object.keys(data).sort()).toEqual(["clientId", "snapshotJson"]);
    expect(mocks.txRevisionCreate).not.toHaveBeenCalled();
    expect(mocks.txRevisionUpdate).not.toHaveBeenCalled();
    expect(mocks.txRevisionUpdateMany).not.toHaveBeenCalled();
    expect(mocks.revalidate).not.toHaveBeenCalledWith(expect.stringMatching(/^\/proposal\//));
  });

  it("unsent published quote updates the latest revision in place: no new revision, no expiry, no supersede", async () => {
    mocks.quoteFindFirst.mockResolvedValue(quoteRow({
      publishedAt: new Date("2026-01-15T00:00:00.000Z"),
      publicToken: "tok",
    }));
    mocks.txRevisionFindFirst.mockResolvedValue({ id: "rev1", version: 1 });

    await reassignQuoteContactAction(reassignForm());

    expect(mocks.lock).toHaveBeenCalledWith(expect.anything(), "brand", "quote", "publish");
    expect(mocks.txRevisionUpdate).toHaveBeenCalledOnce();
    expect(mocks.txRevisionUpdate.mock.calls[0][0].data).toHaveProperty("publishedAt");
    expect(mocks.txRevisionCreate).not.toHaveBeenCalled();
    expect(mocks.txRevisionUpdateMany).not.toHaveBeenCalled();
    const data = mocks.txQuoteUpdate.mock.calls[0][0].data as Record<string, unknown>;
    expect(data.publishedSnapshotJson).toEqual(data.snapshotJson);
    expect(data.publicToken).toBe("tok");
    expect(data).not.toHaveProperty("expiresAt");
    expect(data.snapshotJson).not.toHaveProperty("proposalPromoExpiresAt");
  });

  it("unsent never-published quote goes live: token, revision 1, published copy, no expiry", async () => {
    mocks.quoteFindFirst.mockResolvedValue(quoteRow());
    mocks.txRevisionFindFirst.mockResolvedValue(null);

    await reassignQuoteContactAction(reassignForm());

    expect(mocks.txRevisionCreate).toHaveBeenCalledOnce();
    expect(mocks.txRevisionCreate.mock.calls[0][0].data).toMatchObject({ version: 1 });
    const data = mocks.txQuoteUpdate.mock.calls[0][0].data as Record<string, unknown>;
    expect(typeof data.publicToken).toBe("string");
    expect(data.publishedSnapshotJson).toEqual(data.snapshotJson);
    expect(data.publishedAt).toEqual(NOW);
    expect(data).not.toHaveProperty("expiresAt");
  });
});
