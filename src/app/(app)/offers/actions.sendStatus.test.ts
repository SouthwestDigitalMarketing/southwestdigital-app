import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  staff: vi.fn(),
  quoteFindFirst: vi.fn(),
  txQuoteFindFirst: vi.fn(),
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
        quote: { findFirst: mocks.txQuoteFindFirst, update: mocks.txQuoteUpdate },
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

import { markQuoteSentAction, reassignQuoteContactAction, resendQuoteAction, setOfferStatusAction } from "./actions";

const NOW = new Date("2026-03-01T00:00:00.000Z");

function idForm() {
  const data = new FormData();
  data.set("id", "quote");
  return data;
}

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
  // Steady state: the in-tx re-read sees the same row the action first read.
  mocks.txQuoteFindFirst.mockImplementation(async () => mocks.quoteFindFirst());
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

  it("a concurrent send's token wins: status send reuses the fresh row's token", async () => {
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
    // A parallel send committed first: the re-read sees its token.
    mocks.txQuoteFindFirst.mockResolvedValue({
      publicToken: "send-winner",
      firstSentAt: null,
      sentAt: null,
      publishedAt: null,
    });
    mocks.txRevisionFindFirst.mockResolvedValue(null);

    await setOfferStatusAction(statusForm("sent"));

    const data = mocks.txQuoteUpdate.mock.calls[0][0].data as Record<string, unknown>;
    expect(data.publicToken).toBe("send-winner");
    expect(data.publishedSnapshotJson).toEqual(data.snapshotJson);
    expect(mocks.revalidate).toHaveBeenCalledWith("/proposal/send-winner");
  });
});

