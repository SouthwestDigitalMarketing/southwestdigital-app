import { isQuoteFrozen } from "@/lib/quotes/isQuoteFrozen";
import { proposalNeedsStaffAccess, staffProposalHref } from "@/lib/quotes/staffLinks";
import Link from "next/link";
import { Copy, Eye, FlaskConical } from "lucide-react";
import { BrandStatus, type Prisma } from "@prisma/client";
import { requireQuoteStaff } from "@/lib/quotes/access";
import { prisma } from "@/lib/prisma";
import { withBrandDataTransaction } from "@/lib/tenancy/context";
import { formatUsd } from "@/lib/quotes/format";
import { expiryBadgeForQuote } from "@/lib/quotes/expiryBadge";
import { quoteIsTestProposal, realProposalTake, testProposalMatchWhere } from "@/lib/quotes/testProposal";
import { isOfferKindKey, OFFER_KINDS, resumeOfferHref } from "@/lib/quotes/kinds";
import { quoteContactSummaryFromSnapshot } from "@/lib/quotes/clientInfo";
import {
  deriveLifecycleStage,
  isStale,
  nextStaffAction,
  type NextActionKey,
} from "@/lib/quotes/lifecycle";
import { bucketForStatus, outcomeLabel, type OfferBucket } from "@/lib/quotes/status";
import {
  OFFER_TAB_LABEL,
  OFFER_TABS,
  offerListTab,
  offerMoneyTotals,
  offerOpenTarget,
  parseOfferTab,
  type OfferListTab,
  type OfferTab,
} from "@/lib/quotes/offerTabs";
import {
  aggregateOfferStats,
  OFFER_STATS_PERIOD_LABEL,
  OFFER_STATS_PERIODS,
  parseOfferStatsPeriod,
  type OfferStats,
  type OfferStatsPeriod,
} from "@/lib/quotes/offerStats";
import { aggregateOfferAddOnStats, type OfferAddOnStats } from "@/lib/quotes/offerAddOnStats";
import { OfferStatusButtons } from "./OfferStatusButtons";
import { OffersListControls } from "./OffersListControls";
import { OfferContactCell } from "./OfferContactCell";
import { DuplicateOfferButton } from "./DuplicateOfferButton";
import { DuplicateOfferFocus } from "./DuplicateOfferFocus";
import { SendOfferEmailButton } from "./SendOfferEmailButton";
import { OfferEditButton } from "./OfferEditButton";
import { KeyboardListRegion } from "@/components/keyboard/KeyboardListRegion";
import styles from "./offers-table.module.css";

type SortKey = "contact" | "status" | "mrr" | "lump" | "lastSent";
type SearchParams = Promise<{
  sent?: string;
  contact?: string;
  status?: string;
  kind?: string;
  archived?: string;
  bucket?: string;
  tab?: string;
  period?: string;
  showTests?: string;
  sort?: string;
  order?: string;
  highlight?: string;
}>;

const BUCKET_STYLE: Record<OfferBucket, string> = {
  draft: "bg-slate-100 text-slate-600",
  sent: "bg-blue-50 text-blue-700",
  completed: "bg-emerald-50 text-emerald-700",
  archived: "bg-slate-50 text-slate-500",
};

function formatLastSentAge(date: Date | null) {
  if (!date) return "Not sent";
  const days = Math.max(0, Math.floor((Date.now() - date.getTime()) / (24 * 60 * 60 * 1000)));
  if (days === 0) return "Today";
  return `${days} ${days === 1 ? "day" : "days"} ago`;
}

function daysStaleFrom(date: Date | null) {
  if (!date) return 0;
  return Math.max(0, Math.floor((Date.now() - date.getTime()) / (24 * 60 * 60 * 1000)));
}

function parseSortKey(value: string | undefined): SortKey {
  if (value === "contact" || value === "status" || value === "mrr" || value === "lump" || value === "lastSent") {
    return value;
  }
  return "lastSent";
}

function SortableHeader({
  label,
  sortKey,
  currentSort,
  currentOrder,
  params,
}: {
  label: string;
  sortKey: SortKey;
  currentSort: SortKey;
  currentOrder: "asc" | "desc";
  params: Awaited<SearchParams>;
}) {
  const nextOrder = currentSort === sortKey && currentOrder === "asc" ? "desc" : "asc";
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (typeof value === "string" && key !== "sort" && key !== "order") query.set(key, value);
  }
  query.set("sort", sortKey);
  query.set("order", nextOrder);

  return (
    <th className="px-5 py-2 text-base font-semibold normal-case text-slate-700">
      <Link href={`/offers?${query.toString()}`} className="inline-flex items-center gap-1 hover:text-slate-950">
        {label}
        {currentSort === sortKey ? <span aria-hidden="true">{currentOrder === "asc" ? "↑" : "↓"}</span> : null}
      </Link>
    </th>
  );
}

