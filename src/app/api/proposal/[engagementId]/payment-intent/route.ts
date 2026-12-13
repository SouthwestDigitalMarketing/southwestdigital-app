import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getStripeClient } from "@/lib/stripe";
import { getChargeableConnectedAccountId, getOwnStripeAccountId } from "@/lib/stripe/connect";
import { destinationPaymentIntentParams } from "@/lib/stripe/paymentIntentParams";
import { asRecord, readAcceptedPayment, readStripePaymentExpectation } from "@/lib/engagements/acceptedPayment";
import { matchesProposalPayment, PaymentReconciliationError } from "@/lib/stripe/reconcileProposalPayment";
import { hasPublicProposalAccess, publicProposalNotFound } from "@/lib/engagements/publicProposalAccess";

export async function POST(request: Request, { params }: { params: Promise<{ engagementId: string }> }) {
  const { engagementId } = await params;
  if (!await hasPublicProposalAccess(request, engagementId, "pay")) return publicProposalNotFound();
  const engagement = await prisma.engagement.findUnique({
    where: { id: engagementId },
    select: { brandId: true, onboardingFeeStatus: true, onboardingData: true, agreementManagerStatus: true, signedAt: true, updatedAt: true, billingContactEmail: true, isTestProposal: true },
  });
  if (!engagement) return publicProposalNotFound();
  if (["VOIDED", "VOIDED_BEFORE_SIGNATURE", "CANCELLATION_REQUESTED", "TERMINATED_AFTER_SIGNATURE"].includes(engagement.agreementManagerStatus)) {
    return NextResponse.json({ error: "Payment is unavailable for this agreement." }, { status: 409 });
  }
  if (!engagement.signedAt) return NextResponse.json({ error: "The agreement must be signed before payment." }, { status: 409 });
  if (engagement.onboardingFeeStatus === "PAID") return NextResponse.json({ alreadyResolved: true });

  const accepted = readAcceptedPayment(engagement.onboardingData);
  // Bank discount: bank (default) or card, each priced separately. Obligations signed before it keep one intent for both.
  const requested = await request.json().catch(() => null) as { method?: unknown } | null;
  const payMethod: "card" | "bank" | undefined = accepted?.cardAmountInCents ? (requested?.method === "card" ? "card" : "bank") : undefined;
  const chargeCents = accepted ? (payMethod === "card" ? accepted.cardAmountInCents ?? accepted.amountInCents : accepted.amountInCents) : 0;
  const pricing = accepted?.cardAmountInCents
    ? { payMethod, bankAmountDueNow: accepted.amountInCents / 100, cardAmountDueNow: accepted.cardAmountInCents / 100 }
    : {};
  if (!accepted) return NextResponse.json({ error: "This signed proposal needs a payment review by your bookkeeper before checkout can continue." }, { status: 409 });
  // Test proposals stay viewable and signable, but they are never payable
  // for real: refuse before the zero-due path and before touching Stripe.
  if (accepted.isTestProposal || engagement.isTestProposal) {
    return NextResponse.json({ error: "Test proposals can't be paid for real. Ask your bookkeeper for a live proposal link." }, { status: 409 });
  }
  if (accepted.amountInCents === 0) {
    const resolved = await prisma.$transaction(async (tx) => {
      const updated = await tx.engagement.updateMany({
        where: { id: engagementId, brandId: engagement.brandId, updatedAt: engagement.updatedAt },
        data: { onboardingFeeStatus: "WAIVED", status: "DEPOSIT_PAID" },
      });
      if (updated.count !== 1) return false;
      await tx.quote.updateMany({
        where: { engagementId, brandId: engagement.brandId, status: { not: "archived" } },
        data: { status: "completed", lastActivityAt: new Date() },
      });
      return true;
    });
    return resolved ? NextResponse.json({ waived: true }) : NextResponse.json({ error: "The proposal changed. Please reload." }, { status: 409 });
  }

  const onboardingData = asRecord(engagement.onboardingData);
  const builderState = asRecord(onboardingData.proposalBuilderState);
  const services = asRecord(builderState.services);
  const savedExpectation = readStripePaymentExpectation(onboardingData);
  const priorIntentId = typeof services.stripePaymentIntentId === "string" ? services.stripePaymentIntentId : null;
  const stripe = getStripeClient();
  try {
    // An intent made under other Stripe keys (the old platform account) does not exist here: start fresh.
    const existing = priorIntentId ? await stripe.paymentIntents.retrieve(priorIntentId).catch((error: unknown) => {
      if ((error as { code?: unknown } | null)?.code === "resource_missing") return null;
      throw error;
    }) : null;
    if (existing?.status === "succeeded") throw new PaymentReconciliationError();
    // An ACH debit was submitted and is settling. Never offer a second payment
    // form; the signed webhook marks the deposit paid when it succeeds.
    if (existing?.status === "processing") {
      if (existing.metadata.brandId !== engagement.brandId || existing.metadata.engagementId !== engagementId) throw new PaymentReconciliationError();
      return NextResponse.json({ processing: true });
    }
    const connectedAccountId = await getChargeableConnectedAccountId(engagement.brandId);
    if (!connectedAccountId) return NextResponse.json({ error: "This firm cannot accept payments until its administrator completes Stripe Connect setup." }, { status: 409 });
    // The keys are the firm's own account: a direct charge. Otherwise the platform charges and transfers.
    const direct = connectedAccountId === await getOwnStripeAccountId();

    if (existing && existing.status !== "canceled") {
      if (existing.metadata.brandId !== engagement.brandId || existing.metadata.engagementId !== engagementId) throw new PaymentReconciliationError();
      if (savedExpectation && savedExpectation.brandId === engagement.brandId &&
          savedExpectation.engagementId === engagementId && savedExpectation.connectedAccountId === connectedAccountId &&
          Boolean(savedExpectation.direct) === direct &&
          savedExpectation.payMethod === payMethod && matchesProposalPayment(existing, savedExpectation, accepted, false)) {
        return NextResponse.json({ clientSecret: existing.client_secret, amountDueNow: chargeCents / 100, chargeKind: accepted.chargeKind, ...pricing });
      }
      // Never create a second payable intent if cancellation is uncertain.
      if (!["requires_payment_method", "requires_confirmation", "requires_action"].includes(existing.status)) throw new PaymentReconciliationError();
      const canceled = await stripe.paymentIntents.cancel(existing.id);
      if (canceled.status !== "canceled") throw new PaymentReconciliationError();
    }

    const previousAttempt = typeof services.stripePaymentAttempt === "number" && Number.isSafeInteger(services.stripePaymentAttempt) && services.stripePaymentAttempt >= 0
      ? services.stripePaymentAttempt : 0;
    const paymentAttempt = previousAttempt + 1;
    const createIntent = (allowBankDebit: boolean) => {
      const base = destinationPaymentIntentParams({
        amountInCents: chargeCents, engagementId, brandId: engagement.brandId,
        connectedAccountId, receiptEmail: engagement.billingContactEmail ?? undefined, allowBankDebit,
        ...(payMethod ? { payMethod } : {}),
        direct,
      });
      const idempotencyKey = `proposal:${engagementId}:${accepted.selectionHash}:${paymentAttempt}${payMethod ? `:${payMethod}` : allowBankDebit ? "" : ":card"}`;
      return stripe.paymentIntents.create({
        ...base, metadata: { ...base.metadata, selectionHash: accepted.selectionHash, chargeKind: accepted.chargeKind },
      }, { idempotencyKey });
    };
    let created;
    try {
      created = await createIntent(true);
    } catch (error) {
      // ACH not enabled on the Stripe account: keep card checkout working.
      if (!isBankDebitUnavailable(error)) throw error;
      if (payMethod === "bank") return NextResponse.json({ error: "Paying by bank isn't available right now. Please pay by card.", bankUnavailable: true }, { status: 409 });
      console.warn("[payment-intent] ACH unavailable; falling back to card only", { engagementId });
      created = await createIntent(false);
    }
    const expectation = {
      ...accepted, amountInCents: chargeCents, intentId: created.id, brandId: engagement.brandId, engagementId,
      connectedAccountId, livemode: created.livemode, ...(payMethod ? { payMethod } : {}), ...(direct ? { direct } : {}),
    };
    // Preserve a concurrently saved accepted copy, whose JSON patch leaves updatedAt unchanged.
    const updated = await prisma.engagement.updateMany({
      where: { id: engagementId, brandId: engagement.brandId, updatedAt: engagement.updatedAt, onboardingData: { equals: onboardingData as Prisma.InputJsonValue } },
      data: { onboardingData: {
        ...onboardingData,
        proposalBuilderState: { ...builderState, services: {
          ...services, stripePaymentIntentId: created.id, stripePaymentAttempt: paymentAttempt, stripePaymentExpectation: expectation,
        } },
      } as Prisma.InputJsonValue },
    });
    // A concurrent request uses the same idempotency key. Do not cancel here:
    // the winning request may already have saved and displayed that intent.
    if (updated.count !== 1) return NextResponse.json({ error: "Checkout changed in another tab. Reload to continue safely." }, { status: 409 });
    return NextResponse.json({ clientSecret: created.client_secret, amountDueNow: chargeCents / 100, chargeKind: accepted.chargeKind, ...pricing });
  } catch (error) {
    if (error instanceof PaymentReconciliationError) return NextResponse.json({ error: error.message }, { status: 409 });
    console.error("[payment-intent] Could not prepare payment:", error);
    return NextResponse.json({ error: "We couldn't start the payment form. Please try again shortly." }, { status: 500 });
  }
}

function isBankDebitUnavailable(error: unknown) {
  if (!error || typeof error !== "object") return false;
  const { type, param, message } = error as { type?: unknown; param?: unknown; message?: unknown };
  if (type !== "StripeInvalidRequestError") return false;
  return (typeof param === "string" && param.startsWith("payment_method_types")) ||
    (typeof message === "string" && message.includes("us_bank_account"));
}
