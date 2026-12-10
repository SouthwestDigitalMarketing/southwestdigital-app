import "server-only";
import type Stripe from "stripe";
import { prisma } from "@/lib/prisma";
import { markEngagementDepositPaid } from "@/lib/engagements/fromOffer";
import { readAcceptedPayment, readStripePaymentExpectation, type AcceptedPayment, type StripePaymentExpectation } from "@/lib/engagements/acceptedPayment";

export class PaymentReconciliationError extends Error {
  constructor(message = "This payment needs review before it can be applied to the proposal.") {
    super(message);
  }
}

/** A test-proposal intent reached settlement: refuse, log, settle nothing. */
export class TestProposalPaymentRefusedError extends PaymentReconciliationError {
  constructor() {
    super("Test proposal payments are never settled for real.");
  }
}

export type ProposalPaymentIntent = Pick<Stripe.PaymentIntent,
  "id" | "status" | "amount" | "amount_received" | "currency" | "metadata" | "transfer_data" | "livemode" | "latest_charge"
> & Partial<Pick<Stripe.PaymentIntent, "payment_method_types">>;

/** What this intent must charge: the card price for a card-only intent, else the bank (quoted) price. */
export function expectedIntentAmount(expected: Pick<StripePaymentExpectation, "payMethod">, accepted: AcceptedPayment): number | null {
  if (expected.payMethod === "card") return accepted.cardAmountInCents ?? null;
  return accepted.amountInCents;
}

export function matchesProposalPayment(
  intent: Pick<Stripe.PaymentIntent, "id" | "status" | "amount" | "amount_received" | "currency" | "metadata" | "transfer_data" | "livemode"> &
    Partial<Pick<Stripe.PaymentIntent, "payment_method_types">>,
  expected: StripePaymentExpectation,
  accepted: AcceptedPayment,
  settled = true,
) {
  const destination = intent.transfer_data?.destination;
  const destinationId = typeof destination === "string" ? destination : destination?.id;
  const amount = expectedIntentAmount(expected, accepted);
  if (amount === null) return false;
  // A single-method intent must allow only that method, so a bank-priced intent can never take a card.
  if (expected.payMethod) {
    const onlyType = expected.payMethod === "card" ? "card" : "us_bank_account";
    if (intent.payment_method_types?.length !== 1 || intent.payment_method_types[0] !== onlyType) return false;
    if (intent.metadata.payMethod !== expected.payMethod) return false;
  }
  return (!settled || (intent.status === "succeeded" && intent.amount_received === amount)) &&
    intent.id === expected.intentId && intent.amount === amount &&
    expected.amountInCents === amount && intent.currency === accepted.currency &&
    expected.currency === accepted.currency && expected.selectionHash === accepted.selectionHash &&
    expected.isTestProposal === accepted.isTestProposal && expected.chargeKind === accepted.chargeKind &&
    intent.livemode === expected.livemode && (expected.direct ? destinationId === undefined : destinationId === expected.connectedAccountId) &&
    intent.metadata.brandId === expected.brandId && intent.metadata.engagementId === expected.engagementId &&
    intent.metadata.selectionHash === expected.selectionHash &&
    intent.metadata.connectedAccountId === expected.connectedAccountId && intent.metadata.chargeKind === expected.chargeKind;
}

/** All successful Stripe paths use this same check, including signed webhooks. */
export async function reconcileProposalPayment(intent: ProposalPaymentIntent, engagementId: string, brandId: string) {
  if (!brandId || !engagementId) throw new PaymentReconciliationError();
  const engagement = await prisma.engagement.findFirst({
    where: { id: engagementId, brandId },
    select: { onboardingData: true, signedAt: true, isTestProposal: true },
  });
  const accepted = readAcceptedPayment(engagement?.onboardingData);
  // Test proposals are never payable for real. Refuse before any other
  // check: no state change to paid, Stripe retries stop at the webhook.
  if (engagement?.isTestProposal === true || accepted?.isTestProposal === true) {
    console.error("[stripe/reconcile] Refusing to settle a test proposal payment", {
      engagementId,
      brandId,
      intentId: intent.id,
    });
    throw new TestProposalPaymentRefusedError();
  }
  const expected = readStripePaymentExpectation(engagement?.onboardingData);
  if (!engagement?.signedAt || !accepted || !expected || expected.brandId !== brandId ||
      expected.engagementId !== engagementId || !matchesProposalPayment(intent, expected, accepted)) {
    throw new PaymentReconciliationError();
  }
  const latestCharge = typeof intent.latest_charge === "object" ? intent.latest_charge : null;
  await markEngagementDepositPaid(engagementId, brandId, {
    provider: "stripe", reference: intent.id, amount: intent.amount_received / 100,
    currency: intent.currency.toUpperCase(), receiptUrl: latestCharge?.receipt_url ?? null,
  });
}