// Links between tabs and periods keep the filters that matter across them.
function offersHref(params: Awaited<SearchParams>, next: { tab?: OfferTab; period?: OfferStatsPeriod }) {
  const query = new URLSearchParams();
  for (const key of ["contact", "kind", "showTests", "sort", "order", "period"] as const) {
    const value = params[key];
    if (typeof value === "string" && value) query.set(key, value);
  }
  if (next.tab && next.tab !== "overview") query.set("tab", next.tab);
  if (next.period) {
    if (next.period === "90d") query.delete("period");
    else query.set("period", next.period);
  }
  const qs = query.toString();
  return qs ? `/offers?${qs}` : "/offers";
}

function OffersTabBar({
  current,
  counts,
  params,
}: {
  current: OfferTab;
  counts: Record<OfferTab, number>;
  params: Awaited<SearchParams>;
}) {
  return (
    <nav aria-label="Offer views" className="-mx-4 mt-6 overflow-x-auto px-4 sm:-mx-8 sm:px-8">
      <ul className="flex min-w-max gap-2 border-b border-slate-200 pb-2">
        {OFFER_TABS.map((tab) => {
          const active = tab === current;
          return (
            <li key={tab}>
              <Link
                href={offersHref(params, { tab })}
                aria-current={active ? "page" : undefined}
                className={`inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-base font-semibold transition ${
                  active ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                {OFFER_TAB_LABEL[tab]}
                <span
                  className={`inline-flex min-w-6 items-center justify-center rounded-full px-1.5 text-sm ${
                    active ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {counts[tab]}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function formatRate(rate: number | null) {
  return rate === null ? "—" : `${Math.round(rate * 100)}%`;
}

function StatTile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
      <p className="text-sm font-medium text-slate-500">{label}</p>
      <p className="mt-1 text-2xl font-semibold text-slate-900">{value}</p>
      {hint ? <p className="mt-0.5 text-sm text-slate-500">{hint}</p> : null}
    </div>
  );
}

function OffersOverviewStats({
  stats,
  period,
  params,
}: {
  stats: OfferStats;
  period: OfferStatsPeriod;
  params: Awaited<SearchParams>;
}) {
  return (
    <section className="pt-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-slate-700">How offers are doing</h2>
        <nav aria-label="Stats period" className="flex flex-wrap gap-1">
          {OFFER_STATS_PERIODS.map((option) => (
            <Link
              key={option}
              href={offersHref(params, { tab: "overview", period: option })}
              aria-current={option === period ? "true" : undefined}
              className={`inline-flex min-h-10 items-center rounded-full border px-3 text-sm font-semibold transition ${
                option === period
                  ? "border-slate-900 bg-slate-900 text-white"
                  : "border-slate-300 text-slate-600 hover:border-slate-500 hover:text-slate-900"
              }`}
            >
              {OFFER_STATS_PERIOD_LABEL[option]}
            </Link>
          ))}
        </nav>
      </div>
      <p className="mt-1 text-sm text-slate-500">
        Real offers only (tests left out). Each number counts the event in the period: made, first sent or
        published, first opened by the client, signed, paid. Rates are of the offers sent in the period.
      </p>
      <div className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-3 lg:grid-cols-5">
        <StatTile label="Offers made" value={String(stats.made)} />
        <StatTile label="Sent / published" value={String(stats.sent)} />
        <StatTile label="Viewed by client" value={String(stats.viewed)} hint={`${formatRate(stats.viewedRate)} of sent`} />
        <StatTile label="Accepted" value={String(stats.accepted)} hint={`${formatRate(stats.acceptedRate)} of sent`} />
        <StatTile label="Paid" value={String(stats.paid)} />
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2 md:grid-cols-4">
        <StatTile label="Monthly won" value={formatUsd(stats.monthlyWon)} hint="per month" />
        <StatTile label="One-time won" value={formatUsd(stats.oneTimeWon)} />
        <StatTile
          label="Monthly waiting"
          value={formatUsd(stats.monthlyWaiting)}
          hint={`${stats.waitingCount} ${stats.waitingCount === 1 ? "offer" : "offers"} out now`}
        />
        <StatTile
          label="Sent to accepted"
          value={stats.avgDaysToAccept === null ? "—" : `${Math.round(stats.avgDaysToAccept)} days`}
          hint="average"
        />
      </div>
    </section>
  );
}

function OffersAddOnStats({ stats }: { stats: OfferAddOnStats }) {
  return (
    <section className="pt-6">
      <h2 className="text-lg font-semibold text-slate-700">Add-ons</h2>
      <p className="mt-1 text-sm text-slate-500">
        Optional add-ons the client could buy. Offered counts offers sent in the period that showed it; picked
        counts offers signed in the period that included it. Pick rate is of the offers sent in the period.
      </p>
      {stats.addOns.length === 0 ? (
        <p className="mt-3 text-sm text-slate-500">No offers in this period showed an optional add-on.</p>
      ) : (
        <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-slate-500">
                <th scope="col" className="px-4 py-2 font-medium">Add-on</th>
                <th scope="col" className="px-4 py-2 text-right font-medium">Offered</th>
                <th scope="col" className="px-4 py-2 text-right font-medium">Picked</th>
                <th scope="col" className="px-4 py-2 text-right font-medium">Pick rate</th>
                <th scope="col" className="px-4 py-2 text-right font-medium">Revenue from picks</th>
              </tr>
            </thead>
            <tbody>
              {stats.addOns.map((item) => (
                <tr key={item.id} className="border-t border-slate-100">
                  <th scope="row" className="px-4 py-2 text-left font-medium text-slate-900">{item.name}</th>
                  <td className="px-4 py-2 text-right tabular-nums">{item.offered}</td>
                  <td className="px-4 py-2 text-right tabular-nums">
                    {item.picked}
                    {item.unknown > 0 ? <span className="text-slate-500"> (+{item.unknown} unknown*)</span> : null}
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums">{formatRate(item.pickRate)}</td>
                  <td className="px-4 py-2 text-right tabular-nums">
                    {formatUsd(item.revenue)}
                    {item.cadence === "monthly" ? "/mo" : " one-time"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-2 text-xs text-slate-500">
        Revenue is the list price shown on the offer, before any 12-month discount. Picks are read from the
        selection frozen when the client signed.
        {stats.unknownOffers > 0
          ? ` *${stats.unknownOffers} signed ${stats.unknownOffers === 1 ? "offer has" : "offers have"} no stored selection (older or hourly sign-ups), so ${stats.unknownOffers === 1 ? "its" : "their"} add-on picks are unknown and left out of the counts and rates.`
          : ""}
      </p>
    </section>
  );
}

export default async function QuotesPage({ searchParams }: { searchParams: SearchParams }) {
  const { brand, isPlatformOperator, dataContext } = await requireQuoteStaff();
  const params = await searchParams;
  const contactId = typeof params.contact === "string" ? params.contact.trim() : "";
  const highlightId = typeof params.highlight === "string" ? params.highlight.trim() : "";
  const kindFilter =
    typeof params.kind === "string" && isOfferKindKey(params.kind) ? params.kind : "all";
  const showTests = params.showTests === "1";
  const period = parseOfferStatsPeriod(params.period);
  const sortKey = parseSortKey(params.sort);
  const sortOrder: "asc" | "desc" = params.order === "asc" ? "asc" : "desc";
  const orderBy: Prisma.QuoteOrderByWithRelationInput =
    sortKey === "contact"
      ? { client: { name: sortOrder } }
      : sortKey === "status"
        ? { status: sortOrder }
        : sortKey === "mrr"
          ? { totalRecurring: sortOrder }
          : sortKey === "lump"
            ? { totalOneTime: sortOrder }
            : { sentAt: sortOrder };

  // Every offer for this brand, read once: it drives the tab counts, the
  // Overview stats and "Your move". The table below still reads its own page.
  const allOffers = await prisma.quote.findMany({
    where: { brandId: brand.id },
    select: {
      id: true,
      kind: true,
      status: true,
      offerCode: true,
      publicToken: true,
      createdAt: true,
      publishedAt: true,
      firstSentAt: true,
      firstViewedAt: true,
      lastActivityAt: true,
      lastFollowUpAt: true,
      snapshotJson: true,
      publishedSnapshotJson: true,
      totalRecurring: true,
      totalOneTime: true,
      client: true,
      lineItems: { select: { amount: true, billingType: true } },
      engagement: {
        select: { status: true, signedAt: true, onboardingFeeStatus: true, onboardingData: true, isTestProposal: true },
      },
    },
  });
  const classified = allOffers.map((quote) => ({
    quote,
    tab: offerListTab(quote),
    isTest: quoteIsTestProposal(quote),
    ...offerMoneyTotals(quote),
  }));
  const visible = showTests ? classified : classified.filter((row) => !row.isTest);
  const kindVisible =
    kindFilter === "all" ? visible : visible.filter((row) => (row.quote.kind ?? "") === kindFilter);

  // An explicit ?tab wins. A bare ?highlight (e.g. after duplicating) opens
  // the tab that holds that offer so the highlighted row is on screen.
  const highlightTab = highlightId ? classified.find((row) => row.quote.id === highlightId)?.tab : undefined;
  const tab: OfferTab =
    params.tab === undefined && highlightTab ? highlightTab : parseOfferTab(params);
  const listTab: OfferListTab | null = tab === "overview" ? null : tab;

  const followUpItems = visible
    .map(({ quote }) => {
      const stage = deriveLifecycleStage({
        status: quote.status,
        publishedAt: quote.publishedAt,
        firstSentAt: quote.firstSentAt,
        firstViewedAt: quote.firstViewedAt,
        engagement: quote.engagement,
      });
      const action = nextStaffAction({
        stage,
        lastActivityAt: quote.lastActivityAt,
        lastFollowUpAt: quote.lastFollowUpAt,
      });
      if (
        action !== "SEND_READY" &&
        action !== "NUDGE_UNVIEWED" &&
        action !== "NUDGE_UNSIGNED" &&
        action !== "NUDGE_UNPAID"
      ) {
        return null;
      }
      const summary = quoteContactSummaryFromSnapshot(quote.snapshotJson, quote.client);
      const clientLabel =
        summary.name ||
        summary.company ||
        quote.client.name ||
        `Offer *${quote.offerCode.slice(-4)}`;
      // For SEND_READY the "quiet" timer is measured against publishedAt
      // (how long has it sat unshared), not lastActivityAt.
      const referenceDate =
        action === "SEND_READY" ? quote.publishedAt : quote.lastActivityAt;
      const daysStale = daysStaleFrom(referenceDate);
      const stageHint =
        action === "SEND_READY"
          ? "Published, not sent yet"
          : action === "NUDGE_UNVIEWED"
            ? "Not opened yet"
            : action === "NUDGE_UNSIGNED"
              ? "Viewed, no signature"
              : "Signed, no payment";
      const snapshot =
        quote.snapshotJson && typeof quote.snapshotJson === "object"
          ? (quote.snapshotJson as { contactIds?: string[]; kind?: string })
          : {};
      const open = offerOpenTarget({
        id: quote.id,
        kind: quote.kind,
        snapshot,
        publicToken: quote.publicToken,
        stage,
        frozen: isQuoteFrozen(quote),
        staffAccess: proposalNeedsStaffAccess(quote),
      });
      return { id: quote.id, clientLabel, daysStale, stageHint, action, open };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .sort((a, b) => b.daysStale - a.daysStale);

  const tabCounts: Record<OfferTab, number> = {
    overview: followUpItems.length,
    waiting: 0,
    drafts: 0,
    accepted: 0,
    archived: 0,
  };
  for (const row of kindVisible) tabCounts[row.tab] += 1;

  const stats =
    tab === "overview"
      ? aggregateOfferStats(
          classified
            .filter((row) => !row.isTest)
            .map((row) => ({ ...row.quote, monthly: row.monthly, oneTime: row.oneTime })),
          period,
        )
      : null;

  const addOnStats =
    tab === "overview"
      ? aggregateOfferAddOnStats(
          classified
            .filter((row) => !row.isTest)
            .map((row) => ({ ...row.quote, snapshot: row.quote.publishedSnapshotJson ?? row.quote.snapshotJson })),
          period,
        )
      : null;

  // The table keeps its own sorted, paged fetch. The tab narrows it to the
  // ids classified above (tests included, so the existing over-fetch and
  // in-memory test filter below still behave exactly as before).
  const tabIds = listTab ? classified.filter((row) => row.tab === listTab).map((row) => row.quote.id) : [];
  const listWhere: Prisma.QuoteWhereInput = {
    brandId: brand.id,
    id: { in: tabIds },
    ...(kindFilter === "all" ? {} : { kind: kindFilter }),
  };
  // Test rows fetched before the in-memory filter would displace real offers
  // off the only staff list (`take: 50` runs first). Count tests with the
  // null-safe positive matcher and over-fetch by that count, so the filter
  // below still leaves 50 real rows. The toggle itself is unchanged.
  const testCount = showTests || !listTab
    ? 0
    : await prisma.quote.count({ where: { AND: [listWhere, testProposalMatchWhere()] } });

  const [fetchedQuotes, contacts, contact, tags, clients, platformBrands] = await Promise.all([
    listTab
      ? prisma.quote.findMany({
          where: listWhere,
          orderBy,
          take: realProposalTake(testCount),
          include: {
            client: true,
            lineItems: { select: { amount: true, billingType: true } },
            engagement: {
              select: { status: true, signedAt: true, onboardingFeeStatus: true, onboardingData: true, isTestProposal: true },
            },
          },
        })
      : Promise.resolve([]),
    listTab
      ? withBrandDataTransaction(dataContext, (transaction) => transaction.contact.findMany({
          where: { brandId: brand.id, isActive: true },
          orderBy: [{ name: "asc" }, { id: "asc" }],
          select: { id: true, name: true, company: true, email: true },
        }))
      : Promise.resolve([]),
    contactId
      ? withBrandDataTransaction(dataContext, (transaction) => transaction.contact.findFirst({
          where: { id: contactId, brandId: brand.id },
          select: { id: true, name: true, company: true, email: true },
        }))
      : Promise.resolve(null),
    listTab
      ? prisma.contactTag.findMany({
          where: { brandId: brand.id, isActive: true },
          orderBy: [{ sortOrder: "asc" }, { label: "asc" }],
          select: { id: true, label: true, kind: true },
        })
      : Promise.resolve([]),
    listTab
      ? prisma.ticketClient.findMany({
          where: { brandId: brand.id, isActive: true },
          orderBy: { name: "asc" },
          select: { id: true, name: true, code: true },
        })
      : Promise.resolve([]),
    isPlatformOperator && listTab
      ? prisma.brand.findMany({
          where: { status: BrandStatus.ACTIVE },
          orderBy: { name: "asc" },
          select: { id: true, name: true },
        })
      : Promise.resolve([]),
  ]);

  // Test proposals stay viewable and signable, but hide from the staff list
  // by default. Staff can reveal them with ?showTests=1. The fetch above
  // over-fetches by the test count, so the slice still yields 50 real rows.
  const listed = showTests
    ? fetchedQuotes
    : fetchedQuotes.filter((quote) => !quoteIsTestProposal(quote)).slice(0, 50);

  const contactCreationOptions = {
    tags,
    clients: clients.map((client) => ({
      id: client.id,
      label: client.name?.trim() || client.code,
    })),
    brands: platformBrands.map((item) => ({ id: item.id, label: item.name })),
  };

  // Open drafts for editing and published offers in authorized staff preview.
  // A row shortcut must never bypass the viewed/signed offer edit warning.
  const rowOpenHrefs = Object.fromEntries(
    listed.map((quote) => {
      const rowSnapshot =
        quote.snapshotJson && typeof quote.snapshotJson === "object"
          ? (quote.snapshotJson as { contactIds?: string[]; kind?: string })
          : {};
      return [
        quote.id,
        isQuoteFrozen(quote)
          ? `/offers/${quote.id}`
          : deriveLifecycleStage(quote) === "DRAFT"
          ? resumeOfferHref({
              id: quote.id,
              kind: rowSnapshot.kind ?? quote.kind,
              snapshot: rowSnapshot,
            })
          : quote.publicToken
            ? staffProposalHref(`/proposal/${quote.publicToken}`, { staffAccess: proposalNeedsStaffAccess(quote) })
            : `/offers/${quote.id}`,
      ];
    }),
  );

  return (
    <div className="px-4 pb-8 sm:px-8">
      <h1 className="sr-only">Offers</h1>

      {contact ? (
        <div className="mt-8 rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Building for</p>
          <p className="mt-1 text-xl font-semibold text-slate-900">{contact.name}</p>
          <p className="mt-1 text-base text-slate-500">
            {[contact.company, contact.email].filter(Boolean).join(" · ") || "No company or email on file"}
          </p>
        </div>
      ) : null}

      {params.sent === "1" && (
        <div className="mt-8 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-base font-medium text-blue-800">
          Offer marked as sent.
        </div>
      )}

      <OffersTabBar current={tab} counts={tabCounts} params={params} />

      {stats ? <OffersOverviewStats stats={stats} period={period} params={params} /> : null}
      {addOnStats ? <OffersAddOnStats stats={addOnStats} /> : null}

      {tab === "overview" && followUpItems.length > 0 ? (
        <section className="pb-6 pt-8">
          <h2 className="text-lg font-semibold text-slate-700">
            Your move
            <span className="ml-2 inline-flex items-center rounded-full bg-blue-100 px-2 py-0.5 text-sm font-semibold text-blue-800">
              {followUpItems.length}
            </span>
          </h2>
          <p className="mt-1 text-base text-slate-500">
            Proposals waiting on you — either to send for the first time, or to nudge a client who&apos;s gone quiet.
          </p>
          <ul className="mt-3 grid gap-2 md:grid-cols-2 lg:grid-cols-3">
            {followUpItems.slice(0, 6).map((item) => (
              <li
                key={item.id}
                className="rounded-xl border border-amber-200 bg-amber-50/60 px-4 py-3"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <Link
                      href={item.open.href}
                      target={item.open.newTab ? "_blank" : undefined}
                      rel={item.open.newTab ? "noreferrer" : undefined}
                      className="block truncate text-base font-semibold text-slate-900 underline decoration-slate-300 underline-offset-4 hover:decoration-slate-700"
                    >
                      {item.clientLabel}
                    </Link>
                    <p className="mt-0.5 text-sm text-slate-600">
                      {item.stageHint} ·{" "}
                      {item.action === "SEND_READY"
                        ? item.daysStale === 0
                          ? "just published"
                          : `${item.daysStale} ${item.daysStale === 1 ? "day" : "days"} since publish`
                        : item.daysStale === 0
                          ? "today"
                          : `${item.daysStale} ${item.daysStale === 1 ? "day" : "days"} quiet`}
                    </p>
                  </div>
                  <Link
                    href={item.open.href}
                    target={item.open.newTab ? "_blank" : undefined}
                    rel={item.open.newTab ? "noreferrer" : undefined}
                    aria-label={`Open ${item.clientLabel}${item.open.newTab ? " (new tab)" : ""}`}
                    className="ui-action-primary inline-flex min-h-10 shrink-0 items-center rounded-full border px-4 text-sm font-semibold transition"
                  >
                    Open
                  </Link>
                </div>
              </li>
            ))}
          </ul>
          {followUpItems.length > 6 ? (
            <p className="mt-3 text-sm text-slate-500">
              …and {followUpItems.length - 6} more on the{" "}
              <Link href={offersHref(params, { tab: "waiting" })} className="font-medium underline">
                Waiting
              </Link>{" "}
              tab.
            </p>
          ) : null}
        </section>
      ) : null}

      {listTab ? (
      <section className="pb-10 pt-6">
        <h2 className="sr-only">{OFFER_TAB_LABEL[listTab]} offers</h2>
        <div className={`${styles.manager} overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm`}>
          <OffersListControls
            tab={tab}
            kindFilter={kindFilter}
            contactId={contact?.id}
            showTests={showTests}
          />
        {listed.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <p className="text-base text-slate-500">
              {listTab === "archived"
                ? "No archived offers."
                : listTab === "drafts"
                  ? "No drafts."
                  : listTab === "accepted"
                    ? "No accepted offers yet."
                    : "Nothing waiting on a client."}
            </p>
          </div>
        ) : (
          <KeyboardListRegion openHrefs={rowOpenHrefs}>
          <table className={styles.table}>
            <thead>
              <tr className="bg-slate-50 text-left">
                <th className="px-5 py-2 text-base font-semibold normal-case text-slate-700">Offer ID</th>
                <th className="px-5 py-2 text-base font-semibold normal-case text-slate-700">Type</th>
                <SortableHeader label="Contact" sortKey="contact" currentSort={sortKey} currentOrder={sortOrder} params={params} />
                <SortableHeader label="Status" sortKey="status" currentSort={sortKey} currentOrder={sortOrder} params={params} />
                <SortableHeader label="MRR" sortKey="mrr" currentSort={sortKey} currentOrder={sortOrder} params={params} />
                <SortableHeader label="Lump" sortKey="lump" currentSort={sortKey} currentOrder={sortOrder} params={params} />
                <SortableHeader label="Last sent" sortKey="lastSent" currentSort={sortKey} currentOrder={sortOrder} params={params} />
                <th className="px-5 py-2"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {listed.map((quote) => {
                const snapshot =
                  quote.snapshotJson && typeof quote.snapshotJson === "object"
                    ? (quote.snapshotJson as {
                        contactIds?: string[];
                        kind?: string;
                        isFreshDuplicate?: boolean;
                        isTestProposal?: boolean;
                        duplicatedFromOfferCode?: string;
                        pricing?: {
                          maintain?: { monthly?: number; totalOneTime?: number };
                        };
                      })
                    : {};
                const kind = snapshot.kind ?? quote.kind;
                const itemBucket = bucketForStatus(quote.status);
                const isDraft = itemBucket === "draft";
                const editHref = resumeOfferHref({ id: quote.id, kind, snapshot });
                const publishedProposalHref = quote.publicToken
                  ? staffProposalHref(`/proposal/${quote.publicToken}`, { staffAccess: proposalNeedsStaffAccess(quote) })
                  : null;
                const lifecycleStage = deriveLifecycleStage({
                  status: quote.status,
                  publishedAt: quote.publishedAt,
                  firstSentAt: quote.firstSentAt,
                  firstViewedAt: quote.firstViewedAt,
                  engagement: quote.engagement,
                });
                const nextAction: NextActionKey = nextStaffAction({
                  stage: lifecycleStage,
                  lastActivityAt: quote.lastActivityAt,
                  lastFollowUpAt: quote.lastFollowUpAt,
                });
                const rowIsStale = isStale({
                  stage: lifecycleStage,
                  lastActivityAt: quote.lastActivityAt,
                  lastFollowUpAt: quote.lastFollowUpAt,
                });
                const sendPrimaryLabel =
                  nextAction === "SEND_READY"
                    ? "Send this proposal — it's published but not delivered yet"
                    : nextAction === "NUDGE_UNVIEWED"
                      ? "Nudge client — proposal not opened yet"
                      : nextAction === "NUDGE_UNSIGNED"
                        ? "Follow up — viewed but not signed"
                        : nextAction === "NUDGE_UNPAID"
                          ? "Send payment reminder"
                          : undefined;
                const sendIsPrimary =
                  nextAction === "SEND_READY" ||
                  nextAction === "NUDGE_UNVIEWED" ||
                  nextAction === "NUDGE_UNSIGNED" ||
                  nextAction === "NUDGE_UNPAID";
                const editIsPrimary = nextAction === "EDIT_DRAFT";
                const editHasClientProgress =
                  lifecycleStage === "VIEWED" ||
                  lifecycleStage === "SIGNED" ||
                  lifecycleStage === "PAID";
                const followUpKind =
                  nextAction === "NUDGE_UNVIEWED"
                    ? ("unviewed" as const)
                    : nextAction === "NUDGE_UNSIGNED"
                      ? ("unsigned" as const)
                      : nextAction === "NUDGE_UNPAID"
                        ? ("unpaid" as const)
                        : undefined;
                const currentContact = quoteContactSummaryFromSnapshot(quote.snapshotJson, quote.client);
                const { monthly: monthlyTotal, oneTime: oneTimeTotal } = offerMoneyTotals(quote);
                const isDuplicate = snapshot.isFreshDuplicate === true;
                const isTestProposal = snapshot.isTestProposal === true;
                const duplicatedFromOfferCode =
                  typeof snapshot.duplicatedFromOfferCode === "string"
                    ? snapshot.duplicatedFromOfferCode
                    : null;
                const duplicateTooltip = duplicatedFromOfferCode
                  ? `Duplicated from *${duplicatedFromOfferCode.slice(-4)}`
                  : "Duplicated from another offer";
                const quoteFrozen = isQuoteFrozen(quote);
                const expiryBadge = expiryBadgeForQuote(quote.expiresAt, quoteFrozen);
                // A published offer can still carry status "draft" until it is
                // sent; label it by where it really is.
                const publishedDraft = itemBucket === "draft" && lifecycleStage !== "DRAFT";
                const statusLabel = publishedDraft ? "Published, not sent" : outcomeLabel(quote.status);
                const statusStyle = publishedDraft ? BUCKET_STYLE.sent : BUCKET_STYLE[itemBucket];
                const openTarget = offerOpenTarget({
                  id: quote.id,
                  kind: quote.kind,
                  snapshot,
                  publicToken: quote.publicToken,
                  stage: lifecycleStage,
                  frozen: quoteFrozen,
                  staffAccess: proposalNeedsStaffAccess(quote),
                });
                return (
                  <tr
                    id={`offer-row-${quote.id}`}
                    data-keyboard-row={quote.id}
                    key={quote.id}
                    className={`hover:bg-slate-50 ${quote.id === highlightId ? "offer-row-highlight" : ""}`}
                  >
                    <td className="px-5 py-4 text-base text-slate-500">
                      {quote.id === highlightId && (isDuplicate || isTestProposal) ? (
                        <DuplicateOfferFocus offerId={quote.id} />
                      ) : null}
                      <div className="flex items-center gap-2">
                        <span
                          className="font-mono"
                          title={quote.offerCode}
                          aria-label={`Offer ID ${quote.offerCode}`}
                        >
                          *{quote.offerCode.slice(-4)}
                        </span>
                        {isTestProposal ? (
                          <span
                            title={`$1 test proposal: ${quote.id}`}
                            aria-label={`$1 test proposal ${quote.id}`}
                            className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-amber-300 bg-amber-50 text-amber-900"
                          >
                            <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
                          </span>
                        ) : null}
                        {isDuplicate ? (
                          <span
                            title={duplicateTooltip}
                            aria-label={duplicateTooltip}
                            className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-amber-300 bg-amber-50 text-amber-900"
                          >
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          </span>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-5 py-4 text-base">
                      <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 font-medium text-slate-600">
                        {OFFER_KINDS.find((k) => k.key === kind)?.name ?? kind}
                      </span>
                    </td>
                    <td className="px-5 py-4">
                      <OfferContactCell
                        offerId={quote.id}
                        currentContact={currentContact}
                        contacts={contacts}
                        creationOptions={contactCreationOptions}
                        openTarget={{
                          ...openTarget,
                          label: openTarget.newTab ? "View proposal" : quoteFrozen ? "Offer details" : "Edit offer",
                        }}
                      />
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex flex-col items-start gap-1">
                        <span
                          className={`inline-flex rounded-full px-3 py-1 font-medium ${statusStyle}`}
                          title={statusLabel}
                        >
                          {statusLabel}
                        </span>
                        {expiryBadge ? (
                          <span
                            className={`inline-flex rounded-full px-3 py-1 text-sm font-semibold ${
                              expiryBadge.expired
                                ? "bg-red-50 text-red-700"
                                : "bg-amber-50 text-amber-800"
                            }`}
                            title={
                              expiryBadge.expired
                                ? "This proposal is past its expiry date."
                                : "This proposal expires soon."
                            }
                          >
                            {expiryBadge.label}
                          </span>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-5 py-4 text-slate-700">
                      {monthlyTotal > 0 ? formatUsd(monthlyTotal) : "—"}
                    </td>
                    <td className="px-5 py-4 text-slate-700">
                      {oneTimeTotal > 0 ? formatUsd(oneTimeTotal) : "—"}
                    </td>
                    <td
                      className={
                        rowIsStale
                          ? "px-5 py-4 font-semibold text-amber-800"
                          : "px-5 py-4 text-slate-500"
                      }
                      title={rowIsStale ? "This proposal has gone quiet — consider a follow-up." : undefined}
                    >
                      {formatLastSentAge(quote.lastSentAt ?? quote.sentAt)}
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex items-center justify-end gap-1 [&>*]:shrink-0">
                        {!isQuoteFrozen(quote) ? <>
                        <OfferEditButton
                          href={editHref}
                          offerId={quote.id}
                          viewed={editHasClientProgress && Boolean(quote.firstViewedAt)}
                          signed={editHasClientProgress && Boolean(quote.engagement?.signedAt)}
                          paid={editHasClientProgress && quote.engagement?.onboardingFeeStatus === "PAID"}
                          primary={editIsPrimary}
                        />
                        <SendOfferEmailButton
                          offerId={quote.id}
                          hasBeenSent={Boolean(quote.lastSentAt ?? quote.sentAt)}
                          disabled={itemBucket === "draft" && lifecycleStage === "DRAFT"}
                          primary={sendIsPrimary}
                          primaryLabel={sendPrimaryLabel}
                          followUpKind={followUpKind}
                        />
                        </> : <Link href={`/offers/${quote.id}`} className="px-3 py-2 text-sm underline">Accepted copy</Link>}
                        {lifecycleStage !== "DRAFT" ? (
                          <Link
                            href={publishedProposalHref ?? `/offers/${quote.id}`}
                            target={publishedProposalHref ? "_blank" : undefined}
                            rel={publishedProposalHref ? "noreferrer" : undefined}
                            aria-label={publishedProposalHref ? "View proposal (new tab)" : "Offer details"}
                            title={publishedProposalHref ? "View proposal (new tab)" : "Offer details"}
                            className="ui-action-secondary inline-flex h-9 w-9 items-center justify-center rounded-full border transition"
                          >
                            <Eye className="h-4 w-4" aria-hidden="true" />
                          </Link>
                        ) : null}
                        <OfferStatusButtons
                          offerId={quote.id}
                          bucket={itemBucket}
                          hasPublicLink={Boolean(quote.publicToken)}
                          frozen={isQuoteFrozen(quote)}
                        >
                          <div className="border-b border-slate-200 px-3 py-2 text-xs text-slate-500">
                            <p className="break-words">{quote.offerCode}</p>
                            <p>{OFFER_KINDS.find((k) => k.key === kind)?.name ?? kind} · {outcomeLabel(quote.status)}</p>
                            <p>Last sent: {formatLastSentAge(quote.lastSentAt ?? quote.sentAt)}</p>
                            <p>MRR: {formatUsd(monthlyTotal)} · Lump: {formatUsd(oneTimeTotal)}</p>
                          </div>
                          {isQuoteFrozen(quote) ? (
                            <Link
                              href={`/offers/${quote.id}`}
                              className="flex min-h-9 items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-slate-100 focus-visible:outline-2"
                            >
                              Accepted proposal copy
                            </Link>
                          ) : null}
                          {!isDraft ? (
                            <Link
                              href={publishedProposalHref ?? `/offers/${quote.id}`}
                              target={publishedProposalHref ? "_blank" : undefined}
                              rel={publishedProposalHref ? "noreferrer" : undefined}
                              className="flex min-h-9 items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-slate-100 focus-visible:outline-2"
                            >
                              <Eye className="h-4 w-4" aria-hidden="true" />
                              {publishedProposalHref ? "View proposal (new tab)" : "Offer details"}
                            </Link>
                          ) : null}
                          <DuplicateOfferButton
                            offerId={quote.id}
                            currentContact={currentContact}
                            contacts={contacts}
                            archived={listTab === "archived"}
                            menuItem
                          />
                        </OfferStatusButtons>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </KeyboardListRegion>
        )}
        </div>
      </section>
      ) : null}
    </div>
  );
}
