import { readPaidProposal } from "@/lib/gsa/progress";
import { offerListTab, offerWasAccepted, type OfferTabInput } from "./offerTabs";

export const OFFER_STATS_PERIODS = ["30d", "90d", "ytd", "all"] as const;
export type OfferStatsPeriod = (typeof OFFER_STATS_PERIODS)[number];

export const OFFER_STATS_PERIOD_LABEL: Record<OfferStatsPeriod, string> = {
  "30d": "30 days",
  "90d": "90 days",
  ytd: "This year",
  all: "All time",
};

export function parseOfferStatsPeriod(raw: string | undefined): OfferStatsPeriod {
  return (OFFER_STATS_PERIODS as readonly string[]).includes(raw ?? "") ? (raw as OfferStatsPeriod) : "90d";
}

/** Start of the period, or null for all time. "This year" is Jan 1 UTC. */
export function periodStart(period: OfferStatsPeriod, now: Date = new Date()): Date | null {
  if (period === "all") return null;
  if (period === "ytd") return new Date(Date.UTC(now.getUTCFullYear(), 0, 1));
  const days = period === "30d" ? 30 : 90;
  return new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
}

export type OfferStatsRow = OfferTabInput & {
  createdAt: Date;
  firstViewedAt: Date | null;
  monthly: number;
  oneTime: number;
};

export type OfferStats = {
  made: number;
  sent: number;
  viewed: number;
  accepted: number;
  paid: number;
  /** Of offers sent in the period: share viewed / accepted. Null when none were sent. */
  viewedRate: number | null;
  acceptedRate: number | null;
  monthlyWon: number;
  oneTimeWon: number;
  /** Current, not period-bound: monthly value of everything on the Waiting tab. */
  monthlyWaiting: number;
  waitingCount: number;
  /** Mean days from first send (or publish) to signature, accepted offers in the period. */
  avgDaysToAccept: number | null;
};

const DAY_MS = 24 * 60 * 60 * 1000;

function earliest(...dates: (Date | null | undefined)[]): Date | null {
  const real = dates.filter((date): date is Date => date instanceof Date && !Number.isNaN(date.getTime()));
  if (real.length === 0) return null;
  return real.reduce((a, b) => (a.getTime() <= b.getTime() ? a : b));
}

/**
 * Counts each event by its own date within the period: made = createdAt,
 * sent = earliest of firstSentAt/publishedAt, viewed = firstViewedAt (only
 * client views stamp it), accepted = engagement.signedAt, paid = the recorded
 * payment date (falls back to signedAt). An accepted offer with no signedAt
 * has no date, so it only counts under "All time". Rates are a cohort: of the
 * offers sent in the period, how many were viewed / accepted (any time).
 * Callers exclude test proposals before passing rows in.
 */
export function aggregateOfferStats(
  rows: OfferStatsRow[],
  period: OfferStatsPeriod,
  now: Date = new Date(),
): OfferStats {
  const start = periodStart(period, now);
  const inPeriod = (date: Date | null) =>
    start === null ? true : date !== null && date.getTime() >= start.getTime() && date.getTime() <= now.getTime();

  let made = 0;
  let sent = 0;
  let viewed = 0;
  let accepted = 0;
  let paid = 0;
  let sentCohort = 0;
  let sentCohortViewed = 0;
  let sentCohortAccepted = 0;
  let monthlyWon = 0;
  let oneTimeWon = 0;
  let monthlyWaiting = 0;
  let waitingCount = 0;
  let daysTotal = 0;
  let daysCount = 0;

  for (const row of rows) {
    const wasAccepted = offerWasAccepted(row);
    const sentAt = earliest(row.firstSentAt, row.publishedAt);
    const signedAt = row.engagement?.signedAt ?? null;

    if (inPeriod(row.createdAt)) made += 1;
    if (sentAt && inPeriod(sentAt)) {
      sent += 1;
      sentCohort += 1;
      if (row.firstViewedAt) sentCohortViewed += 1;
      if (wasAccepted) sentCohortAccepted += 1;
    }
    if (row.firstViewedAt && inPeriod(row.firstViewedAt)) viewed += 1;

    if (wasAccepted && (signedAt ? inPeriod(signedAt) : start === null)) {
      accepted += 1;
      monthlyWon += row.monthly;
      oneTimeWon += row.oneTime;
      const sentForTiming = row.firstSentAt ?? row.publishedAt;
      if (signedAt && sentForTiming) {
        daysTotal += Math.max(0, (signedAt.getTime() - sentForTiming.getTime()) / DAY_MS);
        daysCount += 1;
      }
    }

    if (row.engagement?.onboardingFeeStatus === "PAID") {
      const paidAt = readPaidProposal(row.engagement.onboardingData).paidAt ?? signedAt;
      if (paidAt ? inPeriod(paidAt) : start === null) paid += 1;
    }

    if (offerListTab(row) === "waiting") {
      waitingCount += 1;
      monthlyWaiting += row.monthly;
    }
  }

  return {
    made,
    sent,
    viewed,
    accepted,
    paid,
    viewedRate: sentCohort > 0 ? sentCohortViewed / sentCohort : null,
    acceptedRate: sentCohort > 0 ? sentCohortAccepted / sentCohort : null,
    monthlyWon,
    oneTimeWon,
    monthlyWaiting,
    waitingCount,
    avgDaysToAccept: daysCount > 0 ? daysTotal / daysCount : null,
  };
}
