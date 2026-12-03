/**
 * What a group needs (Tom, 2026-12-03): filled after the discovery call, from the call's
 * transcript. Each answer is short plain text; a missing key means "not asked yet".
 */
import { z } from "zod";

export const NEEDS_FIELDS = [
  { key: "members", label: "Who their members are" },
  { key: "struggles", label: "What members struggle with" },
  { key: "topicsThatWorked", label: "Talks that went well (and ones that didn't)" },
  { key: "wouldValue", label: "What would be valuable to them" },
  { key: "speakerProcess", label: "How they book speakers" },
  { key: "recording", label: "Recording" },
  { key: "otherPeople", label: "Other people to talk to" },
  { key: "nextStep", label: "Agreed next step" },
] as const;

export type NeedsKey = (typeof NEEDS_FIELDS)[number]["key"];
export type Needs = Partial<Record<NeedsKey, string>>;

const answer = z.string().trim().max(4_000).transform((value) => value || undefined).optional();
export const needsSchema = z.object(Object.fromEntries(NEEDS_FIELDS.map((field) => [field.key, answer])) as Record<NeedsKey, typeof answer>);

/** Stored JSON back to answers; anything unexpected is dropped. */
export function readNeeds(raw: unknown): Needs {
  const parsed = needsSchema.safeParse(raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {});
  if (!parsed.success) return {};
  return Object.fromEntries(Object.entries(parsed.data).filter(([, value]) => value)) as Needs;
}
