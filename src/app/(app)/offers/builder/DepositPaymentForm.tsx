"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import { loadStripe } from "@stripe/stripe-js";
import { Elements, PaymentElement, useStripe, useElements } from "@stripe/react-stripe-js";

const publishableKey = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY;
const stripePromise = publishableKey ? loadStripe(publishableKey) : null;

function CheckoutForm({ onPaid }: { onPaid: (status: "succeeded" | "processing") => Promise<void> | void }) {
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
        {submitting ? "Processing…" : "Pay now"}
      </button>
    </form>
  );
}

export default function DepositPaymentForm({
  clientSecret,
  onPaid,
}: {
  clientSecret: string;
  onPaid: (status: "succeeded" | "processing") => Promise<void> | void;
}) {
  if (!stripePromise) {
    return (
      <p className="text-sm text-red-600">
        Payment isn&apos;t configured yet. Please contact us to complete your deposit.
      </p>
    );
  }
  return (
    <Elements stripe={stripePromise} options={{ clientSecret }}>
      <CheckoutForm onPaid={onPaid} />
    </Elements>
  );
}
