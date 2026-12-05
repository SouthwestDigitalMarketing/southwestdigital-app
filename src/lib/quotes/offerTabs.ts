import { isQuoteFrozen } from "./isQuoteFrozen";
import { staffProposalHref } from "./staffLinks";
import { resumeOfferHref } from "./kinds";
import type { LifecycleStage } from "./lifecycle";

// Tabs on /offers. Overview holds stats and "Your move"; the other four are
// filtered views of the Manage offers table.
export const OFFER_TABS = ["overview", "waiting", "drafts", "accepted", "archived"] as const;
export type OfferTab = (typeof OFFER_TABS)[number];
export type OfferListTab = Exclude<OfferTab, "overview">;

export const OFFER_TAB_LABEL: Record<OfferTab, string> = {
  overview: "Overview",
  waiting: "Waiting",
  drafts: "Drafts",
  accepted: "Accepted",
  archived: "Archived",
};

export function isOfferTab(value: unknown): value is OfferTab {
  return typeof value === "string" && (OFFER_TABS as readonly string[]).includes(value);
}

// Explicit `tab` wins. Old links (?archived=1, ?status=…, ?bucket=…) still
// land on the matching tab; anything else falls back to Overview.
export function parseOfferTab(params: {
  tab?: string;
  archived?: string;
  status?: string;
  bucket?: string;
}): OfferTab {
  if (isOfferTab(params.tab)) return params.tab;
  if (params.archived === "1" || params.archived === "true") return "archived";
  const legacy = params.status ?? params.bucket;
  if (legacy === "draft") return "drafts";
  if (legacy === "sent") return "waiting";
  if (legacy === "completed") return "accepted";
  if (legacy === "archived") return "archived";
  return "overview";
}

export type OfferTabInput = {
  status: string;
  publishedAt: Date | null;
  firstSentAt: Date | null;
  engagement: {
    status?: string | null;
    signedAt: Date | null;
    onboardingFeeStatus: string | null;
    onboardingData?: unknown;
  } | null;
};

const ACCEPTED_STATUSES = new Set(["accepted", "completed", "signed", "paid"]);

// Signed or paid, whatever the raw status says. Archived/rejected offers can
// still have been accepted (the stats count them); the tab logic checks the
// archive first.
export function offerWasAccepted(input: OfferTabInput): boolean {
  if (ACCEPTED_STATUSES.has(input.status.toLowerCase())) return true;
  if (input.engagement?.onboardingFeeStatus === "PAID") return true;
  return isQuoteFrozen({ engagement: input.engagement });
}

// Which list tab an offer belongs in. A published-but-unsent offer can still
// carry status "draft" with publishedAt set — it is Waiting, not a draft.
export function offerListTab(input: OfferTabInput): OfferListTab {
  const status = input.status.toLowerCase();
  if (status === "archived" || status === "rejected") return "archived";
  if (offerWasAccepted(input)) return "accepted";
  if (status === "draft" && !input.publishedAt && !input.firstSentAt) return "drafts";
  return "waiting";
}

// Same monthly / one-time figures the Manage offers table shows: the saved
// pricing snapshot first, then line items, then the stored totals.
export function offerMoneyTotals(quote: {
  snapshotJson: unknown;
  lineItems: { amount: unknown; billingType: string }[];
  totalRecurring: unknown;
  totalOneTime: unknown;
}): { monthly: number; oneTime: number } {
  const snapshot =
    quote.snapshotJson && typeof quote.snapshotJson === "object" && !Array.isArray(quote.snapshotJson)
      ? (quote.snapshotJson as { pricing?: { maintain?: { monthly?: number; totalOneTime?: number } } })
      : {};
  const sum = (billingType: string) =>
    quote.lineItems
      .filter((item) => item.billingType.toLowerCase() === billingType)
      .reduce((total, item) => total + Number(item.amount), 0);
  const monthly = snapshot.pricing?.maintain?.monthly ?? (sum("recurring") || Number(quote.totalRecurring));
  const oneTime = snapshot.pricing?.maintain?.totalOneTime ?? (sum("one_time") || Number(quote.totalOneTime));
  return {
    monthly: Number.isFinite(monthly) ? monthly : 0,
    oneTime: Number.isFinite(oneTime) ? oneTime : 0,
  };
}

// Where a tap on an offer's name goes. Published offers open the staff
// preview in a new tab (staffPreview never stamps firstViewedAt). Unpublished
// accepted offers open the record; drafts open the editor.
export function offerOpenTarget(input: {
  id: string;
  kind: string;
  snapshot: { contactIds?: string[]; kind?: string };
  publicToken: string | null;
  stage: LifecycleStage;
  frozen: boolean;
  staffAccess?: boolean;
}): { href: string; newTab: boolean } {
  if (input.publicToken && input.stage !== "DRAFT") {
    return { href: staffProposalHref(`/proposal/${input.publicToken}`, { staffAccess: input.staffAccess }), newTab: true };
  }
  if (input.frozen) return { href: `/offers/${input.id}`, newTab: false };
  return {
    href: resumeOfferHref({ id: input.id, kind: input.snapshot.kind ?? input.kind, snapshot: input.snapshot }),
    newTab: false,
  };
}
