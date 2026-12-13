export function destinationPaymentIntentParams(input: {
  amountInCents: number;
  engagementId: string;
  brandId: string;
  connectedAccountId?: string | null;
  receiptEmail?: string;
  /** Offer ACH bank debit beside card. The route retries card-only if Stripe rejects it. */
  allowBankDebit?: boolean;
  /** Allow only this method (bank discount: card and bank have different prices). */
  payMethod?: "card" | "bank";
  /** The keys are the firm's own account: charge directly, no transfer to a connected account. */
  direct?: boolean;
}) {
  const allowBankDebit = input.payMethod ? input.payMethod === "bank" : input.allowBankDebit ?? true;
  const allowCard = input.payMethod !== "bank";
  return {
    amount: input.amountInCents,
    currency: "usd" as const,
    metadata: {
      engagementId: input.engagementId,
      brandId: input.brandId,
      ...(input.connectedAccountId ? { connectedAccountId: input.connectedAccountId } : {}),
      ...(input.payMethod ? { payMethod: input.payMethod } : {}),
    },
    // Destination charges without on_behalf_of use the platform's payment
    // method settings, so ACH needs enabling on the platform account only.
    // ACH settles in about four business days: the intent sits in
    // "processing" and only payment_intent.succeeded marks the deposit paid.
    payment_method_types: [...(allowCard ? ["card"] : []), ...(allowBankDebit ? ["us_bank_account"] : [])],
    ...(allowBankDebit
      ? { payment_method_options: { us_bank_account: {
          verification_method: "automatic" as const,
          financial_connections: { permissions: ["payment_method" as const] },
        } } }
      : {}),
    ...(input.receiptEmail ? { receipt_email: input.receiptEmail } : {}),
    ...(input.connectedAccountId && !input.direct
      ? { transfer_data: { destination: input.connectedAccountId } }
      : {}),
  };
}
