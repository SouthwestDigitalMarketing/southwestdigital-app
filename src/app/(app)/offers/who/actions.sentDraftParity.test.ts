import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Spec 11 round-2 BLOCKER-2 regression: sent-draft saves must materialize
 * exactly like publish (freezeApplicability:true). The key new tests use the
 * REAL materializeProposalCatalog with a fixture catalog — earlier tests
 * mocked it as identity, which hid the false-positive draftDiffers.
 */

const mocks = vi.hoisted(() => ({
  staff: vi.fn(),
  quoteFindFirst: vi.fn(),
  revisionFindFirst: vi.fn(),
  discountFindMany: vi.fn(),
  catalogFindMany: vi.fn(),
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
}));

vi.mock("@/lib/quotes/access", () => ({ requireQuoteStaffOrThrow: mocks.staff }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    quote: { findFirst: mocks.quoteFindFirst },
    quoteRevision: { findFirst: mocks.revisionFindFirst },
    brandDiscount: { findMany: mocks.discountFindMany },
    catalogService: { findMany: mocks.catalogFindMany },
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
// Agreement-template materialization is parity-neutral (both paths call it
// identically); only the catalog materialization under test stays real.
vi.mock("@/lib/agreements/materialize", () => ({
  materializeAgreementTemplate: vi.fn(async (_brandId: string, value: unknown) => value),
}));
vi.mock("@/lib/engagements/fromOffer", () => ({ ensureQuoteEngagement: vi.fn() }));
vi.mock("@/lib/database/schemaCapabilities", () => ({
  getSchemaCapabilities: (...args: unknown[]) => mocks.capabilities(...args),
}));
vi.mock("@/lib/quotes/mutationLock", () => ({ lockQuoteMutation: (...args: unknown[]) => mocks.lock(...args) }));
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
import { materializeProposalCatalog } from "@/lib/quotes/materializeProposalCatalog";

const SENT_AT = new Date("2026-02-01T00:00:00.000Z");
const PUBLISHED_AT = new Date("2026-01-15T00:00:00.000Z");

const service = {
  offerKey: "reports",
  code: "reports",
  name: "Reports",
  clientBenefit: "Current copy",
  internalDescription: "",
  defaultInclusion: "optional",
  offerSection: "options",
  defaultPackageKeys: ["maintain"],
  defaultPrice: 200,
  billingCadence: "monthly",
  requiresPlatformMigration: false,
  requiredTargetPlatform: null,
  applicabilityNote: null,
  realEstateSpecific: false,
  tags: [],
};

const assessmentFixture = {
  servicesInitialized: true,
  additionalOptions: [],
  bonuses: [
    {
      id: "reports",
      name: "Old",
      description: "",
      archived: false,
      billingCadence: "one-time",
      defaultPackageIds: ["improve", "grow"],
      addOnPrice: 65,
      addOnPackageIds: ["maintain"],
    },
  ],
  bonusPackageSelections: { reports: ["improve", "grow"] },
  optionsCatalogOrder: ["reports"],
};

function sentRow(publishedAssessment: unknown) {
  const snapshot = {
    kind: "consulting",
    contactInfo: { primary: "Acme" },
    assessment: publishedAssessment,
    pricing: { total: 5 },
  };
  return {
    id: "quote",
    kind: "consulting",
    status: "sent",
    clientId: "client",
    client: { name: "Acme", email: "a@acme.test", company: "Acme" },
    engagement: null,
    snapshotJson: snapshot,
    publishedSnapshotJson: JSON.parse(JSON.stringify(snapshot)) as unknown,
    publicToken: "tok",
    publishedAt: PUBLISHED_AT,
    firstSentAt: SENT_AT,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.staff.mockResolvedValue({ brand: { id: "brand" }, dataContext: {} });
  mocks.capabilities.mockResolvedValue({
    quoteRevisions: true,
    quoteEngagement: false,
    proposalCatalog: true,
    proposalPackageDefaults: true,
    catalogProductKind: true,
  });
  mocks.origin.mockResolvedValue({ origin: "https://firm.example.test", allowedHosts: ["firm.example.test"] });
  mocks.lock.mockResolvedValue({});
  mocks.catalogFindMany.mockResolvedValue([service]);
  mocks.txQuoteFindFirst.mockImplementation(async () => {
    const results = mocks.quoteFindFirst.mock.results;
    const last = results[results.length - 1];
    return last && last.type === "return" ? await last.value : null;
  });
  mocks.txQuoteCount.mockResolvedValue(1);
  mocks.txQuoteClientUpdate.mockResolvedValue({ id: "client" });
  mocks.discountFindMany.mockResolvedValue([]);
});

describe("sent-draft save parity with publish (real catalog materialization)", () => {
  it("send → unchanged save → draftDiffers=false; real edit → true; after Update → false", async () => {
    // The published baseline: what the send path stored (freezeApplicability).
    const publishedAssessment = await materializeProposalCatalog("brand", assessmentFixture, {
      freezeApplicability: true,
    });
    // Sanity: the fixture catalog actually exercises the applicability keys
    // this test is about — without them the test could not catch the bug.
    expect(JSON.stringify(publishedAssessment)).toContain("applicable");

    mocks.quoteFindFirst.mockResolvedValue(sentRow(publishedAssessment));
    mocks.revisionFindFirst.mockResolvedValue({
      version: 2,
      snapshotJson: sentRow(publishedAssessment).publishedSnapshotJson,
    });
    mocks.txRevisionFindFirst.mockResolvedValue({ id: "rev2", version: 2 });

    // Unchanged save after send: no phantom "Update client's proposal".
    const unchanged = await saveOfferBuilderStateAction("quote", { assessment: assessmentFixture });
    expect(unchanged).toMatchObject({ state: "sent", draftDiffers: false });

    // A real staff edit still raises the flag.
    mocks.quoteFindFirst.mockResolvedValue(sentRow(publishedAssessment));
    const edited = await saveOfferBuilderStateAction("quote", {
      assessment: assessmentFixture,
      pricing: { total: 999 },
    });
    expect(edited).toMatchObject({ state: "sent", draftDiffers: true });

    // "Update client's proposal" publishes the edit; afterwards they match.
    mocks.quoteFindFirst.mockResolvedValue(sentRow(publishedAssessment));
    mocks.txRevisionFindFirst.mockResolvedValue({ version: 2 });
    const published = await publishOfferChangesAction("quote", {
      assessment: assessmentFixture,
      pricing: { total: 999 },
    });
    expect(published).toMatchObject({ publicPath: "/proposal/tok", version: 3 });
    const updateWrite = mocks.txQuoteUpdate.mock.calls.at(-1)?.[0].data as Record<string, unknown>;
    expect(updateWrite.expiresAt).toBeInstanceOf(Date);
    expect(updateWrite.snapshotJson).toMatchObject({ pricing: { total: 999 } });

    const afterUpdate = sentRow(publishedAssessment);
    afterUpdate.snapshotJson = updateWrite.snapshotJson as typeof afterUpdate.snapshotJson;
    afterUpdate.publishedSnapshotJson = updateWrite.snapshotJson as unknown;
    mocks.quoteFindFirst.mockResolvedValue(afterUpdate);
    mocks.revisionFindFirst.mockResolvedValue({ version: 3, snapshotJson: updateWrite.snapshotJson });
    expect(await getOfferLiveStatusAction("quote")).toMatchObject({
      state: "sent",
      version: 3,
      draftDiffers: false,
    });
  });
});
