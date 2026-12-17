/**
 * The Real Estate Bookkeeper's stored logo is an SVG that writes its words in fonts it does not embed, so every
 * browser draws substitutes and clips it ("The Real Esta / BOOKKEEPE"). Until the stored setting points at the PNG,
 * show the PNG wordmark (letters baked in) wherever that SVG would appear (Tom, 2026-12-17).
 */
const BROKEN_SVG = "logo-83fb1ac0-00c0-4fdd-a988-e57b6658c147.svg";
const WORDMARK = "/brands/real-estate-bookkeeper/wordmark.png";

export function fixBrandLogo<T extends { theme: { logoUrl: string | null } | null } | null>(brand: T): T {
  if (!brand?.theme?.logoUrl?.endsWith(BROKEN_SVG)) return brand;
  return { ...brand, theme: { ...brand.theme, logoUrl: WORDMARK } };
}
