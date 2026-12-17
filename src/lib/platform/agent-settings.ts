import { z } from "zod";

/**
 * The agents' door to our own brands' settings (Tom, 2026-12-17: "this is our internal app; you should be able to fix
 * all this"). Only Lochside's own brands, only look-and-contact settings (never money, clients or logins), and every
 * change is audited. Used by /api/agent/brand-settings with ripley's pipe token.
 */

/** Our own businesses: the only brands the door opens. */
export const AGENT_BRAND_SLUGS = ["real-estate-bookkeeper", "bookkeeping-conroe"] as const;

const color = z.string().trim().regex(/^#[0-9a-fA-F]{6}$/, "Use a color like #d90500.");
const url = z.string().trim().url().max(2000).refine((value) => value.startsWith("https://"), "Use an https:// address.");

/** The settings agents may change, by BrandTheme field. null clears an optional one. */
export const agentThemeSchema = z
  .object({
    logoUrl: url.nullable(),
    logoDarkUrl: url.nullable(),
    logoMarkUrl: url.nullable(),
    logoMarkDarkUrl: url.nullable(),
    logoAlt: z.string().trim().max(200).nullable(),
    lightColor: color,
    darkColor: color.nullable(),
    accentColor: color,
    accentForegroundColor: color,
    backgroundColor: color,
    foregroundColor: color,
    supportEmail: z.string().trim().email().max(320).nullable(),
    mode: z.enum(["system", "light", "dark"]),
  })
  .partial()
  .strict()
  .refine((value) => Object.keys(value).length > 0, "Name at least one setting to change.");
export type AgentThemeChange = z.infer<typeof agentThemeSchema>;

export const agentChangeSchema = z
  .object({
    brand: z.enum(AGENT_BRAND_SLUGS),
    set: agentThemeSchema,
    /** Who asked and why, kept in the audit record. */
    reason: z.string().trim().min(3).max(500),
    /** The agent making the change (e.g. "johnny"). */
    agent: z.string().trim().min(2).max(40),
    /** Show what would change without saving. */
    dryRun: z.boolean().optional(),
  })
  .strict();
export type AgentChange = z.infer<typeof agentChangeSchema>;

export const AGENT_THEME_FIELDS = [
  "logoUrl",
  "logoDarkUrl",
  "logoMarkUrl",
  "logoMarkDarkUrl",
  "logoAlt",
  "lightColor",
  "darkColor",
  "accentColor",
  "accentForegroundColor",
  "backgroundColor",
  "foregroundColor",
  "supportEmail",
  "mode",
] as const;

/** Only the fields that actually change, with their old values, for the audit record and the reply. */
export function changedFields(before: Record<string, unknown>, set: AgentThemeChange): Record<string, { from: unknown; to: unknown }> {
  const out: Record<string, { from: unknown; to: unknown }> = {};
  for (const [field, to] of Object.entries(set)) {
    const from = before[field] ?? null;
    if (from !== to) out[field] = { from, to };
  }
  return out;
}
