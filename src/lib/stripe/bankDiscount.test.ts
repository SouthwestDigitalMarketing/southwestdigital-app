import { describe, expect, it } from "vitest";
import { cardPrice, cardPriceCents, spreadPremiumCents } from "./bankDiscount";

describe("bank discount", () => {
  it("prices the card so bank is 3% off", () => {
    expect(cardPriceCents(691400)).toBe(712784);
    expect(Math.round(712784 * 0.97)).toBe(691400);
    expect(cardPrice(6914)).toBe(7127.84);
    expect(cardPriceCents(0)).toBe(0);
  });

  it("spreads the premium over one-time rows and keeps the total", () => {
    const spread = spreadPremiumCents([493900, 50000], 21384);
    expect(spread).toEqual([513319, 51965]);
    expect(spread!.reduce((a, b) => a + b, 0)).toBe(493900 + 50000 + 21384);
  });

  it("returns null when there is nothing to spread over", () => {
    expect(spreadPremiumCents([], 100)).toBeNull();
    expect(spreadPremiumCents([0, 0], 100)).toBeNull();
  });
});
