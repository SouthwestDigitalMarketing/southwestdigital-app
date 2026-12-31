import { isPriority, type RunItem } from "./build";

/**
 * Kinds of Run Sheet work and the SOP that covers each (Tom, 2026-12-11:
 * "for every item we should have the SOP there", and once he trusts the SOP
 * the AI does that kind of item).
 *
 * A kind is what trust applies to: trusting "duty:daily-bank-feeds" covers
 * every client's bank feeds from then on. One-off pipe tasks are their own
 * kind ("task:<pipeId>").
 */

/**
 * Built-in links, only where the SOP plainly covers the work (Ummon,
 * 2026-12-11). Everything else shows "No SOP" until Tom links or writes one;
 * a RunSheetKind row overrides these.
 */
export const DEFAULT_SOP: Record<string, string> = {
  "duty:daily-bank-feeds": "sops/sop-bank-feed-review.md",
  "duty:daily-messages": "sops/sop-client-messages.md",
  "client-comms": "sops/sop-client-comms.md",
  "duty:monthly-close": "sops/sop-monthly-close.md",
  "duty:onboarding-records": "sops/sop-client-setup.md",
  "duty:onboarding-quickbooks": "sops/sop-client-setup.md",
  "duty:onboarding-double": "sops/sop-client-setup.md",
  "duty:onboarding-portal-invite": "sops/sop-client-setup.md",
  "duty:onboarding-documents": "sops/sop-client-setup.md",
  "duty:onboarding-opening-balances": "sops/sop-client-setup.md",
};

export type KindState = {
  key: string;
  /** null = use DEFAULT_SOP; "" = no SOP, chosen on purpose. */
  sopPath: string | null;
  trust: string;
  trustedAt: Date | null;
  trustedBy: string | null;
  trustedSha: string | null;
  priority: string | null;
};

export type SopIndex = Map<string, { title: string; sha: string }>;

export type TrustState = "none" | "manual" | "trusted" | "stale";

/**
 * "trusted" only while the SOP Tom trusted is the one in the vault now; an edit
 * since makes it "stale" until he looks again. "none" = no SOP to trust.
 */
export function trustOf(kind: string, state: KindState | undefined, sops: SopIndex): TrustState {
  const path = sopPathFor(kind, state);
  const sop = path ? sops.get(path) : undefined;
  if (!sop) return "none";
  if (state?.trust !== "trusted") return "manual";
  return state.trustedSha === sop.sha ? "trusted" : "stale";
}

/** The SOP path a kind uses, after any override. */
export function sopPathFor(kind: string, state: KindState | undefined): string | null {
  if (state && state.sopPath !== null) return state.sopPath || null;
  return DEFAULT_SOP[kind] ?? null;
}

/**
 * Puts each row's SOP, trust and Tom's priority (when he set one) on it. Trust only counts while the kind has an
 * SOP that exists: an agent with no instructions is not trusted to do anything.
 */
export function linkKinds(items: RunItem[], kinds: Map<string, KindState>, sops: SopIndex): RunItem[] {
  return items.map((item) => {
    if (!item.kind) return item;
    const state = kinds.get(item.kind);
    const path = sopPathFor(item.kind, state);
    const found = path ? sops.get(path) : undefined;
    const sop = path && found ? { path, title: found.title } : null;
    const priority = isPriority(state?.priority) ? state.priority : item.priority;
    return { ...item, sop, trusted: trustOf(item.kind, state, sops) === "trusted", priority };
  });
}

/** "SOP — monthly close in Double" -> "monthly close in Double". */
export function shortSopTitle(title: string): string {
  return title.replace(/^SOP\s*[—:-]\s*/i, "").trim();
}
