import { describe, expect, it } from "vitest";
import { matchesProposalPayment, type ProposalPaymentIntent } from "./reconcileProposalPayment";
import type { AcceptedPayment, StripePaymentExpectation } from "@/lib/engagements/acceptedPayment";

// Pay-by-bank discount (Tom, 2026-12-10): bank intents charge the signed price, card intents the card price.
const accepted: AcceptedPayment = { amountInCents: 691_400, cardAmountInCents: 712_784, currency: "usd", selectionHash: "sel", chargeKind: "first_month", isTestProposal: false };
const base = { intentId: "pi_1", brandId: "brand", engagementId: "eng", connectedAccountId: "acct_firm", livemode: false };
const intent = (payMethod: "card" | "bank", amount: number, types: string[]): ProposalPaymentIntent => ({
  id: "pi_1", status: "succeeded", amount, amount_received: amount, currency: "usd", livemode: false,
  transfer_data: { destination: "acct_firm" }, latest_charge: null, payment_method_types: types,
  metadata: { brandId: "brand", engagementId: "eng", selectionHash: "sel", connectedAccountId: "acct_firm", chargeKind: "first_month", payMethod },
});
const expectation = (payMethod: "card" | "bank", amountInCents: number): StripePaymentExpectation => ({ ...accepted, ...base, amountInCents, payMethod });

describe("bank discount payment matching", () => {
  it("accepts a bank intent at the bank price and a card intent at the card price", () => {
    expect(matchesProposalPayment(intent("bank", 691_400, ["us_bank_account"]), expectation("bank", 691_400), accepted)).toBe(true);
    expect(matchesProposalPayment(intent("card", 712_784, ["card"]), expectation("card", 712_784), accepted)).toBe(true);
  });
  it("rejects a card paid at the bank price", () => {
    expect(matchesProposalPayment(intent("card", 691_400, ["card"]), expectation("card", 691_400), accepted)).toBe(false);
  });
  it("rejects a bank-priced intent that also allows cards", () => {
    expect(matchesProposalPayment(intent("bank", 691_400, ["card", "us_bank_account"]), expectation("bank", 691_400), accepted)).toBe(false);
  });
  it("rejects a card intent when the signed obligation has no card price", () => {
    const legacy: AcceptedPayment = { ...accepted, cardAmountInCents: undefined };
    expect(matchesProposalPayment(intent("card", 691_400, ["card"]), expectation("card", 691_400), legacy)).toBe(false);
  });
});
