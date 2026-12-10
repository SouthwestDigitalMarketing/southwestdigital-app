/**
 * Pay-by-bank discount (Tom, 2026-12-10). The card price is the posted price;
 * paying by bank (ACH) takes 3% off, so card fees are covered and bank pays
 * the quoted amount. Framed as a discount, not a card surcharge: card-network
 * rules bar surcharges on debit cards, but discounts for a payment method are
 * always allowed.
 */
export const BANK_DISCOUNT_RATE = 0.03;

/** Card price in cents for a bank (quoted) amount in cents: bank = card × 0.97. */
export function cardPriceCents(bankCents: number): number {
  if (!Number.isSafeInteger(bankCents) || bankCents <= 0) return bankCents;
  return Math.round(bankCents / (1 - BANK_DISCOUNT_RATE));
}

/** Dollars in, dollars out, same rule as cardPriceCents. */
export function cardPrice(bankAmount: number): number {
  return cardPriceCents(Math.round(bankAmount * 100)) / 100;
}

/**
 * Spread the card premium (cents) over amounts (cents) in proportion to their
 * size; the rounding remainder goes to the largest. Zero or empty amounts get
 * nothing, so callers fall back to another row when the result is null.
 */
export function spreadPremiumCents(amounts: number[], premiumCents: number): number[] | null {
  const total = amounts.reduce((sum, amount) => sum + Math.max(0, amount), 0);
  if (total <= 0) return null;
  const shares = amounts.map((amount) => Math.floor((Math.max(0, amount) * premiumCents) / total));
  const remainder = premiumCents - shares.reduce((sum, share) => sum + share, 0);
  const largest = amounts.reduce((best, amount, index) => (amount > amounts[best] ? index : best), 0);
  shares[largest] += remainder;
  return amounts.map((amount, index) => amount + shares[index]);
}
