// Per-offer cleanup (catch-up) discount (Tom, 2026-12-05).
//
// One percentage, stored on the offer assessment as `cleanupDiscountPercent`
// (0–100, default 0) with an optional client-facing label
// (`cleanupDiscountLabel`, default "Catch-up discount"). It reduces the
// historical cleanup estimate only — monthly service, onboarding and add-ons
// are never touched. The stored checkout freezes the same two keys plus the
// pre-discount total, so every reader (proposal, agreement, receipt) can call
// `readCleanupDiscount` on either the assessment or the checkout.
//
// An optional `cleanupDiscountExpires` ("YYYY-MM-DD", Tom 2026-12-07) adds
// "expires Dec 15th" to the client tag; it never changes the price.
//
// Zero (or anything unreadable) means "no discount": callers spread nothing,
// so existing offers, payloads, checkouts and signed text stay byte-identical.

export const DEFAULT_CLEANUP_DISCOUNT_LABEL = "Catch-up discount";
export const CLEANUP_DISCOUNT_LABEL_MAX_LENGTH = 60;

export type CleanupDiscount = {
  /** 0 < percent <= 100, at most two decimals. */
  percent: number;
  /** Client-facing label, e.g. "Catch-up discount". */
  label: string;
  /** Optional "YYYY-MM-DD" shown on the tag as "expires Dec 15th". */
  expires?: string;
};

export type DiscountedCleanupTotal = {
  /** Cleanup estimate before the discount (dollars, cents-rounded). */
  gross: number;
  /** Dollars taken off (cents-rounded, never above gross). */
  discount: number;
  /** gross - discount (dollars, cents-rounded). */
  net: number;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

/** Clamp to 0–100 with at most two decimals; junk reads as 0. */
export function normalizeCleanupDiscountPercent(value: unknown): number {
  const parsed = typeof value === "number"
    ? value
    : typeof value === "string" && value.trim() !== ""
      ? Number(value)
      : Number.NaN;
  if (!Number.isFinite(parsed)) return 0;
  return Math.min(100, Math.max(0, Math.round(parsed * 100) / 100));
}

export function normalizeCleanupDiscountLabel(value: unknown): string {
  const trimmed = typeof value === "string" ? value.trim().slice(0, CLEANUP_DISCOUNT_LABEL_MAX_LENGTH) : "";
  return trimmed || DEFAULT_CLEANUP_DISCOUNT_LABEL;
}

/** A real "YYYY-MM-DD" date, or null. */
export function normalizeCleanupDiscountExpires(value: unknown): string | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value.trim())) return null;
  const [year, month, day] = value.trim().split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? value.trim() : null;
}

const MONTH_ABBREVIATIONS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-12-15" -> "Dec 15th". */
export function formatCleanupDiscountExpires(expires: string): string {
  const [, month, day] = expires.split("-").map(Number);
  const suffix = day % 100 >= 11 && day % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][day % 10] ?? "th");
  return `${MONTH_ABBREVIATIONS[month - 1]} ${day}${suffix}`;
}

/**
 * The active discount on an assessment or stored checkout, or null when the
 * percent is 0 / missing / junk.
 */
export function readCleanupDiscount(source: unknown): CleanupDiscount | null {
  if (!isRecord(source)) return null;
  const percent = normalizeCleanupDiscountPercent(source.cleanupDiscountPercent);
  if (percent <= 0) return null;
  const expires = normalizeCleanupDiscountExpires(source.cleanupDiscountExpires);
  return {
    percent,
    label: normalizeCleanupDiscountLabel(source.cleanupDiscountLabel),
    ...(expires ? { expires } : {}),
  };
}

/**
 * Apply a discount percent to a cleanup total in dollars. Works in whole
 * cents: discount = round(grossCents × percent / 100), net = gross − discount,
 * so gross = discount + net exactly and 100% always nets to $0.00.
 */
export function applyCleanupDiscount(
  gross: number,
  discount: CleanupDiscount | number | null | undefined,
): DiscountedCleanupTotal {
  const grossCents = Math.max(0, Math.round((Number.isFinite(gross) ? gross : 0) * 100));
  const percent = normalizeCleanupDiscountPercent(
    typeof discount === "number" ? discount : discount?.percent ?? 0,
  );
  const discountCents = percent > 0 ? Math.min(grossCents, Math.round((grossCents * percent) / 100)) : 0;
  return {
    gross: grossCents / 100,
    discount: discountCents / 100,
    net: (grossCents - discountCents) / 100,
  };
}

/** "50", "12.5", "33.33". */
export function formatCleanupDiscountPercent(percent: number): string {
  return String(Math.round(percent * 100) / 100);
}

/** Small client tag beside the discounted price: "50% off" or "50% off · expires Dec 15th". */
export function cleanupDiscountTag(discount: CleanupDiscount): string {
  const tag = `${formatCleanupDiscountPercent(discount.percent)}% off`;
  return discount.expires ? `${tag} · expires ${formatCleanupDiscountExpires(discount.expires)}` : tag;
}

/** Inline phrase for sentences: "50% catch-up discount". */
export function cleanupDiscountPhrase(discount: CleanupDiscount): string {
  const label = discount.label.charAt(0).toLowerCase() + discount.label.slice(1);
  return `${formatCleanupDiscountPercent(discount.percent)}% ${label}`;
}

function formatUsd(value: number): string {
  return value.toLocaleString("en-US", { style: "currency", currency: "USD" });
}

/** "$13,398.00, less 50% catch-up discount = $6,699.00" */
export function cleanupDiscountedTotalText(discount: CleanupDiscount, totals: DiscountedCleanupTotal): string {
  return `${formatUsd(totals.gross)}, less ${cleanupDiscountPhrase(discount)} = ${formatUsd(totals.net)}`;
}
