import Link from "next/link";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { Download, ExternalLink } from "lucide-react";
import { prisma } from "@/lib/prisma";
import {
  findPublishedPublicQuote,
  quoteAllowsPublicCapability,
} from "@/lib/engagements/publicProposalAccess";
import { readAcceptedPayment, readAcceptedSelection } from "@/lib/engagements/acceptedPayment";
import { publicCreditCarryoverForCheckout } from "@/lib/quotes/publicProposal";
import { remainingCreditLine } from "@/lib/quotes/serviceStartDisplay";
import { cleanupDiscountedTotalText, readCleanupDiscount } from "@/lib/quotes/cleanupDiscount";
import AgreementTextView from "@/app/(app)/offers/builder/AgreementTextView";
import CleanupTermsBlock from "@/app/(app)/offers/builder/CleanupTermsBlock";
import { agreementMentionsFileFee } from "@/lib/agreements/template";

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function formatUsd(value: number) {
  return value.toLocaleString("en-US", { style: "currency", currency: "USD" });
}

export default async function ProposalReceiptPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const hostname = (await headers()).get("x-hostname");
  const found = await findPublishedPublicQuote({ hostname, token });
  if (!found) notFound();
  const { brand } = found;
  if (!quoteAllowsPublicCapability(found.quote, "receipt")) {
    if (quoteAllowsPublicCapability(found.quote, "read")) redirect(`/proposal/${token}`);
    notFound();
  }

  const quote = await prisma.quote.findFirst({
    where: { brandId: brand.id, publicToken: token, publishedAt: { not: null } },
    select: {
      offerCode: true,
      client: { select: { name: true, company: true } },
      engagement: {
        select: {
          clientName: true,
          status: true,
          onboardingFeeStatus: true,
          onboardingData: true,
          agreementText: true,
          agreementTextHash: true,
          signerName: true,
          signerTitle: true,
          billingContactEmail: true,
          signedAt: true,
          agreementManagerStatus: true,
          isTestProposal: true,
        },
      },
    },
  });
  if (!quote?.engagement) notFound();
  if (!quote.engagement.signedAt || !quote.engagement.agreementText) redirect(`/proposal/${token}`);

  const onboardingData = isRecord(quote.engagement.onboardingData) ? quote.engagement.onboardingData : {};
  const { bookkeeping: checkout, hourly } = readAcceptedSelection(onboardingData);
  const acceptance = isRecord(onboardingData.proposalAcceptance) ? onboardingData.proposalAcceptance : {};
  // Spec 06: the remainder frozen at acceptance (falling back to the stored
  // checkout) is applied to the next invoice — never dropped, never messaged.
  // Read through the one shared carry-over reader so this surface and the
  // sign route can never disagree on what a stored remainder is.
  const carryover = publicCreditCarryoverForCheckout(acceptance)
    ?? publicCreditCarryoverForCheckout(checkout);
  const carryLine = carryover
    ? remainingCreditLine(carryover.creditRemaining, carryover.creditRemainingReason)
    : null;
  // Per-offer cleanup discount frozen on the checkout: cleanupTotal is the
  // net; show the original, the discount and the net. Absent: as before.
  const cleanupDiscount = checkout ? readCleanupDiscount(checkout) : null;
  const cleanupDiscountGross = cleanupDiscount && checkout?.cleanupTotalBeforeDiscount !== undefined
    ? checkout.cleanupTotalBeforeDiscount
    : null;
  const cleanupDiscountLine = cleanupDiscount && checkout && cleanupDiscountGross !== null
    ? cleanupDiscountedTotalText(cleanupDiscount, {
        gross: cleanupDiscountGross,
        net: checkout.cleanupTotal,
        discount: Math.round((cleanupDiscountGross - checkout.cleanupTotal) * 100) / 100,
      })
    : null;
  const payment = isRecord(acceptance.payment) ? acceptance.payment : {};
  const paid = quote.engagement.onboardingFeeStatus === "PAID" || payment.status === "paid";
  const noPaymentRequired = quote.engagement.onboardingFeeStatus === "WAIVED" && readAcceptedPayment(onboardingData)?.amountInCents === 0;
  const amountPaid = typeof payment.amount === "number"
    ? payment.amount
    : null;
  const paidAt = typeof payment.paidAt === "string" ? new Date(payment.paidAt) : null;
  const paymentReference = typeof payment.reference === "string" ? payment.reference : null;
  const receiptUrl = typeof payment.receiptUrl === "string" ? payment.receiptUrl : null;
  const clientName = quote.engagement.clientName || quote.client.company || quote.client.name;

  return (
    <main className="min-h-screen bg-[linear-gradient(135deg,var(--surface-subtle),var(--theme-white))] px-4 py-8 text-slate-900 sm:px-6">
      <div className="mx-auto max-w-4xl space-y-6">
        {quote.engagement.isTestProposal ? (
          <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-center text-sm font-semibold text-amber-950">
            Test proposal record — no client engagement should be started from this transaction.
          </div>
        ) : null}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-5">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-slate-500">Signed proposal record</p>
              <h1 className="mt-2 break-words text-2xl font-bold sm:text-3xl">{clientName}</h1>
              <p className="mt-2 font-mono text-xs text-slate-500">Offer {quote.offerCode}</p>
            </div>
            <span className={`rounded-full px-3 py-1 text-sm font-semibold ${paid ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>
              {paid ? "Signed & paid" : noPaymentRequired ? "Signed · no initial payment due" : "Signed · payment pending"}
            </span>
          </div>

          <dl className="mt-8 grid gap-4 rounded-xl bg-slate-50 p-5 sm:grid-cols-2">
            <div><dt className="text-xs font-bold uppercase tracking-wide text-slate-500">Service</dt><dd className="mt-1 break-words text-lg font-semibold">{hourly?.catalogItemLabel ?? checkout?.tierLabel ?? "Recorded in agreement"}</dd></div>
            <div><dt className="text-xs font-bold uppercase tracking-wide text-slate-500">Signed</dt><dd className="mt-1 text-lg font-semibold">{quote.engagement.signedAt.toLocaleString("en-US")}</dd></div>
            <div><dt className="text-xs font-bold uppercase tracking-wide text-slate-500">{hourly ? "Accepted scope" : "Ongoing services"}</dt><dd className="mt-1 text-lg font-semibold">{hourly ? `${hourly.quantity} hours · ${formatUsd(hourly.total)} total` : checkout ? `${formatUsd(checkout.recurringMonthlyTotal)}/month` : "See agreement"}</dd></div>
            <div><dt className="text-xs font-bold uppercase tracking-wide text-slate-500">Paid now</dt><dd className="mt-1 text-lg font-semibold">{amountPaid === null ? noPaymentRequired ? "No initial payment required" : paid ? "Amount not recorded" : "Pending" : formatUsd(amountPaid)}</dd></div>
            <div><dt className="text-xs font-bold uppercase tracking-wide text-slate-500">Signed by</dt><dd className="mt-1 font-semibold">{quote.engagement.signerName}{quote.engagement.signerTitle ? ` · ${quote.engagement.signerTitle}` : ""}</dd></div>
            <div><dt className="text-xs font-bold uppercase tracking-wide text-slate-500">Payment confirmation</dt><dd className="mt-1 font-semibold">{paidAt && !Number.isNaN(paidAt.getTime()) ? paidAt.toLocaleString("en-US") : noPaymentRequired ? "Not required" : paid ? "Confirmed" : "Not yet confirmed"}</dd></div>
          </dl>

          {checkout?.paymentScheduleVersion === 2 ? (
            <div className="mt-6 space-y-3 rounded-xl border border-slate-200 p-5 text-sm">
              <h2 className="font-bold">Your agreed payment schedule</h2>
              <p>Initial payment: {formatUsd(checkout.amountDueNow)}.</p>
              {carryLine ? <p>{carryLine}</p> : null}
              {(checkout.cleanupMonths ?? 0) > 0 && checkout.cleanupPaidAtSigning ? <p>Cleanup (paid at signing): {checkout.cleanupMonths} months × {formatUsd(checkout.cleanupMonthlyRate ?? 0)} = {cleanupDiscountLine && (checkout.complexityCleanupAdd ?? 0) <= 0 ? cleanupDiscountLine : formatUsd((cleanupDiscountGross ?? checkout.cleanupTotal) - (checkout.complexityCleanupAdd ?? 0))}.{(checkout.complexityCleanupAdd ?? 0) > 0 ? ` Complexity adjustment: ${formatUsd(checkout.complexityCleanupAdd ?? 0)}. Cleanup total: ${cleanupDiscountLine ?? formatUsd(checkout.cleanupTotal)}.` : ""} Included in the initial payment.</p> : null}
              {checkout.cleanupPlan && (checkout.cleanupMonths ?? 0) > 0 && checkout.cleanupPaidAtSigning ? (
                <div className="space-y-2 border-t border-slate-200 pt-3">
                  <CleanupTermsBlock
                    plan={checkout.cleanupPlan}
                    installments={[]}
                    showPaymentPlan={false}
                    monthlyRate={checkout.recurringMonthlyTotal}
                    brandName={brand.name}
                    annual={checkout.hasTwelveMonthAgreement}
                    mentionFileFee={agreementMentionsFileFee(quote.engagement.agreementText ?? "")}
                    alongsideStartMonth={checkout.monthlyAlongsideCleanup ? checkout.serviceStartMonth ?? null : null}
                  />
                </div>
              ) : null}
              {/* Checkouts stored before Tom's 2026-12-07 rule keep their frozen "not part of the initial payment" terms. */}
              {(checkout.cleanupMonths ?? 0) > 0 && !checkout.cleanupPaidAtSigning ? <p>Cleanup estimate: {checkout.cleanupMonths} months × {formatUsd(checkout.cleanupMonthlyRate ?? 0)} = {cleanupDiscountLine && (checkout.complexityCleanupAdd ?? 0) <= 0 ? cleanupDiscountLine : formatUsd((cleanupDiscountGross ?? checkout.cleanupTotal) - (checkout.complexityCleanupAdd ?? 0))}.{(checkout.complexityCleanupAdd ?? 0) > 0 ? ` Complexity adjustment: ${formatUsd(checkout.complexityCleanupAdd ?? 0)}. Estimated Cleanup Total: ${cleanupDiscountLine ?? formatUsd(checkout.cleanupTotal)}.` : ""} This estimate was not part of the initial payment. Cleanup scope, price, and payment milestones require your approval after discovery.</p> : null}
              {checkout.cleanupPlan && (checkout.cleanupMonths ?? 0) > 0 && checkout.cleanupInstallments ? (
                <div className="space-y-2 border-t border-slate-200 pt-3">
                  <CleanupTermsBlock
                    plan={checkout.cleanupPlan}
                    installments={checkout.cleanupInstallments}
                    monthlyRate={checkout.recurringMonthlyTotal}
                    brandName={brand.name}
                    annual={checkout.hasTwelveMonthAgreement}
                    mentionFileFee={agreementMentionsFileFee(quote.engagement.agreementText ?? "")}
                    alongsideStartMonth={checkout.monthlyAlongsideCleanup ? checkout.serviceStartMonth ?? null : null}
                  />
                </div>
              ) : null}
              {checkout.hasTwelveMonthAgreement && (checkout.cleanupMonths ?? 0) === 0 ? <p>12-month service total: {formatUsd(checkout.recurringMonthlyTotal)} × 12 = {formatUsd(Math.round(checkout.recurringMonthlyTotal * 1200) / 100)}, paid monthly. Excludes onboarding, cleanup, and one-time add-ons.</p> : null}
              {checkout.hasTwelveMonthAgreement && (checkout.cleanupMonths ?? 0) > 0 && checkout.monthlyAlongsideCleanup ? <p>12-month service total: {formatUsd(checkout.recurringMonthlyTotal)} × 12 = {formatUsd(Math.round(checkout.recurringMonthlyTotal * 1200) / 100)}, paid in full today; service runs alongside cleanup. Excludes onboarding, cleanup, and one-time add-ons.</p> : null}
              {checkout.hasTwelveMonthAgreement && (checkout.cleanupMonths ?? 0) > 0 && !checkout.monthlyAlongsideCleanup ? <p>12-month service total: {formatUsd(checkout.recurringMonthlyTotal)} × 12 = {formatUsd(Math.round(checkout.recurringMonthlyTotal * 1200) / 100)}. Not due today; billed when monthly service begins after cleanup is complete. Excludes onboarding, cleanup, and one-time add-ons.</p> : null}
              <p>See the signed agreement below for the service stages and monthly billing start.</p>
            </div>
          ) : null}

          <div className="mt-6 flex flex-wrap gap-3">
            <Link href={`/api/proposal/${token}/signed-document`} className="ui-action-primary inline-flex items-center gap-2 rounded-lg border px-4 py-2.5 text-sm font-bold">
              <Download className="h-4 w-4" /> Download signed PDF
            </Link>
            {receiptUrl ? (
              <a href={receiptUrl} target="_blank" rel="noreferrer noopener" className="ui-action-secondary inline-flex items-center gap-2 rounded-lg border px-4 py-2.5 text-sm font-semibold">
                <ExternalLink className="h-4 w-4" /> View payment receipt
              </a>
            ) : null}
          </div>
          {paymentReference ? <p className="mt-4 break-all text-xs text-slate-500">Payment reference: {paymentReference}</p> : null}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <h2 className="text-xl font-bold">Signed agreement</h2>
          <p className="mt-1 text-sm text-slate-500">This is the agreement text frozen at signature time.</p>
          <div className="mt-6 border-t border-slate-200 pt-6">
            <AgreementTextView text={quote.engagement.agreementText} />
          </div>
          <p className="mt-6 break-all rounded-lg bg-slate-50 p-3 font-mono text-[11px] text-slate-500">
            SHA-256: {quote.engagement.agreementTextHash ?? "Not recorded"}
          </p>
        </section>
      </div>
    </main>
  );
}
