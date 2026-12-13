import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";
import { buildProposalCheckoutSummary } from "@/lib/engagements/proposalCheckout";
import { buildAcceptedPayment } from "@/lib/engagements/acceptedPayment";

const mocks = vi.hoisted(() => ({
  access: vi.fn(), engagement: vi.fn(), update: vi.fn(), account: vi.fn(),
  retrieve: vi.fn(), create: vi.fn(), cancel: vi.fn(), reconcile: vi.fn(), matches: vi.fn(),
}));
vi.mock("@/lib/engagements/publicProposalAccess", () => ({ hasPublicProposalAccess: mocks.access, publicProposalNotFound: () => Response.json({}, { status: 404 }) }));
vi.mock("@/lib/prisma", () => ({ prisma: { engagement: { findUnique: mocks.engagement, updateMany: mocks.update } } }));
vi.mock("@/lib/stripe", () => ({ getStripeClient: () => ({ paymentIntents: { retrieve: mocks.retrieve, create: mocks.create, cancel: mocks.cancel } }) }));
vi.mock("@/lib/stripe/connect", () => ({ getChargeableConnectedAccountId: mocks.account, getOwnStripeAccountId: async () => "acct_platform" }));
vi.mock("@/lib/stripe/reconcileProposalPayment", () => ({
  reconcileProposalPayment: mocks.reconcile, matchesProposalPayment: mocks.matches,
  PaymentReconciliationError: class extends Error { constructor() { super("Payment needs review"); } },
}));
const obligation = { amountInCents: 35000, currency: "usd", selectionHash: "signed-hash", chargeKind: "hourly_consulting", isTestProposal: false };
const row = (services = {}) => ({ brandId: "brand", signedAt: new Date(), updatedAt: new Date(), agreementManagerStatus: "ACTIVE", onboardingFeeStatus: "INVOICED", billingContactEmail: "client@example.test", isTestProposal: false, onboardingData: { proposalAcceptance: { paymentObligation: obligation }, proposalBuilderState: { services } } });
const call = () => POST(new Request("https://firm.example.test/api/proposal/eng/payment-intent", { method: "POST" }), { params: Promise.resolve({ engagementId: "eng" }) });
beforeEach(() => {
  vi.resetAllMocks();
  mocks.access.mockResolvedValue(true);
  mocks.engagement.mockResolvedValue(row());
  mocks.account.mockResolvedValue("acct_firm");
  mocks.update.mockResolvedValue({ count: 1 });
  mocks.create.mockResolvedValue({ id: "pi_new", client_secret: "test-secret", livemode: false });
});