describe("markQuoteSentAction / resendQuoteAction token-once", () => {
  function unsentRow(overrides: Record<string, unknown> = {}) {
    return {
      id: "quote",
      status: "draft",
      firstSentAt: null,
      publicToken: null,
      expiresAt: null,
      snapshotJson: { kind: "consulting" },
      publishedAt: null,
      engagement: null,
      ...overrides,
    };
  }

  it("mark-as-sent reuses a concurrently stored token instead of minting", async () => {
    mocks.quoteFindFirst.mockResolvedValue(unsentRow());
    mocks.txQuoteFindFirst.mockResolvedValue({
      publicToken: "send-winner",
      firstSentAt: null,
      publishedAt: null,
    });
    mocks.txRevisionFindFirst.mockResolvedValue(null);

    await markQuoteSentAction(idForm());

    const data = mocks.txQuoteUpdate.mock.calls[0][0].data as Record<string, unknown>;
    expect(data.publicToken).toBe("send-winner");
    expect(data.firstSentAt).toEqual(NOW);
    expect(mocks.supersede).toHaveBeenCalledOnce();
    expect(mocks.supersede.mock.calls[0][0]).toMatchObject({ firstSentAtBefore: null });
  });

  it("revoked before first send, then edited: mark-as-sent publishes the send snapshot and refreshes the latest revision", async () => {
    const edited = { kind: "consulting", pricing: { total: 999 } };
    mocks.quoteFindFirst.mockResolvedValue(unsentRow({ publishedAt: new Date("2026-01-15T00:00:00.000Z"), snapshotJson: edited }));
    mocks.txQuoteFindFirst.mockResolvedValue({
      publicToken: null,
      firstSentAt: null,
      publishedAt: new Date("2026-01-15T00:00:00.000Z"),
    });
    mocks.txRevisionFindFirst.mockResolvedValue({ id: "rev1" });

    await markQuoteSentAction(idForm());

    const data = mocks.txQuoteUpdate.mock.calls[0][0].data as Record<string, unknown>;
    expect(typeof data.publicToken).toBe("string");
    expect(data.publishedSnapshotJson).toEqual(data.snapshotJson);
    expect(data.publishedAt).toEqual(NOW);
    expect(mocks.txRevisionUpdate).toHaveBeenCalledOnce();
    expect(mocks.txRevisionUpdate.mock.calls[0][0]).toMatchObject({ where: { id: "rev1" } });
    expect(mocks.txRevisionUpdate.mock.calls[0][0].data.snapshotJson).toEqual(data.snapshotJson);
    expect(mocks.txRevisionCreate).not.toHaveBeenCalled();
  });

  it("revoked after it was sent: resend re-opens the link only, published copy and revision untouched", async () => {
    mocks.quoteFindFirst.mockResolvedValue(unsentRow({
      status: "sent",
      firstSentAt: new Date("2026-02-01T00:00:00.000Z"),
      publishedAt: new Date("2026-01-15T00:00:00.000Z"),
    }));
    mocks.txQuoteFindFirst.mockResolvedValue({
      publicToken: null,
      firstSentAt: new Date("2026-02-01T00:00:00.000Z"),
      publishedAt: new Date("2026-01-15T00:00:00.000Z"),
    });

    await resendQuoteAction(idForm());

    const data = mocks.txQuoteUpdate.mock.calls[0][0].data as Record<string, unknown>;
    expect(typeof data.publicToken).toBe("string");
    expect(data).not.toHaveProperty("publishedSnapshotJson");
    expect(mocks.txRevisionUpdate).not.toHaveBeenCalled();
    expect(mocks.txRevisionCreate).not.toHaveBeenCalled();
  });

  it("resend reuses a concurrently stored token instead of minting", async () => {
    mocks.quoteFindFirst.mockResolvedValue(unsentRow({ status: "sent" }));
    mocks.txQuoteFindFirst.mockResolvedValue({
      publicToken: "send-winner",
      firstSentAt: null,
      publishedAt: null,
    });
    mocks.txRevisionFindFirst.mockResolvedValue(null);

    await resendQuoteAction(idForm());

    const data = mocks.txQuoteUpdate.mock.calls[0][0].data as Record<string, unknown>;
    expect(data.publicToken).toBe("send-winner");
    expect(mocks.supersede).toHaveBeenCalledOnce();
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

  it("a send landing mid-reassign takes the draft-only branch: no published write, no revision, no revalidate", async () => {
    mocks.quoteFindFirst.mockResolvedValue(quoteRow());
    // A concurrent send committed between the first read and the row lock.
    mocks.txQuoteFindFirst.mockResolvedValue(quoteRow({
      status: "sent",
      firstSentAt: new Date("2026-02-15T00:00:00.000Z"),
      publishedAt: new Date("2026-02-15T00:00:00.000Z"),
      publicToken: "send-winner",
    }));

    await reassignQuoteContactAction(reassignForm());

    const data = mocks.txQuoteUpdate.mock.calls[0][0].data as Record<string, unknown>;
    expect(Object.keys(data).sort()).toEqual(["clientId", "snapshotJson"]);
    expect(mocks.txRevisionCreate).not.toHaveBeenCalled();
    expect(mocks.txRevisionUpdate).not.toHaveBeenCalled();
    expect(mocks.revalidate).not.toHaveBeenCalledWith(expect.stringMatching(/^\/proposal\//));
  });

  it("a concurrent send's token wins: the reassign reuses the fresh row's token instead of minting", async () => {
    mocks.quoteFindFirst.mockResolvedValue(quoteRow());
    mocks.txQuoteFindFirst.mockResolvedValue(quoteRow({
      firstSentAt: null,
      publishedAt: null,
      publicToken: "send-winner",
    }));
    mocks.txRevisionFindFirst.mockResolvedValue(null);

    await reassignQuoteContactAction(reassignForm());

    const data = mocks.txQuoteUpdate.mock.calls[0][0].data as Record<string, unknown>;
    expect(data.publicToken).toBe("send-winner");
    expect(mocks.revalidate).toHaveBeenCalledWith("/proposal/send-winner");
  });

  it("a freeze landing mid-reassign throws with no quote write and no client write", async () => {
    mocks.quoteFindFirst.mockResolvedValue(quoteRow());
    // A backoffice accept committed between the first read and the row lock.
    mocks.txQuoteFindFirst.mockResolvedValue(quoteRow({
      engagement: { signedAt: new Date("2026-02-15T00:00:00.000Z") },
    }));

    await expect(reassignQuoteContactAction(reassignForm())).rejects.toThrow("frozen");
    expect(mocks.txQuoteUpdate).not.toHaveBeenCalled();
    expect(mocks.txQuoteClientCreate).not.toHaveBeenCalled();
  });
});
