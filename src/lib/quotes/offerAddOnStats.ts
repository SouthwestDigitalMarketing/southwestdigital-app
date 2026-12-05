import { readAcceptedSelection } from "@/lib/engagements/acceptedPayment";
import { parseProposalCheckoutSelection } from "@/lib/engagements/proposalCheckout";
import { proposalServiceAddOns } from "./proposalServices";
import { offerWasAccepted, type OfferTabInput } from "./offerTabs";
import { periodStart, type OfferStatsPeriod } from "./offerStats";

export type OfferAddOnStatsRow = OfferTabInput & {
  /** What the client saw: publishedSnapshotJson, else snapshotJson. */
  snapshot: unknown;
};

export type OfferAddOnStat = {
  id: string;
  name: string;
  cadence: "monthly" | "one-time";
  /** Offers first sent/published in the period that showed this add-on. */
  offered: number;
  /** Offers signed in the period whose stored selection included it. */
  picked: number;
  /**
   * Cohort rate, like the page's other rates: of the offers counted in
   * `offered`, the share later accepted with this add-on picked. Null when
   * nothing was offered or every accepted offer in the cohort is unknown.
   */
  pickRate: number | null;
  /** List price of the picks signed in the period (before any 12-month discount). */
  revenue: number;
  /** Offers signed in the period that showed it but have no readable selection. */
  unknown: number;
};

export type OfferAddOnStats = {
  addOns: OfferAddOnStat[];
  /** Accepted offers in the period that showed add-ons but whose picks cannot be read. */
  unknownOffers: number;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function earliest(...dates: (Date | null | undefined)[]): Date | null {
  const real = dates.filter((date): date is Date => date instanceof Date && !Number.isNaN(date.getTime()));
  if (real.length === 0) return null;
  return real.reduce((a, b) => (a.getTime() <= b.getTime() ? a : b));
}

/**
 * Picks recorded when the client signed: the frozen
 * `onboardingData.proposalAcceptance.selection` (tier +
 * selectedAdditionalOptionIds). Only ids the checkout could charge for that
 * tier count. Null = unknown (older acceptances without a frozen selection,
 * hourly checkouts); the mutable builder state is never used as a guess.
 */
function readPickedAddOnIds(
  onboardingData: unknown,
  offered: ReturnType<typeof proposalServiceAddOns>,
): Set<string> | null {
  const { services } = readAcceptedSelection(onboardingData);
  const selection = parseProposalCheckoutSelection(services);
  if (!selection) return null;
  const forTier = new Set(
    offered.filter((item) => item.packageIds.includes(selection.tier)).map((item) => item.id),
  );
  return new Set(selection.selectedAdditionalOptionIds.filter((id) => forTier.has(id)));
}

/**
 * Optional add-on interest across real offers (callers drop tests).
 * "Offered" = the client-visible snapshot listed the add-on as purchasable
 * (shown, applicable, priced, in at least one package; required add-ons are
 * not optional and are left out), counted by first send/publish date.
 * "Picked" and revenue count by signature date, like Accepted / Monthly won.
 */
export function aggregateOfferAddOnStats(
  rows: OfferAddOnStatsRow[],
  period: OfferStatsPeriod,
  now: Date = new Date(),
): OfferAddOnStats {
  const start = periodStart(period, now);
  const inPeriod = (date: Date | null) =>
    start === null ? true : date !== null && date.getTime() >= start.getTime() && date.getTime() <= now.getTime();

  const stats = new Map<string, OfferAddOnStat & { cohortPicked: number; cohortKnown: number }>();
  let unknownOffers = 0;

  for (const row of rows) {
    const snapshot = isRecord(row.snapshot) ? row.snapshot : {};
    const offered = proposalServiceAddOns(isRecord(snapshot.assessment) ? snapshot.assessment : {}).filter(
      (item) => item.required !== true,
    );
    if (offered.length === 0) continue;

    const sentAt = earliest(row.firstSentAt, row.publishedAt);
    const sentInPeriod = sentAt !== null && inPeriod(sentAt);
    const accepted = offerWasAccepted(row);
    const signedAt = row.engagement?.signedAt ?? null;
    const signedInPeriod = accepted && (signedAt ? inPeriod(signedAt) : start === null);
    if (!sentInPeriod && !signedInPeriod) continue;

    const picks = accepted ? readPickedAddOnIds(row.engagement?.onboardingData, offered) : null;
    if (signedInPeriod && picks === null) unknownOffers += 1;

    for (const item of offered) {
      let stat = stats.get(item.id);
      if (!stat) {
        stat = {
          id: item.id,
          name: item.name,
          cadence: item.billingCadence,
          offered: 0,
          picked: 0,
          pickRate: null,
          revenue: 0,
          unknown: 0,
          cohortPicked: 0,
          cohortKnown: 0,
        };
        stats.set(item.id, stat);
      }
      if (sentInPeriod) {
        stat.offered += 1;
        // Unknown accepted offers stay out of the rate entirely.
        if (!accepted || picks !== null) {
          stat.cohortKnown += 1;
          if (picks?.has(item.id)) stat.cohortPicked += 1;
        }
      }
      if (signedInPeriod) {
        if (picks === null) stat.unknown += 1;
        else if (picks.has(item.id)) {
          stat.picked += 1;
          stat.revenue += item.monthlyPrice;
        }
      }
    }
  }

  const addOns = [...stats.values()]
    .map(({ cohortPicked, cohortKnown, ...stat }) => ({
      ...stat,
      revenue: Math.round(stat.revenue * 100) / 100,
      pickRate: cohortKnown > 0 ? cohortPicked / cohortKnown : null,
    }))
    .sort((a, b) => b.offered - a.offered || b.picked - a.picked || a.name.localeCompare(b.name));
  return { addOns, unknownOffers };
}