describe("proposal payment preparation", () => {
  it("prepares the frozen signing payment, cleanup included (Tom, 2026-12-07)", async () => {
    const selection = buildProposalCheckoutSummary({
      pricing: { maintain: { monthly: 300 }, improve: { monthly: 450 } },
      assessment: { historicalCleanupPeriods: [{ year: 2026, startMonth: 1, endMonth: 3 }] },
    }, { tier: "improve", hasTwelveMonthAgreement: true, selectedCleanupPeriodKeys: ["2026-1-3"], selectedAdditionalOptionIds: [] });
    const saved = row();
    mocks.engagement.mockResolvedValue({ ...saved, onboardingData: {
      proposalAcceptance: { paymentObligation: buildAcceptedPayment(selection, false), selection },
      proposalBuilderState: { services: { ...selection, amountDueNow: 9999 } },
    } });
    expect((await call()).status).toBe(200);
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({
      // Onboarding 560 + cleanup 900; never the draft's 9999.
      amount: 146000, metadata: expect.objectContaining({ chargeKind: "onboarding_and_cleanup" }),
    }), expect.any(Object));
  });
  it("creates from signed totals and saves destination evidence before returning a secret", async () => {
    mocks.engagement.mockResolvedValue(row({ amountDueNow: 1 }));
    expect((await call()).status).toBe(200);
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ amount: 35000, transfer_data: { destination: "acct_firm" }, metadata: expect.objectContaining({ selectionHash: "signed-hash", brandId: "brand" }) }), expect.any(Object));
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ data: { onboardingData: expect.objectContaining({ proposalBuilderState: expect.objectContaining({ services: expect.objectContaining({ stripePaymentExpectation: expect.objectContaining({ intentId: "pi_new", connectedAccountId: "acct_firm", amountInCents: 35000 }) }) }) }) } }));
  });
  it("refuses a real charge when the accepted payment is a test proposal", async () => {
    mocks.engagement.mockResolvedValue({ ...row(), onboardingData: {
      proposalAcceptance: { paymentObligation: { ...obligation, isTestProposal: true } },
      proposalBuilderState: { services: {} },
    } });
    const response = await call();
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual(expect.objectContaining({ error: expect.stringContaining("Test proposals") }));
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.reconcile).not.toHaveBeenCalled();
  });
  it("refuses a real charge when the engagement row is marked as a test", async () => {
    mocks.engagement.mockResolvedValue({ ...row(), isTestProposal: true });
    const response = await call();
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual(expect.objectContaining({ error: expect.stringContaining("Test proposals") }));
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("does not charge a legacy signature without frozen payment evidence", async () => {
    mocks.engagement.mockResolvedValue({ ...row(), onboardingData: {} });
    expect((await call()).status).toBe(409);
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("does not apply a previously successful intent from payment-intent", async () => {
    mocks.engagement.mockResolvedValue(row({ stripePaymentIntentId: "pi_prior" }));
    mocks.retrieve.mockResolvedValue({ id: "pi_prior", status: "succeeded" });
    expect((await call()).status).toBe(409);
    expect(mocks.reconcile).not.toHaveBeenCalled();
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.cancel).not.toHaveBeenCalled();
  });
  it("blocks missing Connect routing", async () => {
    mocks.account.mockResolvedValue(null);
    expect((await call()).status).toBe(409);
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("does not cancel or replace another engagement's intent", async () => {
    mocks.engagement.mockResolvedValue(row({ stripePaymentIntentId: "pi_prior" }));
    mocks.retrieve.mockResolvedValue({ id: "pi_prior", status: "requires_payment_method", metadata: { brandId: "other", engagementId: "other" } });
    expect((await call()).status).toBe(409);
    expect(mocks.cancel).not.toHaveBeenCalled();
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("withholds the client secret after a concurrent state change", async () => {
    mocks.update.mockResolvedValue({ count: 0 });
    const response = await call();
    expect(response.status).toBe(409);
    expect(await response.text()).not.toContain("test-secret");
    expect(mocks.cancel).not.toHaveBeenCalled();
  });
  it("offers ACH beside card when creating a new intent", async () => {
    expect((await call()).status).toBe(200);
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ payment_method_types: ["card", "us_bank_account"] }), expect.any(Object));
  });
  it("falls back to card only when Stripe rejects ACH, with a distinct idempotency key", async () => {
    mocks.create
      .mockRejectedValueOnce(Object.assign(new Error("The payment method type \"us_bank_account\" is invalid."), { type: "StripeInvalidRequestError", param: "payment_method_types" }))
      .mockResolvedValueOnce({ id: "pi_card", client_secret: "card-secret", livemode: false });
    const response = await call();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(expect.objectContaining({ clientSecret: "card-secret" }));
    expect(mocks.create).toHaveBeenLastCalledWith(expect.objectContaining({ payment_method_types: ["card"] }), { idempotencyKey: "proposal:eng:signed-hash:1:card" });
  });
  it("does not fall back on unrelated Stripe errors", async () => {
    mocks.create.mockRejectedValueOnce(Object.assign(new Error("rate limited"), { type: "StripeRateLimitError" }));
    expect((await call()).status).toBe(500);
    expect(mocks.create).toHaveBeenCalledTimes(1);
  });
  it("reports a settling ACH debit as processing instead of offering a second form", async () => {
    mocks.engagement.mockResolvedValue(row({ stripePaymentIntentId: "pi_ach" }));
    mocks.retrieve.mockResolvedValue({ id: "pi_ach", status: "processing", metadata: { brandId: "brand", engagementId: "eng" } });
    const response = await call();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ processing: true });
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.cancel).not.toHaveBeenCalled();
  });
});
