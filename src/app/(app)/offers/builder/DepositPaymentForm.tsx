"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import { loadStripe } from "@stripe/stripe-js";
import { Elements, PaymentElement, useStripe, useElements } from "@stripe/react-stripe-js";

const publishableKey = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY;
const stripePromise = publishableKey ? loadStripe(publishableKey) : null;

function CheckoutForm({ onPaid, payLabel }: { onPaid: (status: "succeeded" | "processing") => Promise<void> | void; payLabel: string }) {
  const stripe = useStripe();
  const elements = useElements();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!stripe || !elements) return;
    setSubmitting(true);
    setError(null);
    const { error: confirmError, paymentIntent } = await stripe.confirmPayment({
      elements,
      redirect: "if_required",
    });
    if (confirmError) {
      setError(confirmError.message ?? "Something went wrong processing your payment.");
      setSubmitting(false);
      return;
    }
    try {
      await onPaid(paymentIntent?.status === "processing" ? "processing" : "succeeded");
    } catch (error) {
      setError(error instanceof Error ? error.message : "We couldn't verify your payment. Please try again.");
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {/* Link off: it offers Klarna as a funding source (about 6% fees), even though the intent allows only card and bank (Tom, 2026-12-10). */}
      <PaymentElement options={{ layout: { type: "tabs" }, wallets: { link: "never" } }} />
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      <button
        type="submit"
        disabled={!stripe || submitting}
        // Success green like every other next-step button (Tom, 2026-12-08).
        className="w-full rounded-lg border border-emerald-600/70 bg-emerald-600/70 px-5 py-[clamp(0.5rem,1.4vh,0.75rem)] text-[clamp(1.25rem,3.4vh,1.5rem)] font-bold leading-[1.3] text-white transition-colors hover:brightness-105 active:translate-y-px disabled:cursor-not-allowed disabled:opacity-50"
      >
        {submitting ? "Processing…" : payLabel}
      </button>
    </form>
  );
}

export type PaymentPricing = { payMethod: "card" | "bank"; bankAmountDueNow: number; cardAmountDueNow: number };

const money = (amount: number) => amount.toLocaleString("en-US", { style: "currency", currency: "USD" });

/** Bank first and preselected; card at the card price (Tom, 2026-12-10). */
function PayMethodChoice({ pricing, onChoose }: { pricing: PaymentPricing; onChoose: (method: "card" | "bank") => Promise<void> }) {
  const [switching, setSwitching] = useState<{ method?: "card" | "bank"; error?: string }>({});
  const choose = async (method: "card" | "bank") => {
    if (method === pricing.payMethod || switching.method) return;
    setSwitching({ method });
    try {
      await onChoose(method);
      setSwitching({});
    } catch (error) {
      setSwitching({ error: error instanceof Error ? error.message : "We couldn't switch the payment method. Please try again." });
    }
  };
  const savings = Math.round((pricing.cardAmountDueNow - pricing.bankAmountDueNow) * 100) / 100;
  const tile = (method: "card" | "bank", title: string, amount: number, note: string) => {
    const selected = pricing.payMethod === method;
    return (
      <button
        type="button"
        role="radio"
        aria-checked={selected}
        disabled={Boolean(switching.method)}
        onClick={() => void choose(method)}
        className={`flex w-full items-center justify-between gap-3 rounded-xl border-2 px-4 py-3 text-left transition ${selected ? "border-emerald-600 bg-emerald-50" : "border-slate-200 bg-white hover:border-slate-400"} disabled:opacity-70`}
      >
        <span className="flex items-center gap-3">
          <span aria-hidden="true" className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 ${selected ? "border-emerald-600" : "border-slate-400"}`}>
            {selected ? <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" /> : null}
          </span>
          <span>
            <span className="block text-base font-bold text-slate-900">{title}</span>
            <span className={`block text-sm ${method === "bank" ? "font-semibold text-emerald-700" : "text-slate-600"}`}>{switching.method === method ? "Switching…" : note}</span>
          </span>
        </span>
        <span className="text-lg font-bold text-slate-900">{money(amount)}</span>
      </button>
    );
  };
  return (
    <div role="radiogroup" aria-label="How would you like to pay?" className="space-y-2">
      <p className="text-base font-bold text-slate-900">How would you like to pay?</p>
      {tile("bank", "Bank transfer (ACH)", pricing.bankAmountDueNow, `Recommended · save ${money(savings)}`)}
      {tile("card", "Credit or debit card", pricing.cardAmountDueNow, "Card price")}
      {switching.error ? <p className="text-base text-red-700">{switching.error}</p> : null}
    </div>
  );
}

export default function DepositPaymentForm({
  clientSecret,
  onPaid,
  pricing,
  onChooseMethod,
}: {
  clientSecret: string;
  onPaid: (status: "succeeded" | "processing") => Promise<void> | void;
  /** Bank discount prices; absent for agreements signed before it (one price, card and bank together). */
  pricing?: PaymentPricing;
  onChooseMethod?: (method: "card" | "bank") => Promise<void>;
}) {
  if (!stripePromise) {
    return (
      <p className="text-sm text-red-600">
        Payment isn&apos;t configured yet. Please contact us to complete your deposit.
      </p>
    );
  }
  return (
    <div className="space-y-4">
      {pricing && onChooseMethod ? <PayMethodChoice pricing={pricing} onChoose={onChooseMethod} /> : null}
      {/* Keyed by intent: switching method loads a new intent at that method's price. */}
      <Elements key={clientSecret} stripe={stripePromise} options={{ clientSecret }}>
        <CheckoutForm onPaid={onPaid} payLabel={pricing ? `Pay ${money(pricing.payMethod === "card" ? pricing.cardAmountDueNow : pricing.bankAmountDueNow)}` : "Pay now"} />
      </Elements>
    </div>
  );
}
