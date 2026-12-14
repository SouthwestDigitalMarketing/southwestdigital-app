import { Check } from "lucide-react";
import {
  ANNUAL_PREPAID_CLEANUP_START_TEXT, ANNUAL_PREPAID_START_TEXT,
  CLEANUP_APPROVAL_TEXT, CLEANUP_MONTHLY_START_TEXT, CLEANUP_PAID_AT_SIGNING_TEXT, NO_CLEANUP_MONTHLY_START_TEXT,
  proposalPaymentSchedule,
} from "@/lib/quotes/paymentSchedule";
import {
  addDaysIso,
  buildCleanupInstallments,
  monthlyStartLengthText,
  type CleanupInstallment,
  type CleanupPlan,
} from "@/lib/quotes/cleanupPlan";
import {
  annualServiceStartText,
  isServiceStartMonth,
  monthlyAlongsideStartText,
  serviceStartMonthForPlan,
  serviceStartText,
} from "@/lib/quotes/serviceStart";
import { remainingCreditLine } from "@/lib/quotes/serviceStartDisplay";
import { cardPriceCents, spreadPremiumCents } from "@/lib/stripe/bankDiscount";
import {
  applyCleanupDiscount,
  cleanupDiscountTag,
  formatCleanupDiscountPercent,
  type CleanupDiscount,
} from "@/lib/quotes/cleanupDiscount";
import CleanupTermsBlock from "./CleanupTermsBlock";

const fmt = (value: number) => value.toLocaleString("en-US", { style: "currency", currency: "USD" });

const FULL_MONTHS: Record<string, string> = {
  Jan: "January", Feb: "February", Mar: "March", Apr: "April", May: "May", Jun: "June",
  Jul: "July", Aug: "August", Sep: "September", Oct: "October", Nov: "November", Dec: "December",
};

/** "2026 Catch-Up (Jan.–Nov.)" -> { name: "2026 Catch-Up", period: "January through November 2026" }. */
export function splitCatchUpLabel(label: string): { name: string; period: string | null } {
  const parts = /^(.*?) \(([^)]+)\)$/.exec(label);
  if (!parts) return { name: label, period: null };
  const [, name, range] = parts;
  const year = /\b(\d{4})\b/.exec(name)?.[1];
  const full = (month: string) => FULL_MONTHS[month.replace(/\.$/, "").slice(0, 3)] ?? month;
  const [start, end] = range.split("–").map((month) => full(month.trim()));
  const spelled = end ? `${start} through ${end}` : start;
  return { name, period: year ? `${spelled} ${year}` : spelled };
}

// The picked pay-by choice: slate, the Maintain plan color (#64748B), never the green of a next-step button.
const PAY_CHOICE_PICKED = { backgroundColor: "#64748B", borderColor: "#64748B", color: "#ffffff" } as const;

