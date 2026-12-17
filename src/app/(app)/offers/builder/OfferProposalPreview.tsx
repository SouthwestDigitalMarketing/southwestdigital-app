"use client";

import { cardServiceKey, pricingCardServices, sharedIncludedServiceKeys } from "./pricingCardServices";
import ProposalPaymentPlan from "./ProposalPaymentPlan";
import CompanyBundleSummary from "./CompanyBundleSummary";
import DesktopMigrationSummary from "./DesktopMigrationSummary";
import {
  desktopMigrationChoiceLabel,
  desktopMigrationFeeLabel,
  resolveDesktopMigrationPrice,
  withSizedMigrationFeeLines,
} from "@/lib/quotes/desktopMigrationWiring";
import { type ComplexityPublicWhy } from "@/lib/quotes/complexityDrivers";
import {
  asPublicCompanyBundleMap,
  companyBundleFeeLines,
  hasCompanyBundle,
  NEW_QUICKBOOKS_FILE_SERVICE_ID,
  normalizeCompanyBundle,
  type PublicCompanyBundleMap,
} from "@/lib/quotes/companyBundle";
import {
  toPublicAccountInventory,
  type PublicAccountInventory,
} from "@/lib/quotes/accountInventory";
import { proposalPaymentSchedule } from "@/lib/quotes/paymentSchedule";
import {
  creditAppliedLabel,
  resolveDisplayServiceStartMonth,
} from "@/lib/quotes/serviceStartDisplay";
import { annualServiceStartText, readMonthlyAlongsideCleanup, serviceStartText } from "@/lib/quotes/serviceStart";
import { addDaysIso, buildCleanupInstallments, cleanupWeeksBetween } from "@/lib/quotes/cleanupPlan";
import type { CleanupInstallment, CleanupPlan } from "@/lib/quotes/cleanupPlan";
import { resolvePreviewCleanupDisplay } from "./previewCleanupPlan";

import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal, preconnect, preload } from "react-dom";
import {
  BadgeCheck,
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronsDown,
  CircleHelp,
  TriangleAlert,
  LineChart,
  Pencil,
  Play,
  ShieldCheck,
  Sparkles,
  Star,
  X,
} from "lucide-react";
import { Modal } from "@/components/Modal";
import { QBO_DIRECT_DISCOUNT, QBO_FREE_TRIAL_DAYS, QBO_PRICES_AS_OF, qboDiscountedPrice, qboPlansFor, qboPlanShortName, type QboBusinessKind, type QboPlanId } from "@/lib/quotes/qboPlans";
import { useBrand } from "@/lib/brands/context";
import { readableForegroundColor } from "@/lib/brands/colors";
import { overlaySurfaceCssVariables, primaryActionCssVariables } from "@/lib/brands/themeTokens";
import {
  getProposalAccentHeaderBackground,
  getProposalDarkSurfaceColors,
  getProposalInkColor,
  getProposalSectionHeaderBackground,
  getProposalSurfaceTextColor,
  getProposalTheme,
  DEFAULT_PROPOSAL_THEME_ID,
  DEFAULT_PROPOSAL_MODE,
  type ProposalMode,
} from "./proposalThemes";
import { ProposalReviewsSection } from "./ProposalReviewsSection";
import { SERVICE_LEVEL_COPY, serviceLevelTitle, splitServiceLevelMeaning } from "@/lib/quotes/serviceLevels";
import AgreementTextView from "./AgreementTextView";
import DepositPaymentForm, { type PaymentPricing } from "./DepositPaymentForm";
import { waitForRecordedProposalPayment } from "@/lib/engagements/waitForRecordedProposalPayment";
import {
  formatPersonName,
  resolvePrimaryContact,
  useProposalContactInfoDemoState,
  type ContactInfoState,
} from "./ProposalContactInfoState";
import {
  getAnnualSavingsPercent,
  getListedOnboardingFee,
  getProposalAdditionalOptions,
  getProposalBonuses,
  getProposalPricingSnapshotData,
  getStandardOnboardingFee,
  hasCatchUpPricingInputs,
  useProposalAssessmentDemoState,
  bookkeepingPlatformLabel,
  type AssessmentState,
  type HistoricalCleanupPeriod,
} from "./ProposalCreationWorkspaceDemo";
import {
  DEFAULT_HERO_CONTINUE_BUTTON,
  DEFAULT_HERO_MEDIA_BUTTON,
  HeroCtaContent,
  normalizeHeroButton,
} from "./heroButtons";
import { resolveCoverMedia, resolveVideoPosterUrl } from "./coverMedia";
import { useProposalTracking } from "./useProposalTracking";
import type { getUrgencyOfferDisplay } from "./urgencyOffer";
import {
  DEFAULT_AGREEMENT_TEMPLATE_NAME,
  DEFAULT_BOOKKEEPING_AGREEMENT_TEMPLATE,
  agreementMentionsFileFee,
  renderAgreementTemplate,
} from "@/lib/agreements/template";
import type { AgreementTemplateOption } from "@/lib/agreements/types";
import {
  isProposalPreviewSimulation,
  resolveProposalInteractionEngagementId,
} from "@/lib/quotes/previewSafety";
import type {
  ComplexityWhyByTier,
  PublicBookkeepingProposal,
  PublicCleanupPlan,
  PublicDesktopMigration,
  PublicProposalPricing,
} from "@/lib/quotes/publicProposal";
import { type PublicPerTransactionWhy } from "@/lib/quotes/packagePricing";
import { resolveProposalPackageName } from "./proposalPackageNames";
import { includedServicePackages, proposalServiceAddOns, serviceIsApplicable } from "@/lib/quotes/proposalServices";
import { applyCleanupDiscount, cleanupDiscountTag, formatCleanupDiscountPercent, readCleanupDiscount, type CleanupDiscount } from "@/lib/quotes/cleanupDiscount";

type CloudflareStreamEvent = "play" | "pause" | "ended" | "loadeddata" | "canplay";

export type ProposalPreviewEditTarget =
  | "contact"
  | "cover-content"
  | "cover-media"
  | "theme"
  | "pricing"
  | "services"
  | "agreement";

type CloudflareStreamPlayer = {
  play: () => Promise<void>;
  pause: () => void;
  muted: boolean;
  paused: boolean;
  addEventListener: (event: CloudflareStreamEvent, listener: () => void) => void;
  removeEventListener: (event: CloudflareStreamEvent, listener: () => void) => void;
};

type CloudflareStreamFactory = (iframe: HTMLIFrameElement) => CloudflareStreamPlayer;

declare global {
  interface Window {
    Stream?: CloudflareStreamFactory;
  }
}

// ─── Media helpers ─────────────────────────────────────────────────────────────

// Returns an iframe-embeddable URL for recognized video platforms, or null if not a valid video URL.
export function resolveVideoEmbedUrl(url: string): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    // YouTube
    if (u.hostname === "www.youtube.com" || u.hostname === "youtube.com") {
      if (u.pathname.startsWith("/embed/")) return url;
      const id = u.searchParams.get("v");
      if (id) return `https://www.youtube.com/embed/${id}`;
    }
    if (u.hostname === "youtu.be") {
      const id = u.pathname.slice(1).split("?")[0];
      if (id) return `https://www.youtube.com/embed/${id}`;
    }
    // Vimeo
    if (u.hostname === "vimeo.com" || u.hostname === "www.vimeo.com") {
      const id = u.pathname.replace(/^\//, "").split("?")[0];
      if (id) return `https://player.vimeo.com/video/${id}`;
    }
    if (u.hostname === "player.vimeo.com") return url;
    // Cloudflare Stream. Media settings may store a share URL ending in /watch,
    // but the embedded player and its JavaScript API require /iframe.
    if (u.hostname.endsWith(".cloudflarestream.com")) {
      if (u.pathname.endsWith("/watch")) {
        u.pathname = `${u.pathname.slice(0, -"/watch".length)}/iframe`;
      }
      return u.toString();
    }
    // Generic iframe embed (path ends with /iframe)
    if (u.pathname.endsWith("/iframe")) return url;
    return null;
  } catch {
    return null;
  }
}

function isCloudflareStreamEmbed(url: string): boolean {
  try {
    const videoUrl = new URL(url);
    return videoUrl.hostname.endsWith(".cloudflarestream.com") && videoUrl.pathname.endsWith("/iframe");
  } catch {
    return false;
  }
}

let cloudflareStreamSdk: Promise<CloudflareStreamFactory> | null = null;

function loadCloudflareStreamSdk(): Promise<CloudflareStreamFactory> {
  if (window.Stream) return Promise.resolve(window.Stream);
  if (cloudflareStreamSdk) return cloudflareStreamSdk;

  cloudflareStreamSdk = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://embed.cloudflarestream.com/embed/sdk.latest.js";
    script.async = true;
    script.onload = () => window.Stream ? resolve(window.Stream) : reject(new Error("Cloudflare Stream SDK did not load."));
    script.onerror = () => reject(new Error("Unable to load the Cloudflare Stream SDK."));
    document.head.appendChild(script);
  });

  return cloudflareStreamSdk;
}

// ─── Types ────────────────────────────────────────────────────────────────────

type OptionId = "grow" | "improve" | "maintain";

type ServiceRow = {
  id: string;
  serviceName: string;
  billStart: string;
  billEnd: string;
  billEvery?: string;
  invoiceType: string;
  priceType: string;
  quantity: number;
  price: number;
  note?: string;
  cleanupPeriodKey?: string;
  /** Catch-up rows: the spelled-out period shown under the name ("January through November 2026"). */
  periodLabel?: string;
  /** Catch-up rows: the math behind the price, shown under the period (Tom, 2026-12-08). */
  catchUpMath?: { months: number; monthlyRate: number };
  /** Catch-up rows with a discount: its parts, for the catch-up tile. */
  catchUpDiscount?: { name: string; percentLabel: string; endsLabel: string | null; endsOn: string | null };
  platformTag?: "QBO" | "Stessa" | "Sage";
  required?: boolean;
  /** Included bonus: the value shown struck through; `price` (0) is what is charged. */
  bonusValue?: number;
  // Own-step add-ons (Tom, 2026-12-12): a struck compare-at price, and a step of its own with a title, intro, bullets and fine print.
  compareAtPrice?: number;
  stepTitle?: string;
  stepIntro?: string;
  stepBullets?: string[];
  stepNote?: string;
  stepYesLabel?: string;
  stepNoLabel?: string;
  stepNoBullets?: string[];
  waivesOnboardingFee?: boolean;
  qboPlanChoice?: "real-estate" | "rentals" | "general";
  /**
   * Per-offer cleanup discount on a cleanup row: the price before the
   * discount (shown struck through) and the small tag ("50% off"). Absent
   * when no discount applies, so legacy rows are unchanged.
   */
  originalPrice?: number;
  discountTag?: string;
};

type ProposalOption = {
  id: OptionId;
  name: string;
  monthlyPrice: number;
  recurringRows: ServiceRow[];
  oneTimeRows: ServiceRow[];
};

type CheckoutSummary = {
  tier: OptionId;
  tierLabel: string;
  hasTwelveMonthAgreement: boolean;
  selectedCleanupPeriodKeys: string[];
  selectedAdditionalOptionIds: string[];
  recurringMonthlyTotal: number;
  cleanupTotal: number;
  onboardingFee: number;
  oneTimeTotal: number;
  amountDueNow: number;
  chargeKind: string;
  creditApplied?: number;
  paymentScheduleVersion?: 2;
  cleanupMonths?: number;
  cleanupMonthlyRate?: number;
  additionalOneTimeTotal?: number;
  includedServices?: { name: string; description: string }[];
  /** Spec 04 frozen wrap-up plan + installments (stored checkout, post-selection). */
  cleanupPlan?: CleanupPlan;
  cleanupInstallments?: CleanupInstallment[];
  /** The net cleanup is inside amountDueNow (Tom, 2026-12-07); absent on older checkouts. */
  cleanupPaidAtSigning?: true;
  /** Spec 03 complexity cleanup weight inside cleanupTotal (stored checkout). */
  complexityCleanupAdd?: number;
  /** Per-offer cleanup discount frozen on the stored checkout (cleanupTotal is net). */
  cleanupDiscountPercent?: number;
  cleanupDiscountLabel?: string;
  cleanupDiscountExpires?: string;
  cleanupTotalBeforeDiscount?: number;
  /** Spec 06 frozen start month + carry-over (stored checkout, post-selection). */
  serviceStartMonth?: string;
  /** Monthly service runs alongside the cleanup (stored checkout, post-selection). */
  monthlyAlongsideCleanup?: true;
  creditRemaining?: number;
  creditRemainingReason?: string;
  firstPaymentCreditReason?: string;
};

// ─── Static data ──────────────────────────────────────────────────────────────

type PreviewAssessment = PublicBookkeepingProposal["assessment"] & {
  isTestProposal?: boolean;
};
type PreviewContactInfo = PublicBookkeepingProposal["contactInfo"] | ContactInfoState;

function isOnboardingFeeWaived(assessment: {
  waiveOnboardingFee?: boolean;
  onboardingFeeOverride?: number | null;
}) {
  return assessment.waiveOnboardingFee === true || assessment.onboardingFeeOverride === 0;
}

function getOnboardingFee(assessment: {
  waiveOnboardingFee?: boolean;
  isTestProposal?: boolean;
  onboardingFeeOverride?: number | null;
}, cleanupMonths: number) {
  if (assessment.waiveOnboardingFee) return 0;
  if (assessment.isTestProposal) return 1;
  if (typeof assessment.onboardingFeeOverride === "number") return Math.max(0, assessment.onboardingFeeOverride);
  return getStandardOnboardingFee(cleanupMonths);
}

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
] as const;

// Mobile package colors (tabs, checkout-bar underline and Select button). Improve uses the
// brand's own dark color; Grow and Maintain are fixed gold and teal (Tom, 2026-11-10).
type TierColor = { background: string; foreground: string };
// Plan colors (Tom, 2026-12-08, palette J): gray, ink, burnt gold. Each takes white text and stays
// clear of success green (#059669), warning red and the amber offer banner.
const GROW_TIER_COLOR = "#8A5A00";
const IMPROVE_TIER_COLOR = "#1E293B";
const MAINTAIN_TIER_COLOR = "#64748B";

const optionMeta: Array<{ id: OptionId; icon: typeof Sparkles; accentClass: string; serviceLevel: string }> = [
  { id: "grow",     icon: Sparkles,    accentClass: "text-emerald-600", serviceLevel: "Concierge" },
  { id: "improve",  icon: LineChart,   accentClass: "text-indigo-600",  serviceLevel: "Priority"  },
  { id: "maintain", icon: ShieldCheck, accentClass: "text-amber-600",   serviceLevel: "Standard"  },
];

const baseOptions: Record<OptionId, ProposalOption> = {
  grow: {
    id: "grow",
    name: "Grow",
    monthlyPrice: 0,
    recurringRows: [],
    oneTimeRows: [],
  },
  improve: {
    id: "improve",
    name: "Improve",
    monthlyPrice: 0,
    recurringRows: [],
    oneTimeRows: [],
  },
  maintain: {
    id: "maintain",
    name: "Maintain",
    monthlyPrice: 0,
    recurringRows: [],
    oneTimeRows: [],
  },
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

// Package tabs: drive the swipeable package cards (one card in view at a time, every screen size).
function MobilePackageTabs({
  compact = false,
  className,
  options,
  activeId,
  discountMultiplier,
  tierColors,
  inkColor,
  onSelect,
}: {
  compact?: boolean;
  className: string;
  options: Record<OptionId, { name: string; monthlyPrice: number }>;
  activeId: OptionId;
  discountMultiplier: number;
  tierColors: Record<OptionId, TierColor>;
  inkColor: string;
  onSelect: (id: OptionId) => void;
}) {
  if (compact) {
    // Slim text row for the bottom bar: still tappable, deliberately quieter than the main tabs.
    return (
      <div role="tablist" aria-label="Packages" className={`grid grid-cols-3 ${className}`}>
        {optionMeta.map(({ id }) => {
          const active = activeId === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onSelect(id)}
              className={`min-h-10 border-b-2 py-2 text-sm transition ${active ? "font-bold" : "border-transparent font-medium text-slate-500"}`}
              style={active ? { borderColor: tierColors[id].background, color: inkColor } : undefined}
            >
              {options[id].name}
            </button>
          );
        })}
      </div>
    );
  }
  return (
    <div role="tablist" aria-label="Packages" className={`grid grid-cols-3 gap-1 rounded-2xl bg-slate-100 p-1 ${className}`}>
      {optionMeta.map(({ id }) => {
        const option = options[id];
        const monthly = Math.round(option.monthlyPrice * discountMultiplier * 100) / 100;
        const active = activeId === id;
        return (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onSelect(id)}
            className={`rounded-xl px-2 py-2 text-center transition ${active ? "shadow-sm" : ""}`}
            style={active ? { backgroundColor: tierColors[id].background, color: tierColors[id].foreground } : { color: inkColor }}
          >
            <span className="flex items-center justify-center gap-1.5 text-sm font-bold">
              {/* Each package keeps its color even when not selected. */}
              {active ? null : <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: tierColors[id].background }} />}
              {option.name}
            </span>
            <span className={`mt-0.5 block text-lg font-bold leading-6 ${active ? "" : "text-slate-700"}`}>{fmt(monthly)}<span className={`text-xs font-medium ${active ? "opacity-90" : "text-slate-500"}`}>/mo</span></span>
          </button>
        );
      })}
    </div>
  );
}

// Waits for the page's load event plus an idle moment, so the heavy video player
// never competes with the first paint on slow devices.
function useAfterPageLoad(enabled: boolean): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!enabled || ready) return;
    let idleId: number | null = null;
    let timeoutId: number | null = null;
    const schedule = () => {
      if (typeof window.requestIdleCallback === "function") {
        idleId = window.requestIdleCallback(() => setReady(true), { timeout: 1500 });
      } else {
        timeoutId = window.setTimeout(() => setReady(true), 200);
      }
    };
    if (document.readyState === "complete") schedule();
    else window.addEventListener("load", schedule, { once: true });
    return () => {
      window.removeEventListener("load", schedule);
      if (idleId !== null) window.cancelIdleCallback(idleId);
      if (timeoutId !== null) window.clearTimeout(timeoutId);
    };
  }, [enabled, ready]);
  return ready;
}

// Cover video with an instant still. The still is in the server HTML (preloaded in
// the head); the player iframe mounts only after the page has loaded (or on a click),
// and the still stays on top until the player reports it has a picture.
function CoverVideoFrame({
  embedUrl,
  posterUrl,
  iframeRef,
  frameMounted,
  playerReady,
  onRequestPlay,
}: {
  embedUrl: string;
  posterUrl: string | null;
  iframeRef: React.RefObject<HTMLIFrameElement | null>;
  frameMounted: boolean;
  // null: no player API for this platform, so the iframe's load event stands in.
  playerReady: boolean | null;
  onRequestPlay: () => void;
}) {
  const [frameLoaded, setFrameLoaded] = useState(false);
  const [posterFailed, setPosterFailed] = useState(false);
  let origin: string | null = null;
  try {
    origin = new URL(embedUrl).origin;
  } catch {
    origin = null;
  }
  if (origin) preconnect(origin);
  if (posterUrl) preload(posterUrl, { as: "image", fetchPriority: "high" });
  const showPicture = frameMounted && (playerReady ?? frameLoaded);
  const showPoster = Boolean(posterUrl) && !posterFailed;
  return (
    <div className="relative aspect-video bg-slate-100">
      {frameMounted ? (
        <iframe
          ref={iframeRef}
          src={embedUrl}
          onLoad={() => setFrameLoaded(true)}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
          className="h-full w-full"
        />
      ) : null}
      {showPoster ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={posterUrl ?? undefined}
          alt=""
          aria-hidden="true"
          fetchPriority="high"
          onError={() => setPosterFailed(true)}
          className={`pointer-events-none absolute inset-0 h-full w-full object-cover transition-opacity duration-500 ${showPicture ? "opacity-0" : "opacity-100"}`}
        />
      ) : null}
      {!frameMounted ? (
        <button
          type="button"
          onClick={onRequestPlay}
          aria-label="Play video"
          className="absolute inset-0 grid place-items-center"
        >
          <span aria-hidden="true" className="grid h-16 w-16 place-items-center rounded-full bg-black/60 text-white shadow-lg">
            <Play className="ml-1 h-7 w-7" />
          </span>
        </button>
      ) : null}
    </div>
  );
}

