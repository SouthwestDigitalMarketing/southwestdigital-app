import { describe, expect, it } from "vitest";
import { matchesProposalPayment, type ProposalPaymentIntent } from "./reconcileProposalPayment";
import { destinationPaymentIntentParams } from "./paymentIntentParams";
import type { AcceptedPayment, StripePaymentExpectation } from "@/lib/engagements/acceptedPayment";

// Direct charges on the firm's own Stripe account (Tom, 2026-12-10): no transfer_data.
const accepted: AcceptedPayment = { amountInCents: 691_400, cardAmountInCents: 712_784, currency: "usd", selectionHash: "sel", chargeKind: "first_month", isTestProposal: false };
const expected: StripePaymentExpectation = { ...accepted, intentId: "pi_1", brandId: "brand", engagementId: "eng", connectedAccountId: "acct_firm", livemode: false, payMethod: "bank", direct: true };
const intent = (destination: string | null): ProposalPaymentIntent => ({
  id: "pi_1", status: "succeeded", amount: 691_400, amount_received: 691_400, currency: "usd", livemode: false,
  transfer_data: destination ? { destination } : null, latest_charge: null, payment_method_types: ["us_bank_account"],
  metadata: { brandId: "brand", engagementId: "eng", selectionHash: "sel", connectedAccountId: "acct_firm", chargeKind: "first_month", payMethod: "bank" },
});

describe("direct charges", () => {
  it("builds params with no transfer", () => {
    const params = destinationPaymentIntentParams({ amountInCents: 100, engagementId: "eng", brandId: "brand", connectedAccountId: "acct_firm", payMethod: "bank", direct: true });
    expect(params).not.toHaveProperty("transfer_data");
    expect(params.metadata.connectedAccountId).toBe("acct_firm");
  });
  it("accepts a direct intent and rejects one that transfers", () => {
    expect(matchesProposalPayment(intent(null), expected, accepted)).toBe(true);
    expect(matchesProposalPayment(intent("acct_firm"), expected, accepted)).toBe(false);
  });
  it("still requires the transfer for platform charges", () => {
    expect(matchesProposalPayment(intent(null), { ...expected, direct: undefined }, accepted)).toBe(false);
    expect(matchesProposalPayment(intent("acct_firm"), { ...expected, direct: undefined }, accepted)).toBe(true);
  });
});