export default function ProposalPaymentPlan({
  cleanupMonths, cleanupMonthlyRate, onboardingFee, recurringMonthlyTotal,
  additionalOneTimeTotal, requiredOneTime = [], bonusItems = [], compareItems = [], onboardingWaiverLabel = null, selectedOneTimeItems = null, migrationOneTime = null, annual, amountDueNow, creditApplied = 0, creditLabel = "Credit for work already paid", originalOnboardingFee, annualSavingsPercent = 0, showStages = false,
  cleanupPlan = null, cleanupInstallments, brandName = "us", complexityCleanupAdd = 0, cleanupIsEstimate = false,
  cleanupLengthWeeks = null, mentionFileFee,
  serviceStartMonth = null, creditRemaining = null, creditRemainingReason = null,
  monthlyAlongsideCleanup = false, cleanupDiscount = null,
  cleanupPaidAtSigning = true, cleanupLabel = null, totalBand = null, bankDiscount = false, payChoice, onPayChoice, sideBySide = false,
}: {
  /** On wide screens, Ongoing service on the left and Due today on the right (Tom, 2026-12-14); anything else spans both. */
  sideBySide?: boolean;
  /** With onPayChoice, the card and bank totals are buttons and this one is picked (Tom, 2026-12-10). */
  payChoice?: "bank" | "card";
  onPayChoice?: (method: "bank" | "card") => void;
  /**
   * Pay-by-bank discount (Tom, 2026-12-10): Due today shows card prices, with the
   * card premium spread over the one-time rows, then the 3%-off bank total.
   */
  bankDiscount?: boolean;
  /**
   * Package colors for the Total due today band, so the final price reads like
   * the card header (Tom, 2026-12-08). Null keeps the plain bold row.
   */
  totalBand?: { background: string; foreground: string } | null;
  cleanupMonths: number;
  cleanupMonthlyRate: number;
  onboardingFee: number;
  recurringMonthlyTotal: number;
  additionalOneTimeTotal: number;
  /** Included bonuses (Tom, 2026-12-12): shown at their value struck through; not charged. */
  bonusItems?: Array<{ name: string; value: number; monthly: boolean }>;
  /** Picked monthly add-ons, each on its own line (D&M with its struck compare-at price; Bills & Payables at its price). Already in recurringMonthlyTotal. */
  compareItems?: Array<{ name: string; value: number; price: number }>;
  /** Why onboarding is $0.00, e.g. "Pre-holiday sign-up discount"; inline after the row name, like "· bonus" (Tom, 2026-12-14). */
  onboardingWaiverLabel?: string | null;
  /** Required one-time services (e.g. a platform migration), listed by name instead of as a selected add-on. Already included in additionalOneTimeTotal. */
  requiredOneTime?: Array<{ name: string; price: number }>;
  /**
   * Optional add-ons picked in the proposal (Tom, 2026-12-08). When their prices add up to the
   * selected one-time total, Due today lists each by name instead of "Selected one-time add-ons".
   */
  selectedOneTimeItems?: Array<{ name: string; price: number }> | null;
  /**
   * Spec 05 sized Desktop → Online migration charge, itemized on its own
   * line. Already included in additionalOneTimeTotal; the residual
   * Selected one-time add-ons line excludes it. Null (legacy or no choice)
   * renders exactly as today.
   */
  migrationOneTime?: { name: string; price: number } | null;
  annual: boolean;
  amountDueNow?: number;
  /** Dollars credited against today's payment; the line appears only when the schedule can apply some. */
  creditApplied?: number;
  creditLabel?: string;
  /** The fee before a waiver; shown struck through beside $0.00 when given. */
  originalOnboardingFee?: number;
  /** The offer's 12-month saving, in percent. Annual mode only: shows the gross price and the saving. */
  annualSavingsPercent?: number;
  showStages?: boolean;
  /**
   * Spec 04 wrap-up plan. Absent (legacy): the estimate block, start texts,
   * and stages render exactly as today. Present with cleanup: the block adds
   * the wrap-up line, the fixed monthly-start rule, the payment plan with
   * installments, and the extension clause.
   */
  cleanupPlan?: CleanupPlan | null;
  /**
   * Frozen installments for the displayed cleanup total (the stored checkout
   * carries these post-selection, complexity add included). Defaults to a
   * fresh cut of the displayed estimate when omitted.
   */
  cleanupInstallments?: CleanupInstallment[];
  /** Brand named in the extension clause ("delay caused by us" when omitted). */
  brandName?: string;
  /**
   * Spec 03 complexity cleanup weight inside the displayed cleanup total.
   * When positive the estimate itemizes it so the months × rate equation
   * adds up to the displayed total (which then equals the shown
   * installments). Absent renders the legacy base-only estimate.
   */
  complexityCleanupAdd?: number;
  /** Labels the cleanup terms as a pre-selection estimate. */
  cleanupIsEstimate?: boolean;
  /**
   * Pre-selection length mode: whole weeks between plan start and wrap-up,
   * shown instead of the wrap-up calendar date. Null (default) keeps the
   * exact stored dates. The live public display plan carries a placeholder
   * start, so its caller passes the server-computed weeks explicitly; a
   * staff plan with a real start resolves them when omitted.
   */
  cleanupLengthWeeks?: number | null;
  /**
   * Whether the agreement carrying the extension clause charges the $150
   * file-maintenance fee. Passed through to the terms block; undefined
   * (default) names the fee, matching the default template.
   */
  mentionFileFee?: boolean;
  /**
   * Spec 06 service start month ("YYYY-MM"). A valid month replaces the
   * "confirmed during onboarding" start rule (annual: the annual variant)
   * and adds the full-first-month line. With a cleanup plan the month is
   * always the wrap-up month (this prop is ignored) and joins the Spec 04
   * wrap-up rule as its own line — only with exact (post-selection) dates;
   * under pre-selection length wording the relative rule covers the start
   * and no month is shown. Absent or junk renders exactly as today.
   */
  serviceStartMonth?: string | null;
  /**
   * Spec 06 remainder of the first-payment credit for the next invoice, with
   * its client-readable reason. Shown only when above zero (legacy: absent).
   */
  creditRemaining?: number | null;
  creditRemainingReason?: string | null;
  /**
   * Monthly service runs alongside the cleanup from `serviceStartMonth`
   * (Tom, 2026-12-05). With cleanup and a valid month, Due today adds the
   * first month (or prepaid year) and every start/extension sentence says
   * so. False (default) renders exactly as today.
   */
  monthlyAlongsideCleanup?: boolean;
  /**
   * Per-offer cleanup discount (Tom, 2026-12-05). Applies to the whole
   * displayed cleanup estimate (complexity add included): the total shows
   * the original struck through, the net, and a "50% off" tag, and the
   * fallback installments are cut from the net. Passed installments must
   * already be net. Null (default) renders exactly as today.
   */
  cleanupDiscount?: CleanupDiscount | null;
  /**
   * Tom, 2026-12-07: the net cleanup is charged today (default). False only
   * for a checkout frozen before the rule, which renders its old terms.
   */
  cleanupPaidAtSigning?: boolean;
  /** Due-today line label for the cleanup (the cleanup row's name); "Catch-up" when absent. */
  cleanupLabel?: string | null;
}) {
  const alongsideMonth = monthlyAlongsideCleanup && cleanupMonths > 0 && isServiceStartMonth(serviceStartMonth)
    ? serviceStartMonth
    : null;
  // Validated Spec 03 complexity add for the displayed cleanup.
  const cleanupComplexityAdd = typeof complexityCleanupAdd === "number" && Number.isFinite(complexityCleanupAdd) && complexityCleanupAdd > 0
    ? Math.round(complexityCleanupAdd * 100) / 100
    : 0;
  // Tom, 2026-12-07: the same shared schedule the checkout charges adds the
  // net cleanup to Due today, so the shown total matches the charge.
  const schedule = proposalPaymentSchedule({
    cleanupMonths, cleanupMonthlyRate, onboardingFee, recurringMonthlyTotal, additionalOneTimeTotal, annualPrepay: annual, creditApplied,
    ...(cleanupPlan ? { cleanupPlan } : {}),
    ...(alongsideMonth ? { monthlyAlongsideCleanup: true, serviceStartMonth: alongsideMonth } : {}),
    ...(cleanupMonths > 0
      ? cleanupPaidAtSigning
        ? { cleanupComplexityAdd, cleanupDiscount }
        : { legacyCleanupNotDueToday: true }
      : {}),
  });
  const cleanupDueNow = schedule.cleanupDueNow ?? null;
  // Recurring service is charged today without cleanup, or alongside it.
  const chargesServiceToday = !schedule.hasCleanup || alongsideMonth !== null;
  // The plan only takes effect alongside cleanup; a stray plan with zero
  // months renders the legacy block (the schedule has no installments then).
  const withCleanupPlan = Boolean(cleanupPlan) && schedule.hasCleanup && "cleanupInstallments" in schedule;
  // The fallback cut covers the whole displayed estimate: the schedule total
  // is months × rate only, so the complexity add joins it here. Frozen
  // post-selection installments already include the add and pass through.
  const discountedCleanup = applyCleanupDiscount(schedule.cleanupTotal + cleanupComplexityAdd, cleanupDiscount);
  const activeCleanupDiscount = cleanupDiscount && discountedCleanup.discount > 0 ? cleanupDiscount : null;
  const planInstallments = cleanupInstallments
    ?? (withCleanupPlan && cleanupPlan
      ? buildCleanupInstallments(Math.round(discountedCleanup.net * 100), cleanupPlan)
      : []);
  // Pre-selection length mode: show "about N weeks after you accept" instead
  // of the wrap-up calendar date, which would go stale before the client
  // selects. The wording plan rewinds the start by the week count so the
  // length builders resolve the same N for a placeholder-start public plan;
  // installments keep cutting from the real plan above. Null (default) keeps
  // the exact stored dates for post-selection views.
  const lengthWeeks = typeof cleanupLengthWeeks === "number" && Number.isFinite(cleanupLengthWeeks) && cleanupLengthWeeks > 0
    ? Math.max(1, Math.round(cleanupLengthWeeks))
    : null;
  const showLengthWording = withCleanupPlan && cleanupPlan !== null && lengthWeeks !== null;
  const wordingPlan = showLengthWording && cleanupPlan !== null && lengthWeeks !== null
    ? { ...cleanupPlan, startDate: addDaysIso(cleanupPlan.wrapUpDate, -lengthWeeks * 7) }
    : cleanupPlan;
  // With a cleanup plan the month is always the wrap-up month — a stored
  // explicit month is ignored, so display can never name two different
  // months. The month joins the wrap-up rule only with exact (post-selection)
  // dates. Under pre-selection length wording the relative rule covers the
  // start and no month is shown (it would go stale).
  const planStartMonth = withCleanupPlan && cleanupPlan && !alongsideMonth ? serviceStartMonthForPlan(cleanupPlan) : null;
  const displayStartMonth = alongsideMonth ?? planStartMonth ?? (isServiceStartMonth(serviceStartMonth) ? serviceStartMonth : null);
  const showMonthLine = displayStartMonth !== null && (alongsideMonth !== null || !(withCleanupPlan && showLengthWording));
  // Alongside, the start rule already names the month: no separate month line.
  const monthLine = showMonthLine && displayStartMonth && !alongsideMonth
    ? (annual ? annualServiceStartText(displayStartMonth) : serviceStartText(displayStartMonth))
    : null;
  const monthlyStartRule = alongsideMonth
    ? monthlyAlongsideStartText(alongsideMonth, { prepaidAnnual: annual })
    : monthLine !== null && !withCleanupPlan
    ? monthLine
    : showLengthWording && wordingPlan
      ? monthlyStartLengthText({ hasCleanup: schedule.hasCleanup, plan: wordingPlan, prepaidAnnual: annual })
      : withCleanupPlan && "monthlyStartText" in schedule
        ? schedule.monthlyStartText
        : annual
          ? (schedule.hasCleanup ? ANNUAL_PREPAID_CLEANUP_START_TEXT : ANNUAL_PREPAID_START_TEXT)
          : (schedule.hasCleanup ? CLEANUP_MONTHLY_START_TEXT : NO_CLEANUP_MONTHLY_START_TEXT);
  const carryLine = remainingCreditLine(creditRemaining, creditRemainingReason);
  // recurringMonthlyTotal is already discounted on an annual term; back out the undiscounted price.
  const discountFactor = annual && annualSavingsPercent > 0 && annualSavingsPercent < 100 ? 1 - annualSavingsPercent / 100 : 1;
  const grossMonthly = Math.round(recurringMonthlyTotal / discountFactor * 100) / 100;
  const grossRecurringDueNow = Math.round(grossMonthly * schedule.prepaidMonths * 100) / 100;
  // Which month(s) today's service charge covers, e.g. " (Jan. '27)" (Tom, 2026-12-13).
  const servicePeriodLabel = (() => {
    if (!displayStartMonth) return "";
    const [year, month] = displayStartMonth.split("-").map(Number);
    const short = (offset: number) => {
      const d = new Date(Date.UTC(year, month - 1 + offset, 1));
      const name = ["Jan.", "Feb.", "March", "April", "May", "June", "July", "Aug.", "Sept.", "Oct.", "Nov.", "Dec."][d.getUTCMonth()];
      return `${name} '${String(d.getUTCFullYear()).slice(2)}`;
    };
    const months = annual ? schedule.prepaidMonths : 1;
    return months > 1 ? ` (${short(0)} to ${short(months - 1)})` : ` (${short(0)})`;
  })();
  // When the ongoing monthly charge begins: the month after whatever today's payment covers.
  const ongoingBeginsLabel = (() => {
    if (!displayStartMonth) return null;
    const [year, month] = displayStartMonth.split("-").map(Number);
    const offset = chargesServiceToday ? schedule.prepaidMonths : 0;
    const first = new Date(Date.UTC(year, month - 1 + offset, 1));
    // Client dates as "Feb. 1, 2027" (Tom, 2026-12-13): short months take a period; March to July stay whole.
    const monthName = ["Jan.", "Feb.", "March", "April", "May", "June", "July", "Aug.", "Sept.", "Oct.", "Nov.", "Dec."][first.getUTCMonth()];
    return `${monthName} ${first.getUTCDate()}, ${first.getUTCFullYear()}`;
  })();
  const annualSavings = discountFactor < 1 ? Math.round((grossRecurringDueNow - schedule.recurringDueNow) * 100) / 100 : 0;
  const requiredTotal = requiredOneTime.reduce((total, row) => total + row.price, 0);
  const migrationOneTimeTotal = migrationOneTime && Number.isFinite(migrationOneTime.price) && migrationOneTime.price > 0
    ? migrationOneTime.price
    : 0;
  const selectedOneTimeTotal = Math.max(0, Math.round((additionalOneTimeTotal - requiredTotal - migrationOneTimeTotal) * 100) / 100);
  const itemizeSelected = selectedOneTimeTotal > 0 && Boolean(selectedOneTimeItems?.length) &&
    Math.abs((selectedOneTimeItems ?? []).reduce((sum, item) => sum + item.price, 0) - selectedOneTimeTotal) < 0.005;
  const serviceRowAmount = annualSavings > 0 ? grossRecurringDueNow : schedule.recurringDueNow;
  const bankTotal = amountDueNow ?? schedule.amountDueNow;
  // Card prices per row: the premium goes on the one-time rows (service keeps its monthly price), else on service.
  const cardOf = (() => {
    const map = new Map<string, number>();
    const premium = bankDiscount && !(payChoice === "bank" && !onPayChoice) ? cardPriceCents(Math.round(bankTotal * 100)) - Math.round(bankTotal * 100) : 0;
    if (premium <= 0) return map;
    const rows: Array<[string, number]> = [
      ...(onboardingFee > 0 ? [["onboarding", onboardingFee] as [string, number]] : []),
      ...requiredOneTime.map((row) => [`required:${row.name}`, row.price] as [string, number]),
      ...(migrationOneTimeTotal > 0 ? [["migration", migrationOneTimeTotal] as [string, number]] : []),
      ...(cleanupDueNow !== null ? [["cleanup", cleanupDueNow] as [string, number]] : []),
      ...(itemizeSelected ? (selectedOneTimeItems ?? []).map((item) => [`addon:${item.name}`, item.price] as [string, number]) : selectedOneTimeTotal > 0 ? [["addons", selectedOneTimeTotal] as [string, number]] : []),
    ];
    const spread = spreadPremiumCents(rows.map(([, amount]) => Math.round(amount * 100)), premium);
    if (spread) rows.forEach(([key], index) => map.set(key, spread[index] / 100));
    else if (chargesServiceToday) map.set("service", (Math.round(serviceRowAmount * 100) + premium) / 100);
    map.set("total", (Math.round(bankTotal * 100) + premium) / 100);
    return map;
  })();
  // With a real pay choice, the rows follow it: bank picked shows the bank prices, so the rows add up
  // to the picked total (Tom, 2026-12-13). The card total itself always comes from the map.
  const card = (key: string, amount: number) =>
    key !== "total" && onPayChoice && (payChoice ?? "bank") === "bank" ? amount : cardOf.get(key) ?? amount;
  const monthlyBonuses = bonusItems.filter((item) => item.monthly);
  // Struck price above the real one in a narrow card (the payment page's side column), beside it when wide.
  // A struck price is always the same size as the price beside it (Tom, 2026-12-14).
  const STRUCK = "block text-red-600 line-through @md:mr-1.5 @md:inline";
  // Compare-at lines only month to month: on a prepaid year the discount would make the parts not add up.
  const itemizeCompare = compareItems.length > 0 && discountFactor === 1;
  const comparePaid = compareItems.reduce((total, item) => total + item.price, 0);
  const compareValue = compareItems.reduce((total, item) => total + item.value, 0);
  const showYouPay = !annual && (monthlyBonuses.length > 0 || itemizeCompare);
  const bankSavings = cardOf.has("total") ? Math.round((card("total", bankTotal) - bankTotal) * 100) / 100 : 0;
  return (
    <section aria-label="Payment plan" className={`@container ${sideBySide ? "grid gap-[clamp(0.5rem,1.6vh,1rem)] lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:items-start lg:[&>*]:order-3 lg:[&>*]:col-span-2" : totalBand ? "space-y-[clamp(0.5rem,1.6vh,1rem)]" : "space-y-4"} text-base text-slate-700`}>
      {/* Due today first, then ongoing service with its start date in the header (Tom, 2026-12-13).
          Each in its own bordered box (Tom, 2026-12-14). */}
      <div className={`overflow-hidden rounded-xl border border-slate-300 bg-slate-50 p-4 ${sideBySide ? "lg:order-2! lg:col-span-1!" : ""}`}>
        <p className="-mx-4 -mt-4 rounded-t-xl bg-slate-200 px-4 py-2 text-sm font-bold uppercase tracking-wide text-slate-700">Due today</p>
        <dl className={totalBand ? "mt-[clamp(0.375rem,1.2vh,0.75rem)] space-y-[clamp(0.375rem,1.2vh,0.75rem)]" : "mt-3 space-y-3"}>
          {/* Same order as the card above (Tom, 2026-12-08): onboarding, catch-up and one-time add-ons, then service. */}
          {onboardingFee > 0 ? (
            <div className="flex justify-between gap-3"><dt>{"Onboarding"}</dt><dd>{fmt(card("onboarding", onboardingFee))}</dd></div>
          ) : (
            // Plain row like the others: red struck fee, then $0.00 (Tom, 2026-12-13; was "Waived").
            <div className="flex justify-between gap-3">
              <dt>Onboarding{onboardingWaiverLabel ? <> <span className="text-sm font-semibold text-emerald-700">· {onboardingWaiverLabel}</span></> : null}</dt>
              <dd className="shrink-0 text-right">{originalOnboardingFee && originalOnboardingFee > 0 ? <span className="mr-1.5 text-red-600 line-through">{fmt(originalOnboardingFee)}</span> : null}<span className="font-semibold text-emerald-700">{fmt(0)}</span></dd>
            </div>
          )}
          {requiredOneTime.map((row) => <div key={row.name} className="flex justify-between gap-3"><dt>{row.name}</dt><dd>{fmt(card(`required:${row.name}`, row.price))}</dd></div>)}
          {migrationOneTimeTotal > 0 && migrationOneTime ? <div className="flex justify-between gap-3"><dt>{migrationOneTime.name}</dt><dd>{fmt(card("migration", migrationOneTime.price))}</dd></div> : null}
          {cleanupDueNow !== null ? (
            (() => {
              // Laid out like the card's catch-up row (Tom, 2026-12-08): name and prices,
              // then the spelled-out period. The discount tag shows on the card only.
              const label = cleanupLabel?.trim() || "Catch-up";
              const { name, period } = splitCatchUpLabel(label);
              return (
                <div>
                  <div className="flex justify-between gap-3">
                    <dt>{name}</dt>
                    <dd className="text-right">
                      {activeCleanupDiscount ? <span className="mr-1.5 text-red-600 line-through">{fmt(discountedCleanup.gross)}</span> : null}
                      {fmt(card("cleanup", cleanupDueNow))}
                    </dd>
                  </div>
                  {period ? <p className="text-sm text-slate-500">{period}</p> : null}
                </div>
              );
            })()
          ) : null}
          {itemizeSelected
            ? (selectedOneTimeItems ?? []).map((item) => <div key={item.name} className="flex justify-between gap-3"><dt>{item.name}</dt><dd>{fmt(card(`addon:${item.name}`, item.price))}</dd></div>)
            : selectedOneTimeTotal > 0 ? <div className="flex justify-between gap-3"><dt>Selected one-time add-ons</dt><dd>{fmt(card("addons", selectedOneTimeTotal))}</dd></div> : null}
          {chargesServiceToday ? <div className="flex justify-between gap-3"><dt>{annual ? `${schedule.prepaidMonths} months of service${servicePeriodLabel}` : `First month of service${servicePeriodLabel}`}</dt><dd>{fmt(card("service", serviceRowAmount))}</dd></div> : null}
          {chargesServiceToday && annualSavings > 0 ? <div className="flex justify-between gap-3 rounded bg-emerald-100 px-2 py-1 text-emerald-800"><dt>{`12-month agreement savings (${annualSavingsPercent}%)`}</dt><dd>{`-${fmt(annualSavings)}`}</dd></div> : null}
          {schedule.creditApplied > 0 ? <div className="flex justify-between gap-3 rounded bg-emerald-100 px-2 py-1 text-emerald-800"><dt>{creditLabel}</dt><dd>{`-${fmt(schedule.creditApplied)}`}</dd></div> : null}
          {totalBand && bankSavings > 0 ? (
            onPayChoice ? (
              // Real choice: bank first and preselected; the picked one is filled with a check.
              <div role="radiogroup" aria-label="How would you like to pay?" className={`!mt-[clamp(0.5rem,1.6vh,1rem)] grid gap-3 ${sideBySide ? "" : "grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))]"}`}>
                {/* Both picked states are slate, so the green Continue button below stays the one
                    thing to press (Tom, 2026-12-14; bank was green). */}
                {([
                  ["bank", "Bank transfer (ACH)", `Save 3% · ${fmt(bankSavings)}`, bankTotal, PAY_CHOICE_PICKED],
                  ["card", "Credit or debit card", "Card price", card("total", bankTotal), PAY_CHOICE_PICKED],
                ] as const).map(([method, title, note, amount, filled]) => {
                  const picked = (payChoice ?? "bank") === method;
                  return (
                    <button
                      key={method}
                      type="button"
                      role="radio"
                      aria-checked={picked}
                      onClick={() => onPayChoice(method)}
                      className={`flex items-center justify-between gap-3 rounded-lg border-2 px-4 py-[clamp(0.5rem,1.4vh,0.75rem)] text-left font-bold transition ${picked ? "shadow-md" : "border-slate-300 bg-white text-slate-700 hover:border-slate-500"}`}
                      style={picked ? filled : undefined}
                    >
                      <span className="flex items-center gap-2.5">
                        <span aria-hidden="true" className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 ${picked ? "border-white bg-white" : "border-slate-400"}`}>
                          {picked ? <Check className="h-4 w-4" strokeWidth={3} style={{ color: filled.backgroundColor }} /> : null}
                        </span>
                        <span className="whitespace-nowrap text-base leading-tight">{title}<span className={`block text-sm font-semibold ${picked ? "opacity-90" : method === "bank" ? "text-emerald-700" : "text-slate-500"}`}>{note}</span></span>
                      </span>
                      <span className="whitespace-nowrap text-[clamp(1.25rem,3vh,1.5rem)] leading-tight">{fmt(amount)}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
            <div className="!mt-[clamp(0.5rem,1.6vh,1rem)] grid grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))] gap-3">
              <div className="flex items-center justify-between gap-3 rounded-lg border-2 px-4 py-[clamp(0.5rem,1.4vh,0.75rem)] font-bold" style={{ backgroundColor: totalBand.background, borderColor: totalBand.background, color: totalBand.foreground }}>
                <dt className="whitespace-nowrap text-base leading-tight">Credit or debit card</dt>
                <dd className="text-[clamp(1.25rem,3vh,1.5rem)] leading-tight">{fmt(card("total", bankTotal))}</dd>
              </div>
              <div className="flex items-center justify-between gap-3 rounded-lg border-2 border-emerald-600 bg-emerald-50 px-4 py-[clamp(0.5rem,1.4vh,0.75rem)] font-bold text-emerald-900">
                <dt className="whitespace-nowrap text-base leading-tight">Bank transfer (ACH)<span className="block text-sm font-semibold text-emerald-700">Save 3% · {fmt(bankSavings)}</span></dt>
                <dd className="text-[clamp(1.25rem,3vh,1.5rem)] leading-tight">{fmt(bankTotal)}</dd>
              </div>
            </div>
            )
          ) : totalBand ? (
            <div className="!mt-4 flex items-center justify-between gap-3 rounded-lg px-4 py-3 font-bold" style={{ backgroundColor: totalBand.background, color: totalBand.foreground }}>
              <dt className="text-base">Total due today</dt>
              <dd className="text-2xl leading-8">{fmt(card("total", bankTotal))}</dd>
            </div>
          ) : (
            <div className="flex justify-between gap-3 border-t border-slate-200 pt-2 font-bold"><dt>{bankSavings > 0 ? "Total due today by card" : bankDiscount && payChoice === "bank" && !onPayChoice ? "Total due today by bank transfer (ACH)" : "Total due today"}</dt><dd>{fmt(card("total", bankTotal))}</dd></div>
          )}
          {bankSavings > 0 && !totalBand ? (
            <div className="!mt-2 flex items-center justify-between gap-3 rounded-lg border-2 border-emerald-600 bg-emerald-50 px-4 py-3 font-bold text-emerald-900">
              <dt className="text-base"><span className="whitespace-nowrap">Bank transfer (ACH)</span><span className="block text-sm font-semibold text-emerald-700">Save 3% · {fmt(bankSavings)}</span></dt>
              <dd className="text-2xl leading-8">{fmt(bankTotal)}</dd>
            </div>
          ) : null}
        </dl>
        {carryLine ? <p className="mt-2 text-xs leading-5 text-slate-600">{carryLine}</p> : null}
      </div>
      <div className={`overflow-hidden rounded-xl border border-slate-300 bg-slate-50 p-4 ${sideBySide ? "lg:order-1! lg:col-span-1!" : ""}`}>
        <p className="-mx-4 -mt-4 rounded-t-xl bg-slate-200 px-4 py-2 text-sm font-bold uppercase tracking-wide text-slate-700">Ongoing service{ongoingBeginsLabel ? <span className="font-semibold normal-case tracking-normal"> · starting {ongoingBeginsLabel}</span> : null}</p>
        <dl className={totalBand ? "mt-[clamp(0.375rem,1.2vh,0.75rem)] space-y-2" : "mt-3 space-y-2"}>
          <div className="flex justify-between gap-3">
            <dt>Monthly service</dt>
            <dd>{discountFactor < 1 ? <span className="mr-1.5 text-red-600 line-through">{fmt(grossMonthly)}</span> : null}{fmt(itemizeCompare ? recurringMonthlyTotal - comparePaid : recurringMonthlyTotal)}/month</dd>
          </div>
          {/* Every line with an amount, struck price then what they pay, $0.00 for included bonuses (Tom, 2026-12-13). */}
          {itemizeCompare ? compareItems.map((item) => (
            <div key={item.name} className="flex justify-between gap-3">
              <dt>{item.name}</dt>
              <dd className="shrink-0 text-right">{item.value > item.price ? <span className={STRUCK}>{fmt(item.value)}/month</span> : null}{fmt(item.price)}/month</dd>
            </div>
          )) : null}
          {monthlyBonuses.map((item) => (
            <div key={item.name} className="flex justify-between gap-3">
              <dt>{item.name} <span className="text-sm font-semibold text-emerald-700">· bonus</span></dt>
              <dd className="shrink-0 text-right"><span className={STRUCK}>{fmt(item.value)}/month</span><span className="font-semibold text-emerald-700">{fmt(0)}/month</span></dd>
            </div>
          ))}
          {showYouPay ? (
            // Says what and when, on one line (Tom, 2026-12-14: "You pay" left them asking "pay what? pay now?").
            <div className="flex items-baseline justify-between gap-3 border-t border-slate-300 pt-2 font-bold text-slate-900">
              <dt>{ongoingBeginsLabel ? `Your monthly cost from ${ongoingBeginsLabel}` : "Your monthly cost"}</dt>
              <dd className="shrink-0 text-right text-lg"><span className={`${STRUCK} font-semibold`}>{fmt(recurringMonthlyTotal + monthlyBonuses.reduce((total, item) => total + item.value, 0) + (itemizeCompare ? compareValue - comparePaid : 0))}/month</span>{fmt(recurringMonthlyTotal)}/month</dd>
            </div>
          ) : null}
          {annual ? <div className="flex justify-between gap-3"><dt>{fmt(recurringMonthlyTotal)} × 12 months</dt><dd>{fmt(schedule.annualTotal)}</dd></div> : null}
          {(totalBand || showYouPay) && !annual ? null : (
            <div className="flex justify-between gap-3 border-t border-slate-200 pt-2 font-bold">
              <dt>{annual ? "Total for 12 months" : "Total per month"}</dt>
              <dd>{annual ? fmt(schedule.annualTotal) : `${fmt(recurringMonthlyTotal)}/month`}</dd>
            </div>
          )}
        </dl>
        {annual && chargesServiceToday ? <p className="mt-2 text-sm text-slate-600">12-month commitment, paid in full today. Excludes onboarding, cleanup, and one-time add-ons.</p> : null}
        {annual && !chargesServiceToday ? <p className="mt-2 text-sm text-slate-600">12-month commitment, not due today. Billed when monthly service begins after cleanup is complete. Excludes onboarding, cleanup, and one-time add-ons.</p> : null}
      </div>
      {/* Tom, 2026-12-07: a catch-up paid at signing shows only on the Due today list. */}
      {cleanupDueNow === null && schedule.hasCleanup ? (
        <div className="rounded-xl border border-slate-200 p-4">
          <p className="font-semibold">Estimated cleanup — later</p>
          <p className="mt-2">{cleanupMonths} {cleanupMonths === 1 ? "month" : "months"} × {fmt(cleanupMonthlyRate)}/month = <strong>{fmt(schedule.cleanupTotal)}</strong></p>
          {cleanupComplexityAdd > 0 ? <p className="mt-1">Complexity adjustment: {fmt(cleanupComplexityAdd)}</p> : null}
          {cleanupComplexityAdd > 0 && !activeCleanupDiscount ? <p className="mt-1">Estimated cleanup total: <strong>{fmt(schedule.cleanupTotal + cleanupComplexityAdd)}</strong></p> : null}
          {activeCleanupDiscount ? (
            <>
              <p className="mt-1">{`${activeCleanupDiscount.label} (${formatCleanupDiscountPercent(activeCleanupDiscount.percent)}% off): -${fmt(discountedCleanup.discount)}`}</p>
              <p className="mt-1">
                Estimated cleanup total:{" "}
                <span className="mr-1 text-red-600 line-through">{fmt(discountedCleanup.gross)}</span>
                <strong>{fmt(discountedCleanup.net)}</strong>
                <span className="ml-1.5 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-800">{cleanupDiscountTag(activeCleanupDiscount)}</span>
              </p>
            </>
          ) : null}
          <p className="mt-2 text-xs leading-5 text-slate-600">Estimate only. Final scope, price, and payment milestones require your approval after discovery. Not charged today.</p>
          {withCleanupPlan && wordingPlan ? (
            <div className="mt-3 border-t border-slate-200 pt-3 text-xs leading-5 text-slate-600">
              <CleanupTermsBlock
                plan={wordingPlan}
                installments={planInstallments}
                monthlyRate={recurringMonthlyTotal}
                brandName={brandName}
                annual={annual}
                isEstimate={cleanupIsEstimate}
                dateWording={showLengthWording ? "length" : "exact"}
                mentionFileFee={mentionFileFee}
                alongsideStartMonth={alongsideMonth}
              />
            </div>
          ) : null}
        </div>
      ) : null}
      {showStages ? (
        <div className="rounded-xl border border-slate-200 p-4">
          <h3 className="font-semibold">What happens next</h3>
          <ol className="mt-3 list-decimal space-y-3 pl-5 text-sm leading-6">
            <li><strong>Onboarding.</strong> After payment clears (or is waived), provide account access and required records. We confirm readiness and the service schedule.</li>
            {cleanupDueNow !== null
              ? <li><strong>Cleanup delivery.</strong> {CLEANUP_PAID_AT_SIGNING_TEXT}</li>
              : schedule.hasCleanup ? <li><strong>Cleanup approval and delivery.</strong> {CLEANUP_APPROVAL_TEXT}</li> : null}
            <li><strong>Monthly bookkeeping.</strong> {monthlyStartRule}</li>
          </ol>
        </div>
      ) : null}
    </section>
  );
}