function fmt(value: number) {
  return value.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function proposalHeaders(token: string | null, includeJson = false): Record<string, string> {
  return {
    ...(includeJson ? { "Content-Type": "application/json" } : {}),
    ...(token ? { "x-proposal-token": token } : {}),
  };
}

function sectionTotal(rows: ServiceRow[]) {
  return rows.reduce((sum, row) => sum + row.quantity * row.price, 0);
}

function periodMonthCount(period: HistoricalCleanupPeriod) {
  return Math.max(0, period.endMonth - period.startMonth + 1);
}

const SHORT_MONTH_NAMES = ["Jan.", "Feb.", "Mar.", "Apr.", "May", "Jun.", "Jul.", "Aug.", "Sep.", "Oct.", "Nov.", "Dec."];

function periodRange(period: HistoricalCleanupPeriod) {
  // Short month names on the catch-up row: "Jan.–Dec." (Tom, 2026-12-07).
  const start = SHORT_MONTH_NAMES[period.startMonth - 1] ?? "Unknown";
  const end   = SHORT_MONTH_NAMES[period.endMonth   - 1] ?? "Unknown";
  return start === end ? start : `${start}–${end}`;
}

function periodEndLabel(period: HistoricalCleanupPeriod) {
  return `${MONTH_NAMES[period.endMonth - 1] ?? "the selected month"} ${period.year}`;
}

function nextMonthAfterCleanup(periods: HistoricalCleanupPeriod[]) {
  const latest = [...periods].sort((a, b) => (b.year * 12 + b.endMonth) - (a.year * 12 + a.endMonth))[0];
  if (!latest) return null;
  const monthIndex = latest.endMonth % 12;
  const year = latest.endMonth === 12 ? latest.year + 1 : latest.year;
  return `${MONTH_NAMES[monthIndex]} ${year}`;
}

function getTooltip(row: ServiceRow) {
  return row.note ?? `Details about ${row.serviceName}.`;
}

function isMonthlyBookkeepingRow(row: ServiceRow) {
  return row.id.endsWith("-bonus-monthly-bookkeeping")
    || row.serviceName === "Monthly QuickBooks Bookkeeping"
    || row.serviceName === "Monthly Bookkeeping";
}

// One, two or three stars next to the service level name, by package.
const SERVICE_LEVEL_STARS: Record<OptionId, number> = { maintain: 1, improve: 2, grow: 3 };

function isOnboarding(row: ServiceRow) {
  return row.serviceName === "Onboarding";
}

// ─── Option builder ───────────────────────────────────────────────────────────

function buildCleanupRows(
  periods: HistoricalCleanupPeriod[],
  maintainMonthly: number,
  optionId: OptionId,
  discount: CleanupDiscount | null = null,
): ServiceRow[] {
  const currentYear = new Date().getFullYear();
  return [...periods]
    .sort((a, b) => (a.year * 12 + a.startMonth) - (b.year * 12 + b.startMonth))
    .map((period) => {
      const isPrior = period.year < currentYear;
      const range    = periodRange(period);
      const platform = bookkeepingPlatformLabel(period.platform ?? "qbo");
      return {
        id: `${optionId}-cleanup-${period.year}-${period.startMonth}-${period.endMonth}`,
        serviceName: `${period.year} Catch-Up (${range})`,
        periodLabel: period.startMonth === period.endMonth
          ? `${MONTH_NAMES[period.startMonth - 1]} ${period.year}`
          : `${MONTH_NAMES[period.startMonth - 1]} ${period.year} through ${MONTH_NAMES[period.endMonth - 1]} ${period.year}`,
        billStart: "On Acceptance",
        billEnd: "-",
        invoiceType: "Automatic",
        priceType: "Fixed",
        quantity: 1,
        price: maintainMonthly * periodMonthCount(period),
        catchUpMath: { months: periodMonthCount(period), monthlyRate: maintainMonthly },
        // Per-offer cleanup discount: the row shows the net price with the
        // original struck through and a small "50% off" tag.
        ...(discount
          ? {
              price: applyCleanupDiscount(maintainMonthly * periodMonthCount(period), discount).net,
              originalPrice: maintainMonthly * periodMonthCount(period),
              discountTag: cleanupDiscountTag(discount),
              catchUpDiscount: {
                // "Pre-holiday special: start monthly bookkeeping in December" -> "Pre-holiday special".
                name: discount.label.split(":")[0].trim(),
                percentLabel: `${formatCleanupDiscountPercent(discount.percent)}% off`,
                endsLabel: discount.expires
                  ? new Date(`${discount.expires}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" })
                  : null,
                endsOn: discount.expires ?? null,
              },
            }
          : {}),
        note: isPrior
          ? `We will complete this work in ${platform}. Includes reconciliation for ${range} ${period.year}, tax-year reports, beginning and ending journal entries, and reasonable tax-preparer coordination.`
          : `We will complete this work in ${platform} and bring the books current through ${periodEndLabel(period)}. Ongoing monthly bookkeeping begins with ${nextMonthAfterCleanup(periods) ?? "the following month"}.`,
        cleanupPeriodKey: `${period.year}-${period.startMonth}-${period.endMonth}`,
        platformTag: period.platform === "stessa" ? "Stessa" : "QBO",
      };
    });
}

// Exported so the golden fixtures can assert that the service rows a signed
// proposal renders never change. This is the only place an assessment becomes
// what the client actually sees.
export function buildOptions(
  assessment: PreviewAssessment | AssessmentState,
  publishedPricing?: PublicProposalPricing,
  isTestProposal = false,
  livePublic = false,
): Record<OptionId, ProposalOption> {
  const calculatedPricing = publishedPricing ?? getProposalPricingSnapshotData(assessment as AssessmentState).packagePricing;
  const packagePricing = isTestProposal
    ? Object.fromEntries(
        optionMeta.map(({ id }) => [id, { ...calculatedPricing[id], monthly: 0 }]),
      ) as Record<OptionId, PublicProposalPricing[OptionId]>
    : calculatedPricing;
  const periods = hasCatchUpPricingInputs(assessment)
    ? (assessment.historicalCleanupPeriods ?? []).filter((p) => periodMonthCount(p) > 0)
    : [];
  const maintainMonthly = packagePricing.maintain.monthly;
  const bonuses = livePublic
    ? (assessment.bonuses ?? [])
    : getProposalBonuses(assessment as AssessmentState);

  return Object.fromEntries(optionMeta.map(({ id }) => {
    const base = baseOptions[id];

    // Onboarding row
    const onboardingRow: ServiceRow = {
      id: `${id}-onboarding`,
      serviceName: "Onboarding",
      billStart: "On Acceptance",
      billEnd: "-",
      invoiceType: "Automatic",
      priceType: "Fixed",
      quantity: 1,
      price: getOnboardingFee(assessment, periods.reduce((t, p) => t + periodMonthCount(p), 0)),
      note: assessment.ongoingBookkeepingPlatform === "qbo"
        ? "Includes our review and assessment, document collection, QuickBooks setup, and the work needed to begin. The fee is $500 plus $20 for each selected cleanup month."
        : "Includes our review and assessment, document collection, and the work needed to begin. The fee is $500 plus $20 for each selected cleanup month.",
    };

    const eligibleBonuses = bonuses
      .filter((bonus) => !bonus.archived)
      .filter((bonus) => serviceIsApplicable(assessment, bonus))
      .filter((bonus) => includedServicePackages(assessment, bonus).includes(id));

    const recurringBonuses = eligibleBonuses
      .filter((bonus) => bonus.billingCadence === "monthly")
      .map((bonus): ServiceRow => ({
        id: `${id}-bonus-${bonus.id}`,
        serviceName: bonus.name,
        billStart: "On Acceptance",
        billEnd: "Until Cancelled",
        billEvery: "1 Month",
        invoiceType: "Automatic",
        priceType: "Fixed",
        quantity: 1,
        price: 0,
        note: bonus.description,
      }));

    const oneTimeBonuses = eligibleBonuses
      .filter((bonus) => bonus.billingCadence !== "monthly")
      .map((bonus): ServiceRow => ({
        id: `${id}-bonus-${bonus.id}`,
        serviceName: bonus.name,
        billStart: "On Acceptance",
        billEnd: "-",
        invoiceType: "Automatic",
        priceType: "Fixed",
        quantity: 1,
        price: 0,
        note: bonus.description,
      }));

    return [id, {
      ...base,
      name: resolveProposalPackageName(assessment.packageNames, id),
      monthlyPrice: packagePricing[id].monthly,
      recurringRows: recurringBonuses.map((row) =>
        isMonthlyBookkeepingRow(row)
          ? {
              ...row,
              platformTag:
                assessment.ongoingBookkeepingPlatform === "stessa"
                  ? ("Stessa" as const)
                  : assessment.ongoingBookkeepingPlatform === "sage"
                    ? ("Sage" as const)
                    : ("QBO" as const),
            }
          : row,
      ),
      oneTimeRows: [
        ...buildCleanupRows(periods, maintainMonthly, id, readCleanupDiscount(assessment)),
        onboardingRow,
        ...oneTimeBonuses,
      ],
    }];
  })) as Record<OptionId, ProposalOption>;
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function TooltipIcon({ row }: { row: ServiceRow }) {
  const tip = getTooltip(row);
  return (
    <span className="group relative inline-flex shrink-0">
      <button type="button" aria-label={`More information about ${row.serviceName}`} className="ui-focus-ring rounded-full text-slate-400 hover:text-brandnavy focus:text-brandnavy focus:outline-none">
        <CircleHelp className="h-3.5 w-3.5" />
      </button>
      <span role="tooltip" className="ui-tooltip pointer-events-none absolute bottom-full left-0 z-20 mb-2 hidden w-64 rounded-lg px-3 py-2 text-left text-xs font-normal leading-5 shadow-lg group-hover:block group-focus-within:block">
        {tip}
      </span>
    </span>
  );
}

// Select buttons read slightly 3D (Tom, 2026-12-08): a light top sheen, a darker
// bottom edge and a small drop shadow over the package color.
// Buttons that move to the next step are success green (Tom, 2026-12-08); plan buttons keep
// their plan color. Unclicked is the success green at 70% opacity; clicked/done is the full
// success green with a check.
const NEXT_STEP_BUTTON = { backgroundColor: "rgba(5, 150, 105, 0.7)", borderColor: "rgba(5, 150, 105, 0.7)", color: "#ffffff" } as const;
const NEXT_STEP_BUTTON_DONE = { backgroundColor: "#059669", borderColor: "#059669", color: "#ffffff" } as const;

const SELECT_BUTTON_DEPTH = {
  backgroundImage: "linear-gradient(to bottom, rgba(255, 255, 255, 0.18), rgba(0, 0, 0, 0.08))",
  boxShadow: "inset 0 1px 0 rgba(255, 255, 255, 0.35), inset 0 -2px 0 rgba(0, 0, 0, 0.18), 0 4px 10px -2px rgba(15, 23, 42, 0.25)",
} as const;

// No border on the package cards, just a soft shadow (Tom, 2026-12-08); a selected card adds a 2px ring.
const PACKAGE_CARD_SHADOW = "0 10px 30px -8px rgba(15, 23, 42, 0.18), 0 2px 6px rgba(15, 23, 42, 0.06)";

/** "2026 QuickBooks Catch-Up" (Tom, 2026-12-08); the platform follows the row. */
function catchUpTitle(row: ServiceRow) {
  const year = /^(\d{4})/.exec(row.serviceName)?.[1];
  const platform = row.platformTag === "Stessa" ? "Stessa" : row.platformTag === "Sage" ? "Sage" : "QuickBooks";
  return year ? `${year} ${platform} Catch-Up` : row.serviceName;
}

// The offer countdown banner on its own, for the agreement step (Tom, 2026-12-08).
function OfferCountdownBanner({ discount, year }: { discount: CleanupDiscount; year: string | null }) {
  const name = discount.label.split(":")[0].trim();
  const endsLabel = discount.expires
    ? new Date(`${discount.expires}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" })
    : null;
  return (
    <div className="rounded-xl border border-amber-200 bg-amber-100 px-5 py-[clamp(0.5rem,1.4vh,0.75rem)] text-center text-amber-900">
      <p className="text-lg font-bold">{name}: {formatCleanupDiscountPercent(discount.percent)}% off your {year ? `${year} ` : ""}catch-up</p>
      {endsLabel ? (
        <p className="mt-0.5 text-base">
          Ends {endsLabel}
          {discount.expires ? <> · <OfferCountdown endsOn={discount.expires} /></> : null}
        </p>
      ) : null}
    </div>
  );
}

// Sign-by-date onboarding waiver (Tom, 2026-12-13): a bar fixed to the top of the screen on every
// step, with its name, the date, and a live countdown to the moment checkout stops waiving the fee.
// It drops in after load (globals.css .proposal-waiver-bar). This replaces the Dec. 8 rule of no
// limited-time banner above the packages: Tom wants this one on every step.
// Reports its height so the page and scroll targets clear it.
function SignupWaiverBar({ offer, fee, onHeight }: { offer: NonNullable<OfferProposalPreviewProps["catalogOffer"]>; fee: number; onHeight: (height: number) => void }) {
  const barRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = barRef.current;
    if (!el) return;
    const report = () => onHeight(el.offsetHeight);
    report();
    const observer = new ResizeObserver(report);
    observer.observe(el);
    return () => {
      observer.disconnect();
      onHeight(0);
    };
  }, [onHeight]);
  const ends = offer.expiresAt ? new Date(offer.expiresAt) : null;
  // The end day in Conroe time, whatever the server's own time zone, e.g. "Sat. Dec. 19, 2026".
  // The bar shows it without the year, which is obvious this close to the date (Tom, 2026-12-13).
  const endsLabel = ends
    ? (() => {
      const part = (type: string) => new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", weekday: "short", month: "numeric", day: "numeric", year: "numeric" })
        .formatToParts(ends).find((item) => item.type === type)?.value ?? "";
      const month = ["Jan.", "Feb.", "March", "April", "May", "June", "July", "Aug.", "Sept.", "Oct.", "Nov.", "Dec."][Number(part("month")) - 1];
      const weekday = { Sun: "Sun.", Mon: "Mon.", Tue: "Tue.", Wed: "Wed.", Thu: "Thu.", Fri: "Fri.", Sat: "Sat." }[part("weekday")] ?? part("weekday");
      return `${weekday} ${month} ${part("day")}, ${part("year")}`;
    })()
    : null;
  // A set end time, e.g. " at 5 PM" for Fri. 5:00 PM Conroe time (Tom, 2026-12-14); nothing for end of day.
  const endsTime = ends
    ? (() => {
      const text = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", hour: "numeric", minute: "2-digit" }).format(ends);
      return text === "11:59 PM" ? "" : ` at ${text.replace(":00", "")}`;
    })()
    : "";
  return (
    // Holiday styling, kept quiet (Tom, 2026-12-13): small type, a Christmas tree before the text.
    // Yellow from the hero button on bookkeepingconroe.com (amber-300, #ffd236), no bottom border
    // (Tom, 2026-12-14; was white with a red border). Snowflakes were tried and removed.
    <div ref={barRef} role="status" className="proposal-waiver-bar fixed inset-x-0 top-0 z-50 flex items-center justify-center gap-2 bg-[#ffd236]! px-4 py-1 text-center text-xs text-[#1e293b] shadow-md sm:text-sm">
      <ChristmasTree className="h-5 w-5 shrink-0" />
      {/* Phones get the short form so the bar stays two lines. */}
      <span>
        <strong className="font-bold text-[#b91c1c]">{offer.title || "Limited-time offer"}:</strong>{" "}
        {/* "Save $395" as a flat green pill at the line's own size, so the bar does not grow
            (Tom, 2026-12-13; a struck fee and a bigger pill were tried first). */}
        {fee > 0 ? <><strong className="mx-0.5 -my-1.5 inline-block whitespace-nowrap rounded-full bg-[#047857] px-2 py-1 align-baseline font-extrabold leading-none text-white">Save {Number.isInteger(fee) ? `$${fee.toLocaleString("en-US")}` : fmt(fee)}</strong> on onboarding</> : "onboarding fee waived"}
        {endsLabel && ends ? <><span className="hidden sm:inline"> if you sign and pay by {endsLabel.replace(/, \d{4}$/, "")}{endsTime}</span><span className="sm:hidden"> · ends {endsLabel.replace(/^\S+ /, "").replace(/, \d{4}$/, "")}{endsTime}</span> · <span className="text-[#b91c1c]"><span className="hidden sm:inline"><OfferCountdown endsOn="" endsAt={ends.toISOString()} /></span><span className="sm:hidden"><OfferCountdown endsOn="" endsAt={ends.toISOString()} hideSeconds /></span></span></> : null}
      </span>
    </div>
  );
}

// Phones and small tablets see only this, over the whole page: the proposal is not ready for
// small screens yet, so it asks them to open the same link on a computer (Tom, 2026-12-14).
// CSS-only (hidden from lg, 1024px, up), so it shows before any script runs.
function PhoneGate({ brandName }: { brandName: string }) {
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="phone-gate-title" className="fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto bg-[#ffffff] px-6 py-10 text-center lg:hidden">
      <div className="max-w-sm">
        <h1 id="phone-gate-title" className="text-2xl font-bold text-slate-900">Please open this on a computer</h1>
        <p className="mt-3 text-base leading-7 text-slate-700">{`Your proposal from ${brandName} is made for a bigger screen. Open this same link on a desktop or laptop to look it over and sign.`}</p>
        <div className="mt-6 grid gap-3">
          <a
            href="#"
            onClick={(event) => {
              event.preventDefault();
              const url = window.location.href;
              window.location.href = `mailto:?subject=${encodeURIComponent(`My proposal from ${brandName}`)}&body=${encodeURIComponent(url)}`;
            }}
            className="rounded-lg px-4 py-3 text-lg font-bold text-white"
            style={{ ...NEXT_STEP_BUTTON_DONE }}
          >
            Email me the link
          </a>
          <button
            type="button"
            onClick={(event) => {
              const button = event.currentTarget;
              void navigator.clipboard?.writeText(window.location.href).then(() => { button.textContent = "Link copied"; }).catch(() => {});
            }}
            className="rounded-lg border-2 border-slate-300 bg-white px-4 py-3 text-lg font-bold text-slate-700"
          >
            Copy the link
          </button>
        </div>
      </div>
    </div>
  );
}

// A small Christmas tree for the discount bar (drawn here, no artwork from elsewhere).
function ChristmasTree({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={className}>
      <path d="M12 2.5 13 4.6 15.3 4.9 13.6 6.4 14.1 8.7 12 7.5 9.9 8.7 10.4 6.4 8.7 4.9 11 4.6Z" fill="#eab308" />
      <path d="M12 7 7 13h2.5L6 18h12l-3.5-5H17Z" fill="#4ade80" stroke="#14532d" strokeWidth="0.8" strokeLinejoin="round" />
      <rect x="10.5" y="18" width="3" height="3.5" rx="0.6" fill="#a16207" />
      <circle cx="10" cy="15" r="0.9" fill="#dc2626" />
      <circle cx="14" cy="13.8" r="0.9" fill="#eab308" />
      <circle cx="12.5" cy="16.6" r="0.9" fill="#dc2626" />
    </svg>
  );
}

// Live countdown to the end of the offer day, Conroe time (Tom, 2026-12-08).
// Renders nothing until mounted, so server and client markup match.
function OfferCountdown({ endsOn, endsAt, hideSeconds = false }: { endsOn: string; endsAt?: string; hideSeconds?: boolean }) {
  const [now, setNow] = useState<number | undefined>(undefined);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = window.setTimeout(tick, 0);
    const timer = window.setInterval(tick, 1000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
    };
  }, []);
  if (now === undefined) return <span aria-hidden="true">&nbsp;</span>;
  // End of the offer day in Central time (UTC-6 in December).
  const left = Math.max(0, new Date(endsAt ?? `${endsOn}T23:59:59-06:00`).getTime() - now);
  if (left === 0) return <strong className="font-bold">this offer has ended</strong>;
  const seconds = Math.floor(left / 1000);
  const parts = [
    [Math.floor(seconds / 86400), "d"],
    [Math.floor((seconds % 86400) / 3600), "h"],
    [Math.floor((seconds % 3600) / 60), "m"],
    [seconds % 60, "s"],
  ] as const;
  return (
    <strong className="font-bold tabular-nums" aria-live="off">
      {parts.filter(([, unit]) => !(hideSeconds && (unit === "s" || unit === "m"))).map(([value, unit]) => `${unit === "d" ? value : String(value).padStart(2, "0")}${unit}`).join(" ")} left
    </strong>
  );
}

// One short Google review in the right side of each step header (Tom, 2026-12-13). Exact words
// from the reviews in ProposalReviewsSection, shortened only with an ellipsis. Desktop only.
type StepReviewQuote = { name: string; image: string | null; text: string };
const STEP_REVIEWS: Record<"plans" | "catchup" | "addons" | "total" | "sign", StepReviewQuote> & { features: StepReviewQuote[] } = {
  // Who goes where (Tom, 2026-12-14): Brandon on step 1, Dagny on the total, Sara on the
  // first own-step add-on (D&M), Geoff on review and sign, Becky on catch-up.
  plans: { name: "Brandon F.", image: "https://www.bookkeepingconroe.com/images/google-review-profile-pics/brandon-fallis.png", text: "He immediately had a fix for my company books. Can\u2019t thank him enough!" },
  catchup: { name: "Becky C.", image: "https://www.bookkeepingconroe.com/images/google-review-profile-pics/becky-chatham.png", text: "Straightened out my books." },
  addons: { name: "Chelsea G.", image: "https://www.bookkeepingconroe.com/images/google-review-profile-pics/Chelsea-Gronemeyer.png", text: "I really feel like he puts his clients first\u2026" },
  // The total header is short, so its review shows on one line.
  total: { name: "Dagny G.", image: "https://www.bookkeepingconroe.com/images/google-review-profile-pics/Dagny-Yznaga.png", text: "He is a loyal and reliable professional\u2026" },
  sign: { name: "Geoff L.", image: "https://www.bookkeepingconroe.com/images/google-review-profile-pics/geoff-lohnes.png", text: "I\u2019m blown away by his vast knowledge of bookkeeping." },
  features: [
    { name: "Sara M.", image: null, text: "Thomas is a gem! He got me out of a pickle on an audit!" },
    { name: "Chris S.", image: null, text: "Highly recommend." },
  ],
};

function StepReview({ review, narrow = false, oneLine = false }: { review: StepReviewQuote; narrow?: boolean; oneLine?: boolean }) {
  const initials = review.name.split(" ").map((part) => part[0]).join("");
  return (
    // Two columns (Tom, 2026-12-14): the reviewer's photo, then stacked: the Google "G" with
    // the stars, the review text, and the name. Two lines of text where the header has room;
    // one line on the short "what you'll pay" header so it does not grow.
    <figure className={`hidden ${narrow ? "max-w-[16rem]" : "max-w-[20rem]"} shrink-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-x-2.5 lg:grid`}>
      {review.image ? (
        <img src={review.image} alt="" className="h-12 w-12 shrink-0 rounded-full object-cover ring-2 ring-white/70" />
      ) : (
        <span aria-hidden="true" className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-white/20 text-base font-bold ring-2 ring-white/70">{initials}</span>
      )}
      <div className="min-w-0 text-left">
        <div className="flex items-center gap-1.5">
          <GoogleG className="h-[18px] w-[18px] shrink-0" />
          {/* Drawn stars: the \u2605 character renders small in the page font (Tom, 2026-12-14: bigger). */}
          <span role="img" aria-label="5 out of 5 stars" className="flex gap-px">
            {[0, 1, 2, 3, 4].map((i) => (
              <svg key={i} aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 fill-[#fbbc04]">
                <path d="M12 2.5l2.94 6.1 6.56.86-4.8 4.6 1.2 6.54L12 17.4l-5.9 3.2 1.2-6.54-4.8-4.6 6.56-.86z" />
              </svg>
            ))}
          </span>
        </div>
        <blockquote className={`mt-[3px] ${oneLine ? "truncate" : "line-clamp-2"} text-[13px] leading-tight opacity-90`}>{review.text}</blockquote>
        <figcaption className="mt-[3px] truncate pl-2 text-xs font-semibold leading-none opacity-90">{`\u2014 ${review.name}`}</figcaption>
      </div>
    </figure>
  );
}

// The Google "G" on a white disc, as Google review badges show it, so it reads on the navy header.
function GoogleG({ className }: { className?: string }) {
  return (
    <span role="img" aria-label="Google review" className={`grid place-items-center rounded-full bg-white ${className ?? ""}`}>
      <svg aria-hidden="true" viewBox="0 0 48 48" className="h-[70%] w-[70%]">
        <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
        <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
        <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
        <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
      </svg>
    </span>
  );
}

// Add-on as a wide tile (Tom, 2026-12-08): the description is always visible, so no
// modal, and the whole tile is the checkbox, an easy target for every client.
function AddOnTile({ row, selected, onToggle, priceSuffix }: {
  row: ServiceRow;
  selected: boolean;
  onToggle: (checked: boolean) => void;
  priceSuffix: string;
}) {
  // An included bonus is always ticked and locked, its value struck through (Tom, 2026-12-12).
  const bonus = Boolean(row.bonusValue);
  return (
    <li>
      <button
        type="button"
        role="checkbox"
        aria-checked={bonus || selected}
        aria-disabled={bonus || undefined}
        onClick={() => { if (!bonus) onToggle(!selected); }}
        // Ticked = success green (emerald-600, as on the Yes button), whatever the plan color (Tom, 2026-12-08).
        className={`group flex h-full w-full items-start gap-4 rounded-xl border-2 px-4 py-[clamp(0.5rem,1.4vh,0.875rem)] text-left transition focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 ${bonus || selected ? "border-emerald-600 bg-emerald-50" : "border-slate-200 bg-white hover:border-[#34d399]! hover:bg-[#f0fdf4]! hover:shadow-md"} ${bonus ? "cursor-default!" : ""}`}
      >
        <span
          aria-hidden="true"
          className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-md border-2 ${bonus || selected ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-400 bg-white group-hover:border-[#059669]!"}`}
        >
          {bonus || selected ? <Check strokeWidth={3} className="h-4 w-4" /> : null}
        </span>
        {/* Name and price share the top line; the description spans under both (Tom, 2026-12-08). */}
        <span className="min-w-0 flex-1">
          <span className="flex items-start justify-between gap-3">
            <span className="text-[clamp(1rem,2.4vh,1.125rem)] font-semibold leading-snug text-slate-900">{row.serviceName}</span>
            {bonus ? (
              <span className="shrink-0 text-right text-[clamp(1rem,2.4vh,1.125rem)] font-semibold leading-snug">
                <span className="mr-1.5 text-red-600 line-through">{fmt(row.bonusValue! * row.quantity)}{priceSuffix}</span>
                <span className="text-emerald-700">{fmt(0)}{priceSuffix}</span>
              </span>
            ) : (
              <span className={`shrink-0 text-[clamp(1rem,2.4vh,1.125rem)] font-semibold leading-snug ${selected ? "text-slate-900" : "text-slate-500"}`}>
                {row.compareAtPrice && row.compareAtPrice > row.price ? <span className="mr-1.5 text-red-600 line-through">{fmt(row.compareAtPrice * row.quantity)}{priceSuffix}</span> : null}
                {fmt(row.price * row.quantity)}{priceSuffix}
              </span>
            )}
          </span>
          <span className="mt-0.5 block text-[clamp(0.875rem,2.1vh,1rem)] leading-[1.45] text-slate-600">{getTooltip(row)}</span>
        </span>
      </button>
    </li>
  );
}

// The catch-up as one selectable tile (Tom, 2026-12-08: "what would Apple do?"):
// a plain-English title and period, one big price, the math as a short receipt,
// and the deadline on its own line. The yes/no choice sits under it.
function CatchUpTile({ row, accent, onDetails }: { row: ServiceRow; accent: TierColor; onDetails: () => void }) {
  const math = row.catchUpMath;
  const gross = math ? math.months * math.monthlyRate : (row.originalPrice ?? row.price);
  const net = row.price * row.quantity;
  const deal = row.catchUpDiscount;
  const title = catchUpTitle(row);
  const year = /^(\d{4})/.exec(row.serviceName)?.[1];
  return (
    <li>
      <div
        className="overflow-hidden rounded-2xl border-2 px-5 py-[clamp(0.75rem,2vh,1.25rem)]"
        style={{ borderColor: accent.background, backgroundColor: `color-mix(in srgb, ${accent.background} 6%, white)` }}
      >
        {/* Deadline as a centered banner across the top of the tile, with a live
            countdown (Tom, 2026-12-08). */}
        {deal?.endsLabel ? (
          <div className="-mx-5 -mt-[clamp(0.75rem,2vh,1.25rem)] mb-[clamp(0.5rem,1.6vh,1rem)] border-b border-amber-200 bg-amber-100 px-5 py-[clamp(0.5rem,1.4vh,0.75rem)] text-center text-amber-900">
            {/* Say what the offer is, then when it ends (Tom, 2026-12-08). */}
            <p className="text-lg font-bold">{deal.name}: {deal.percentLabel} your {year ? `${year} ` : ""}catch-up</p>
            <p className="mt-0.5 text-base">
              Ends {deal.endsLabel}
              {deal.endsOn ? <> · <OfferCountdown endsOn={deal.endsOn} /></> : null}
            </p>
          </div>
        ) : null}
        <div>
          <div className="min-w-0">
            <div className="flex items-start justify-between gap-4">
              <div>
                {/* Title opens the service detail modal, like the Included rows (Tom, 2026-12-08). */}
                <button
                  type="button"
                  onClick={onDetails}
                  className="-mx-2 inline-flex items-center gap-2 rounded-md px-2 py-0.5 text-left text-xl font-bold text-slate-900 transition hover:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
                >
                  <CircleHelp aria-hidden="true" className="h-5 w-5 text-slate-400" />
                  {title}
                </button>
                <p className="mt-0.5 text-base text-slate-600">{row.periodLabel}{math ? ` · ${math.months} ${math.months === 1 ? "month" : "months"}` : ""}</p>
              </div>
            </div>
            <dl className="mt-[clamp(0.5rem,1.6vh,1rem)] space-y-1.5 border-t border-slate-200 pt-[clamp(0.5rem,1.6vh,1rem)] text-base">
              {math ? (
                <div className="flex justify-between gap-3 text-slate-700">
                  <dt>{math.months} months × {fmt(math.monthlyRate)}</dt>
                  <dd>{fmt(gross)}</dd>
                </div>
              ) : null}
              {deal && gross > net ? (
                <div className="flex justify-between gap-3 text-emerald-700">
                  <dt>{deal.name} · {deal.percentLabel}</dt>
                  <dd>−{fmt(gross - net)}</dd>
                </div>
              ) : null}
              <div className="flex justify-between gap-3 border-t border-slate-200 pt-2 font-bold text-slate-900">
                <dt>Your price</dt>
                <dd>{fmt(net)}</dd>
              </div>
            </dl>
          </div>
        </div>
      </div>
    </li>
  );
}

function ServiceLine({ row, selected = true, onToggle, showPriceWhenUnselected = false, priceSuffix = "", originalPrice, waivedLabel, onDetails }: {
  row: ServiceRow;
  /** When set, the ? icon and name are one button that opens the detail modal (Tom, 2026-12-08). */
  onDetails?: () => void;
  selected?: boolean;
  onToggle?: (checked: boolean) => void;
  showPriceWhenUnselected?: boolean;
  priceSuffix?: string;
  originalPrice?: number;
  waivedLabel?: string;
}) {
  const currentPrice = row.price * row.quantity;
  // Per-offer cleanup discount rows carry their own original + tag.
  const struckPrice = originalPrice ?? row.originalPrice;
  const tagLabel = waivedLabel ?? row.discountTag;
  const showWaivedPrice = struckPrice != null && struckPrice > currentPrice;
  // Catch-up rows stack: tag above the name, period below it (Tom, 2026-12-08).
  const stacked = row.cleanupPeriodKey ? /^(.*?) \(([^)]+)\)$/.exec(row.serviceName) : null;
  if (stacked) {
    const [, name, period] = stacked;
    const controls = (
      <>
        {onToggle ? <input type="checkbox" checked={selected} onChange={(e) => onToggle(e.target.checked)} aria-label={`${selected ? "Remove" : "Add"} ${row.serviceName}`} className="h-5 w-5 shrink-0 accent-brandnavy" /> : null}
        <TooltipIcon row={row} />
      </>
    );
    return (
      <li>
        <div className="flex items-start justify-between gap-3">
          <span className="inline-flex items-start gap-1.5">
            <span className="inline-flex h-6 items-center gap-1.5">{controls}</span>
            <span className="leading-6 text-slate-900">{name}</span>
          </span>
          <span className={`shrink-0 text-right font-medium leading-6 ${selected ? "text-slate-900" : "text-slate-400"}`}>
            {selected || showPriceWhenUnselected ? (
              showWaivedPrice ? (
                <>
                  <span className="mr-1.5 text-red-600 line-through">{fmt(struckPrice)}{priceSuffix}</span>
                  <span className={selected ? "font-bold" : undefined}>{fmt(currentPrice)}{priceSuffix}</span>
                </>
              ) : (
                `${fmt(currentPrice)}${priceSuffix}`
              )
            ) : "Not added"}
          </span>
        </div>
        {/* The period gets its own line too, free to run to the end of the row. */}
        <div className="flex items-center gap-1.5">
            <span aria-hidden="true" className="invisible inline-flex items-center gap-1.5">
              {onToggle ? <span className="h-5 w-5 shrink-0" /> : null}
              <span className="inline-flex w-3.5 shrink-0" />
            </span>
          <span className="text-sm text-slate-500">{row.periodLabel ?? period}</span>
        </div>
        {row.catchUpMath ? (
          <div className="flex items-center gap-1.5">
            <span aria-hidden="true" className="invisible inline-flex items-center gap-1.5">
              {onToggle ? <span className="h-5 w-5 shrink-0" /> : null}
              <span className="inline-flex w-3.5 shrink-0" />
            </span>
            <span className="text-sm text-slate-500">
              {row.catchUpMath.months} {row.catchUpMath.months === 1 ? "month" : "months"} × {fmt(row.catchUpMath.monthlyRate)}/mo = {fmt(row.catchUpMath.months * row.catchUpMath.monthlyRate)}
            </span>
          </div>
        ) : null}
        {/* The tag goes under the period (Tom, 2026-12-08), on its own line, free to run to the end of the row. */}
        {tagLabel ? (
          <div className="mb-6 mt-1 flex items-center gap-1.5">
            <span aria-hidden="true" className="invisible inline-flex items-center gap-1.5">
              {onToggle ? <span className="h-5 w-5 shrink-0" /> : null}
              <span className="inline-flex w-3.5 shrink-0" />
            </span>
            <span className="rounded bg-emerald-100 px-2 py-0.5 text-xs font-bold uppercase tracking-wide text-emerald-800">{tagLabel}</span>
          </div>
        ) : null}
      </li>
    );
  }
  const priceText = selected || showPriceWhenUnselected ? `${fmt(currentPrice)}${priceSuffix}` : "Not added";
  // With onDetails the whole row (all but the checkbox) is one link to the detail modal (Tom, 2026-12-08).
  if (onDetails) {
    return (
      <li className="flex items-center gap-1.5">
        {onToggle ? <input type="checkbox" checked={selected} onChange={(e) => onToggle(e.target.checked)} aria-label={`${selected ? "Remove" : "Add"} ${row.serviceName}`} className="h-5 w-5 shrink-0 accent-brandnavy" /> : null}
        <button
          type="button"
          onClick={onDetails}
          className="group flex min-w-0 flex-1 items-center justify-between gap-3 rounded-md px-1.5 py-1 text-left transition hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
        >
          <span className="inline-flex items-center gap-1.5 text-slate-900">
            <CircleHelp aria-hidden="true" className="h-4 w-4 shrink-0 text-slate-400" />
            {row.serviceName}
          </span>
          <span className={`shrink-0 font-medium ${selected ? "text-slate-900" : "text-slate-400"}`}>{priceText}</span>
        </button>
      </li>
    );
  }
  return (
    <li>
      <div className="flex justify-between gap-3">
        <span className="inline-flex items-center gap-1.5">
          {onToggle ? <input type="checkbox" checked={selected} onChange={(e) => onToggle(e.target.checked)} aria-label={`${selected ? "Remove" : "Add"} ${row.serviceName}`} className="h-5 w-5 shrink-0 accent-brandnavy" /> : null}
          <TooltipIcon row={row} />
          <span className="text-slate-900">{row.serviceName}</span>
          {tagLabel ? <span className="shrink-0 rounded bg-emerald-100 px-2 py-0.5 text-xs font-bold uppercase tracking-wide text-emerald-800">{tagLabel}</span> : null}
          {row.platformTag && !row.cleanupPeriodKey ? <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-brandnavy">{row.platformTag}</span> : null}
        </span>
        <span className={`shrink-0 text-right font-medium ${selected ? "text-slate-900" : "text-slate-400"}`}>
          {selected || showPriceWhenUnselected ? (
            showWaivedPrice ? (
              <>
                <span className="mr-1.5 text-red-600 line-through">{fmt(struckPrice)}{priceSuffix}</span>
                <span className={selected ? "font-bold" : undefined}>{fmt(currentPrice)}{priceSuffix}</span>
              </>
            ) : (
              `${fmt(currentPrice)}${priceSuffix}`
            )
          ) : "Not added"}
        </span>
      </div>
    </li>
  );
}

function PreviewEditButton({
  label,
  onClick,
  className = "",
}: {
  label: string;
  onClick: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onClick();
      }}
      className={`grid h-8 w-8 shrink-0 place-items-center rounded-full border border-slate-300 bg-white text-slate-700 shadow-md transition hover:border-slate-500 hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-brandnavy/30 ${className}`}
    >
      <Pencil aria-hidden="true" className="h-3.5 w-3.5" />
    </button>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

type OfferProposalPreviewProps = {
  initialAssessment?: Partial<AssessmentState>;
  initialContactInfo?: Partial<ContactInfoState>;
  live?: boolean;
  embedded?: boolean;
  assessment?: AssessmentState;
  issuedAt?: Date | string | null;
  catalogOffer?: ReturnType<typeof getUrgencyOfferDisplay> | null;
  engagementId?: string | null;
  agreementTemplate?: AgreementTemplateOption | null;
  isTestProposal?: boolean;
  isStaffPreview?: boolean;
  alreadySigned?: boolean;
  editMode?: boolean;
  onEdit?: (target: ProposalPreviewEditTarget) => void;
  proposalToken?: string | null;
  publishedPricing?: PublicProposalPricing;
  publicProposal?: PublicBookkeepingProposal;
  /**
   * Render as a live mirror of the builder running in another tab: read the
   * builder's local state, follow its edits, and never write back.
   */
  mirrorBuilderState?: boolean;
};

export default function OfferProposalPreview(props: OfferProposalPreviewProps = {}) {
  if (props.live && props.publicProposal) {
    // Whitelisted per-tier Spec 02 bundle; legacy snapshots carry none.
    const publicBundle = props.publicProposal.companyBundle ?? null;
    // Spec 03 whitelisted per-tier "Why this price" lists, typed from the
    // public payload (no defensive cast); legacy snapshots carry none, which
    // hides the list.
    return (
      <OfferProposalPreviewView
        {...props}
        assessment={props.publicProposal.assessment}
        contactInfo={props.publicProposal.contactInfo}
        publishedPricing={props.publicProposal.pricing}
        publicAccountInventory={props.publicProposal.accountInventory}
        publicCompanyBundle={publicBundle}
        publicComplexityWhyByTier={props.publicProposal.complexityWhyByTier}
        publicComplexityWhy={props.publicProposal.complexityWhy}
        publicPerTransactionWhy={props.publicProposal.perTransactionWhy ?? null}
        publicCleanupPlan={props.publicProposal.cleanupPlan ?? null}
        publicDesktopMigration={props.publicProposal.desktopMigration ?? null}
        livePublic
      />
    );
  }
  return <HydratedOfferProposalPreview {...props} />;
}

function HydratedOfferProposalPreview({
  initialAssessment,
  initialContactInfo,
  live = false,
  assessment: assessmentOverride,
  publishedPricing,
  mirrorBuilderState = false,
  ...rest
}: OfferProposalPreviewProps) {
  const { assessment: storedAssessment } = useProposalAssessmentDemoState({
    initialAssessment,
    persist: !live && !assessmentOverride,
    syncExternal: mirrorBuilderState,
  });
  const { contactInfo } = useProposalContactInfoDemoState({
    initialContactInfo,
    persist: !live,
    syncExternal: mirrorBuilderState,
  });
  return (
    <OfferProposalPreviewView
      {...rest}
      live={live}
      assessment={assessmentOverride ?? storedAssessment}
      contactInfo={contactInfo}
      publishedPricing={publishedPricing}
      mirrorBuilderState={mirrorBuilderState}
    />
  );
}

function OfferProposalPreviewView({
  live = false,
  catalogOffer = null,
  embedded = false,
  assessment,
  contactInfo,
  engagementId: engagementIdProp = null,
  agreementTemplate = null,
  isTestProposal = false,
  isStaffPreview = false,
  alreadySigned: alreadySignedProp = false,
  editMode = false,
  onEdit,
  proposalToken = null,
  publishedPricing,
  livePublic = false,
  publicAccountInventory,
  publicCompanyBundle = null,
  publicCleanupPlan = null,
  publicDesktopMigration = null,
}: Omit<OfferProposalPreviewProps, "assessment" | "initialAssessment" | "initialContactInfo" | "publicProposal"> & {
  assessment: PreviewAssessment | AssessmentState;
  contactInfo: PreviewContactInfo;
  livePublic?: boolean;
  publicAccountInventory?: PublicAccountInventory | null;
  /**
   * Whitelisted per-tier Spec 02 bundle for the public page. A legacy
   * single-tier payload is still tolerated and expanded to every tier.
   */
  publicCompanyBundle?: PublicCompanyBundleMap | null;
  /**
   * Whitelisted per-tier Spec 03 "Why this price" lists for the public page;
   * the view shows the SELECTED tier tab's list. Null (legacy) hides the list.
   */
  publicComplexityWhyByTier?: ComplexityWhyByTier | null;
  /**
   * Maintain-tier alias of the field above, kept for payload shape compat.
   * The per-tier map is preferred; this is only the fallback.
   */
  publicComplexityWhy?: ComplexityPublicWhy[] | null;
  /**
   * Whitelisted per-transaction basis (Tom, 2026-12-05) for the public
   * "Why this price" sentence. Null for offers priced by the old bands.
   */
  publicPerTransactionWhy?: PublicPerTransactionWhy | null;
  /**
   * Whitelisted Spec 04 plan for the public page; the view shows its terms
   * pre-selection labelled as an estimate. Null (legacy) shows legacy terms.
   */
  publicCleanupPlan?: PublicCleanupPlan | null;
  /**
   * Whitelisted Spec 05 priced migration for the public page. Null (legacy
   * or no choice) hides the block and charges nothing.
   */
  publicDesktopMigration?: PublicDesktopMigration | null;
}) {
  const { brand } = useBrand();
  const accountInventory: PublicAccountInventory | null | undefined = livePublic
    ? publicAccountInventory
    : toPublicAccountInventory((assessment as Partial<AssessmentState>).accounts);
  // Spec 02 bundle: staff preview reads the snapshot's one bundle object
  // for the selected tier; the public page renders the whitelisted per-tier
  // `companyBundle` field only. Legacy payloads (no bundle) render neither.
  const staffBundleCompanies = !livePublic && hasCompanyBundle(assessment as { companies?: unknown })
    ? normalizeCompanyBundle((assessment as AssessmentState).companies)
    : [];
  const searchParams = useSearchParams();
  const contractFollowsPayment = (assessment as { contractFollowsPayment?: boolean }).contractFollowsPayment === true;
  const isSimulation = isProposalPreviewSimulation({ live, embedded, isStaffPreview });
  const startsSigned = live && !isSimulation && alreadySignedProp;
  // Preview surfaces are deliberately detached from engagement-backed APIs.
  // Even if an engagement id is accidentally supplied, preview interactions
  // must remain local and must not affect proposal or CRM lifecycle state.
  const engagementId = resolveProposalInteractionEngagementId({
    live,
    embedded,
    isStaffPreview,
    engagementId: engagementIdProp,
    searchParamEngagementId: searchParams.get("engagementId"),
  });

  const primary = resolvePrimaryContact(contactInfo);
  const contactName = formatPersonName(primary.firstName, primary.lastName) || contactInfo.owners[0]?.firstName || "";
  const companyName = contactInfo.companyName || contactName || "Your business";

  const theme = getProposalTheme(assessment.proposalTheme || DEFAULT_PROPOSAL_THEME_ID);
  const proposalMode: ProposalMode = assessment.proposalMode ?? DEFAULT_PROPOSAL_MODE;
  const brandLight = brand.theme?.proposalLightColor ?? brand.theme?.lightColor ?? "#17324d";
  const brandAccent = brand.theme?.proposalAccentColor ?? brand.theme?.accentColor ?? "#d79b3b";
  const configuredBrandDark = brand.theme?.darkColor ?? brandLight;
  const lightColor =
    proposalMode === "dark" && theme.darkLight ? theme.darkLight : theme.light ?? brandLight;
  const accentColor =
    proposalMode === "dark" && theme.darkAccent ? theme.darkAccent : theme.accent ?? brandAccent;
  const brandDark = theme.light === null ? configuredBrandDark : lightColor;
  const brandDarkForeground = readableForegroundColor(brandDark);
  const tierColors: Record<OptionId, TierColor> = {
    grow: { background: GROW_TIER_COLOR, foreground: readableForegroundColor(GROW_TIER_COLOR) },
    improve: { background: IMPROVE_TIER_COLOR, foreground: readableForegroundColor(IMPROVE_TIER_COLOR) },
    maintain: { background: MAINTAIN_TIER_COLOR, foreground: readableForegroundColor(MAINTAIN_TIER_COLOR) },
  };
  const actionColor = accentColor;
  const pageBg = theme.pageBg[proposalMode];
  const primaryActionVariables = primaryActionCssVariables(actionColor);
  const overlayVariables = overlaySurfaceCssVariables({ mode: proposalMode, dark: brandDark });
  // Ink color for text and glyphs. brandDark is a dark shade — readable on light bgs
  // in light mode. In dark mode, lighten it heavily so text stays legible on dark surfaces.
  const inkColor = getProposalInkColor(proposalMode, brandDark, theme.id);
  const lightSurfaceInk = getProposalSurfaceTextColor("#ffffff", brandDark);
  // Proposal cards use explicit theme surfaces. Grok keeps near-black cards even
  // though its dark-mode heading and accent colors intentionally invert to white.
  const darkSurfaceColors = proposalMode === "dark"
    ? getProposalDarkSurfaceColors(theme.id, brandDark)
    : null;
  const darkSurfaceOverrides = darkSurfaceColors
    ? {
        "--surface": darkSurfaceColors.surface,
        "--surface-subtle": darkSurfaceColors.subtle,
        "--surface-control": darkSurfaceColors.control,
        "--surface-row-alt": darkSurfaceColors.rowAlt,
      }
    : {};
  const stepperPrimaryVariables = {
    "--action-primary-background": lightSurfaceInk,
    "--action-primary-foreground": readableForegroundColor(lightSurfaceInk),
    "--action-primary-border": lightSurfaceInk,
  } as React.CSSProperties;
  const logoUrl =
    proposalMode === "dark"
      ? brand.theme?.logoDarkUrl ?? brand.theme?.logoUrl ?? null
      : brand.theme?.logoUrl ?? null;
  // Subtle accent-tinted surface used behind table section headers. In light mode it's
  // a very pale wash of brandDark on white; in dark mode we mix toward black so the
  // header still reads as a subtle band on the dark preview.
  const subtleAccentBg = getProposalSectionHeaderBackground(proposalMode, brandDark);
  const accentHeaderBg = getProposalAccentHeaderBackground(proposalMode, accentColor);

  const options = buildOptions(
    assessment,
    publishedPricing,
    isTestProposal || assessment.isTestProposal === true,
    livePublic,
  );
  const [selectedOptionId, setSelectedOptionId] = useState<OptionId | null>(null);
  // Spec 02 bundle monthlies differ per package; the Companies block shows
  // the selected package, or Maintain before anything is selected. Both the
  // staff and public blocks read a published object for this tier — never a
  // fresh recompute against a different tier's numbers.
  const bundleTier: OptionId = selectedOptionId ?? "maintain";
  const staffBundlePriced = !livePublic && staffBundleCompanies.length > 0
    ? getProposalPricingSnapshotData(assessment as AssessmentState).companyBundle?.[bundleTier] ?? null
    : null;
  const publicBundleMap = livePublic ? asPublicCompanyBundleMap(publicCompanyBundle) : null;
  const publicBundleForTier = publicBundleMap ? publicBundleMap[bundleTier] ?? null : null;
  // Spec 03 "Why this price": the staff preview computation lives beside
  // `cleanupPeriods` below (it needs the selected cleanup months); the
  // public page renders the whitelisted field only.
  // On the public page the assessment strips the raw companies, so the
  // central add-on skip cannot see a new-file setup: drop the legacy
  // catalog line here instead, keyed on the whitelisted setup amounts.
  const publicHasNewFileSetup = (publicBundleForTier?.companies ?? []).some((row) => row.setupOneTime > 0);
  const [selectionSubmittingId, setSelectionSubmittingId] = useState<OptionId | null>(null);
  const [selectionError, setSelectionError] = useState<string | null>(null);
  const [step, setStep] = useState(startsSigned ? 3 : 0);
  // A reload keeps the reader on the step they were on (cover or pricing) and starts at
  // the top. The browser's own scroll restoration put them back at the old offset of a
  // longer step, so the page jumped down toward the reviews after loading (Tom, 2026-11-30).
  const stepStorageKey = proposalToken ? `proposal-step:${proposalToken}` : null;
  useEffect(() => {
    if ("scrollRestoration" in window.history) window.history.scrollRestoration = "manual";
    if (!startsSigned && stepStorageKey) {
      try {
        // Session storage only exists after hydration, so the saved step is applied here.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        if (window.sessionStorage.getItem(stepStorageKey) === "1") setStep(1);
      } catch {
        // Storage blocked: start on the cover.
      }
    }
    window.scrollTo(0, 0);
  }, [startsSigned, stepStorageKey]);
  // Every step change opens at the top of the page, never where the last step was scrolled
  // (Tom, 2026-12-08: Continue to agreement landed at the bottom).
  const previousStepRef = useRef(step);
  useEffect(() => {
    if (previousStepRef.current === step) return;
    previousStepRef.current = step;
    window.scrollTo({ top: 0, behavior: "auto" });
  }, [step]);
  useEffect(() => {
    if (!stepStorageKey) return;
    try {
      window.sessionStorage.setItem(stepStorageKey, String(step));
    } catch {
      // Storage blocked: nothing to remember.
    }
  }, [step, stepStorageKey]);
  // Mobile pricing: tabs above a swipeable row of package cards, kept in sync both ways.
  const packageCarouselRef = useRef<HTMLDivElement | null>(null);
  const packageCardRefs = useRef<Partial<Record<OptionId, HTMLElement | null>>>({});
  // While a tab tap is sliding the cards, ignore the cards passed on the way.
  const packageScrollTargetRef = useRef<{ id: OptionId; until: number } | null>(null);
  const [activePackageId, setActivePackageId] = useState<OptionId>(optionMeta[0].id);
  // Services step in three stages (Tom, 2026-12-08): choose a plan, then pick
  // one-time add-ons, then see the total and select. Each stage can go back.
  // Object state (never a bare null initial): the staff-preview tests count useState(null) calls.
  const [servicesFlow, setServicesFlow] = useState<{ stage: "plan" | "catchup" | "addons" | "feature" | "total"; planId: OptionId | null; featureAnswered?: boolean; featureIndex?: number; featureDone?: string[]; catchUpAnswer?: "yes" | "no"; choosing?: boolean; choiceCount?: number; addOnsContinuing?: boolean; finalizing?: boolean; addOnsConfirmed?: boolean }>({ stage: "plan", planId: null });
  const [stageSlots, setStageSlots] = useState<{ catchUp: HTMLDivElement | null; addOns: HTMLDivElement | null; feature: HTMLDivElement | null; total: HTMLDivElement | null }>({ catchUp: null, addOns: null, feature: null, total: null });
  const { stage: servicesStage, planId: chosenPlanId, catchUpAnswer, choosing: choosingPlan, choiceCount = 0, addOnsContinuing, finalizing, addOnsConfirmed, featureAnswered, featureIndex = 0, featureDone } = servicesFlow;
  const { catchUp: catchUpSlot, addOns: addOnsSlot, feature: featureSlot, total: totalSlot } = stageSlots;
  const stageScrollPendingRef = useRef(false);
  // Stable ref callbacks: inline ones re-run every render and loop on setState.
  const catchUpSlotRef = useCallback((el: HTMLDivElement | null) => {
    setStageSlots((previous) => (previous.catchUp === el ? previous : { ...previous, catchUp: el }));
  }, []);
  const addOnsSlotRef = useCallback((el: HTMLDivElement | null) => {
    setStageSlots((previous) => (previous.addOns === el ? previous : { ...previous, addOns: el }));
  }, []);
  const featureSlotRef = useCallback((el: HTMLDivElement | null) => {
    setStageSlots((previous) => (previous.feature === el ? previous : { ...previous, feature: el }));
  }, []);
  const totalSlotRef = useCallback((el: HTMLDivElement | null) => {
    setStageSlots((previous) => (previous.total === el ? previous : { ...previous, total: el }));
  }, []);
  function goToServicesStage(stage: "plan" | "catchup" | "addons" | "feature" | "total", planId?: OptionId) {
    setServicesFlow((previous) => ({ ...previous, stage, planId: planId ?? previous.planId }));
    stageScrollPendingRef.current = true;
  }
  useEffect(() => {
    if (!stageScrollPendingRef.current) return;
    stageScrollPendingRef.current = false;
    // Back to plans returns to the top of the plan step, the same view as on arrival, not to
    // the cards, which left the heading cut off and the next step peeking in (Tom, 2026-12-12).
    if (servicesStage === "plan" && !embedded) {
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    const target = servicesStage === "catchup" ? catchUpSlot
      : servicesStage === "addons" ? addOnsSlot
        : servicesStage === "feature" ? (featureSlot?.querySelector(`[data-feature-step="${featureIndex}"]`) ?? featureSlot)
        : servicesStage === "total" ? totalSlot
          : packageCarouselRef.current;
    target?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [servicesStage, chosenPlanId, featureIndex, catchUpSlot, addOnsSlot, featureSlot, totalSlot, embedded]);
  const trackEvent = useProposalTracking({
    enabled: live && livePublic && !isSimulation && !embedded,
    token: proposalToken,
    step,
  });
  const [hasStartedIntroVideo, setHasStartedIntroVideo] = useState(false);
  const [isIntroVideoPlaying, setIsIntroVideoPlaying] = useState(false);
  const [introVideoError, setIntroVideoError] = useState<string | null>(null);
  const [streamSdkReady, setStreamSdkReady] = useState(false);
  const [hasTwelveMonthAgreement, setHasTwelveMonthAgreement] = useState(false);
  const [comparisonOpen, setComparisonOpen] = useState(false);
  // Service detail modal for Included rows (Tom, 2026-12-08). Undefined initial on
  // purpose: the staff-preview tests count useState(null) and useState(false) calls.
  const [serviceDetail, setServiceDetail] = useState<{ name: string; description: string } | undefined>(undefined);
  // QuickBooks plan picked for an add-on that needs a new file, by add-on id (Tom, 2026-12-14),
  // and the open "pick a plan" dialog: its add-on, the plan shown as chosen, and what Add does.
  const [qboPlanChoices, setQboPlanChoices] = useState<Record<string, QboPlanId>>({});
  const [qboPlanAsk, setQboPlanAsk] = useState<{ rowName: string; kind: QboBusinessKind; plan: QboPlanId | undefined; picking?: boolean; confirm: (plan: QboPlanId) => void } | undefined>(undefined);
  const [cleanupSelections, setCleanupSelections] = useState<Record<string, boolean>>({});
  const [storedAdditionalOptionSelections, setAdditionalOptionSelections] = useState<Record<OptionId, Record<string, boolean>>>({ grow: {}, improve: {}, maintain: {} });

  // Signing / payment state
  const [signerName, setSignerName] = useState("");
  const [signerTitle, setSignerTitle] = useState("");
  const [email, setEmail] = useState("");
  const [consentChecked, setConsentChecked] = useState(false);
  const [readAndAgreedChecked, setReadAndAgreedChecked] = useState(false);
  const [hasScrolledToEnd, setHasScrolledToEnd] = useState(false);
  const [alreadySigned, setAlreadySigned] = useState(startsSigned);
  const [signedSignerName, setSignedSignerName] = useState<string | null>(null);
  const [signedAt, setSignedAt] = useState<string | null>(null);
  const [signSubmitting, setSignSubmitting] = useState(false);
  const [signError, setSignError] = useState<string | null>(null);
  const [paymentClientSecret, setPaymentClientSecret] = useState<string | null>(null);
  // Why the payment form could not start, shown instead of waiting forever (Tom, 2026-12-08).
  // Undefined initial on purpose: the staff-preview tests count useState(null) calls.
  const [paymentSetupError, setPaymentSetupError] = useState<string | undefined>(undefined);
  // Bank discount prices from the payment-intent route (undefined initial: the staff-preview tests count null/false/0 states).
  const [paymentPricing, setPaymentPricing] = useState<PaymentPricing | undefined>(undefined);
  // Bank or card, picked on the pricing step (Tom, 2026-12-10); bank preselected. The ref feeds the payment loads.
  const [payChoice, setPayChoice] = useState<"bank" | "card">("bank");
  const payChoiceRef = useRef<"bank" | "card">("bank");
  useEffect(() => { payChoiceRef.current = payChoice; }, [payChoice]);
  const [paymentWaived, setPaymentWaived] = useState(false);
  const [paymentStatus, setPaymentStatus] = useState<"succeeded" | "processing" | null>(null);
  const [checkoutSummary, setCheckoutSummary] = useState<CheckoutSummary | null>(null);
  const [agreementText, setAgreementText] = useState("");
  const [agreementManagerStatus, setAgreementManagerStatus] = useState<"ACTIVE" | "VOIDED" | "VOIDED_BEFORE_SIGNATURE" | "CANCELLATION_REQUESTED" | "TERMINATED_AFTER_SIGNATURE" | "ARCHIVED">("ACTIVE");
  const [cancellationName, setCancellationName] = useState("");
  const [cancellationEmail, setCancellationEmail] = useState("");
  const [cancellationSubmitting, setCancellationSubmitting] = useState(false);
  const [cancellationError, setCancellationError] = useState<string | null>(null);
  const [agreementLoading, setAgreementLoading] = useState(Boolean(engagementId));
  const agreementScrollRef = useRef<HTMLDivElement>(null);
  const streamIframeRef = useRef<HTMLIFrameElement>(null);
  const streamPlayerRef = useRef<CloudflareStreamPlayer | null>(null);
  const playRequestedRef = useRef(false);
  const coverMedia = resolveCoverMedia(
    {
      featuredMediaId: assessment.featuredMediaId ?? "",
      featuredVideoUrl: assessment.featuredVideoUrl ?? "",
      featuredImageUrl: assessment.featuredImageUrl ?? "",
    },
    {
      videoUrl: brand.theme?.proposalFeaturedVideoUrl ?? null,
      imageUrl: brand.theme?.proposalFeaturedImageUrl ?? null,
    },
  );
  const introVideoUrl = coverMedia.videoUrl;
  const introEmbedUrl = resolveVideoEmbedUrl(introVideoUrl);
  const [coverFrameRequested, setCoverFrameRequested] = useState(false);
  const [coverPlayerReady, setCoverPlayerReady] = useState(false);
  const coverFrameMounted = useAfterPageLoad(Boolean(introEmbedUrl)) || coverFrameRequested;

  useEffect(() => {
    if (!coverFrameMounted || !introEmbedUrl || !isCloudflareStreamEmbed(introEmbedUrl)) return;

    void loadCloudflareStreamSdk()
      .then(() => setStreamSdkReady(true))
      .catch(() => setIntroVideoError("Unable to load the testimonial player. Please refresh and try again."));
  }, [introEmbedUrl, coverFrameMounted]);

  useEffect(() => {
    const iframe = streamIframeRef.current;
    if (!iframe || !streamSdkReady || !introEmbedUrl || !isCloudflareStreamEmbed(introEmbedUrl)) return;

    let disposed = false;
    const handlePlay = () => {
      setHasStartedIntroVideo(true);
      setIsIntroVideoPlaying(true);
      setIntroVideoError(null);
      trackEvent({ type: "video_play", step: 0 });
    };
    const handlePauseOrEnded = () => setIsIntroVideoPlaying(false);
    const handleReady = () => setCoverPlayerReady(true);

    const startPlayback = (player: CloudflareStreamPlayer) => {
      void player.play().catch(() => {
        player.muted = true;
        return player.play().catch(() => {
          setIsIntroVideoPlaying(false);
          setIntroVideoError("Unable to start the testimonial. Please use the video controls to play it.");
        });
      });
    };

    void loadCloudflareStreamSdk()
      .then((Stream) => {
        if (disposed) return;
        const player = Stream(iframe);
        streamPlayerRef.current = player;
        player.addEventListener("play", handlePlay);
        player.addEventListener("play", handleReady);
        player.addEventListener("loadeddata", handleReady);
        player.addEventListener("canplay", handleReady);
        player.addEventListener("pause", handlePauseOrEnded);
        player.addEventListener("ended", handlePauseOrEnded);
        if (playRequestedRef.current) startPlayback(player);
      })
      .catch(() => setIntroVideoError("Unable to load the testimonial player. Please refresh and try again."));

    return () => {
      disposed = true;
      streamPlayerRef.current?.removeEventListener("play", handlePlay);
      streamPlayerRef.current?.removeEventListener("play", handleReady);
      streamPlayerRef.current?.removeEventListener("loadeddata", handleReady);
      streamPlayerRef.current?.removeEventListener("canplay", handleReady);
      streamPlayerRef.current?.removeEventListener("pause", handlePauseOrEnded);
      streamPlayerRef.current?.removeEventListener("ended", handlePauseOrEnded);
      streamPlayerRef.current = null;
    };
  }, [introEmbedUrl, streamSdkReady, trackEvent, coverFrameMounted]);

  function toggleIntroVideo() {
    const player = streamPlayerRef.current;
    const playing = player && typeof player.paused === "boolean"
      ? !player.paused
      : isIntroVideoPlaying;

    if (playing) {
      playRequestedRef.current = false;
      player?.pause();
      setIsIntroVideoPlaying(false);
      return;
    }

    playRequestedRef.current = true;
    setCoverFrameRequested(true);
    setHasStartedIntroVideo(true);
    setIsIntroVideoPlaying(true);
    setIntroVideoError(null);
    if (!player) return;
    void player.play().catch(() => {
      player.muted = true;
      return player.play().catch(() => {
        setIsIntroVideoPlaying(false);
        setIntroVideoError("Unable to start the testimonial. Please use the video controls to play it.");
      });
    });
  }

  useEffect(() => {
    if (step !== 2 && step !== 3 || !engagementId) return;
    fetch(`/api/proposal/${engagementId}/agreement`, { headers: proposalHeaders(proposalToken) })
      .then((r) => r.json())
      .then((result: { text?: string; signed?: boolean; signerName?: string | null; signedAt?: string | null; onboardingFeeStatus?: string | null; agreementManagerStatus?: typeof agreementManagerStatus; checkout?: CheckoutSummary }) => {
        setAgreementText(result.text ?? "");
        setAgreementManagerStatus(result.agreementManagerStatus ?? "ACTIVE");
        if (result.checkout && typeof result.checkout.amountDueNow === "number") {
          setCheckoutSummary(result.checkout);
          setSelectedOptionId(result.checkout.tier);
          setHasTwelveMonthAgreement(result.checkout.hasTwelveMonthAgreement === true);
        }
        if (result.signed) {
          setAlreadySigned(true);
          setSignedSignerName(result.signerName ?? null);
          setSignedAt(result.signedAt ?? null);
          if (result.agreementManagerStatus === "CANCELLATION_REQUESTED" || result.agreementManagerStatus === "TERMINATED_AFTER_SIGNATURE" || result.agreementManagerStatus === "VOIDED_BEFORE_SIGNATURE") return;
          if (result.onboardingFeeStatus === "PAID" || (result.onboardingFeeStatus === "WAIVED" && result.checkout?.amountDueNow === 0 && !isTestProposal)) {
            setPaymentStatus("succeeded");
            if (result.onboardingFeeStatus === "WAIVED") setPaymentWaived(true);
          } else {
            fetch(`/api/proposal/${engagementId}/payment-intent`, { method: "POST", headers: { ...proposalHeaders(proposalToken), "Content-Type": "application/json" }, body: JSON.stringify({ method: payChoiceRef.current }) })
              .then(async (r) => {
                const body = await r.json().catch(() => null) as { error?: string; clientSecret?: string; waived?: boolean; alreadyResolved?: boolean; processing?: boolean } & Partial<PaymentPricing> | null;
                if (!r.ok) throw new Error(body?.error ?? "We couldn't start the payment form.");
                return body ?? {};
              })
              .then((pr: { clientSecret?: string; waived?: boolean; alreadyResolved?: boolean; processing?: boolean } & Partial<PaymentPricing>) => {
                setPaymentPricing(readPaymentPricing(pr));
                if (pr.processing) {
                  setPaymentStatus("processing");
                } else if (pr.waived) {
                  setPaymentWaived(true);
                  setPaymentStatus("succeeded");
                } else if (pr.alreadyResolved) {
                  setPaymentStatus("succeeded");
                } else if (pr.clientSecret) {
                  setPaymentClientSecret(pr.clientSecret);
                }
              })
              .catch((error: unknown) => {
                setPaymentSetupError(error instanceof Error ? error.message : "We couldn't start the payment form.");
              });
          }
        }
      })
      .catch(() => {})
      .finally(() => setAgreementLoading(false));
  }, [step, engagementId, isTestProposal, proposalToken]);

  // Bank or card: each has its own intent at its own price.
  async function choosePaymentMethod(method: "card" | "bank") {
    if (!engagementId) return;
    const response = await fetch(`/api/proposal/${engagementId}/payment-intent`, {
      method: "POST",
      headers: { ...proposalHeaders(proposalToken), "Content-Type": "application/json" },
      body: JSON.stringify({ method }),
    });
    const result = await response.json().catch(() => null) as { clientSecret?: string; error?: string } & Partial<PaymentPricing> | null;
    if (!response.ok || !result?.clientSecret) throw new Error(result?.error ?? "We couldn't switch the payment method. Please try again.");
    setPaymentClientSecret(result.clientSecret);
    setPaymentPricing(readPaymentPricing(result));
    setPayChoice(method);
  }

  function checkAgreementScrolled(el: HTMLDivElement) {
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 20) setHasScrolledToEnd(true);
  }

  useEffect(() => {
    if (agreementLoading || hasScrolledToEnd) return;
    const el = agreementScrollRef.current;
    if (!el) return;
    if (el.scrollHeight - el.clientHeight <= 20) setHasScrolledToEnd(true);
  }, [agreementLoading, agreementText, hasScrolledToEnd]);

  function isValidEmail(value: string) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
  }

  const canSignAgreement = signerName.trim().length > 0 && isValidEmail(email) && consentChecked && readAndAgreedChecked && hasScrolledToEnd;

  async function confirmStripePayment(status: "succeeded" | "processing") {
    if (isSimulation) {
      setPaymentStatus(status);
      return;
    }
    if (status === "processing") {
      setPaymentStatus("processing");
      return;
    }
    if (!engagementId) throw new Error("This payment is not attached to a proposal.");
    const recorded = await waitForRecordedProposalPayment({
      engagementId,
      headers: proposalHeaders(proposalToken),
    });
    setPaymentStatus(recorded === "paid" ? "succeeded" : "processing");
  }

  async function selectOptionAndContinue(id: OptionId) {
    setSelectionError(null);
    trackEvent({ type: "package_select", step, packageId: id, position: optionMeta.findIndex((meta) => meta.id === id) });

    if (!engagementId) {
      setSelectedOptionId(id);
      setStep(2);
      return;
    }

    setSelectionSubmittingId(id);
    try {
      const selectedCleanupPeriodKeys = cleanupPeriods
        .map((period) => `${period.year}-${period.startMonth}-${period.endMonth}`)
        .filter((periodKey) => cleanupIsSelected(id, periodKey));
      const selectedAdditionalOptionIds = additionalOptionRowsFor(id)
        .filter((row) => additionalOptionSelections[id][row.id] === true)
        .map((row) => row.id);
      const response = await fetch(`/api/proposal/${engagementId}/select`, {
        method: "POST",
        headers: proposalHeaders(proposalToken, true),
        body: JSON.stringify({
          tier: id,
          hasTwelveMonthAgreement,
          selectedCleanupPeriodKeys,
          selectedAdditionalOptionIds,
          // Saved with the selection so we can open the QuickBooks file right after signing.
          qboPlans: Object.fromEntries(additionalOptionRowsFor(id)
            .filter((row) => row.qboPlanChoice && selectedAdditionalOptionIds.includes(row.id) && qboPlanChoices[row.id])
            .map((row) => [row.id, qboPlanChoices[row.id]])),
        }),
      });
      const result = await response.json().catch(() => null) as { error?: string; checkout?: CheckoutSummary } | null;
      if (!response.ok) {
        throw new Error(result?.error ?? "We couldn't save your service selection. Please try again.");
      }

      setSelectedOptionId(id);
      if (result?.checkout) setCheckoutSummary(result.checkout);
      // The server now holds the latest choices, so drop this browser's copy.
      choicesTouchedRef.current = false;
      try {
        if (proposalToken) window.localStorage.removeItem(`proposal-choices:${proposalToken}`);
      } catch {
        // Storage blocked: nothing to clear.
      }
      setStep(2);
    } catch (error) {
      setSelectionError(
        error instanceof Error
          ? error.message
          : "We couldn't save your service selection. Please try again.",
      );
    } finally {
      setSelectionSubmittingId(null);
    }
  }

  async function submitSignatureAndContinue() {
    if (!alreadySigned && !canSignAgreement) return;
    if (isSimulation) {
      if (!alreadySigned) {
        setAlreadySigned(true);
        setSignedSignerName(signerName.trim());
        setSignedAt(new Date().toISOString());
      }
      setStep(3);
      return;
    }
    if (!engagementId) { setStep(3); return; }
    setSignSubmitting(true);
    setSignError(null);
    try {
      if (!alreadySigned) {
        const response = await fetch(`/api/proposal/${engagementId}/sign`, {
          method: "POST",
          headers: proposalHeaders(proposalToken, true),
          body: JSON.stringify({
            signerName,
            signerTitle,
            email,
            consentToElectronicSignature: consentChecked,
            confirmedReadAndAgreed: readAndAgreedChecked,
            confirmedScrolledAgreement: hasScrolledToEnd,
          }),
        });
        const result = await response.json().catch(() => null) as { error?: string; signerName?: string; signedAt?: string } | null;
        if (!response.ok) { setSignError(result?.error ?? "Something went wrong. Please try again."); return; }
        setAlreadySigned(true);
        setSignedSignerName(result?.signerName ?? signerName);
        setSignedAt(result?.signedAt ?? null);
      }
      if (paymentStatus) {
        setStep(3);
        return;
      }
      if (!requiresOnboardingPayment) {
        setPaymentStatus("succeeded");
        setStep(3);
        return;
      }
      const paymentResponse = await fetch(`/api/proposal/${engagementId}/payment-intent`, { method: "POST", headers: { ...proposalHeaders(proposalToken), "Content-Type": "application/json" }, body: JSON.stringify({ method: payChoice }) });
      const paymentResult = await paymentResponse.json().catch(() => null) as { clientSecret?: string; waived?: boolean; alreadyResolved?: boolean; processing?: boolean; error?: string } & Partial<PaymentPricing> | null;
      setPaymentPricing(readPaymentPricing(paymentResult ?? {}));
      if (!paymentResponse.ok) {
        throw new Error(paymentResult?.error ?? "Unable to start payment");
      }
      if (paymentResult?.waived) {
        setPaymentWaived(true);
        setPaymentStatus("succeeded");
        setStep(3);
        return;
      }
      if (paymentResult?.alreadyResolved) {
        setPaymentStatus("succeeded");
        setStep(3);
        return;
      }
      if (paymentResult?.processing) {
        setPaymentStatus("processing");
        setStep(3);
        return;
      }
      if (!paymentResult?.clientSecret) {
        throw new Error(paymentResult?.error ?? "Unable to start payment");
      }
      setPaymentClientSecret(paymentResult.clientSecret);
      setStep(3);
    } catch (error) {
      setSignError(error instanceof Error ? error.message : "Something went wrong. Please try again.");
    } finally {
      setSignSubmitting(false);
    }
  }

  async function acknowledgeCancellation() {
    if (isSimulation) {
      setAgreementManagerStatus("TERMINATED_AFTER_SIGNATURE");
      return;
    }
    if (!engagementId || !cancellationName.trim() || !isValidEmail(cancellationEmail)) return;
    setCancellationSubmitting(true);
    setCancellationError(null);
    try {
      const response = await fetch(`/api/proposal/${engagementId}/cancel`, {
        method: "POST",
        headers: proposalHeaders(proposalToken, true),
        body: JSON.stringify({ name: cancellationName, email: cancellationEmail }),
      });
      const result = await response.json().catch(() => null) as { error?: string } | null;
      if (!response.ok) throw new Error(result?.error ?? "Unable to confirm cancellation.");
      setAgreementManagerStatus("TERMINATED_AFTER_SIGNATURE");
    } catch (error) {
      setCancellationError(error instanceof Error ? error.message : "Unable to confirm cancellation.");
    } finally {
      setCancellationSubmitting(false);
    }
  }
  const annualSavingsPercent = getAnnualSavingsPercent(assessment);
  const firstPaymentCredit = Math.max(0, Number((assessment as { firstPaymentCredit?: number }).firstPaymentCredit) || 0);
  // Spec 06: the frozen checkout month wins post-selection, else the explicit
  // staff month. A live "next month" default is never shown on surfaces (it
  // would go stale; legacy quotes stay byte-identical) — only the builder
  // input previews the resolved default.
  const displayServiceStartMonth = resolveDisplayServiceStartMonth(
    (checkoutSummary as { serviceStartMonth?: unknown } | null)?.serviceStartMonth,
    (assessment as { serviceStartMonth?: unknown }).serviceStartMonth,
  );
  // Monthly alongside cleanup (Tom, 2026-12-05): post-selection the frozen
  // checkout flag decides; before selection the offer option (flag + month,
  // whitelisted on the public payload). Off renders exactly as before.
  const monthlyAlongsideCleanup = checkoutSummary
    ? checkoutSummary.monthlyAlongsideCleanup === true && displayServiceStartMonth !== null
    : readMonthlyAlongsideCleanup(assessment) !== null && displayServiceStartMonth !== null;
  const alongsideScheduleInput = monthlyAlongsideCleanup && displayServiceStartMonth
    ? { monthlyAlongsideCleanup: true, serviceStartMonth: displayServiceStartMonth }
    : {};
  const assessmentCreditReason = (assessment as { firstPaymentCreditReason?: unknown }).firstPaymentCreditReason;
  const displayCreditReason = (
    typeof checkoutSummary?.firstPaymentCreditReason === "string" && checkoutSummary.firstPaymentCreditReason.trim()
      ? checkoutSummary.firstPaymentCreditReason
      : typeof assessmentCreditReason === "string" ? assessmentCreditReason : ""
  ).trim() || null;
  const recurringDiscountMultiplier = hasTwelveMonthAgreement
    ? 1 - annualSavingsPercent / 100
    : 1;

  // Card section labels: a quiet label with a hairline.

  function showPackage(id: OptionId) {
    const carousel = packageCarouselRef.current;
    const card = packageCardRefs.current[id];
    if (!carousel || !card) return;
    setActivePackageId(id);
    packageScrollTargetRef.current = { id, until: Date.now() + 1500 };
    carousel.scrollTo({ left: card.offsetLeft, behavior: "smooth" });
    // Deep inside a long card, bring the tops of the cards back into view too.
    if (carousel.getBoundingClientRect().top < 0) {
      carousel.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function syncActivePackageFromSwipe() {
    const carousel = packageCarouselRef.current;
    if (!carousel) return;
    let closest: OptionId = activePackageId;
    let closestDistance = Number.POSITIVE_INFINITY;
    for (const { id } of optionMeta) {
      const card = packageCardRefs.current[id];
      if (!card) continue;
      const distance = Math.abs(card.offsetLeft - carousel.scrollLeft);
      if (distance < closestDistance) {
        closest = id;
        closestDistance = distance;
      }
    }
    const target = packageScrollTargetRef.current;
    if (target) {
      if (closest !== target.id && Date.now() < target.until) return;
      packageScrollTargetRef.current = null;
    }
    if (closest !== activePackageId) setActivePackageId(closest);
  }

  const cleanupPeriods = hasCatchUpPricingInputs(assessment)
    ? (assessment.historicalCleanupPeriods ?? [])
      .filter((p) => periodMonthCount(p) > 0)
      .sort((a, b) => (a.year * 12 + a.startMonth) - (b.year * 12 + b.startMonth))
    : [];

  // Spec 05 sized migration: the staff preview prices the live assessment
  // (the same source the snapshot builder reads); the public page renders
  // the whitelisted priced object plus the whitelisted choice label. Either
  // side with no choice prices nothing and hides the block (legacy).
  const staffMigrationPriced = !livePublic
    ? resolveDesktopMigrationPrice(assessment as AssessmentState)
    : null;
  const publicMigrationChoice = livePublic
    ? desktopMigrationChoiceLabel(
        (assessment as { desktopMigration?: { choice?: unknown } }).desktopMigration?.choice,
      )
    : null;
  const desktopMigrationBlock =
    !livePublic && staffMigrationPriced
      ? { choice: staffMigrationPriced.choiceLabel, lines: staffMigrationPriced.lines, total: staffMigrationPriced.total }
      : livePublic && publicDesktopMigration && publicMigrationChoice
        ? { choice: publicMigrationChoice, lines: publicDesktopMigration.lines, total: publicDesktopMigration.total }
        : null;
  const desktopMigrationTotal = desktopMigrationBlock?.total ?? 0;
  // The priced line lives in the company bucket (agreement route + embedded
  // agreement), never in requiredOneTime, so the itemized sum still equals
  // the total. The payment plan shows the same charge as its own line.
  const desktopMigrationFeeLine = desktopMigrationBlock
    ? { label: desktopMigrationFeeLabel(desktopMigrationBlock.choice), amount: desktopMigrationTotal }
    : null;
  const desktopMigrationPlanLine = desktopMigrationBlock
    ? { name: desktopMigrationFeeLabel(desktopMigrationBlock.choice), price: desktopMigrationTotal }
    : null;

  const cleanupKey = (optionId: OptionId, periodKey: string) => `${optionId}:${periodKey}`;
  const cleanupIsSelected = (optionId: OptionId, periodKey: string) => cleanupSelections[cleanupKey(optionId, periodKey)] !== false;
  // Switching plans in the staged flow carries the catch-up answer and ticked add-ons
  // to the new plan (Tom, 2026-12-08: a 1099 ticked on Maintain vanished on Improve).
  // Choices stay chosen until another option is picked or the same one is clicked again
  // (Tom, 2026-12-08). Clicking the chosen plan again clears the plan and its answers.
  function choosePlan(planId: OptionId, firstStage: "catchup" | "addons") {
    choicesTouchedRef.current = true;
    const from = chosenPlanId;
    // Clicking the plan already chosen moves on again, like the first click; it no longer
    // clears the plan (Tom, 2026-12-12). Add-on ticks are kept.
    if (from && from !== planId) {
      setAdditionalOptionSelections((previous) => ({ ...previous, [planId]: { ...previous[from] } }));
      setCleanupSelections((previous) => {
        const next = { ...previous };
        for (const period of cleanupPeriods) {
          const periodKey = `${period.year}-${period.startMonth}-${period.endMonth}`;
          next[cleanupKey(planId, periodKey)] = previous[cleanupKey(from, periodKey)] !== false;
        }
        return next;
      });
    }
    // Mark the plan, let its button pulse with a check, then move on after a beat (Tom, 2026-12-08).
    setServicesFlow((previous) => ({ ...previous, planId, addOnsConfirmed: false, featureAnswered: false, featureIndex: 0, featureDone: [], choosing: true, choiceCount: (previous.choiceCount ?? 0) + 1 }));
    window.setTimeout(() => {
      setServicesFlow((previous) => ({ ...previous, choosing: false }));
      goToServicesStage(firstStage, planId);
    }, 1200);
  }

  // Keep the client's choices (Tom, 2026-12-08). Before they continue to the agreement the
  // choices live in this browser; once saved, the server copy wins on any computer.
  const choicesStorageKey = !embedded && proposalToken ? `proposal-choices:${proposalToken}` : null;
  const choicesRestoredRef = useRef(false);
  // True once the client changes a choice in this browser since the last save. Only then is
  // the local copy written, and a local copy wins over the server's on reload; saving clears it.
  const choicesTouchedRef = useRef(false);
  useEffect(() => {
    if (!choicesStorageKey || choicesRestoredRef.current) return;
    choicesRestoredRef.current = true;
    try {
      const saved = JSON.parse(window.localStorage.getItem(choicesStorageKey) ?? "null") as {
        planId?: OptionId | null; catchUpAnswer?: "yes" | "no"; addOnsConfirmed?: boolean;
        cleanup?: Record<string, boolean>; addOns?: Record<OptionId, Record<string, boolean>>; annual?: boolean;
      } | null;
      // Any local copy (even "no plan chosen") is newer than the server's.
      if (saved) choicesTouchedRef.current = true;
      if (saved?.planId) {
        // Browser storage only exists after hydration, so the saved choices are applied here.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setCleanupSelections(saved.cleanup ?? {});
        if (saved.addOns) setAdditionalOptionSelections(saved.addOns);
        if (typeof saved.annual === "boolean") setHasTwelveMonthAgreement(saved.annual);
        setServicesFlow((previous) => ({ ...previous, planId: saved.planId ?? null, catchUpAnswer: saved.catchUpAnswer, addOnsConfirmed: saved.addOnsConfirmed === true }));
      }
    } catch {
      // Storage blocked or unreadable: start fresh.
    }
    if (!engagementId) return;
    fetch(`/api/proposal/${engagementId}/agreement`, { headers: proposalHeaders(proposalToken) })
      .then((r) => r.json())
      .then((result: { checkout?: CheckoutSummary }) => {
        const checkout = result.checkout;
        // Newer choices made in this browser win over the saved selection.
        if (!checkout || typeof checkout.amountDueNow !== "number" || choicesTouchedRef.current) return;
        const tier = checkout.tier;
        const periodKeys = cleanupPeriods.map((period) => `${period.year}-${period.startMonth}-${period.endMonth}`);
        setCheckoutSummary(checkout);
        setSelectedOptionId(tier);
        setHasTwelveMonthAgreement(checkout.hasTwelveMonthAgreement === true);
        setCleanupSelections((previous) => ({
          ...previous,
          ...Object.fromEntries(periodKeys.map((key) => [cleanupKey(tier, key), checkout.selectedCleanupPeriodKeys.includes(key)])),
        }));
        setAdditionalOptionSelections((previous) => ({
          ...previous,
          [tier]: Object.fromEntries(checkout.selectedAdditionalOptionIds.map((optionId) => [optionId, true])),
        }));
        setServicesFlow((previous) => ({
          ...previous,
          planId: tier,
          catchUpAnswer: periodKeys.length ? (checkout.selectedCleanupPeriodKeys.length ? "yes" : "no") : undefined,
          addOnsConfirmed: true,
        }));
      })
      .catch(() => {
        // No saved selection reachable: keep what this browser had.
      });
    // Runs once per page (guarded by the ref); later renders must not re-restore.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [choicesStorageKey, engagementId]);
  useEffect(() => {
    if (!choicesStorageKey || !choicesRestoredRef.current || !choicesTouchedRef.current) return;
    try {
      window.localStorage.setItem(choicesStorageKey, JSON.stringify({
        planId: chosenPlanId,
        catchUpAnswer,
        addOnsConfirmed: addOnsConfirmed === true,
        cleanup: cleanupSelections,
        addOns: storedAdditionalOptionSelections,
        annual: hasTwelveMonthAgreement,
      }));
    } catch {
      // Storage blocked: choices last for this visit only.
    }
  }, [choicesStorageKey, chosenPlanId, catchUpAnswer, addOnsConfirmed, cleanupSelections, storedAdditionalOptionSelections, hasTwelveMonthAgreement]);

  const addOns = proposalServiceAddOns({
    ...assessment,
    additionalOptions: livePublic
      ? (assessment.additionalOptions ?? [])
      : getProposalAdditionalOptions(assessment as AssessmentState),
    bonuses: livePublic
      ? (assessment.bonuses ?? [])
      : getProposalBonuses(assessment as AssessmentState),
  }).filter((option) => !(livePublic && publicHasNewFileSetup && option.id === NEW_QUICKBOOKS_FILE_SERVICE_ID));
  const additionalOptionRowsFor = (packageId: OptionId): ServiceRow[] =>
    addOns.filter((option) => option.packageIds.includes(packageId)).map((option) => ({
      id: option.id,
      serviceName: option.name,
      billStart: "On Acceptance",
      billEnd: option.billingCadence === "monthly" ? "Until Cancelled" : "-",
      ...(option.billingCadence === "monthly" ? { billEvery: "1 Month" } : {}),
      invoiceType: "Automatic",
      priceType: "Fixed",
      quantity: 1,
      price: option.monthlyPrice,
      note: option.description,
      ...(option.required ? { required: true } : {}),
      ...(option.bonusValue ? { bonusValue: option.bonusValue } : {}),
      ...(option.compareAtPrice ? { compareAtPrice: option.compareAtPrice } : {}),
      ...(option.stepTitle ? { stepTitle: option.stepTitle, stepIntro: option.stepIntro, stepBullets: option.stepBullets, stepNote: option.stepNote, stepYesLabel: option.stepYesLabel, stepNoLabel: option.stepNoLabel, stepNoBullets: option.stepNoBullets } : {}),
      ...(option.waivesOnboardingFee ? { waivesOnboardingFee: true } : {}),
      ...(option.qboPlanChoice ? { qboPlanChoice: option.qboPlanChoice } : {}),
    }));

  // Required add-ons count as selected on every package; the client cannot untick them.
  const additionalOptionSelections = Object.fromEntries(
    (["grow", "improve", "maintain"] as const).map((packageId) => [
      packageId,
      {
        ...storedAdditionalOptionSelections[packageId],
        ...Object.fromEntries(additionalOptionRowsFor(packageId).filter((row) => row.required).map((row) => [row.id, true])),
      },
    ]),
  ) as Record<OptionId, Record<string, boolean>>;
  // A sign-by-date onboarding waiver from the discounts list (e.g. "Pre-holiday sign-up discount"),
  // active until its date (Tom, 2026-12-13). Checkout applies the same waiver in the select route.
  const deadlineWaiver = catalogOffer?.active && catalogOffer.kind === "onboarding-waiver" ? catalogOffer : null;
  const deadlineWaiverLabel = deadlineWaiver ? deadlineWaiver.title || "Limited-time offer" : null;
  const [waiverBarHeight, setWaiverBarHeight] = useState(0);
  // Steps scroll into view below the bar, not under it.
  useEffect(() => {
    if (!waiverBarHeight) return;
    const root = document.documentElement;
    root.style.scrollPaddingTop = `${waiverBarHeight}px`;
    return () => { root.style.scrollPaddingTop = ""; };
  }, [waiverBarHeight]);
  // A chosen add-on marked waivesOnboardingFee (the Desktop migration) waives onboarding (Tom, 2026-12-13).
  const feeAssessmentFor = (packageId: OptionId) =>
    deadlineWaiver || additionalOptionRowsFor(packageId).some((row) => row.waivesOnboardingFee && additionalOptionSelections[packageId][row.id])
      ? { ...assessment, waiveOnboardingFee: true }
      : assessment;
  // Lines with an amount for the totals (Tom, 2026-12-13): included bonuses, and picked monthly add-ons with a compare-at price.
  const bonusItemsFor = (packageId: OptionId) =>
    additionalOptionRowsFor(packageId)
      .filter((row) => row.required && row.bonusValue)
      .map((row) => ({ name: row.serviceName, value: row.bonusValue! * row.quantity, monthly: Boolean(row.billEvery) }));
  // Every picked monthly add-on gets its own line on the payment card, struck price first when
  // it has one (Tom, 2026-12-14: Bills & Payables was folded into "Monthly service").
  const compareItemsFor = (packageId: OptionId) =>
    additionalOptionRowsFor(packageId)
      .filter((row) => row.billEvery && !row.required && additionalOptionSelections[packageId][row.id])
      .map((row) => ({ name: row.serviceName, value: Math.max(row.compareAtPrice ?? 0, row.price) * row.quantity, price: row.price * row.quantity }));
  // Package prices shown with required monthly add-ons, which checkout always charges (Tom, 2026-12-12).
  const requiredMonthlyFor = (packageId: OptionId) =>
    additionalOptionRowsFor(packageId)
      .filter((row) => row.required && row.billEvery)
      .reduce((total, row) => total + row.price, 0);
  const tabOptions = Object.fromEntries(
    (Object.keys(options) as OptionId[]).map((packageId) => [
      packageId,
      { ...options[packageId], monthlyPrice: options[packageId].monthlyPrice + requiredMonthlyFor(packageId) },
    ]),
  ) as typeof options;

  const recurringServiceNames = Array.from(new Set(optionMeta.flatMap(({ id }) => options[id].recurringRows.map((r) => r.serviceName))));
  const oneTimeServiceNames   = Array.from(new Set(optionMeta.flatMap(({ id }) => options[id].oneTimeRows.map((r) => r.serviceName))));

  const selectedOnboardingFee = selectedOptionId
    ? getOnboardingFee(
        feeAssessmentFor(selectedOptionId),
        cleanupPeriods.reduce(
          (total, period) => total + (
            cleanupIsSelected(selectedOptionId, `${period.year}-${period.startMonth}-${period.endMonth}`)
              ? periodMonthCount(period)
              : 0
          ),
          0,
        ),
      )
    : null;
  // Per-offer cleanup discount: post-selection the frozen checkout decides,
  // otherwise the offer (assessment / whitelisted public payload).
  const cleanupDiscount = checkoutSummary ? readCleanupDiscount(checkoutSummary) : readCleanupDiscount(assessment);
  // Discounted once on the summed original prices (never per row), so the
  // total matches the checkout to the cent.
  const selectedCleanupTotal = selectedOptionId
    ? applyCleanupDiscount(
        options[selectedOptionId].oneTimeRows
          .filter((row) => row.cleanupPeriodKey && cleanupIsSelected(selectedOptionId, row.cleanupPeriodKey))
          .reduce((total, row) => total + (row.originalPrice ?? row.price) * row.quantity, 0),
        cleanupDiscount,
      ).net
    : 0;
  const selectedAdditionalMonthlyTotal = selectedOptionId
    ? additionalOptionRowsFor(selectedOptionId).reduce(
        (total, row) => total + (row.billEvery && additionalOptionSelections[selectedOptionId][row.id] ? row.price : 0),
        0,
      )
    : 0;
  // Spec 05: the sized migration total is due today like the flat option
  // was; the suppressed flat option never stacks (proposalServiceAddOns
  // drops it, so the rows above cannot contain it when a choice is set).
  const selectedAdditionalOneTimeTotal = selectedOptionId
    ? additionalOptionRowsFor(selectedOptionId).reduce(
        (total, row) => total + (!row.billEvery && additionalOptionSelections[selectedOptionId][row.id] ? row.price : 0),
        desktopMigrationTotal,
      )
    : 0;
  const selectedMonthlyCharge = selectedOptionId
    ? Math.round(((options[selectedOptionId].monthlyPrice + selectedAdditionalMonthlyTotal) * recurringDiscountMultiplier) * 100) / 100
    : 0;
  const selectedCleanupMonths = cleanupPeriods.reduce((total, period) => total + (
    selectedOptionId && cleanupIsSelected(selectedOptionId, `${period.year}-${period.startMonth}-${period.endMonth}`) ? periodMonthCount(period) : 0
  ), 0);
  const hasCleanup = selectedCleanupMonths > 0;
  // Tom, 2026-12-07: the net cleanup is charged at signing. Post-selection
  // the frozen checkout decides (older checkouts kept it out of today);
  // before selection it always is.
  const cleanupPaidAtSigning = checkoutSummary ? checkoutSummary.cleanupPaidAtSigning === true : true;
  // The schedule input every Due-today total reads: the same complexity add
  // and discount the payment plan shows, so the bar, cards and charge agree.
  const cleanupScheduleInput = (months: number, complexityAdd: number) => (
    months <= 0
      ? {}
      : cleanupPaidAtSigning
        ? { cleanupComplexityAdd: complexityAdd, cleanupDiscount }
        : { legacyCleanupNotDueToday: true }
  );
  // Due-today line label: the one selected cleanup row's name, else "Catch-up".
  const cleanupLabelFor = (optionId: OptionId) => {
    const rows = options[optionId].oneTimeRows.filter((row) => row.cleanupPeriodKey && cleanupIsSelected(optionId, row.cleanupPeriodKey));
    return rows.length === 1 ? rows[0].serviceName : "Catch-up";
  };
  // Spec 04 wrap-up plan for the payment plan display (priority + legacy
  // gating live in resolvePreviewCleanupDisplay, unit-tested beside it).
  const { plan: displayCleanupPlan, installments: displayCleanupInstallments, isEstimate: displayIsEstimate } = resolvePreviewCleanupDisplay({
    // The live public view leans on the whitelisted plan before any tier is
    // picked (its period rows toggle per card, not through the selected tier).
    hasCleanup: hasCleanup || (livePublic && publicCleanupPlan !== null),
    livePublic,
    staffCleanupPlan: !livePublic ? (assessment as AssessmentState).cleanupPlan : null,
    publicCleanupPlan: livePublic ? publicCleanupPlan ?? null : null,
    checkoutCleanupPlan: checkoutSummary?.cleanupPlan,
    checkoutInstallments: checkoutSummary?.cleanupInstallments,
    selectedCleanupMonths,
    selectedCleanupTotal,
  });
  // M2: the displayed cleanup total always equals the shown installments —
  // post-selection the frozen checkout add applies, otherwise no add.
  const displayComplexityAdd = checkoutSummary?.complexityCleanupAdd ?? 0;
  // Lead ruling: before selection the wrap-up calendar date would go stale,
  // so every surface showing it reads the cleanup length instead ("about N
  // weeks after you accept"). After selection the stored checkout plan shows
  // its exact refreshed dates. The live public display plan carries a
  // placeholder start, so its weeks come from the server-computed payload.
  const showLengthWording = displayCleanupPlan !== null && !checkoutSummary?.cleanupPlan;
  const lengthWeeks = showLengthWording && displayCleanupPlan !== null
    ? (livePublic
      ? publicCleanupPlan?.wrapUpWeeks
        ?? cleanupWeeksBetween(displayCleanupPlan.startDate, displayCleanupPlan.wrapUpDate)
      : cleanupWeeksBetween(displayCleanupPlan.startDate, displayCleanupPlan.wrapUpDate))
    : null;
  // The embedded agreement reads the same wording plan the payment sections
  // show: pre-selection the start rewinds by the week count so the agreement
  // length builders resolve the same N; post-selection it is the checkout
  // plan untouched.
  const agreementCleanupPlan = showLengthWording && displayCleanupPlan !== null && lengthWeeks !== null
    ? { ...displayCleanupPlan, startDate: addDaysIso(displayCleanupPlan.wrapUpDate, -lengthWeeks * 7) }
    : displayCleanupPlan;
  // Live public pre-selection: bridge the whitelisted full-scope schedule's
  // per-month complexity rate onto the toggled months, mirroring the staff
  // pattern (reactive totals, full-scope schedule, estimate-labelled).
  const isLiveEstimate = livePublic && !checkoutSummary && displayCleanupPlan !== null;
  const liveEstimatePerMonth = (() => {
    if (!isLiveEstimate) return 0;
    const allMonths = (assessment.historicalCleanupPeriods ?? []).reduce((total, period) => total + periodMonthCount(period), 0);
    if (allMonths <= 0) return 0;
    // Discounted public plans carry the gross; installments are net of it.
    const scheduleCents = publicCleanupPlan?.totalBeforeDiscountCents
      ?? displayCleanupInstallments.reduce((total, item) => total + item.amountCents, 0);
    const baseCents = Math.round(allMonths * options.maintain.monthlyPrice * 100);
    return (scheduleCents - baseCents) / allMonths / 100;
  })();
  const liveEstimateSchedule = (months: number) => {
    if (!isLiveEstimate || !displayCleanupPlan || months <= 0) return null;
    const base = Math.round(months * options.maintain.monthlyPrice * 100) / 100;
    const total = Math.round((base + liveEstimatePerMonth * months) * 100) / 100;
    return {
      add: Math.round((total - base) * 100) / 100,
      installments: buildCleanupInstallments(Math.round(applyCleanupDiscount(total, cleanupDiscount).net * 100), displayCleanupPlan),
    };
  };
  const sectionLiveSchedule = liveEstimateSchedule(checkoutSummary?.cleanupMonths ?? selectedCleanupMonths);
  const currentSchedule = proposalPaymentSchedule({
    cleanupMonths: selectedCleanupMonths, cleanupMonthlyRate: options.maintain.monthlyPrice,
    onboardingFee: selectedOnboardingFee ?? 0, recurringMonthlyTotal: selectedMonthlyCharge,
    additionalOneTimeTotal: selectedAdditionalOneTimeTotal,
    annualPrepay: hasTwelveMonthAgreement,
    creditApplied: firstPaymentCredit,
    ...alongsideScheduleInput,
    ...cleanupScheduleInput(selectedCleanupMonths, sectionLiveSchedule?.add ?? displayComplexityAdd),
  });
  // M3: staff-only flag when the stored override was reset at selection time.
  const storedPlanAdjustedAtSelection = !livePublic && checkoutSummary?.cleanupPlan?.wrapUpAdjustedAtSelection === true;
  const chargeFirstMonth = currentSchedule.firstMonthDueNow;
  const chargeOnboarding = selectedOnboardingFee ?? 0;
  const calculatedChargeAmount = currentSchedule.amountDueNow;
  const chargeAmount = isTestProposal ? 1 : checkoutSummary?.amountDueNow ?? calculatedChargeAmount;
  // Spec 06 remainder for the selected summary: the frozen checkout
  // carry-over post-selection, else the live excess of the credit over the
  // selected tier's capped deduction. Test proposals never carry credit.
  const summaryCreditRemaining = isTestProposal
    ? 0
    : checkoutSummary && typeof checkoutSummary.creditRemaining === "number"
      ? checkoutSummary.creditRemaining
      : Math.max(0, Math.round((firstPaymentCredit - currentSchedule.creditApplied) * 100) / 100);
  const summaryCreditRemainingReason = checkoutSummary && typeof checkoutSummary.creditRemainingReason === "string"
    ? checkoutSummary.creditRemainingReason
    : typeof assessmentCreditReason === "string" ? assessmentCreditReason : "";
  const stagedPayment = !checkoutSummary || checkoutSummary.paymentScheduleVersion === 2;
  const chargeIsFirstMonth = chargeFirstMonth > 0;
  const requiresOnboardingPayment = chargeAmount > 0;
  const chargeLabel = isTestProposal
    ? "$1 Test Payment"
    : stagedPayment && hasCleanup && cleanupPaidAtSigning && monthlyAlongsideCleanup
      ? (hasTwelveMonthAgreement ? "Onboarding + Catch-up + 12 Months" : "Onboarding + Catch-up + First Month")
    : stagedPayment && hasCleanup && cleanupPaidAtSigning
      ? "Onboarding + Catch-up"
    : stagedPayment && hasCleanup && monthlyAlongsideCleanup
      ? (hasTwelveMonthAgreement ? "Onboarding + 12 Months" : "Onboarding + First Month")
    : stagedPayment && hasCleanup
      ? "Onboarding"
    : selectedCleanupTotal > 0 && chargeOnboarding > 0
      ? "Cleanup + Onboarding"
      : selectedCleanupTotal > 0
        ? "Cleanup"
        : chargeOnboarding > 0 && chargeFirstMonth > 0
    ? "Onboarding + First Month"
    : chargeIsFirstMonth ? "First Month" : "Your Deposit";
  // Spec 06: the start-month sentence follows the term — prepaid annuals read
  // the annual variant, mirroring ProposalPaymentPlan and the agreement template.
  const serviceStartSentence = !displayServiceStartMonth
    ? null
    : hasTwelveMonthAgreement
      ? annualServiceStartText(displayServiceStartMonth)
      : serviceStartText(displayServiceStartMonth);
  const chargeDescription = isTestProposal
    ? "This proposal is explicitly marked for testing. It exercises the real payment flow with a $1 total."
    : stagedPayment && hasCleanup && cleanupPaidAtSigning && monthlyAlongsideCleanup
      ? `Covers onboarding and discovery, the selected catch-up in full, ${hasTwelveMonthAgreement ? "your first 12 months" : "your first month"} of service, plus any selected one-time add-ons. ${serviceStartSentence ?? ""} Cleanup runs alongside monthly service.`.replace(/  +/g, " ")
    : stagedPayment && hasCleanup && cleanupPaidAtSigning
      ? "Covers onboarding and discovery, the selected catch-up in full, plus any selected one-time add-ons."
    : stagedPayment && hasCleanup && monthlyAlongsideCleanup
      ? `Covers onboarding and discovery, ${hasTwelveMonthAgreement ? "your first 12 months" : "your first month"} of service, plus any selected one-time add-ons. ${serviceStartSentence ?? ""} Cleanup runs alongside, is estimated separately, and requires your approval after discovery.`.replace(/  +/g, " ")
    : stagedPayment && hasCleanup
      ? "Covers onboarding and discovery, plus any selected one-time add-ons. Cleanup is estimated separately and requires your approval after discovery."
    : selectedCleanupTotal > 0
      ? "Covers the selected cleanup work and onboarding so work can begin."
      : chargeOnboarding > 0 && chargeFirstMonth > 0
    ? `Covers onboarding and prepays your first month. ${serviceStartSentence ?? "We confirm your service start date after receiving the required access and records."}`
    : chargeIsFirstMonth
      ? `Prepays your first month. ${serviceStartSentence ?? "We confirm your service start date during onboarding."}`
      : "Covers onboarding, document collection, and discovery. Earned upon signing and non-refundable.";
  const agreementTitle =
    agreementTemplate?.name
    ?? assessment.agreementTemplateName
    ?? DEFAULT_AGREEMENT_TEMPLATE_NAME;
  // The terms blocks quote the extension clause: name the $150 fee only
  // when the agreement template being rendered charges it (same detection
  // the template renderer uses).
  const agreementMentionsMaintenanceFee = agreementMentionsFileFee(
    agreementTemplate?.content
      ?? assessment.agreementTemplateContent
      ?? DEFAULT_BOOKKEEPING_AGREEMENT_TEMPLATE,
  );
  const embeddedAgreementText = renderAgreementTemplate(
    agreementTemplate?.content
      ?? assessment.agreementTemplateContent
      ?? DEFAULT_BOOKKEEPING_AGREEMENT_TEMPLATE,
    {
      volumeMonthlyTotal: accountInventory?.monthlyTotal ?? null,
      volumeBasis: accountInventory?.basis ?? null,
      includeVolumeClause: Boolean(accountInventory?.accounts.length),
      brandName: brand.name,
      clientName: companyName,
      primaryContactName: contactName || null,
      primaryContactEmail: primary.email || null,
      selectedTierLabel: selectedOptionId ? options[selectedOptionId].name : null,
      onboardingFee: selectedOnboardingFee,
      hasCleanup,
      recurringMonthlyTotal: selectedMonthlyCharge,
      cleanupTotal: selectedCleanupTotal,
      amountDueNow: chargeAmount,
      creditApplied: isTestProposal ? 0 : checkoutSummary?.creditApplied ?? (checkoutSummary ? 0 : currentSchedule.creditApplied),
      serviceStartMonth: displayServiceStartMonth,
      monthlyAlongsideCleanup,
      firstPaymentCreditReason: displayCreditReason,
      creditRemaining: summaryCreditRemaining,
      creditRemainingReason: summaryCreditRemainingReason,
      agreementTerm: hasTwelveMonthAgreement ? "12-month" : "month-to-month",
      selectedCleanupPeriods: cleanupPeriods
        .filter((period) => selectedOptionId && cleanupIsSelected(selectedOptionId, `${period.year}-${period.startMonth}-${period.endMonth}`))
        .map((period) => `${period.year}: months ${period.startMonth}-${period.endMonth}`),
      selectedAdditionalOptionNames: selectedOptionId
        ? additionalOptionRowsFor(selectedOptionId)
            .filter((row) => additionalOptionSelections[selectedOptionId][row.id])
            .map((row) => row.serviceName)
        : [],
      paymentScheduleVersion: stagedPayment ? 2 : undefined,
      cleanupMonths: selectedCleanupMonths,
      cleanupMonthlyRate: options.maintain.monthlyPrice,
      cleanupPlan: agreementCleanupPlan,
      wrapUpDateWording: showLengthWording ? "length" : undefined,
      cleanupInstallments: displayCleanupInstallments,
      cleanupPaidAtSigning: hasCleanup && cleanupPaidAtSigning,
      complexityCleanupAdd: sectionLiveSchedule?.add ?? displayComplexityAdd,
      cleanupDiscountPercent: cleanupDiscount?.percent ?? null,
      cleanupDiscountLabel: cleanupDiscount?.label ?? null,
      cleanupTotalBeforeDiscount: checkoutSummary?.cleanupTotalBeforeDiscount ?? null,
      monthlyRate: checkoutSummary?.recurringMonthlyTotal ?? selectedMonthlyCharge,
      additionalOneTimeTotal: selectedAdditionalOneTimeTotal,
      requiredOneTime: selectedOptionId
        ? additionalOptionRowsFor(selectedOptionId)
            .filter((row) => row.required && !row.billEvery)
            .map((row) => ({ name: row.serviceName, price: row.price * row.quantity }))
        : [],
      includedServices: selectedOptionId ? [
        ...options[selectedOptionId].recurringRows,
        ...options[selectedOptionId].oneTimeRows.filter((row) => row.price === 0 && !row.cleanupPeriodKey && !isOnboarding(row)),
      ].map((row) => ({ name: serviceLevelTitle(row.serviceName), description: row.note ?? "" })) : [],
      // Staff preview agreement keys on the structured tier bundle (F6); the
      // public page renders the agreement from the server route instead.
      // Spec 05: the sized migration is exactly one fee line in the company
      // bucket — never also in requiredOneTime, so the itemized sum still
      // equals the total.
      companyFeeLines: staffBundlePriced
        ? withSizedMigrationFeeLines(companyBundleFeeLines(staffBundlePriced), desktopMigrationFeeLine)
        : withSizedMigrationFeeLines(undefined, desktopMigrationFeeLine),
    },
  );
  const displayedAgreementText = engagementId ? agreementText : embeddedAgreementText;
  // Picked one-time add-ons by name, same as the pricing step (Tom, 2026-12-10).
  const paymentSummaryAddOns = selectedOptionId
    ? additionalOptionRowsFor(selectedOptionId)
      .filter((row) => !row.billEvery && additionalOptionSelections[selectedOptionId]?.[row.id])
      .map((row) => ({ name: row.serviceName, price: row.price * row.quantity }))
    : [];
  const selectedPaymentPlan = stagedPayment && selectedOptionId ? (
    <>
    <ProposalPaymentPlan
      bankDiscount
      payChoice={payChoice}
      selectedOneTimeItems={paymentSummaryAddOns}
      bonusItems={bonusItemsFor(selectedOptionId)}
      onboardingWaiverLabel={deadlineWaiverLabel}
      compareItems={compareItemsFor(selectedOptionId)}
      cleanupMonths={checkoutSummary?.cleanupMonths ?? selectedCleanupMonths}
      cleanupMonthlyRate={checkoutSummary?.cleanupMonthlyRate ?? options.maintain.monthlyPrice}
      onboardingFee={checkoutSummary?.onboardingFee ?? selectedOnboardingFee ?? 0}
      recurringMonthlyTotal={checkoutSummary?.recurringMonthlyTotal ?? selectedMonthlyCharge}
      cleanupPlan={displayCleanupPlan}
      cleanupInstallments={sectionLiveSchedule?.installments ?? displayCleanupInstallments}
      complexityCleanupAdd={sectionLiveSchedule?.add ?? displayComplexityAdd}
      cleanupDiscount={cleanupDiscount}
      cleanupPaidAtSigning={cleanupPaidAtSigning}
      cleanupLabel={cleanupLabelFor(selectedOptionId)}
      cleanupIsEstimate={displayIsEstimate}
      cleanupLengthWeeks={lengthWeeks}
      mentionFileFee={agreementMentionsMaintenanceFee}
      brandName={brand.name}
      additionalOneTimeTotal={checkoutSummary?.additionalOneTimeTotal ?? selectedAdditionalOneTimeTotal}
      requiredOneTime={additionalOptionRowsFor(selectedOptionId).filter((row) => row.required && !row.billEvery).map((row) => ({ name: row.serviceName, price: row.price * row.quantity }))}
      migrationOneTime={desktopMigrationPlanLine}
      annual={checkoutSummary?.hasTwelveMonthAgreement ?? hasTwelveMonthAgreement}
      amountDueNow={chargeAmount}
      annualSavingsPercent={annualSavingsPercent}
      creditLabel={creditAppliedLabel(displayCreditReason)}
      serviceStartMonth={displayServiceStartMonth}
      monthlyAlongsideCleanup={monthlyAlongsideCleanup}
      creditRemaining={summaryCreditRemaining}
      creditRemainingReason={summaryCreditRemainingReason}
      creditApplied={isTestProposal ? 0 : checkoutSummary?.creditApplied ?? (checkoutSummary ? 0 : firstPaymentCredit)}
      originalOnboardingFee={assessment.showOriginalOneTimePrices !== false && isOnboardingFeeWaived(feeAssessmentFor(selectedOptionId ?? "maintain"))
        ? getListedOnboardingFee({
          onboardingFeeOverride: assessment.onboardingFeeOverride ?? null,
          historicalCleanupPeriods: assessment.historicalCleanupPeriods ?? [],
        }, selectedCleanupMonths)
        : undefined}
      showStages
    />
    {storedPlanAdjustedAtSelection ? (
      <p className="mt-2 text-xs leading-5 text-slate-500">Staff only: the wrap-up date was reset to the default at selection time — the stored override predated the refreshed start.</p>
    ) : null}
    </>
  ) : null;
  const agreementIsOpen = agreementManagerStatus === "ACTIVE" || agreementManagerStatus === "ARCHIVED";

  const signedByBanner = signedSignerName ? (
    <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-sm text-emerald-800">
      Signed by <span className="font-semibold">{signedSignerName}</span>
      {signedAt ? ` on ${new Date(signedAt).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}` : null}
    </div>
  ) : null;

  const signedAgreementCollapsible = displayedAgreementText ? (
    <details className="rounded-lg border border-slate-200 bg-white">
      <summary className="cursor-pointer list-none px-3 py-2.5 text-sm font-semibold text-slate-700 hover:text-slate-900">
        View the signed Agreement
      </summary>
      <div
        data-proposal-surface="light"
        className="max-h-[50vh] overflow-y-auto border-t border-slate-200 p-4 sm:max-h-[65vh]"
        style={{ "--proposal-light-surface-ink": lightSurfaceInk } as React.CSSProperties}
      >
        <AgreementTextView text={displayedAgreementText} />
      </div>
    </details>
  ) : null;

  // Due-today per package, filled in as the cards render; read by the mobile bottom bar.
  const mobileDueToday: Partial<Record<OptionId, number>> = {};
  // The checkout bar carries the one Select button; the cards' own buttons show only when it is absent (embedded preview, after payment).
  // The live client page uses the staged flow; the builder preview and paid
  // proposals keep the all-in-one cards.
  const stagedServices = !embedded && paymentStatus !== "succeeded";
  const showMobileSelectBar = !embedded && paymentStatus !== "succeeded" && !stagedServices;
  const showWaiverBar = Boolean(deadlineWaiver) && !embedded && paymentStatus !== "succeeded" && paymentStatus !== "processing";

  return (
    <main
      data-theme={proposalMode}
      data-appearance="standard"
      className={`relative isolate overflow-hidden px-4 py-6 text-brandnavy [&_button:not(:disabled)]:cursor-pointer [&_button:disabled]:cursor-not-allowed sm:px-6 lg:px-10 ${
        embedded ? "min-h-[40rem]" : "min-h-screen"
      }`}
      style={{
        background: pageBg,
        "--theme-light": lightColor,
        "--theme-accent": accentColor,
        ...primaryActionVariables,
        ...overlayVariables,
        ...darkSurfaceOverrides,
        "--theme-dark": brandDark,
        "--theme-ink": inkColor,
        "--proposal-ink": inkColor,
        "--color-accent-500": accentColor,
        "--color-accent-100": accentHeaderBg,
        ...(showWaiverBar && waiverBarHeight ? { paddingTop: waiverBarHeight + 24 } : {}),
      } as unknown as React.CSSProperties}
    >
      {showWaiverBar && deadlineWaiver ? <SignupWaiverBar offer={deadlineWaiver} fee={getListedOnboardingFee({ onboardingFeeOverride: assessment.onboardingFeeOverride ?? null, historicalCleanupPeriods: assessment.historicalCleanupPeriods ?? [] }, 0)} onHeight={setWaiverBarHeight} /> : null}
      {!embedded ? <PhoneGate brandName={brand.name} /> : null}
      <svg aria-hidden="true" viewBox="0 0 1600 1000" preserveAspectRatio="none" className={`pointer-events-none inset-0 z-0 h-full w-full text-brandnavy opacity-[0.045] ${embedded ? "absolute" : "fixed"}`}>
        <g fill="none" stroke="currentColor" strokeWidth="1.5">
          <path d="M-120 70C120 20 285 115 330 280S220 545-45 610" />
          <path d="M-145 130C75 75 235 155 270 295S165 490-70 555" />
          <path d="M1710 235C1490 125 1350 205 1325 350S1435 575 1675 650" />
          <path d="M1735 305C1535 205 1405 270 1385 385S1480 535 1695 600" />
        </g>
      </svg>

      <section className={`relative z-10 mx-auto flex max-w-[1180px] flex-col gap-6 ${embedded ? "" : "min-h-[calc(100vh-3rem)]"}`}>

        {/* No stepper (Tom, 2026-12-08): a plain "Go back" link; the plans step puts it on its heading line. */}
        {step > 2 ? (
          <button
            type="button"
            onClick={() => setStep((s) => Math.max(0, s - 1))}
            className="inline-flex items-center gap-1.5 self-start text-base font-semibold underline-offset-4 transition hover:underline"
            style={{ color: inkColor }}
          >
            <ChevronLeft strokeWidth={3} className="h-4 w-4" />
            Go back
          </button>
        ) : null}

        {isTestProposal ? (
          <div role="status" className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-center text-sm font-semibold text-amber-950 shadow-sm">
            Test proposal — the payment step is limited to $1 and must not be sent to a lead.
          </div>
        ) : null}

        <article className="space-y-8 bg-transparent">

          {/* Header (cover + deposit only) */}
          {step === 0 ? (
            <header className="relative flex flex-wrap items-center justify-between gap-4">
              {editMode && onEdit ? (
                <PreviewEditButton
                  label="Edit client details"
                  onClick={() => onEdit("contact")}
                  className="absolute -right-2 -top-2 z-20"
                />
              ) : null}
              <div>
                {logoUrl ? (
                  <div className="h-10 w-full max-w-44">
                    <img src={logoUrl} alt={brand.name} className="brand-asset-fit brand-asset-fit-left" />
                  </div>
                ) : (
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-400">{brand.name}</p>
                )}
              </div>
              <div className="text-right">
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-400">Prepared for</p>
                <p className="mt-1 font-semibold" style={{ color: inkColor }}>{companyName}</p>
              </div>
            </header>
          ) : null}

          {/* Step 0 — Intro */}
          {step === 0 && (() => {
            const imageUrl = coverMedia.imageUrl;
            const embedUrl = introEmbedUrl;
            const hasMedia = !!(embedUrl || imageUrl);
            const customHeadline = assessment.introHeadline?.trim().replace("Professional local bookkeeping and registered agent services", "Professional local accounting and registered agent services") || null;
            const customBody = assessment.introBody?.trim() || null;
            const introBody = (customBody ?? `You should not have to chase your bookkeeper or guess what your numbers mean. ${brand.name} helps real estate investors with clean books, useful reports, and clear answers from a team that knows your business.`)
              .replace("Your responsible accounting partner.", "")
              .replace("Get monthly reports to improve business decisions and enjoy our proactive coordination with your tax preparer.", "Your partner for monthly accounting, professional reports, and proactive coordination with your tax preparer.");
            const registeredAgentMessage = "Registered agent services included at no additional charge.";
            const includesRegisteredAgentMessage = /registered agent services included at no charge\.?/i.test(introBody);
            const introBodyCopy = introBody.replace(/\s*registered agent services included at no charge\.?/i, "").trim();
            const mediaButton = normalizeHeroButton(assessment.heroMediaButton, DEFAULT_HERO_MEDIA_BUTTON);
            const continueButton = normalizeHeroButton(assessment.heroContinueButton, DEFAULT_HERO_CONTINUE_BUTTON);
            const mediaButtonLabel = mediaButton.label.trim() || DEFAULT_HERO_MEDIA_BUTTON.label;
            const showMediaButton = Boolean(embedUrl) && mediaButton.visible;
            const continueIsPrimary = !showMediaButton || hasStartedIntroVideo;
            const heroButtonClass = (primary: boolean) =>
              `inline-flex w-full items-center justify-center gap-2 rounded-lg border px-6 py-3 text-lg font-bold transition-all duration-300 ease-out hover:-translate-y-0.5 hover:shadow-[0_6px_16px_rgba(15,23,42,0.22)] ${
                primary ? "ui-action-primary" : "ui-action-secondary"
              }`;
            return (
              <div className="relative pb-12 sm:pb-16">
                {editMode && onEdit ? (
                  <PreviewEditButton
                    label="Edit proposal theme"
                    onClick={() => onEdit("theme")}
                    className="absolute -right-2 -top-2 z-20"
                  />
                ) : null}
                <div className={`grid items-center gap-8 ${hasMedia ? "md:grid-cols-2" : ""}`}>
                  <div className="relative">
                    {editMode && onEdit ? (
                      <PreviewEditButton
                        label="Edit cover content"
                        onClick={() => onEdit("cover-content")}
                        className="absolute -left-2 -top-2 z-20"
                      />
                    ) : null}
                    <h1 className="text-3xl font-bold tracking-tight sm:text-4xl" style={{ color: inkColor }}>
                      {customHeadline ?? (
                        <>
                          Expert <span className="text-accent-500">Real Estate</span> Bookkeeping +{" "}
                          Great <span className="text-accent-500">Communication</span>
                        </>
                      )}
                    </h1>
                    <p className={`mt-6 text-lg leading-8 text-slate-600 ${hasMedia ? "" : "max-w-2xl"}`}>
                      {introBodyCopy}
                      {includesRegisteredAgentMessage ? <span className="mt-3 flex items-center gap-2 pt-2 text-base font-semibold text-slate-600"><span className="grid h-5 w-5 shrink-0 place-items-center rounded-full" style={{ backgroundColor: brandDark, color: brandDarkForeground }}><Check className="h-3 w-3" /></span>{registeredAgentMessage}</span> : null}
                    </p>
                    <div className="mt-8 space-y-3">
                      {showMediaButton ? (
                        <button
                          type="button"
                          onClick={toggleIntroVideo}
                          aria-pressed={isIntroVideoPlaying}
                          aria-label={isIntroVideoPlaying ? `Pause ${mediaButtonLabel}` : `Play ${mediaButtonLabel}`}
                          className={heroButtonClass(!continueIsPrimary)}
                        >
                          <HeroCtaContent
                            config={mediaButton}
                            fallbackLabel={DEFAULT_HERO_MEDIA_BUTTON.label}
                            playing={isIntroVideoPlaying}
                          />
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => setStep(1)}
                        className={heroButtonClass(continueIsPrimary)}
                        style={!continueIsPrimary ? { backgroundColor: "#ffffff", color: "#111827", borderColor: "#cbd5e1" } : undefined}
                      >
                        <HeroCtaContent
                          config={continueButton}
                          fallbackLabel={DEFAULT_HERO_CONTINUE_BUTTON.label}
                        />
                      </button>
                      {introVideoError ? <p role="alert" className="mt-2 text-sm text-red-700">{introVideoError}</p> : null}
                    </div>
                  </div>
                  {embedUrl ? (
                    <div
                      className="relative overflow-hidden rounded-xl border shadow-sm"
                      style={{ borderColor: "#cbd5e1" }}
                    >
                      {editMode && onEdit ? (
                        <PreviewEditButton
                          label="Edit cover media"
                          onClick={() => onEdit("cover-media")}
                          className="absolute right-3 top-3 z-20"
                        />
                      ) : null}
                      <CoverVideoFrame
                        embedUrl={embedUrl}
                        posterUrl={imageUrl || resolveVideoPosterUrl(embedUrl)}
                        iframeRef={streamIframeRef}
                        frameMounted={coverFrameMounted}
                        playerReady={isCloudflareStreamEmbed(embedUrl) ? coverPlayerReady : null}
                        onRequestPlay={toggleIntroVideo}
                      />
                    </div>
                  ) : imageUrl ? (
                    <div
                      className="relative overflow-hidden rounded-xl border shadow-sm"
                      style={{ borderColor: "#cbd5e1" }}
                    >
                      {editMode && onEdit ? (
                        <PreviewEditButton
                          label="Edit cover media"
                          onClick={() => onEdit("cover-media")}
                          className="absolute right-3 top-3 z-20"
                        />
                      ) : null}
                      <div className="aspect-video bg-slate-100">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={imageUrl}
                          alt={customHeadline || `${brand.name} cover image`}
                          className="h-full w-full object-cover"
                        />
                      </div>
                    </div>
                  ) : null}
                </div>
                <ProposalReviewsSection brandName={brand.name} animate />
              </div>
            );
          })()}

          {/* Step 1 — Services */}
          {step === 1 && (
            <div className={`relative ${embedded ? "" : stagedServices ? "pb-40 lg:pb-0" : "pb-40 lg:pb-12"}`}>
              {editMode && onEdit ? (
                <PreviewEditButton
                  label="Edit package services and options"
                  onClick={() => onEdit("services")}
                  className="absolute right-0 top-0 z-20"
                />
              ) : null}
              {/* The plan step fills the screen and centers its content, like the steps after it,
                  so nothing from the next step peeks in below (Tom, 2026-12-12). */}
              <div className={stagedServices && !embedded ? "flex min-h-[calc(100dvh-3rem)] flex-col justify-center" : undefined}>
              {/* Step 1 in the same card style as the steps after it (Tom, 2026-12-14): "Go back"
                  centered above, a colored strip with the step count, title and a review, and what
                  every plan includes below it, left-aligned. */}
              {(() => {
                const sharedKeys = sharedIncludedServiceKeys(optionMeta.map(({ id }) => options[id]));
                const sharedRows = pricingCardServices(options[optionMeta[0].id]).includedRows.filter((row) => sharedKeys.has(cardServiceKey(row)));
                // Same count as the later steps (4 + catch-up + own-step add-ons), from the first plan.
                const firstId = optionMeta[0].id;
                const planStepCount = 4
                  + (options[firstId].oneTimeRows.some((row) => row.cleanupPeriodKey && row.price > 0) ? 1 : 0)
                  + additionalOptionRowsFor(firstId).filter((row) => !row.required && row.stepTitle).length;
                return (
                  <>
                    <button
                      type="button"
                      onClick={() => setStep(0)}
                      className="mx-auto mb-3 flex w-fit items-center gap-1.5 text-base font-semibold underline-offset-4 transition hover:underline"
                      style={{ color: inkColor }}
                    >
                      <ChevronLeft strokeWidth={3} className="h-4 w-4" />
                      Go back
                    </button>
                    {/* No limited-time banner above the packages (Tom, 2026-12-08); the cover note and the agreement step keep theirs. */}
                    {selectionError ? (
                      <p role="alert" className="mx-auto mb-6 max-w-3xl text-center text-sm font-semibold text-rose-700">
                        {selectionError}
                      </p>
                    ) : null}
                    {/* No annual option: every new choice is month-to-month (Tom, 2026-12-12). A saved
                        annual selection from before still loads from checkout and is honored. */}
                    {/* The card fills the width, like the row of plan cards below it (Tom, 2026-12-12).
                        On desktop it may use the full window like the cards, not just the page column. */}
                    <div className="mb-4 flex justify-center lg:mx-[calc(50%-50vw+2rem)]">
                      <section aria-label="Choose your plan" className="w-full max-w-2xl overflow-hidden rounded-xl border border-[#b4b4b4] bg-white lg:max-w-none" style={{ boxShadow: PACKAGE_CARD_SHADOW }}>
                        {/* One strip, one color (Tom, 2026-12-14): no intro line, and what every plan includes
                            sits in the strip itself rather than a second row. Brand navy, like every step header. */}
                        <div className="flex items-center justify-between gap-6 px-5 py-[clamp(0.5rem,1.6vh,1rem)]" style={{ backgroundColor: brandDark, color: brandDarkForeground }}>
                          <div className="min-w-0">
                            {stagedServices ? <p className="text-sm font-bold uppercase tracking-wide opacity-80">Step 1 of {planStepCount}</p> : null}
                            <h1 className="text-2xl font-bold">Choose your plan</h1>
                            {sharedRows.length ? (
                              <>
                                {/* The label on its own line so the list fits on one line at laptop width. */}
                                <p className="mt-1 text-sm font-bold uppercase tracking-wide opacity-80">All plans include</p>
                                <div className="flex flex-wrap items-baseline gap-x-4 text-[clamp(0.875rem,2.2vh,0.9375rem)] leading-[1.6]">
                                <ul className="contents">
                                  {sharedRows.map((row) => (
                                    <li key={row.id}>
                                      <button
                                        type="button"
                                        onClick={() => setServiceDetail({ name: serviceLevelTitle(row.serviceName), description: getTooltip(row) })}
                                        className="-mx-1.5 inline-flex items-start gap-1.5 rounded-md px-1.5 text-left opacity-95 transition hover:bg-white/15 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
                                      >
                                        <CircleHelp aria-hidden="true" className="mt-1 h-3.5 w-3.5 shrink-0 opacity-70" />
                                        <span>{serviceLevelTitle(row.serviceName)}</span>
                                      </button>
                                    </li>
                                  ))}
                                </ul>
                              </div>
                              </>
                            ) : null}
                          </div>
                          <StepReview review={STEP_REVIEWS.plans} narrow />
                        </div>
                      </section>
                    </div>
                  </>
                );
              })()}

              {/* Mobile package tabs above the cards; a slim copy also rides in the bottom bar */}
              <MobilePackageTabs className="mx-auto mb-4 w-full max-w-2xl lg:hidden" options={tabOptions} activeId={activePackageId} discountMultiplier={recurringDiscountMultiplier}
                tierColors={tierColors} inkColor={inkColor} onSelect={showPackage} />

              {/* Package cards: one in view at a time, swipeable, driven by the package tabs.
                  Desktop shows all three side by side (Tom, 2026-12-08: tabs went unnoticed), breaking
                  out of the 1180px page column to the full window width less a 2rem gutter. */}
              <div
                ref={packageCarouselRef}
                onScroll={syncActivePackageFromSwipe}
                className="relative mx-auto flex max-w-2xl scroll-mt-4 snap-x snap-mandatory items-start gap-4 overflow-x-auto px-1 pb-6 pt-1 [scrollbar-width:none] lg:mx-[calc(50%-50vw+2rem)] lg:grid lg:max-w-none lg:grid-cols-3 lg:gap-6 lg:items-stretch lg:overflow-visible lg:snap-none">
                {optionMeta.map(({ id, serviceLevel }) => {
                  const option = options[id];
                  const selected = selectedOptionId === id;

                  const selectedCleanupMonths = cleanupPeriods.reduce(
                    (t, p) => t + (cleanupIsSelected(id, `${p.year}-${p.startMonth}-${p.endMonth}`) ? periodMonthCount(p) : 0),
                    0,
                  );

                  const packageAdditionalOptionRows = additionalOptionRowsFor(id);
                  const selectedOneTimeAdditionalRows = packageAdditionalOptionRows.filter(
                    (row) => !row.billEvery && additionalOptionSelections[id][row.id],
                  );
                  const effectiveOneTimeRows = [...option.oneTimeRows, ...selectedOneTimeAdditionalRows].map((row) =>
                    isOnboarding(row)
                      ? { ...row, price: getOnboardingFee(feeAssessmentFor(id), selectedCleanupMonths) }
                      : row,
                  );

                  // The annual discount covers every recurring line, add-ons included.
                  const recurringTotal = Math.round((
                    (option.monthlyPrice +
                      packageAdditionalOptionRows.reduce(
                        (total, row) => total + (row.billEvery && additionalOptionSelections[id][row.id] ? row.price : 0),
                        0,
                      )) * recurringDiscountMultiplier) * 100) / 100;

                  const onboardingWaived = isOnboardingFeeWaived(feeAssessmentFor(id));
                  const originalOnboardingFee = getListedOnboardingFee({
                    onboardingFeeOverride: assessment.onboardingFeeOverride ?? null,
                    historicalCleanupPeriods: assessment.historicalCleanupPeriods ?? [],
                  }, selectedCleanupMonths);
                  const onboardingFee = getOnboardingFee(feeAssessmentFor(id), selectedCleanupMonths);
                  // Spec 05: the sized migration total is due today on every
                  // package card, like the flat option was.
                  const additionalOneTimeTotal = sectionTotal(selectedOneTimeAdditionalRows) + desktopMigrationTotal;
                  const cardLiveSchedule = liveEstimateSchedule(selectedCleanupMonths);
                  const cardComplexityAdd = cardLiveSchedule?.add ?? checkoutSummary?.complexityCleanupAdd ?? 0;
                  const schedule = proposalPaymentSchedule({
                    cleanupMonths: selectedCleanupMonths, cleanupMonthlyRate: options.maintain.monthlyPrice,
                    onboardingFee, recurringMonthlyTotal: recurringTotal, additionalOneTimeTotal,
                    annualPrepay: hasTwelveMonthAgreement,
                    creditApplied: firstPaymentCredit,
                    ...alongsideScheduleInput,
                    ...cleanupScheduleInput(selectedCleanupMonths, cardComplexityAdd),
                  });
                  mobileDueToday[id] = isTestProposal ? 1 : schedule.amountDueNow;
                  const paidOneTime      = effectiveOneTimeRows.filter((r) => r.price > 0);
                  const optionalCleanup  = paidOneTime.filter((r) => r.cleanupPeriodKey);
                  const requiredAddOnRows = packageAdditionalOptionRows.filter((r) => r.required);
                  const optionalAdditionalRows = packageAdditionalOptionRows.filter((r) => !r.required);
                  // One-time add-ons (e.g. 1099) sit with the one-time services, monthly ones
                  // under recurring services; both keep the proposal's add-on order.
                  const optionalMonthlyRows = optionalAdditionalRows.filter((r) => r.billEvery);
                  const optionalOneTimeRows = optionalAdditionalRows.filter((r) => !r.billEvery);
                  // Own-step add-ons get a step after the grid (Tom, 2026-12-12); the grid shows the rest.
                  const featureRows = optionalAdditionalRows.filter((r) => r.stepTitle);
                  const gridRows = optionalAdditionalRows.filter((r) => !r.stepTitle);
                  const bonusRows = requiredAddOnRows.filter((r) => r.bonusValue);
                  const catchUpStep = optionalCleanup.length ? 1 : 0;
                  // Each own-step add-on is a step of its own, in add-on order (Tom, 2026-12-13).
                  const featureAt = Math.min(featureIndex, Math.max(0, featureRows.length - 1));
                  // Steps already reached stay on the page, so going back scrolls up instead of jumping.
                  const featureShown = Math.min(featureRows.length, Math.max(featureAt + 1, featureRows.filter((row) => featureDone?.includes(row.id)).length + 1));
                  const stepCount = 4 + catchUpStep + featureRows.length;
                  const addOnsStepNo = 2 + catchUpStep;
                  const featureStepNo = 3 + catchUpStep + featureAt;
                  const totalStepNo = 3 + catchUpStep + featureRows.length;
                  const requiredOnboard  = effectiveOneTimeRows.filter((r) => !r.cleanupPeriodKey && isOnboarding(r) && (r.price > 0 || onboardingWaived));
                  const additionalSetup  = paidOneTime.filter((r) => !r.cleanupPeriodKey && !isOnboarding(r) && !packageAdditionalOptionRows.some((addOn) => addOn.id === r.id));

                  const lowerTierId: OptionId | null = id === "grow" ? "improve" : id === "improve" ? "maintain" : null;
                  const { includedRows } = pricingCardServices(option, lowerTierId ? options[lowerTierId] : undefined);
                  // Each card lists what is not on every package; rows new at this tier stay highlighted.
                  const newAtThisTier = new Set(includedRows.map((row) => row.id));
                  // Order: service level first, then what this tier adds, then what it carries over.
                  const includedRank = (row: (typeof includedRows)[number]) =>
                    row.serviceName.endsWith("Client Support") ? 0 : newAtThisTier.has(row.id) ? 1 : 2;
                  // Services on every package are listed once above the cards (Tom, 2026-12-12).
                  const sharedKeys = sharedIncludedServiceKeys(optionMeta.map((meta) => options[meta.id]));
                  const allIncludedRows = pricingCardServices(option).includedRows
                    .filter((row) => !sharedKeys.has(cardServiceKey(row)))
                    .map((row, index) => ({ row, index }))
                    .sort((a, b) => includedRank(a.row) - includedRank(b.row) || a.index - b.index)
                    .map(({ row }) => row);
                  // Each Included row is a button: hover highlights it, click opens a modal
                  // describing the service (Tom, 2026-12-08).
                  const renderIncludedRow = (row: (typeof allIncludedRows)[number], emphasized: boolean) => (
                    <li key={row.id}>
                      <button
                        type="button"
                        onClick={() => setServiceDetail({ name: serviceLevelTitle(row.serviceName), description: getTooltip(row) })}
                        className={`-mx-2 flex w-[calc(100%+1rem)] items-start gap-1.5 rounded-md px-2 py-[clamp(0.0625rem,0.4vh,0.25rem)] text-left transition hover:bg-emerald-100 hover:text-emerald-900 hover:shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 ${emphasized ? "font-semibold text-emerald-700" : "text-slate-600"}`}
                      >
                        <CircleHelp aria-hidden="true" className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${emphasized ? "text-emerald-600" : "text-slate-400"}`} />
                        <span>
                          {serviceLevelTitle(row.serviceName)}
                          {/* Support levels carry their time promise inline, e.g. "White-Glove Concierge · 24/7". */}
                          {SERVICE_LEVEL_COPY[row.serviceName] ? <> · <strong className="font-bold">{SERVICE_LEVEL_COPY[row.serviceName].emphasis}</strong></> : null}
                        </span>
                      </button>
                    </li>
                  );
                  const supportRows = [...option.recurringRows, ...option.oneTimeRows.filter((row) => row.price === 0)]
                    .filter((row) => row.serviceName.endsWith("Client Support"));

                  return (
                    // Light 1px neutral border on every tier card (Tom, 2026-12-12).
                    <section key={id} ref={(el) => { packageCardRefs.current[id] = el; }} data-track-package={id} data-track-position={optionMeta.findIndex((meta) => meta.id === id)} className="w-full shrink-0 snap-start overflow-hidden rounded-xl border border-[#b4b4b4] bg-white transition-shadow lg:flex lg:flex-col" style={{ boxShadow: selected ? `0 0 0 2px ${brandDark}, ${PACKAGE_CARD_SHADOW}` : PACKAGE_CARD_SHADOW }}>
                      {/* Card header + service level (one grid row so the cards stay aligned) */}
                      <div>
                        {/* Header in the package color (Tom, 2026-12-08). */}
                        <div className="px-5 py-[clamp(0.75rem,2vh,1.25rem)]" style={{ backgroundColor: tierColors[id].background, color: tierColors[id].foreground }}>
                        <div className="flex items-start justify-between gap-4">
                          <div>
                            <div className="flex items-center gap-2">
                              <h2 className="text-[clamp(1.25rem,3.4vh,1.5rem)] leading-[1.3] font-bold">{option.name}</h2>
                              {editMode && onEdit ? (
                                <PreviewEditButton
                                  label={`Edit ${option.name} package name and services`}
                                  onClick={() => onEdit("services")}
                                />
                              ) : null}
                            </div>
                            <button type="button" onClick={() => setComparisonOpen(true)} className="mt-1 hidden text-xs font-semibold underline underline-offset-2" style={{ color: inkColor }}>
                              See everything included
                            </button>
                          </div>
                          <div className="flex items-start gap-2">
                            {/* Monthly price beside the package name: the plan itself (required add-ons
                                included), not the client's optional picks, so a plan with D&M added never
                                looks dearer than the next plan up (Tom, 2026-12-13; was the card total, 2026-12-08). */}
                            <p className="text-right text-[clamp(1.25rem,3.4vh,1.5rem)] leading-[1.3] font-bold">
                              {fmt(Math.round((option.monthlyPrice + requiredMonthlyFor(id)) * recurringDiscountMultiplier * 100) / 100)}
                              <span className="text-sm font-medium opacity-80">/mo</span>
                            </p>
                            {editMode && onEdit ? (
                              <PreviewEditButton
                                label={`Edit ${option.name} pricing`}
                                onClick={() => onEdit("pricing")}
                              />
                            ) : null}
                          </div>
                        </div>
                        </div>
                        <section className="border-t border-slate-200">
                          <div className="space-y-[clamp(0.375rem,1.2vh,0.75rem)] px-5 py-[clamp(0.5rem,1.8vh,1rem)]">
                            {supportRows.length > 0 ? supportRows.map((row) => (
                              <div key={row.id} aria-label={`${option.name} support level`} className="pl-3">
                                <p className="flex items-center gap-2 text-base font-semibold text-slate-900">
                                  <span role="img" aria-label={`${SERVICE_LEVEL_STARS[id]} of 3 stars`} className="inline-flex shrink-0 gap-0.5" style={{ color: "#f4b422" }}>
                                    {Array.from({ length: SERVICE_LEVEL_STARS[id] }, (_, i) => <Star key={i} aria-hidden="true" className="h-4 w-4 fill-current" />)}
                                  </span>
                                  {SERVICE_LEVEL_COPY[row.serviceName]?.title ?? row.serviceName}
                                </p>
                                {/* Only real copy earns this space; the tooltip fallback is filler. */}
                                {(SERVICE_LEVEL_COPY[row.serviceName]?.meaning ?? row.note) ? <p className="mt-1 text-[clamp(0.875rem,2.2vh,1rem)] leading-[1.5] text-slate-700">{(() => {
                                  const copy = SERVICE_LEVEL_COPY[row.serviceName];
                                  const parts = copy ? splitServiceLevelMeaning(copy.meaning, copy.emphasis) : null;
                                  return parts ? <>{parts.before}<strong className="font-bold text-slate-800">{parts.emphasis}</strong>{parts.after}</> : (copy?.meaning ?? row.note);
                                })()}</p> : null}
                                {/* Response promise, not a guarantee: no remedy to define (Tom, 2026-12-08). */}
                                {SERVICE_LEVEL_COPY[row.serviceName] ? (
                                  <p className="mt-[clamp(0.25rem,1vh,0.5rem)] inline-flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-[clamp(0.25rem,0.8vh,0.375rem)] text-base text-emerald-900">
                                    <ShieldCheck aria-hidden="true" className="h-5 w-5 shrink-0 text-emerald-700" />
                                    <span><span className="font-semibold">Our response promise:</span> {SERVICE_LEVEL_COPY[row.serviceName].emphasis}</span>
                                  </p>
                                ) : null}
                              </div>
                            )) : <p className="text-sm font-semibold text-slate-900">{serviceLevel}</p>}
                          </div>
                        </section>
                      </div>

                      {/* Required, one-time and monthly add-ons in one bordered group, like Included (Tom, 2026-12-08).
                          The staged flow leaves all of it to steps 2 and 3, so the plan cards skip it. */}
                      {!stagedServices ? (
                      <div className="mx-3 mt-3 overflow-hidden rounded-lg border-2 border-slate-300">
                      {/* One-time services */}
                      <section className="bg-slate-100">
                        <div className="px-5 py-4">
                          {requiredOnboard.length || requiredAddOnRows.length || desktopMigrationPlanLine ? <div><p className="text-xs font-bold uppercase tracking-wide text-slate-700">Required to get started · one time</p><ul className="mt-2 space-y-3 pl-3 text-base text-slate-700">{requiredOnboard.map((row) => <ServiceLine key={row.id} row={{ ...row, serviceName: "Onboarding", note: schedule.hasCleanup ? (cleanupPaidAtSigning ? "Account access, document collection, and discovery to confirm the cleanup schedule." : "Account access, document collection, and discovery to confirm the cleanup scope and estimate. Cleanup work is approved separately afterward.") : "Account access, document collection, and setup for ongoing bookkeeping." }} originalPrice={assessment.showOriginalOneTimePrices !== false && isOnboarding(row) && originalOnboardingFee > row.price ? originalOnboardingFee : undefined} waivedLabel={onboardingWaived && isOnboarding(row) ? "Waived" : undefined} />)}{requiredAddOnRows.map((row) => <ServiceLine key={row.id} row={{ ...row, id: `${id}-${row.id}` }} priceSuffix={row.billEvery ? "/mo" : undefined} />)}{desktopMigrationPlanLine ? <ServiceLine key={`${id}-desktop-migration`} row={{ id: "desktop-migration", serviceName: desktopMigrationPlanLine.name, billStart: "On Acceptance", billEnd: "-", invoiceType: "Automatic", priceType: "Fixed", quantity: 1, price: desktopMigrationPlanLine.price, required: true }} /> : null}</ul></div> : null}
                          {additionalSetup.length ? <div className="mt-5"><p className="text-xs font-bold uppercase tracking-wide text-slate-700">Additional setup</p><ul className="mt-2 space-y-3 pl-3 text-base text-slate-700">{additionalSetup.map((row) => <ServiceLine key={row.id} row={row} />)}</ul></div> : null}
                          {!stagedServices && (optionalCleanup.length || optionalOneTimeRows.length) ? (
                            <div className="-mx-5 -mb-4 mt-5 border-t border-slate-200 bg-white px-5 pb-4 pt-5">
                              <p className="text-xs font-bold uppercase tracking-wide text-slate-700">One-time add-ons</p>
                              <ul className="mt-2 space-y-3 pl-3 text-base text-slate-700">
                                {optionalCleanup.map((row) => <ServiceLine key={row.id} row={row} selected={cleanupIsSelected(id, row.cleanupPeriodKey!)} onToggle={(checked) => setCleanupSelections((prev) => ({ ...prev, [cleanupKey(id, row.cleanupPeriodKey!)]: checked }))} showPriceWhenUnselected />)}
                                {optionalOneTimeRows.map((row) => (
                                  <ServiceLine
                                    key={row.id}
                                    row={{ ...row, id: `${id}-${row.id}` }}
                                    selected={additionalOptionSelections[id][row.id] ?? false}
                                    onToggle={(checked) => setAdditionalOptionSelections((previous) => ({
                                      ...previous,
                                      [id]: { ...previous[id], [row.id]: checked },
                                    }))}
                                    showPriceWhenUnselected={row.price > 0}
                                    priceSuffix={row.price > 0 ? " one time" : undefined}
                                  />
                                ))}
                              </ul>
                            </div>
                          ) : null}
                        </div>
                      </section>

                      {!stagedServices && optionalMonthlyRows.length > 0 ? (
                        <section className="border-t border-slate-200 bg-slate-100">
                          <div className="px-5 py-4">
                            <p className="mb-2 text-sm font-bold uppercase tracking-wide text-slate-700">Monthly add-ons</p>
                            <ul className="space-y-3 pl-3 text-base text-slate-700">
                              {optionalMonthlyRows.map((row) => (
                                <ServiceLine
                                  key={row.id}
                                  row={{ ...row, id: `${id}-${row.id}` }}
                                  selected={additionalOptionSelections[id][row.id] ?? false}
                                  onToggle={(checked) => setAdditionalOptionSelections((previous) => ({
                                    ...previous,
                                    [id]: { ...previous[id], [row.id]: checked },
                                  }))}
                                  showPriceWhenUnselected={row.price > 0}
                                  priceSuffix={row.price > 0 ? "/mo" : undefined}
                                />
                              ))}
                            </ul>
                          </div>
                        </section>
                      ) : null}
                      </div>
                      ) : null}

                      {/* All included services */}
                      <section className="mx-3 my-[clamp(0.5rem,1.4vh,0.75rem)] overflow-hidden rounded-lg border-2 border-emerald-800 lg:flex-1">
                        <p className="bg-emerald-100 px-5 py-[clamp(0.375rem,1.2vh,0.75rem)] text-sm font-bold uppercase tracking-[0.12em] text-emerald-900">Included with this package</p>
                        {/* Every item, as before (Tom, 2026-12-08); type and spacing are fluid on the
                            window height with a 14px floor, so short laptops still fit. */}
                        <ul className="space-y-[clamp(0rem,0.5vh,0.5rem)] pl-8 pr-5 pt-[clamp(0.375rem,1.4vh,1rem)] pb-[clamp(0.375rem,1.2vh,0.75rem)] text-[clamp(0.875rem,2.2vh,1rem)] leading-[1.3] text-slate-700">
                          {allIncludedRows.map((row) => renderIncludedRow(row, newAtThisTier.has(row.id)))}
                          {requiredAddOnRows.filter((row) => row.billEvery && !row.bonusValue).map((row) => renderIncludedRow(row, false))}
                        </ul>
                      </section>

                      {stagedServices ? (
                        <div className="border-t border-slate-200 px-5 py-[clamp(0.75rem,2vh,1.25rem)]">
                          <button
                            key={chosenPlanId === id && choosingPlan ? `pulse-${choiceCount}` : "idle"}
                            type="button"
                            disabled={choosingPlan}
                            onClick={() => choosePlan(id, optionalCleanup.length ? "catchup" : "addons")}
                            className={`w-full rounded-lg border px-4 duration-300 ${chosenPlanId === id && choosingPlan ? "" : choosingPlan ? "opacity-40" : ""}  py-[clamp(0.5rem,1.4vh,0.75rem)] text-[clamp(1.25rem,3.4vh,1.5rem)] leading-[1.3] font-bold transition hover:brightness-105 active:translate-y-px active:brightness-95`}
                            // Chosen = success green (emerald-600), no glow (Tom, 2026-12-08).
                            style={chosenPlanId === id
                              ? { backgroundColor: "#059669", borderColor: "#059669", color: "#ffffff", ...SELECT_BUTTON_DEPTH }
                              : { backgroundColor: tierColors[id].background, borderColor: tierColors[id].background, color: tierColors[id].foreground, ...SELECT_BUTTON_DEPTH }}
                          >
                            {chosenPlanId === id ? (
                              <span className="inline-flex items-center justify-center gap-2.5">
                                {option.name} chosen
                                <span aria-hidden="true" className="grid h-7 w-7 animate-[proposal-check-pop_400ms_ease-out_both] place-items-center rounded-full bg-white text-emerald-700">
                                  <Check strokeWidth={3.5} className="h-4 w-4" />
                                </span>
                              </span>
                            ) : `Choose ${option.name}`}
                          </button>
                        </div>
                      ) : (
                      <div className="border-t border-slate-200 p-5">
                        <p className="text-xs font-bold uppercase tracking-wide text-slate-700">Your pricing</p>
                        <div className="mt-3">
                          <ProposalPaymentPlan bankDiscount totalBand={tierColors[id]} cleanupMonths={selectedCleanupMonths} cleanupMonthlyRate={options.maintain.monthlyPrice}
                            onboardingFee={onboardingFee} recurringMonthlyTotal={recurringTotal} additionalOneTimeTotal={additionalOneTimeTotal}
                            bonusItems={bonusItemsFor(id)} compareItems={compareItemsFor(id)} onboardingWaiverLabel={deadlineWaiverLabel}
                            requiredOneTime={requiredAddOnRows.filter((row) => !row.billEvery).map((row) => ({ name: row.serviceName, price: row.price * row.quantity }))}
                            migrationOneTime={desktopMigrationPlanLine}
                            annual={hasTwelveMonthAgreement} amountDueNow={isTestProposal ? 1 : undefined}
                            annualSavingsPercent={annualSavingsPercent}
                            originalOnboardingFee={assessment.showOriginalOneTimePrices !== false && onboardingWaived ? originalOnboardingFee : undefined}
                            creditLabel={creditAppliedLabel(displayCreditReason)}
                            serviceStartMonth={displayServiceStartMonth}
                            monthlyAlongsideCleanup={monthlyAlongsideCleanup}
                            creditRemaining={isTestProposal ? 0 : Math.max(0, Math.round((firstPaymentCredit - schedule.creditApplied) * 100) / 100)}
                            creditRemainingReason={typeof assessmentCreditReason === "string" ? assessmentCreditReason : ""}
                            creditApplied={isTestProposal ? 0 : firstPaymentCredit}
                            cleanupPlan={displayCleanupPlan}
                            cleanupInstallments={cardLiveSchedule?.installments
                              ?? checkoutSummary?.cleanupInstallments
                              ?? (livePublic
                                ? displayCleanupInstallments
                                : displayCleanupPlan
                                  ? buildCleanupInstallments(Math.round(applyCleanupDiscount(selectedCleanupMonths * options.maintain.monthlyPrice, cleanupDiscount).net * 100), displayCleanupPlan)
                                  : [])}
                            complexityCleanupAdd={cardComplexityAdd}
                            cleanupDiscount={cleanupDiscount}
                            cleanupPaidAtSigning={cleanupPaidAtSigning}
                            cleanupLabel={cleanupLabelFor(id)}
                            cleanupIsEstimate={displayIsEstimate}
                            cleanupLengthWeeks={lengthWeeks}
                            mentionFileFee={agreementMentionsMaintenanceFee} />
                        </div>
                        <button
                          type="button"
                          disabled={paymentStatus === "succeeded" || selectionSubmittingId !== null}
                          onClick={() => void selectOptionAndContinue(id)}
                          className={`${
                            paymentStatus === "succeeded" && !selected
                              ? "mt-4 w-full rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-base font-semibold text-slate-400 transition disabled:cursor-not-allowed"
                              : "mt-4 w-full rounded-lg border px-4 py-3 text-2xl font-bold leading-8 transition hover:brightness-105 active:translate-y-px active:brightness-95 disabled:cursor-not-allowed disabled:opacity-60"
                          }${showMobileSelectBar ? " hidden lg:block" : ""}`}
                          style={paymentStatus === "succeeded" && !selected ? undefined : { backgroundColor: tierColors[id].background, borderColor: tierColors[id].background, color: tierColors[id].foreground, ...SELECT_BUTTON_DEPTH }}
                        >
                          {paymentStatus === "succeeded"
                            ? (selected ? "Selected & Paid" : "Not selected")
                            : selectionSubmittingId === id ? "Saving selection…" : `Select ${option.name}`}
                        </button>
                      </div>
                      )}
                                            {stagedServices && chosenPlanId === id && !choosingPlan && optionalCleanup.length > 0 && catchUpSlot
                        ? createPortal(
                          <div className="mx-auto flex min-h-[100dvh] max-w-3xl flex-col justify-center py-[clamp(0.5rem,3vh,2.5rem)]">
                            <button
                              type="button"
                              onClick={() => goToServicesStage("plan")}
                              className="mx-auto mb-3 flex w-fit items-center gap-1.5 text-base font-semibold underline-offset-4 transition hover:underline"
                              style={{ color: inkColor }}
                            >
                              <ChevronLeft strokeWidth={3} className="h-4 w-4" />
                              Back to plans
                            </button>
                          <section aria-label="Catch-up" className="overflow-hidden rounded-xl border border-[#b4b4b4] bg-white" style={{ boxShadow: PACKAGE_CARD_SHADOW }}>
                            {/* Every step header is brand navy, not the plan color (Tom, 2026-12-14). */}
                            <div className="flex items-center justify-between gap-6 px-5 py-[clamp(0.5rem,1.6vh,1rem)]" style={{ backgroundColor: brandDark, color: brandDarkForeground }}>
                              <div className="min-w-0">
                              <p className="text-sm font-bold uppercase tracking-wide opacity-80">Step 2 of {stepCount}</p>
                              <h2 className="text-2xl font-bold">Catch up your books</h2>
                              </div>
                              <StepReview review={STEP_REVIEWS.catchup} />
                            </div>
                            <div className="px-5 py-[clamp(0.625rem,1.8vh,1.25rem)]">
                              <ul className="space-y-3 text-base text-slate-700">
                                {optionalCleanup.map((row) => <CatchUpTile key={row.id} row={row} accent={tierColors[id]} onDetails={() => setServiceDetail({ name: catchUpTitle(row), description: getTooltip(row) })} />)}
                              </ul>
                              {/* Two big answers instead of a checkbox (Tom, 2026-12-08); "No" names the cost of skipping. */}
                              {(() => {
                                // Show a check on the chosen answer, then move on after a beat so it is seen (Tom, 2026-12-08).
                                const answer = (yes: boolean) => {
                                  choicesTouchedRef.current = true;
                                  // Tapping the answer already chosen moves on again instead of clearing it (Tom, 2026-12-13).
                                  if (catchUpAnswer === (yes ? "yes" : "no")) {
                                    goToServicesStage("addons");
                                    return;
                                  }
                                  setCleanupSelections((prev) => ({
                                    ...prev,
                                    ...Object.fromEntries(optionalCleanup.map((row) => [cleanupKey(id, row.cleanupPeriodKey!), yes])),
                                  }));
                                  setServicesFlow((previous) => ({ ...previous, catchUpAnswer: yes ? "yes" : "no" }));
                                  window.setTimeout(() => goToServicesStage("addons"), 1200);
                                };
                                const checkBadge = (tone: "yes" | "no") => (
                                  <span
                                    aria-hidden="true"
                                    className={`grid h-8 w-8 shrink-0 animate-[proposal-check-pop_400ms_ease-out_both] place-items-center rounded-full ${tone === "yes" ? "bg-white text-emerald-700" : "bg-red-600 text-white"}`}
                                  >
                                    <Check strokeWidth={3.5} className="h-5 w-5" />
                                  </span>
                                );
                                const catchUpTotal = optionalCleanup.reduce((sum, row) => sum + row.price * row.quantity, 0);
                                const coveredUntil = nextMonthAfterCleanup(cleanupPeriods) ?? "my start date";
                                // "December 2026" -> "December 1, 2026": the takeover date for opening balances.
                                const takeoverDate = coveredUntil.replace(/^([A-Za-z]+) (\d{4})$/, "$1 1, $2");
                                return (
                                  <div className="mt-[clamp(0.5rem,1.6vh,1.25rem)] space-y-[clamp(0.5rem,1.2vh,0.75rem)]">
                                    <button
                                      type="button"
                                      onClick={() => answer(true)}
                                      // Success green; a darker green with a check once chosen (Tom, 2026-12-08).
                                      className={`w-full rounded-xl border px-5 py-[clamp(0.5rem,1.6vh,1rem)] text-left transition-colors duration-300 hover:brightness-105 active:translate-y-px active:brightness-95 ${catchUpAnswer === "no" ? "opacity-40" : ""}`}
                                      style={catchUpAnswer === "yes" ? { ...NEXT_STEP_BUTTON_DONE, ...SELECT_BUTTON_DEPTH } : { ...NEXT_STEP_BUTTON, ...SELECT_BUTTON_DEPTH }}
                                    >
                                      <span className="flex items-center justify-between gap-3">
                                        <span>
                                          <span className="block text-2xl font-bold leading-8">Yes, catch up my books</span>
                                          <span className="block text-base opacity-90">{fmt(catchUpTotal)} today · accurate books before tax season</span>
                                        </span>
                                        {catchUpAnswer === "yes" ? checkBadge("yes") : null}
                                      </span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => answer(false)}
                                      className={`flex w-full items-start gap-3 rounded-xl border border-red-200 border-l-4 border-l-red-500 bg-red-50/60 px-5 py-[clamp(0.5rem,1.6vh,1rem)] text-left duration-300 ${catchUpAnswer === "yes" ? "opacity-40" : ""} text-slate-600 transition hover:border-red-300 hover:border-l-red-600 hover:bg-red-50`}
                                    >
                                      <TriangleAlert aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
                                      <span className="flex-1">
                                        <span className="block text-lg font-semibold text-red-800">No, I&apos;ll take responsibility for any errors before {coveredUntil}</span>
                                        <span className="mt-1 block text-base">
                                          Opening balances will be set from my bank and card statements as of {takeoverDate}. Periods before that date will be locked, so later edits can&apos;t change those starting balances.{optionalCleanup[0]?.catchUpDiscount ? ` I give up the ${optionalCleanup[0].catchUpDiscount.percentLabel} catch-up price.` : ""}
                                        </span>
                                      </span>
                                      {catchUpAnswer === "no" ? checkBadge("no") : null}
                                    </button>
                                  </div>
                                );
                              })()}
                            </div>
                          </section>
                          </div>,
                          catchUpSlot,
                        )
                        : null}
{stagedServices && chosenPlanId === id && !choosingPlan && (optionalCleanup.length === 0 || catchUpAnswer) && addOnsSlot
                        ? createPortal(
                          <div className="mx-auto flex min-h-[100dvh] max-w-5xl flex-col justify-center py-[clamp(0.5rem,3vh,2.5rem)]">
                            <button
                              type="button"
                              onClick={() => goToServicesStage(optionalCleanup.length ? "catchup" : "plan")}
                              className="mx-auto mb-3 flex w-fit items-center gap-1.5 text-base font-semibold underline-offset-4 transition hover:underline"
                              style={{ color: inkColor }}
                            >
                              <ChevronLeft strokeWidth={3} className="h-4 w-4" />
                              {optionalCleanup.length ? "Back to catch-up" : "Back to plans"}
                            </button>
                          <section aria-label="Add-ons" className="overflow-hidden rounded-xl border border-[#b4b4b4] bg-white" style={{ boxShadow: PACKAGE_CARD_SHADOW }}>
                            <div className="flex items-center justify-between gap-6 px-5 py-[clamp(0.5rem,1.6vh,1rem)]" style={{ backgroundColor: brandDark, color: brandDarkForeground }}>
                              <div className="min-w-0">
                              <p className="text-sm font-bold uppercase tracking-wide opacity-80">Step {addOnsStepNo} of {stepCount}</p>
                              {/* Speak to the lead's load, not our plan name (Tom, 2026-12-08). */}
                              <h2 className="text-2xl font-bold">Take more off your plate</h2>
                              <p className="mt-0.5 text-base opacity-90">Optional extras that save you time and headaches.</p>
                              </div>
                              <StepReview review={STEP_REVIEWS.addons} />
                            </div>
                            <div className="px-5 py-[clamp(0.625rem,1.8vh,1.25rem)]">
                              {/* One fluid grid: two tiles per row when there is room, one when not;
                                  "one time" / "/mo" on each price replaces the section headings (Tom, 2026-12-08).
                                  An odd last tile spans the whole row so no half-empty row is left (Tom, 2026-12-12). */}
                              {/* Included bonuses get their own group above the optional ones, so the
                                  ticked tiles do not read as choices already made (Tom, 2026-12-12). */}
                              {bonusRows.length ? (
                                <>
                                  <h3 className="mb-[clamp(0.375rem,1vh,0.625rem)] text-sm font-bold uppercase tracking-wide text-slate-500">Included with your plan</h3>
                                  <ul className="mb-[clamp(0.75rem,2vh,1.25rem)] grid grid-cols-[repeat(auto-fit,minmax(min(100%,22rem),1fr))] gap-[clamp(0.375rem,1vh,0.75rem)] [&>li:last-child:nth-child(odd)]:col-span-full">
                                    {bonusRows.map((row) => (
                                      <AddOnTile key={row.id} row={{ ...row, id: `${id}-${row.id}` }} selected onToggle={() => {}} priceSuffix={row.billEvery ? "/mo" : " one time"} />
                                    ))}
                                  </ul>
                                  {gridRows.length ? <h3 className="mb-[clamp(0.375rem,1vh,0.625rem)] text-sm font-bold uppercase tracking-wide text-slate-500">Optional add-ons</h3> : null}
                                </>
                              ) : null}
                              <ul className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,22rem),1fr))] gap-[clamp(0.375rem,1vh,0.75rem)] [&>li:last-child:nth-child(odd)]:col-span-full">
                                {/* The proposal's own add-on order (set per offer in the builder), one-time and monthly mixed (Tom, 2026-12-08). */}
                                {gridRows.map((row) => ({ row, suffix: row.billEvery ? "/mo" : " one time" })).map(({ row, suffix }) => (
                                  <AddOnTile
                                    key={row.id}
                                    row={{ ...row, id: `${id}-${row.id}` }}
                                    selected={additionalOptionSelections[id][row.id] ?? false}
                                    onToggle={(checked) => {
                                      choicesTouchedRef.current = true;
                                      setAdditionalOptionSelections((previous) => ({
                                        ...previous,
                                        [id]: { ...previous[id], [row.id]: checked },
                                      }));
                                      setServicesFlow((previous) => ({ ...previous, addOnsConfirmed: false }));
                                    }}
                                    priceSuffix={suffix}
                                  />
                                ))}
                              </ul>
                              {!optionalOneTimeRows.length && !optionalMonthlyRows.length ? <p className="text-base text-slate-600">No add-ons for this plan.</p> : null}
                              <div className="mt-[clamp(0.75rem,2vh,1.5rem)] flex gap-3">
                                {/* Turns success green with a check, then moves on after a beat, like the other steps (Tom, 2026-12-08). */}
                                <button
                                  type="button"
                                  disabled={addOnsContinuing}
                                  onClick={() => {
                                    choicesTouchedRef.current = true;
                                    // Already confirmed (they came back): move on again instead of undoing it (Tom, 2026-12-13).
                                    if (addOnsConfirmed) {
                                      setServicesFlow((previous) => ({ ...previous, featureIndex: 0 }));
                                      goToServicesStage(featureRows.length ? "feature" : "total");
                                      return;
                                    }
                                    setServicesFlow((previous) => ({ ...previous, addOnsContinuing: true }));
                                    window.setTimeout(() => {
                                      setServicesFlow((previous) => ({ ...previous, addOnsContinuing: false, addOnsConfirmed: true, featureIndex: 0 }));
                                      goToServicesStage(featureRows.length ? "feature" : "total");
                                    }, 1200);
                                  }}
                                  className="flex-1 rounded-lg border px-4 py-[clamp(0.5rem,1.4vh,0.75rem)] text-[clamp(1.25rem,3.4vh,1.5rem)] font-bold leading-[1.3] transition-colors duration-300 hover:brightness-105 active:translate-y-px active:brightness-95"
                                  style={addOnsContinuing || addOnsConfirmed ? { ...NEXT_STEP_BUTTON_DONE, ...SELECT_BUTTON_DEPTH } : { ...NEXT_STEP_BUTTON, ...SELECT_BUTTON_DEPTH }}
                                >
                                  {/* Stays "saved" once they have moved on, like the plan and catch-up answers.
                                      The label says how many they picked, or that they picked none (Tom, 2026-12-08). */}
                                  {addOnsContinuing || addOnsConfirmed ? (
                                    <span className="inline-flex items-center justify-center gap-2.5">
                                      {(() => {
                                        const count = gridRows.filter((row) => additionalOptionSelections[id][row.id]).length;
                                        const kind = bonusRows.length ? "optional add-on" : "add-on";
                                        return count === 0 ? `No ${kind}s added` : `${count} ${kind}${count === 1 ? "" : "s"} added`;
                                      })()}
                                      <span aria-hidden="true" className="grid h-7 w-7 animate-[proposal-check-pop_400ms_ease-out_both] place-items-center rounded-full bg-white text-emerald-700">
                                        <Check strokeWidth={3.5} className="h-4 w-4" />
                                      </span>
                                    </span>
                                  ) : (() => {
                                    const count = gridRows.filter((row) => additionalOptionSelections[id][row.id]).length;
                                    const kind = bonusRows.length ? "optional add-on" : "add-on";
                                    return count === 0 ? `Continue without ${kind}s` : `Continue with ${count} ${kind}${count === 1 ? "" : "s"}`;
                                  })()}
                                </button>
                              </div>
                            </div>
                          </section>
                          </div>,
                          addOnsSlot,
                        )
                        : null}
                      {/* Own-step add-on (Tom, 2026-12-12): what is included, the price, and a yes or no. */}
                      {stagedServices && chosenPlanId === id && !choosingPlan && (optionalCleanup.length === 0 || catchUpAnswer) && addOnsConfirmed && featureRows.length > 0 && featureSlot
                        ? createPortal(
                          // Each own step is a screen of its own, stacked like the other stages, so moving
                          // to the next one scrolls instead of swapping in place (Tom, 2026-12-13).
                          <div>
                            {featureRows.slice(0, featureShown).map((row, k) => {
                              const added = additionalOptionSelections[id][row.id] === true;
                              const answered = featureDone?.includes(row.id) === true;
                              const answer = (yes: boolean) => {
                                choicesTouchedRef.current = true;
                                setAdditionalOptionSelections((previous) => ({ ...previous, [id]: { ...previous[id], [row.id]: yes } }));
                                const last = k >= featureRows.length - 1;
                                setServicesFlow((previous) => ({
                                  ...previous,
                                  featureDone: [...(previous.featureDone ?? []).filter((done) => done !== row.id), row.id],
                                  ...(last ? { featureAnswered: true } : {}),
                                }));
                                window.setTimeout(() => {
                                  if (last) goToServicesStage("total");
                                  else {
                                    setServicesFlow((previous) => ({ ...previous, featureIndex: k + 1 }));
                                    goToServicesStage("feature");
                                  }
                                }, 900);
                              };
                              // Two-choice steps break out of the page column on desktop (up to 80rem) so each line fits on one row (Tom, 2026-12-13).
                              // Yes / no steps are a little wider on desktop too, so the header review fits beside a long title (Tom, 2026-12-14).
                              return (
                                <div key={row.id} data-feature-step={k} className={`mx-auto flex min-h-[100dvh] flex-col justify-center py-[clamp(0.5rem,3vh,2.5rem)] ${row.stepNoLabel ? "max-w-3xl lg:ml-[50%] lg:w-[min(80rem,calc(100vw-4rem))] lg:max-w-none lg:-translate-x-1/2" : "max-w-3xl lg:max-w-[72rem]"}`}>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (k > 0) {
                                      setServicesFlow((previous) => ({ ...previous, featureIndex: k - 1 }));
                                      goToServicesStage("feature");
                                    } else goToServicesStage("addons");
                                  }}
                                  className="mx-auto mb-3 flex w-fit items-center gap-1.5 text-base font-semibold underline-offset-4 transition hover:underline"
                                  style={{ color: inkColor }}
                                >
                                  <ChevronLeft strokeWidth={3} className="h-4 w-4" />
                                  {k > 0 ? `Back to ${featureRows[k - 1].serviceName}` : "Back to add-ons"}
                                </button>
                                <section aria-label={row.stepTitle} className="overflow-hidden rounded-xl border border-[#b4b4b4] bg-white" style={{ boxShadow: PACKAGE_CARD_SHADOW }}>
                                  <div className="flex items-center justify-between gap-6 px-5 py-[clamp(0.5rem,1.6vh,1rem)]" style={{ backgroundColor: brandDark, color: brandDarkForeground }}>
                                    <div className="min-w-0">
                                    <p className="text-sm font-bold uppercase tracking-wide opacity-80">Step {featureStepNo - featureAt + k} of {stepCount}</p>
                                    <h2 className="text-2xl font-bold">{row.stepTitle}</h2>
                                    {row.stepIntro ? <p className="mt-0.5 text-base opacity-90">{row.stepIntro}</p> : null}
                                    </div>
                                    <StepReview review={STEP_REVIEWS.features[k % STEP_REVIEWS.features.length]} />
                                  </div>
                                  {row.stepNoLabel ? (
                                    // Two choices, one of which must be picked (Tom, 2026-12-13): e.g. QuickBooks
                                    // migration (this add-on) or a fresh start (onboarding only).
                                    <div className="px-5 py-[clamp(0.625rem,1.8vh,1.25rem)]">
                                      <div className="grid gap-3 sm:grid-cols-2">
                                        {([true, false] as const).map((yes) => {
                                          const picked = answered && added === yes;
                                          const lines = (yes ? row.stepBullets : row.stepNoBullets) ?? [];
                                          return (
                                            <button
                                              key={String(yes)}
                                              type="button"
                                              aria-pressed={picked}
                                              onClick={() => answer(yes)}
                                              className={`group flex flex-col rounded-xl border-2 p-4 text-left transition ${picked ? "border-[#059669]! bg-[#f0fdf4]!" : "border-[#cbd5e1]! bg-white hover:border-[#34d399]! hover:bg-[#f0fdf4]! hover:shadow-md"}`}
                                            >
                                              <span className="flex items-center justify-between gap-2">
                                                <span className="text-xl font-bold text-slate-900">{yes ? row.stepYesLabel || row.serviceName : row.stepNoLabel}</span>
                                                <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 ${picked ? "border-[#059669]! bg-[#059669]! text-white" : "border-slate-400 bg-white group-hover:border-[#059669]!"}`}>
                                                  {picked ? <Check aria-hidden="true" strokeWidth={3.5} className="h-4 w-4" /> : null}
                                                </span>
                                              </span>
                                              <span className="mt-2 block space-y-1.5 text-base text-slate-700">
                                                {lines.map((line) => (
                                                  <span key={line} className="flex items-start gap-2">
                                                    <Check aria-hidden="true" strokeWidth={3} className="mt-1 h-4 w-4 shrink-0 text-emerald-600" />
                                                    <span>{line.split("**").map((part, i) => (i % 2 ? <strong key={i} className="font-bold text-slate-900">{part}</strong> : part))}</span>
                                                  </span>
                                                ))}
                                              </span>
                                              <span className="mt-auto block pt-3">
                                                <span className="block text-2xl font-bold text-slate-900">
                                                  {fmt(yes ? row.price : row.waivesOnboardingFee ? originalOnboardingFee : 0)}{yes && row.billEvery ? "/mo" : " one time"}
                                                </span>
                                                {row.waivesOnboardingFee && originalOnboardingFee > 0 ? (
                                                  yes ? (
                                                    <span className="block text-base font-semibold text-emerald-700">
                                                      Onboarding fee <span className="text-red-600 line-through">{fmt(originalOnboardingFee)}</span> waived
                                                    </span>
                                                  ) : (
                                                    <span className="block text-base text-slate-600">Onboarding fee</span>
                                                  )
                                                ) : null}
                                              </span>
                                            </button>
                                          );
                                        })}
                                      </div>
                                      {row.stepNote ? <p className="mt-3 text-center text-sm text-slate-600">{row.stepNote}</p> : null}
                                    </div>
                                  ) : (
                                    <div className="px-5 py-[clamp(0.625rem,1.8vh,1.25rem)]">
                                      <ul className="space-y-2 text-base text-slate-700">
                                        {(row.stepBullets ?? []).map((line) => (
                                          <li key={line} className="flex items-start gap-2">
                                            <Check aria-hidden="true" strokeWidth={3} className="mt-1 h-4 w-4 shrink-0 text-emerald-600" />
                                            {/* **text** in a bullet renders bold (Tom, 2026-12-13). */}
                                            <span>{line.split("**").map((part, i) => (i % 2 ? <strong key={i} className="font-bold text-slate-900">{part}</strong> : part))}</span>
                                          </li>
                                        ))}
                                      </ul>
                                      <p className="mt-[clamp(0.75rem,2vh,1.25rem)] text-2xl font-bold text-slate-900">
                                        {row.compareAtPrice && row.compareAtPrice > row.price ? (
                                          <span className="mr-2 text-red-600 line-through">{fmt(row.compareAtPrice)}{row.billEvery ? "/mo" : ""}</span>
                                        ) : null}
                                        {fmt(row.price)}{row.billEvery ? "/mo" : " one time"}
                                      </p>
                                      {row.waivesOnboardingFee && originalOnboardingFee > 0 ? (
                                        <p className="mt-1 text-base font-semibold text-emerald-700">
                                          Onboarding fee <span className="text-red-600 line-through">{fmt(originalOnboardingFee)}</span> waived
                                        </p>
                                      ) : null}
                                      {row.stepNote ? <p className="mt-1 text-sm text-slate-600">{row.stepNote}</p> : null}
                                      <div className="mt-[clamp(0.75rem,2vh,1.25rem)] grid gap-3 sm:grid-cols-2">
                                        <button
                                          type="button"
                                          // An add-on needing a new QuickBooks file asks for the plan first (Tom, 2026-12-14).
                                          onClick={() => row.qboPlanChoice
                                            ? setQboPlanAsk({
                                              rowName: row.serviceName,
                                              kind: row.qboPlanChoice,
                                              plan: qboPlanChoices[row.id],
                                              confirm: (plan) => {
                                                setQboPlanChoices((previous) => ({ ...previous, [row.id]: plan }));
                                                answer(true);
                                              },
                                            })
                                            : answer(true)}
                                          className="rounded-lg border px-4 py-[clamp(0.5rem,1.4vh,0.75rem)] text-[clamp(1.125rem,3vh,1.375rem)] font-bold leading-[1.3] transition-colors duration-300 hover:brightness-105 active:translate-y-px active:brightness-95"
                                          style={answered && added ? { ...NEXT_STEP_BUTTON_DONE, ...SELECT_BUTTON_DEPTH } : { ...NEXT_STEP_BUTTON, ...SELECT_BUTTON_DEPTH }}
                                        >
                                          <span className="inline-flex items-center justify-center gap-2">
                                            Yes, add it
                                            {answered && added ? <Check aria-hidden="true" strokeWidth={3.5} className="h-5 w-5" /> : null}
                                          </span>
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => answer(false)}
                                          className={`rounded-lg border-2 px-4 py-[clamp(0.5rem,1.4vh,0.75rem)] text-[clamp(1.125rem,3vh,1.375rem)] font-bold leading-[1.3] transition ${answered && !added ? "border-slate-700 bg-slate-100 text-slate-900" : "border-slate-300 bg-white text-slate-700 hover:border-slate-400"}`}
                                        >
                                          <span className="inline-flex items-center justify-center gap-2">
                                            No thanks
                                            {answered && !added ? <Check aria-hidden="true" strokeWidth={3.5} className="h-5 w-5" /> : null}
                                          </span>
                                        </button>
                                      </div>
                                      {/* No "QuickBooks plan: … · Change" line: Yes reopens the plan dialog every time (Tom, 2026-12-14). */}
                                    </div>
                                  )}
                                </section>
                                </div>
                              );
                            })}
                          </div>,
                          featureSlot,
                        )
                        : null}
                      {stagedServices && chosenPlanId === id && !choosingPlan && (optionalCleanup.length === 0 || catchUpAnswer) && addOnsConfirmed && (featureRows.length === 0 || featureAnswered) && totalSlot
                        ? createPortal(
                          // Wider on desktop so Ongoing service and Due today sit side by side (Tom, 2026-12-14).
                          <div className="mx-auto flex min-h-[100dvh] max-w-3xl flex-col justify-center py-[clamp(0.5rem,3vh,2.5rem)] lg:max-w-[80rem]">
                            <button
                              type="button"
                              onClick={() => {
                                if (featureRows.length) setServicesFlow((previous) => ({ ...previous, featureIndex: featureRows.length - 1 }));
                                goToServicesStage(featureRows.length ? "feature" : "addons");
                              }}
                              className="mx-auto mb-3 flex w-fit items-center gap-1.5 text-base font-semibold underline-offset-4 transition hover:underline"
                              style={{ color: inkColor }}
                            >
                              <ChevronLeft strokeWidth={3} className="h-4 w-4" />
                              {featureRows.length ? `Back to ${featureRows[featureRows.length - 1].serviceName}` : "Back to add-ons"}
                            </button>
                          <section aria-label="Your total" className="overflow-hidden rounded-xl border border-[#b4b4b4] bg-white" style={{ boxShadow: PACKAGE_CARD_SHADOW }}>
                            <div className="flex items-center justify-between gap-6 px-5 py-[clamp(0.5rem,1.6vh,1rem)]" style={{ backgroundColor: brandDark, color: brandDarkForeground }}>
                              <div className="min-w-0">
                              <p className="text-sm font-bold uppercase tracking-wide opacity-80">Step {totalStepNo} of {stepCount}</p>
                              <h2 className="text-2xl font-bold">Here&apos;s what you&apos;ll pay</h2>
                              </div>
                              <StepReview review={STEP_REVIEWS.total} oneLine />
                            </div>
                            <div className="px-5 py-[clamp(0.625rem,1.8vh,1.25rem)]">
                              <ProposalPaymentPlan sideBySide bankDiscount payChoice={payChoice} onPayChoice={setPayChoice} selectedOneTimeItems={selectedOneTimeAdditionalRows.map((row) => ({ name: row.serviceName, price: row.price * row.quantity }))} totalBand={tierColors[id]} cleanupMonths={selectedCleanupMonths} cleanupMonthlyRate={options.maintain.monthlyPrice}
                            onboardingFee={onboardingFee} recurringMonthlyTotal={recurringTotal} additionalOneTimeTotal={additionalOneTimeTotal}
                            bonusItems={bonusItemsFor(id)} compareItems={compareItemsFor(id)} onboardingWaiverLabel={deadlineWaiverLabel}
                            requiredOneTime={requiredAddOnRows.filter((row) => !row.billEvery).map((row) => ({ name: row.serviceName, price: row.price * row.quantity }))}
                            migrationOneTime={desktopMigrationPlanLine}
                            annual={hasTwelveMonthAgreement} amountDueNow={isTestProposal ? 1 : undefined}
                            annualSavingsPercent={annualSavingsPercent}
                            originalOnboardingFee={assessment.showOriginalOneTimePrices !== false && onboardingWaived ? originalOnboardingFee : undefined}
                            creditLabel={creditAppliedLabel(displayCreditReason)}
                            serviceStartMonth={displayServiceStartMonth}
                            monthlyAlongsideCleanup={monthlyAlongsideCleanup}
                            creditRemaining={isTestProposal ? 0 : Math.max(0, Math.round((firstPaymentCredit - schedule.creditApplied) * 100) / 100)}
                            creditRemainingReason={typeof assessmentCreditReason === "string" ? assessmentCreditReason : ""}
                            creditApplied={isTestProposal ? 0 : firstPaymentCredit}
                            cleanupPlan={displayCleanupPlan}
                            cleanupInstallments={cardLiveSchedule?.installments
                              ?? checkoutSummary?.cleanupInstallments
                              ?? (livePublic
                                ? displayCleanupInstallments
                                : displayCleanupPlan
                                  ? buildCleanupInstallments(Math.round(applyCleanupDiscount(selectedCleanupMonths * options.maintain.monthlyPrice, cleanupDiscount).net * 100), displayCleanupPlan)
                                  : [])}
                            complexityCleanupAdd={cardComplexityAdd}
                            cleanupDiscount={cleanupDiscount}
                            cleanupPaidAtSigning={cleanupPaidAtSigning}
                            cleanupLabel={cleanupLabelFor(id)}
                            cleanupIsEstimate={displayIsEstimate}
                            cleanupLengthWeeks={lengthWeeks}
                            mentionFileFee={agreementMentionsMaintenanceFee} />
                              <div className="mt-6 flex gap-3">
                                {/* Turns success green with a check, then saves and opens the agreement (Tom, 2026-12-08). */}
                                <button
                                  type="button"
                                  disabled={finalizing || selectionSubmittingId !== null}
                                  onClick={() => {
                                    setServicesFlow((previous) => ({ ...previous, finalizing: true }));
                                    window.setTimeout(() => {
                                      void selectOptionAndContinue(id).finally(() => setServicesFlow((previous) => ({ ...previous, finalizing: false })));
                                    }, 900);
                                  }}
                                  className="flex-1 rounded-lg border px-4 py-[clamp(0.5rem,1.4vh,0.75rem)] text-[clamp(1.25rem,3.4vh,1.5rem)] font-bold leading-[1.3] transition-colors duration-300 hover:brightness-105 active:translate-y-px active:brightness-95 disabled:cursor-not-allowed"
                                  style={finalizing || selectionSubmittingId === id || selectedOptionId === id ? { ...NEXT_STEP_BUTTON_DONE, ...SELECT_BUTTON_DEPTH } : { ...NEXT_STEP_BUTTON, ...SELECT_BUTTON_DEPTH }}
                                >
                                  {finalizing || selectionSubmittingId === id || selectedOptionId === id ? (
                                    <span className="inline-flex items-center justify-center gap-2.5">
                                      {selectionSubmittingId === id ? "Saving your choices…" : "Continue to agreement"}
                                      <span aria-hidden="true" className="grid h-7 w-7 animate-[proposal-check-pop_400ms_ease-out_both] place-items-center rounded-full bg-white text-emerald-700">
                                        <Check strokeWidth={3.5} className="h-4 w-4" />
                                      </span>
                                    </span>
                                  ) : "Continue to agreement"}
                                </button>
                              </div>
                            </div>
                          </section>
                          </div>,
                          totalSlot,
                        )
                        : null}
                    </section>
                  );
                })}
              </div>
              </div>
              {/* Each step fills the screen so the next one does not peek in (Tom, 2026-12-08). */}
              {stagedServices ? (
                <>
                  <div ref={catchUpSlotRef} />
                  <div ref={addOnsSlotRef} />
                  <div ref={featureSlotRef} />
                  <div ref={totalSlotRef} />
                </>
              ) : null}

              {staffBundlePriced ? (
                <CompanyBundleSummary
                  priced={staffBundlePriced}
                  caption={`Monthly amounts for the ${options[bundleTier].name} package.`}
                  migrationSized={desktopMigrationBlock !== null}
                />
              ) : null}
              {livePublic && publicBundleForTier ? (
                <CompanyBundleSummary
                  publicBundle={publicBundleForTier}
                  caption={`Monthly amounts for the ${options[bundleTier].name} package.`}
                  migrationSized={desktopMigrationBlock !== null}
                />
              ) : null}

              {/* Step by step, the total step already lists the migration line; this box only sat
                  between steps and let the plan step scroll (Tom, 2026-12-12). */}
              {stagedServices ? null : <DesktopMigrationSummary migration={desktopMigrationBlock} />}

              {/* Mobile checkout bar: what's due today for the package in view, and its Select button */}
              {showMobileSelectBar ? (
                <div className="fixed inset-x-0 bottom-0 z-40 lg:hidden border-t border-slate-200 bg-white/95 px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-1.5 shadow-[0_-4px_16px_rgba(15,23,42,0.08)] backdrop-blur">
                  <MobilePackageTabs compact className="mx-auto mb-2 max-w-2xl" options={tabOptions} activeId={activePackageId} discountMultiplier={recurringDiscountMultiplier}
                    tierColors={tierColors} inkColor={inkColor} onSelect={showPackage} />
                  <div className="mx-auto flex max-w-2xl items-center gap-3">
                    {/* Every package's label and amount share one grid cell, so the block is always as
                        wide as the widest and the button beside it never changes size. Never wraps. */}
                    <div className="grid shrink-0 whitespace-nowrap">
                      {optionMeta.map(({ id }) => (
                        <div key={id} aria-hidden={id !== activePackageId} className={`[grid-area:1/1] ${id === activePackageId ? "" : "invisible"}`}>
                          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Due today · {options[id].name}</p>
                          <p className="text-2xl font-bold leading-tight" style={{ color: inkColor }}>{fmt(mobileDueToday[id] ?? 0)}</p>
                        </div>
                      ))}
                    </div>
                    <button
                      type="button"
                      disabled={selectionSubmittingId !== null}
                      onClick={() => void selectOptionAndContinue(activePackageId)}
                      className="min-w-0 flex-1 truncate rounded-lg border px-3 py-3 text-base font-bold transition hover:brightness-105 active:translate-y-px active:brightness-95 disabled:cursor-not-allowed disabled:opacity-60"
                      style={{ backgroundColor: tierColors[activePackageId].background, borderColor: tierColors[activePackageId].background, color: tierColors[activePackageId].foreground, ...SELECT_BUTTON_DEPTH }}
                    >
                      {selectionSubmittingId === activePackageId ? "Saving…" : (
                        // Under 360px the package name would be cut off; the tabs and due-today label already name it.
                        <>Select<span className="hidden min-[360px]:inline"> {options[activePackageId].name}</span></>
                      )}
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          )}

          {/* Step 2 — Deposit / Contract */}
          {step === 2 && !alreadySigned && agreementIsOpen && (
            <div className="relative mx-auto max-w-5xl py-[clamp(0.5rem,2vh,1.5rem)]">
              {editMode && onEdit ? (
                <PreviewEditButton
                  label="Edit agreement"
                  onClick={() => onEdit("agreement")}
                  className="absolute right-0 top-0 z-20"
                />
              ) : null}
              {!alreadySigned ? (() => {
                // Stacked in a medium-width card, 64rem (Tom, 2026-12-08: full width was too wide).
                // Step 5 of the same flow as the pricing steps (Tom, 2026-12-08): brand-navy header
                // like every step (Tom, 2026-12-14; was the plan color),
                // the current offer banner, a short price summary, then the agreement and signing.
                const offerDiscount = readCleanupDiscount(assessment);
                const catchUpYear = cleanupPeriods.length ? String(Math.max(...cleanupPeriods.map((period) => period.year))) : null;
                const showOffer = Boolean(offerDiscount?.expires) && (checkoutSummary?.selectedCleanupPeriodKeys.length ?? cleanupPeriods.length) > 0;
                const totalSteps = (cleanupPeriods.length ? 5 : 4)
                  + (selectedOptionId ? additionalOptionRowsFor(selectedOptionId).filter((row) => !row.required && row.stepTitle).length : 0);
                return (
                <div className="space-y-4">
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="mx-auto flex w-fit items-center gap-1.5 text-base font-semibold underline-offset-4 transition hover:underline"
                    style={{ color: inkColor }}
                  >
                    <ChevronLeft strokeWidth={3} className="h-4 w-4" />
                    Back to your pricing
                  </button>
                  <section aria-label="Review and sign" className="overflow-hidden rounded-xl border border-[#b4b4b4] bg-white" style={{ boxShadow: PACKAGE_CARD_SHADOW }}>
                  <div className="flex items-center justify-between gap-6 px-5 py-[clamp(0.5rem,1.6vh,1rem)]" style={{ backgroundColor: brandDark, color: brandDarkForeground }}>
                    <div className="min-w-0">
                    <p className="text-sm font-bold uppercase tracking-wide opacity-80">Step {totalSteps} of {totalSteps}</p>
                    <h2 className="text-2xl font-bold">Review and sign</h2>
                    </div>
                    <StepReview review={STEP_REVIEWS.sign} />
                  </div>
                  <div className="space-y-5 px-5 py-[clamp(0.75rem,2vh,1.25rem)]">
                  {showOffer && offerDiscount ? <OfferCountdownBanner discount={offerDiscount} year={catchUpYear} /> : null}
                  {/* No price summary here: the pricing step and the payment screen show it (Tom, 2026-12-10). */}
                  <div>
                    <h3 className="text-lg font-bold text-slate-900">{agreementTitle}</h3>
                    {engagementId && !isSimulation && !hasScrolledToEnd ? (
                      <p role="status" className="mt-2 flex items-start gap-3 rounded-xl border border-red-200 border-l-4 border-l-red-600 bg-red-50 px-4 py-3 text-base font-bold text-red-800">
                        <TriangleAlert aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
                        <span>Read the whole agreement below. Scroll to the bottom of the box to unlock signing.</span>
                      </p>
                    ) : isSimulation || !engagementId ? (
                      <p className="mt-1 text-base font-semibold" style={{ color: inkColor }}>
                        {isSimulation
                          ? "Complete the fields below to preview signing and payment. Nothing will be recorded."
                          : "Review your agreement. In a live proposal, you would sign here before paying."}
                      </p>
                    ) : null}
                    <div
                      data-proposal-surface="light"
                      ref={agreementScrollRef}
                      onScroll={(event) => checkAgreementScrolled(event.currentTarget)}
                      tabIndex={0}
                      role="region"
                      aria-label={`${agreementTitle} text, scroll to review`}
                      className="agreement-scroll ui-focus-ring mt-2 max-h-[50vh] overflow-y-auto rounded-lg border border-slate-200 bg-white p-6 focus:outline-none sm:max-h-[65vh] lg:max-h-[max(16rem,calc(100dvh-24rem))]"
                      style={{ "--proposal-light-surface-ink": lightSurfaceInk } as React.CSSProperties}
                    >
                      {agreementLoading ? (
                        <p className="text-base text-slate-500">Loading your agreement…</p>
                      ) : displayedAgreementText ? (
                        <AgreementTextView text={displayedAgreementText} />
                      ) : (
                        <p className="text-sm text-slate-500">
                          {engagementId
                            ? "Unable to load agreement text. Please refresh and try again."
                            : "No agreement template is selected."}
                        </p>
                      )}
                    </div>
                    {/* Red down arrow over the agreement until they reach the end. */}
                    {!agreementLoading && engagementId && !hasScrolledToEnd ? (
                      <div className="relative">
                        <button
                          type="button"
                          aria-label="Scroll the agreement down"
                          onClick={() => {
                            const box = agreementScrollRef.current;
                            if (box) box.scrollBy({ top: box.clientHeight * 0.8, behavior: "smooth" });
                          }}
                          className="absolute -top-16 right-8 grid h-11 w-11 place-items-center rounded-full bg-red-600 text-white shadow-lg ring-2 ring-white transition hover:bg-red-700 focus:outline-none focus-visible:ring-red-300"
                        >
                          <ChevronsDown strokeWidth={2.5} className="h-6 w-6" />
                        </button>
                      </div>
                    ) : null}
                    {!agreementLoading && engagementId ? (
                      hasScrolledToEnd ? (
                        <p role="status" className="mt-3 flex items-center gap-3 rounded-xl border border-emerald-200 border-l-4 border-l-emerald-600 bg-emerald-50 px-4 py-3 text-base font-bold text-emerald-800">
                          <Check aria-hidden="true" className="h-5 w-5 shrink-0 text-emerald-600" /> You&apos;ve read the whole agreement. You can sign below.
                        </p>
                      ) : (
                        // A big red button that does the scrolling, so the next move is obvious (Tom, 2026-12-09).
                        <button
                          type="button"
                          onClick={() => {
                            const box = agreementScrollRef.current;
                            if (box) box.scrollBy({ top: box.clientHeight * 0.85, behavior: "smooth" });
                          }}
                          className="mt-3 flex w-full items-center justify-center gap-3 rounded-xl border border-red-700 bg-red-600 px-5 py-[clamp(0.625rem,1.8vh,1rem)] text-[clamp(1.125rem,2.8vh,1.375rem)] font-bold text-white shadow-md transition hover:bg-red-700 active:translate-y-px focus:outline-none focus-visible:ring-4 focus-visible:ring-red-300"
                        >
                          <ChevronsDown aria-hidden="true" className="h-6 w-6 shrink-0" />
                          Keep reading: scroll down
                        </button>
                      )
                    ) : null}
                  </div>

                  <div>
                    <label className="mb-1 block text-base font-semibold text-slate-700" htmlFor="signerName">
                      Type your full legal name to sign
                    </label>
                    <input
                      id="signerName"
                      data-clarity-mask="true"
                      type="text"
                      required
                      autoComplete="off"
                      value={signerName}
                      onChange={(e) => setSignerName(e.target.value)}
                      placeholder="Your full name"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-3 text-base text-slate-900 focus:border-brandnavy focus:outline-none focus:ring-1 focus:ring-brandnavy"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-base font-semibold text-slate-700" htmlFor="signerTitle">
                      Title / Role <span className="font-normal text-slate-400">(optional)</span>
                    </label>
                    <input
                      id="signerTitle"
                      data-clarity-mask="true"
                      type="text"
                      value={signerTitle}
                      onChange={(e) => setSignerTitle(e.target.value)}
                      placeholder="e.g. Owner, CFO, Authorized Representative"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-3 text-base text-slate-900 focus:border-brandnavy focus:outline-none focus:ring-1 focus:ring-brandnavy"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-base font-semibold text-slate-700" htmlFor="signerEmail">Email</label>
                    <input
                      id="signerEmail"
                      data-clarity-mask="true"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@yourcompany.com"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-3 text-base text-slate-900 focus:border-brandnavy focus:outline-none focus:ring-1 focus:ring-brandnavy"
                    />
                    <p className="mt-1 text-sm text-slate-500">We&apos;ll send your payment receipt here.</p>
                  </div>

                  <div className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-3">
                    <input
                      type="checkbox"
                      id="readAndAgreed"
                      checked={readAndAgreedChecked}
                      onChange={(e) => setReadAndAgreedChecked(e.target.checked)}
                      className="mt-0.5 h-5 w-5 shrink-0"
                    />
                    <label htmlFor="readAndAgreed" className="text-base leading-6 text-slate-700">
                      I have read this Agreement in its entirety and agree to be bound by all of its terms and conditions.
                    </label>
                  </div>
                  <div className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-3">
                    <input
                      type="checkbox"
                      id="consentElectronic"
                      checked={consentChecked}
                      onChange={(e) => setConsentChecked(e.target.checked)}
                      className="mt-0.5 h-5 w-5 shrink-0"
                    />
                    <label htmlFor="consentElectronic" className="text-base leading-6 text-slate-700">
                      I consent to sign this document electronically and understand that my electronic signature has the same legal effect as a handwritten signature.
                    </label>
                  </div>
                  {signError ? <p className="text-sm text-red-600">{signError}</p> : null}
                  {!signSubmitting && !canSignAgreement && engagementId ? (() => {
                    const missing = [
                      !hasScrolledToEnd ? "read to the end of the agreement" : null,
                      !signerName.trim() ? "type your full name" : null,
                      !isValidEmail(email) ? "enter your email" : null,
                      !readAndAgreedChecked ? "tick the first box" : null,
                      !consentChecked ? "tick the second box" : null,
                    ].filter(Boolean) as string[];
                    const list = missing.length > 1 ? `${missing.slice(0, -1).join(", ")} and ${missing[missing.length - 1]}` : missing[0];
                    return list ? (
                      <p role="status" className="flex items-start gap-3 rounded-xl border border-red-200 border-l-4 border-l-red-500 bg-red-50 px-4 py-3 text-base text-red-800">
                        <TriangleAlert aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
                        <span>To sign, {list}.</span>
                      </p>
                    ) : null;
                  })() : null}
                  <button
                    type="button"
                    disabled={!canSignAgreement || signSubmitting}
                    onClick={() => void submitSignatureAndContinue()}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-lg border px-5 py-[clamp(0.5rem,1.4vh,0.75rem)] text-[clamp(1.25rem,3.4vh,1.5rem)] font-bold leading-[1.3] transition-colors duration-300 hover:brightness-105 active:translate-y-px active:brightness-95 disabled:cursor-not-allowed disabled:opacity-50"
                    style={signSubmitting ? { ...NEXT_STEP_BUTTON_DONE, ...SELECT_BUTTON_DEPTH } : { ...NEXT_STEP_BUTTON, ...SELECT_BUTTON_DEPTH }}
                  >
                    {isSimulation
                      ? <>
                          {requiresOnboardingPayment ? "Preview Sign & Continue to Payment" : "Preview Sign & Continue"}
                          <ChevronRight strokeWidth={3} className="h-4 w-4" />
                        </>
                      : !engagementId
                      ? <>Continue <ChevronRight strokeWidth={3} className="h-4 w-4" /></>
                      : signSubmitting
                        ? "Submitting…"
                        : <>
                            {requiresOnboardingPayment ? "Sign & Continue to Payment" : "I Agree — Sign & Continue"}
                            <ChevronRight strokeWidth={3} className="h-5 w-5" />
                          </>}
                  </button>
                  </div>
                  </section>
                </div>
                );
              })() : (
                <div className="space-y-4">
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-sm text-emerald-800">
                    Signed by <span className="font-semibold">{signedSignerName}</span>
                    {signedAt ? ` on ${new Date(signedAt).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}` : null}
                  </div>
                  <div className="grid gap-6 md:grid-cols-[1fr_380px] md:items-start">
                    <div className="order-2 space-y-4 rounded-xl border border-slate-200 p-6 md:order-1">
                      {paymentClientSecret ? (
                        <DepositPaymentForm
                          clientSecret={paymentClientSecret}
                          pricing={paymentPricing}
                          onChooseMethod={choosePaymentMethod}
                          onPaid={async (status) => {
                            await confirmStripePayment(status);
                            setStep(3);
                          }}
                        />
                      ) : signError ? (
                        <div className="space-y-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5">
                          <p className="text-xs text-red-700">We couldn&apos;t start the payment form: {signError} Please try again.</p>
                          <button
                            type="button"
                            disabled={signSubmitting}
                            onClick={() => void submitSignatureAndContinue()}
                            className="ui-action-danger rounded-lg border px-3 py-1.5 text-xs font-semibold transition disabled:opacity-50"
                          >
                            {signSubmitting ? "Retrying…" : "Retry"}
                          </button>
                        </div>
                      ) : (
                        <p className="text-sm text-slate-600">Preparing your payment form…</p>
                      )}
                    </div>

                    <div className="order-1 space-y-4 md:order-2">
                      <div className="relative rounded-xl border border-slate-200 bg-white p-5">
                        {editMode && onEdit ? (
                          <PreviewEditButton
                            label="Edit payment pricing"
                            onClick={() => onEdit("pricing")}
                            className="absolute right-3 top-3 z-20"
                          />
                        ) : null}
                        {selectedPaymentPlan ?? <>
                        <p className="text-xs font-bold uppercase tracking-wide text-slate-500">{chargeLabel}</p>
                        {selectedOptionId ? (
                          <p className="mt-1 text-sm text-slate-600">{options[selectedOptionId].name} package</p>
                        ) : null}
                        <div className="mt-3 flex items-center justify-between border-t border-slate-200 pt-3">
                          <span className="text-sm font-semibold text-slate-700">Total due</span>
                          <span className="text-2xl font-bold text-brandnavy">
                            {chargeAmount > 0 ? fmt(chargeAmount) : "—"}
                          </span>
                        </div>
                        <p className="mt-2 text-xs text-slate-500">{chargeDescription}</p>
                        </>}
                      </div>
                      <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-4">
                        <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" />
                        <p className="text-xs leading-5 text-slate-500">
                          Payments are processed securely by Stripe. Your card details are never stored on our servers.
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {step === 2 && agreementManagerStatus === "VOIDED_BEFORE_SIGNATURE" && (
            <div className="py-10 text-center">
              <h2 className="text-lg font-semibold text-slate-900">This agreement is no longer available</h2>
              <p className="mt-2 text-sm text-slate-600">The agreement was voided before it was signed. Please contact us if you need an updated proposal.</p>
            </div>
          )}

          {step === 2 && alreadySigned && agreementIsOpen && (
            <div className="py-6">
              {signedByBanner}
              {signError ? (
                <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700">
                  <p>{signError}</p>
                </div>
              ) : null}
              <button
                type="button"
                onClick={() => void submitSignatureAndContinue()}
                disabled={signSubmitting}
                className="ui-action-primary mt-4 inline-flex w-full items-center justify-center gap-2 rounded-lg border-2 px-5 py-3 text-sm font-bold transition-all hover:-translate-y-0.5 hover:shadow-[0_6px_16px_rgba(15,23,42,0.22)] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:translate-y-0 disabled:hover:shadow-none"
              >
                {signSubmitting
                  ? "Preparing payment..."
                  : paymentStatus
                  ? "View Confirmation"
                  : requiresOnboardingPayment ? "Continue to Payment" : "Continue"}
                <ChevronRight strokeWidth={3} className="h-4 w-4" />
              </button>
              {signedAgreementCollapsible ? <div className="mt-4">{signedAgreementCollapsible}</div> : null}
            </div>
          )}

          {step === 2 && alreadySigned && (agreementManagerStatus === "CANCELLATION_REQUESTED" || agreementManagerStatus === "TERMINATED_AFTER_SIGNATURE") && (
            <div className="space-y-5 py-6">
              <div className={`rounded-lg border px-4 py-3 text-sm ${agreementManagerStatus === "CANCELLATION_REQUESTED" ? "border-amber-200 bg-amber-50 text-amber-800" : "border-slate-200 bg-slate-50 text-slate-700"}`}>
                {agreementManagerStatus === "CANCELLATION_REQUESTED"
                  ? "The business has requested cancellation of this signed agreement. Review the request below and confirm if you agree."
                  : "This signed agreement has been terminated by mutual acknowledgment."}
              </div>
              {agreementManagerStatus === "CANCELLATION_REQUESTED" ? (
                <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
                  <h2 className="text-base font-semibold text-slate-900">Confirm agreement cancellation</h2>
                  <p className="text-sm leading-6 text-slate-600">By confirming, you acknowledge that this signed agreement will no longer govern the engagement.</p>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="text-sm font-semibold text-slate-700">Full name<input value={cancellationName} onChange={(event) => setCancellationName(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal text-slate-900" /></label>
                    <label className="text-sm font-semibold text-slate-700">Signer email<input type="email" value={cancellationEmail} onChange={(event) => setCancellationEmail(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal text-slate-900" /></label>
                  </div>
                  {cancellationError ? <p className="text-sm text-red-700">{cancellationError}</p> : null}
                  <button type="button" onClick={() => void acknowledgeCancellation()} disabled={cancellationSubmitting || !cancellationName.trim() || !isValidEmail(cancellationEmail)} className="ui-action-primary w-full rounded-lg border px-4 py-3 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-40">
                    {cancellationSubmitting ? "Confirming…" : "Acknowledge cancellation"}
                  </button>
                </div>
              ) : null}
              {signedAgreementCollapsible ? <div>{signedAgreementCollapsible}</div> : null}
            </div>
          )}

          {/* Step 3 — Payment */}
          {step === 3 && !paymentStatus && alreadySigned && agreementIsOpen && (requiresOnboardingPayment || paymentClientSecret) && (
            <div className="py-6">
              {signedByBanner}
              {signedAgreementCollapsible ? <div className="mt-3">{signedAgreementCollapsible}</div> : null}
              <div className="mt-4 grid gap-6 md:grid-cols-[1fr_380px] md:items-start">
                <div className="order-2 space-y-4 rounded-xl border border-slate-200 p-6 md:order-1">
                  {isSimulation ? (
                    <div className="rounded-lg border border-sky-200 bg-sky-50 p-4 text-sky-950">
                      <p className="text-sm font-bold">Payment preview</p>
                      <p className="mt-1 text-sm leading-6 text-sky-800">
                        No payment method is collected and no charge will be created in preview mode.
                      </p>
                      <button
                        type="button"
                        onClick={() => setPaymentStatus("succeeded")}
                        className="ui-action-primary mt-4 inline-flex items-center rounded-lg border-2 px-4 py-2.5 text-sm font-bold"
                      >
                        Simulate successful payment
                      </button>
                    </div>
                  ) : paymentClientSecret ? (
                    <DepositPaymentForm
                      clientSecret={paymentClientSecret}
                      pricing={paymentPricing}
                      onChooseMethod={choosePaymentMethod}
                      onPaid={confirmStripePayment}
                    />
                  ) : signError ? (
                    <div className="space-y-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5">
                      <p className="text-xs text-red-700">We couldn&apos;t start the payment form: {signError} Please try again.</p>
                      <button
                        type="button"
                        disabled={signSubmitting}
                        onClick={() => void submitSignatureAndContinue()}
                        className="ui-action-danger rounded-lg border px-3 py-1.5 text-xs font-semibold transition disabled:opacity-50"
                      >
                        {signSubmitting ? "Retrying..." : "Retry"}
                      </button>
                    </div>
                  ) : paymentSetupError ? (
                    <div role="alert" className="space-y-3 rounded-xl border border-red-200 border-l-4 border-l-red-500 bg-red-50 px-4 py-3 text-base text-red-800">
                      <p className="flex items-start gap-3">
                        <TriangleAlert aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
                        <span>We couldn&apos;t open the payment form. Your signed agreement is saved. Please try again, or call us and we&apos;ll help.</span>
                      </p>
                      <button
                        type="button"
                        onClick={() => window.location.reload()}
                        className="rounded-lg border border-red-300 bg-white px-4 py-2 text-base font-semibold text-red-800 transition hover:bg-red-100"
                      >
                        Try again
                      </button>
                    </div>
                  ) : (
                    <p className="text-base text-slate-600">Preparing your payment form…</p>
                  )}
                </div>
                <div className="order-1 space-y-4 md:order-2">
                  <div className="relative rounded-xl border border-slate-200 bg-white p-5">
                    {editMode && onEdit ? (
                      <PreviewEditButton
                        label="Edit payment pricing"
                        onClick={() => onEdit("pricing")}
                        className="absolute right-3 top-3 z-20"
                      />
                    ) : null}
                    {selectedPaymentPlan ?? <>
                    <p className="text-xs font-bold uppercase tracking-wide text-slate-500">{chargeLabel}</p>
                    {selectedOptionId ? <p className="mt-1 text-sm text-slate-600">{options[selectedOptionId].name} package</p> : null}
                    <div className="mt-3 flex items-center justify-between border-t border-slate-200 pt-3">
                      <span className="text-sm font-semibold text-slate-700">Total due</span>
                      <span className="text-2xl font-bold text-brandnavy">
                        {chargeAmount > 0 ? fmt(chargeAmount) : "—"}
                      </span>
                    </div>
                    <p className="mt-2 text-xs text-slate-500">{chargeDescription}</p>
                    </>}
                  </div>
                  <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" />
                    <p className="text-xs leading-5 text-slate-500">Payments are processed securely by Stripe. Your card details are never stored on our servers.</p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {step === 3 && !paymentStatus && !paymentClientSecret && (!alreadySigned || !requiresOnboardingPayment) && (
            <div className="mx-auto max-w-2xl rounded-xl border border-slate-200 bg-white px-6 py-12 text-center shadow-sm">
              {!alreadySigned ? (
                <>
                  <h1 className="text-2xl font-bold text-slate-900">Complete the agreement first</h1>
                  <p className="mt-3 text-sm leading-6 text-slate-600">
                    Once the agreement is signed, you&apos;ll be able to review and complete payment here.
                  </p>
                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    className="ui-action-primary mt-6 inline-flex items-center rounded-lg border-2 px-5 py-2.5 text-sm font-bold transition-all"
                    style={stepperPrimaryVariables}
                  >
                    Return to Agreement
                  </button>
                </>
              ) : (
                <>
                  <h1 className="text-2xl font-bold text-slate-900">No payment is required</h1>
                  <p className="mt-3 text-sm leading-6 text-slate-600">
                    Your agreement is complete. You can continue without making a payment.
                  </p>
                  <button
                    type="button"
                    onClick={() => setPaymentStatus("succeeded")}
                    className="ui-action-primary mt-6 inline-flex items-center rounded-lg border-2 px-5 py-2.5 text-sm font-bold transition-all"
                    style={stepperPrimaryVariables}
                  >
                    Continue
                  </button>
                </>
              )}
            </div>
          )}

          {/* Step 3 — Confirmation */}
          {step === 3 && paymentStatus && (
            <div className="mx-auto grid max-w-2xl place-items-center px-7 py-20 text-center">
              <div className="grid h-16 w-16 place-items-center rounded-full bg-emerald-100 text-emerald-700">
                <BadgeCheck className="h-8 w-8" />
              </div>
              <h1 className="mt-6 text-3xl font-bold">{paymentStatus === "processing" ? "Your payment is processing" : <>You&apos;re all set</>}</h1>
              <p className="mt-3 text-slate-600">
                {isSimulation
                  ? "Preview complete — nothing was signed, charged, or recorded."
                  : !engagementId
                  ? "We have your selection and will be in touch to kick off onboarding. Reach out any time if you have questions."
                  : paymentStatus === "processing"
                  ? `${contractFollowsPayment ? "Your proposal is accepted." : "Your agreement is signed."} Your payment was submitted and is being confirmed.`
                  : `${contractFollowsPayment ? "Your proposal is accepted" : "Your agreement is signed"} and ${paymentWaived ? "no initial payment is due" : stagedPayment && hasCleanup ? (cleanupPaidAtSigning ? "your onboarding, discovery, and catch-up payment is complete" : "your onboarding and discovery payment is complete") : chargeIsFirstMonth ? "your first month is paid" : "your initial payment is complete"}.`}
              </p>
              {/* Next steps called out as a numbered list instead of buried in the paragraph (Tom, 2026-12-13). */}
              {(() => {
                if (isSimulation || !engagementId) return null;
                const steps: Array<{ title: string; text: string }> = [];
                if (paymentStatus === "processing") {
                  steps.push({ title: "Watch for your receipt", text: `We'll email it to ${email || "the email you provided"} once your payment is confirmed.` });
                }
                if (contractFollowsPayment) {
                  steps.push({ title: "Sign your service agreement", text: `Within 24 hours you'll receive it from ${brand.name} through QuickBooks. Please sign it as soon as you can.` });
                } else {
                  steps.push({ title: "Onboarding", text: "We'll be in touch shortly to kick off onboarding." });
                }
                if (stagedPayment && hasCleanup) {
                  steps.push({ title: "Discovery", text: cleanupPaidAtSigning
                    ? "Provide access and records for discovery. We will confirm the cleanup schedule with you before starting cleanup."
                    : "Provide access and records for discovery. We will confirm the cleanup scope, price, and payment milestones for your approval before starting cleanup." });
                }
                if (contractFollowsPayment) steps.push({ title: "We get started", text: "We start work once your service agreement is signed." });
                return (
                  <section aria-label="Next steps" className="mt-6 w-full rounded-xl border border-[#b4b4b4] bg-white p-5 text-left" style={{ boxShadow: PACKAGE_CARD_SHADOW }}>
                    <h2 className="text-sm font-bold uppercase tracking-wide text-slate-500">Next steps</h2>
                    <ol className="mt-3 space-y-4">
                      {steps.map((item, index) => (
                        <li key={item.title} className="flex items-start gap-3">
                          <span aria-hidden="true" className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#059669] text-sm font-bold text-white">{index + 1}</span>
                          <span>
                            <span className="block text-base font-bold text-slate-900">{item.title}</span>
                            <span className="block text-base text-slate-600">{item.text}</span>
                          </span>
                        </li>
                      ))}
                    </ol>
                  </section>
                );
              })()}
              <p className="mt-4 text-sm font-semibold text-slate-700">{brand.name}</p>
            </div>
          )}

        </article>
      </section>

      {/* Pick the QuickBooks plan for an add-on that needs a new file (Tom, 2026-12-14). We explain,
          they decide: nothing is pre-picked or marked recommended; a real estate business sees
          Plus first, any other business Simple Start first. */}
      {qboPlanAsk ? (
        // Only what decides it (Tom, 2026-12-14: "strip it of all elements that aren't core"):
        // the question, each plan's name, price and one line, then one line of small print.
        // Clicking a plan picks it; the X closes without picking.
        <Modal onClose={() => setQboPlanAsk(undefined)} labelledBy="qbo-plan-title" className="max-w-xl overflow-hidden rounded-xl! border-[#b4b4b4]! lg:max-w-[68rem]">
          <div className="max-h-[calc(100dvh-2rem)] overflow-y-auto p-6">
            <div className="flex items-start justify-between gap-4">
              <h2 id="qbo-plan-title" className="text-2xl font-bold" style={{ color: inkColor }}>{`Which QuickBooks plan is best for ${qboPlanAsk.rowName.replace(/ Bookkeeping$/, "")}?`}</h2>
              <button type="button" onClick={() => setQboPlanAsk(undefined)} aria-label="Close" className="ui-action-ghost -mr-2 -mt-1 rounded-lg p-2 transition">
                <X className="h-5 w-5" />
              </button>
            </div>
            {/* Side by side on wider screens (Tom, 2026-12-14). */}
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {qboPlansFor(qboPlanAsk.kind).map((plan) => {
                // Picked: fills green with the check pop, like the other step buttons, then closes
                // (Tom, 2026-12-14). Hover classes carry ! so the base border and fill don't win.
                const done = qboPlanAsk.picking === true && qboPlanAsk.plan === plan.id;
                return (
                  <button
                    key={plan.id}
                    type="button"
                    disabled={qboPlanAsk.picking === true}
                    onClick={() => {
                      const ask = qboPlanAsk;
                      setQboPlanAsk({ ...ask, plan: plan.id, picking: true });
                      window.setTimeout(() => {
                        setQboPlanAsk(undefined);
                        ask.confirm(plan.id);
                      }, 900);
                    }}
                    className={`rounded-xl border-2 px-4 py-3 text-left transition-colors duration-300 ${done ? "" : "hover:border-emerald-600! hover:bg-emerald-50!"} ${!done && qboPlanAsk.plan === plan.id ? "border-emerald-600 bg-emerald-50" : done ? "" : "border-slate-300 bg-white"}`}
                    style={done ? NEXT_STEP_BUTTON_DONE : undefined}
                  >
                    <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                      <span className={`inline-flex items-center gap-2 whitespace-nowrap text-lg font-bold ${done ? "text-white" : "text-slate-900"}`}>
                        {qboPlanShortName(plan.id)}
                        {done ? (
                          <span aria-hidden="true" className="grid h-6 w-6 animate-[proposal-check-pop_400ms_ease-out_both] place-items-center rounded-full bg-white text-emerald-700">
                            <Check strokeWidth={3.5} className="h-4 w-4" />
                          </span>
                        ) : null}
                      </span>
                      <span className={`shrink-0 text-lg font-bold ${done ? "text-white" : "text-slate-900"}`}><span className={`mr-1.5 line-through ${done ? "text-white/70" : "text-red-600"}`}>{fmt(plan.listPrice)}</span>{fmt(qboDiscountedPrice(plan))}/month</span>
                    </span>
                    <span className={`mt-0.5 block text-base ${done ? "text-white" : "text-slate-700"}`}>{plan.chooseIf}</span>
                  </button>
                );
              })}
            </div>
            <p className="mt-4 text-sm text-slate-600">
              {`First ${QBO_FREE_TRIAL_DAYS} days free, then ${QBO_DIRECT_DISCOUNT.percent}% off for ${QBO_DIRECT_DISCOUNT.months} months with our firm discount. You pay Intuit directly. Prices as of ${(() => {
                const [year, month, day] = QBO_PRICES_AS_OF.split("-").map(Number);
                return `${["Jan.", "Feb.", "March", "April", "May", "June", "July", "Aug.", "Sept.", "Oct.", "Nov.", "Dec."][month - 1]} ${day}, ${year}`;
              })()}.`}
            </p>
            {/* The point of the dialog: we do the work, they only choose (Tom, 2026-12-14). Plain text
                with an icon, no box, so it does not look like a third plan to pick. */}
            <div className="mt-4 flex items-start gap-2.5 text-base text-slate-800">
              <ShieldCheck aria-hidden="true" strokeWidth={2.5} className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
              <p><strong>We handle the rest.</strong>{` We create your QuickBooks and set it all up. You just pick a plan, then pay Intuit once your free ${QBO_FREE_TRIAL_DAYS} days are up.`}</p>
            </div>
          </div>
        </Modal>
      ) : null}

      {/* Comparison modal */}
      {serviceDetail ? (
        <Modal onClose={() => setServiceDetail(undefined)} labelledBy="service-detail-title" className="max-w-lg overflow-hidden">
          <div className="p-6">
            <div className="flex items-start justify-between gap-4">
              <h2 id="service-detail-title" className="text-xl font-bold" style={{ color: inkColor }}>{serviceDetail.name}</h2>
              <button type="button" onClick={() => setServiceDetail(undefined)} aria-label="Close" className="ui-action-ghost -mr-2 -mt-1 rounded-lg p-2 transition">
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mt-3 text-base leading-7 text-slate-700">{serviceDetail.description}</p>
          </div>
        </Modal>
      ) : null}
      {comparisonOpen ? (
        <Modal onClose={() => setComparisonOpen(false)} labelledBy="comparison-title" className="max-w-[1180px] overflow-hidden">
          <div className="flex max-h-[calc(100dvh-1rem)] min-h-0 flex-col sm:max-h-[calc(100dvh-2rem)]">
            <header className="flex items-start justify-between gap-6 border-b border-slate-200 px-5 py-4 sm:px-7">
              <div>
                <h2 id="comparison-title" className="text-2xl font-bold" style={{ color: inkColor }}>Compare everything included</h2>
                <p className="mt-1 text-sm text-slate-600">Review pricing, services, and support details across all three options.</p>
              </div>
              <button type="button" onClick={() => setComparisonOpen(false)} aria-label="Close plan comparison" className="ui-action-ghost rounded-lg p-2 transition">
                <X className="h-5 w-5" />
              </button>
            </header>
            <div className="min-h-0 flex-1 overflow-y-auto overflow-x-auto">
              <table className="w-full table-fixed border-collapse text-sm">
                <colgroup><col /><col className="w-28" /><col className="w-28" /><col className="w-28" /></colgroup>
                <thead className="sticky top-0 z-10 bg-white shadow-[0_1px_0_0_#e2e8f0]">
                  <tr>
                    <th scope="col" className="px-5 py-4 text-left text-sm font-semibold normal-case text-slate-700">Service and Feature</th>
                    {optionMeta.map(({ id }) => (
                      <th scope="col" key={id} className="px-2 py-4 text-center align-top text-sm font-semibold normal-case text-slate-700">
                        <p>{options[id].name}</p>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr style={{ backgroundColor: subtleAccentBg }}><th colSpan={4} className="px-5 py-2.5 text-left text-xs font-bold uppercase tracking-wide" style={{ color: inkColor }}>One-time services</th></tr>
                  {oneTimeServiceNames.map((name, i) => {
                    const ref = optionMeta.map(({ id }) => options[id].oneTimeRows.find((r) => r.serviceName === name)).find(Boolean);
                    return (
                      <tr key={name} className={`border-b border-slate-100 ${i % 2 === 0 ? "bg-white" : "bg-slate-50"}`}>
                        <th scope="row" className="px-5 py-3 text-left align-top font-semibold" style={{ color: inkColor }}>
                          {name}
                          {ref ? <span className="mt-1 block text-xs font-normal leading-5 text-slate-500">{getTooltip(ref)}</span> : null}
                        </th>
                        {optionMeta.map(({ id }) => {
                          const row = options[id].oneTimeRows.find((r) => r.serviceName === name);
                          return <td key={id} className="px-4 py-3 text-center align-middle">{row ? <Check aria-label="Included" className="mx-auto h-5 w-5" style={{ color: inkColor }} /> : <span className="text-slate-300">—</span>}</td>;
                        })}
                      </tr>
                    );
                  })}
                  <tr style={{ backgroundColor: brandDark, color: brandDarkForeground }}><th colSpan={4} className="px-5 py-2.5 text-left text-xs font-bold uppercase tracking-wide">Recurring services</th></tr>
                  {recurringServiceNames.map((name, i) => {
                    const ref = optionMeta.map(({ id }) => options[id].recurringRows.find((r) => r.serviceName === name)).find(Boolean);
                    return (
                      <tr key={name} className={`border-b border-slate-100 ${i % 2 === 0 ? "bg-white" : "bg-slate-50"}`}>
                        <th scope="row" className="px-5 py-3 text-left align-top font-semibold" style={{ color: inkColor }}>
                          {name}
                          {ref ? <span className="mt-1 block text-xs font-normal leading-5 text-slate-500">{getTooltip(ref)}</span> : null}
                        </th>
                        {optionMeta.map(({ id }) => {
                          const row = options[id].recurringRows.find((r) => r.serviceName === name);
                          return <td key={id} className="px-4 py-3 text-center align-middle">{row ? <Check aria-label="Included" className="mx-auto h-5 w-5" style={{ color: inkColor }} /> : <span className="text-slate-300">—</span>}</td>;
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </Modal>
      ) : null}
    </main>
  );
}

function readPaymentPricing(result: Partial<PaymentPricing>): PaymentPricing | undefined {
  return (result.payMethod === "card" || result.payMethod === "bank") && typeof result.bankAmountDueNow === "number" && typeof result.cardAmountDueNow === "number"
    ? { payMethod: result.payMethod, bankAmountDueNow: result.bankAmountDueNow, cardAmountDueNow: result.cardAmountDueNow }
    : undefined;
}
