import {
  ANNUAL_PREPAID_CLEANUP_START_TEXT, ANNUAL_PREPAID_START_TEXT,
  CLEANUP_APPROVAL_TEXT, CLEANUP_MONTHLY_START_TEXT, CLEANUP_PAID_AT_SIGNING_TEXT, NO_CLEANUP_MONTHLY_START_TEXT,
} from "@/lib/quotes/paymentSchedule";
import {
  buildCleanupInstallments,
  cleanupExtensionClauseText,
  cleanupPaymentPlanText,
  cleanupWrapUpLengthText,
  cleanupWrapUpText,
  monthlyStartLengthText,
  monthlyStartText,
  readCleanupInstallments,
  readCleanupPlan,
} from "@/lib/quotes/cleanupPlan";
import {
  annualServiceStartText,
  firstMonthFullText,
  isServiceStartMonth,
  monthlyAlongsideStartText,
  serviceStartMonthForPlan,
  serviceStartText,
} from "@/lib/quotes/serviceStart";
import { creditAppliedLabel, remainingCreditLine } from "@/lib/quotes/serviceStartDisplay";
import { cardPrice } from "@/lib/stripe/bankDiscount";
import { cleanupDiscountedTotalText, readCleanupDiscount } from "@/lib/quotes/cleanupDiscount";
import type { CleanupInstallment, CleanupPlan } from "@/lib/quotes/cleanupPlan";
// The one strict Spec 04 validators live in cleanupPlan and are shared with
// the checkout parser (and through it the receipt); re-exported here so
// agreement callers keep their import site.
const CLEANUP_PERIOD_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "2026-1-11" (a stored period key) -> "January–November 2026"; anything else passes through (Tom, 2026-12-08). */
export function formatCleanupPeriodKey(key: string): string {
  const match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(key.trim());
  if (!match) return key;
  const [, year, start, end] = match;
  const first = CLEANUP_PERIOD_MONTHS[Number(start) - 1];
  const last = CLEANUP_PERIOD_MONTHS[Number(end) - 1];
  if (!first || !last) return key;
  return first === last ? `${first} ${year}` : `${first}–${last} ${year}`;
}

export { readCleanupInstallments, readCleanupPlan };
import { volumeClauseText, type AccountBasis } from "@/lib/quotes/accountInventory";
import type { CompanyBundleFeeLine } from "@/lib/quotes/companyBundle";

const DIVIDER = "─".repeat(62);

/** The $150 file-maintenance sentence in the default agreement template. */
export const FILE_MAINTENANCE_SENTENCE =
  "$150/month file-maintenance fee applies to keep the engagement open.";

/**
 * Whether an agreement text charges the $150 file-maintenance fee — the
 * same detection the template renderer uses to decide between naming the
 * fee and generic wording in the extension clause. Proposal surfaces that
 * quote the clause (terms blocks) reuse this so they never dangle.
 */
export function agreementMentionsFileFee(agreementText: string): boolean {
  return agreementText.includes(FILE_MAINTENANCE_SENTENCE);
}

/** Appended to the $150 file-maintenance bullet only when a cleanup plan exists. */
export const FILE_MAINTENANCE_NO_STACKING_SENTENCE =
  "Once the wrap-up date has passed, the extension rate in the Cleanup Wrap-Up and Extension clause replaces this fee for that month; the two never apply to the same month.";

/**
 * Appended to the $150 file-maintenance bullet instead of the no-stacking
 * sentence when monthly service runs alongside the cleanup.
 */
export const FILE_MAINTENANCE_ALONGSIDE_SENTENCE =
  "While monthly service is running, this fee is not charged; the two never apply to the same month.";

export const DEFAULT_AGREEMENT_TEMPLATE_KEY = "bookkeeping-services";
export const DEFAULT_AGREEMENT_TEMPLATE_NAME = "Bookkeeping Services Agreement";

export const AGREEMENT_TEMPLATE_TOKENS = [
  "{{brandName}}",
  "{{clientName}}",
  "{{contactLine}}",
  "{{date}}",
  "{{engagementType}}",
  "{{packageName}}",
  "{{scopeOfWork}}",
  "{{feeStructure}}",
  "{{volumeClause}}",
] as const;

export const DEFAULT_BOOKKEEPING_AGREEMENT_TEMPLATE = `BOOKKEEPING SERVICES AGREEMENT
${DIVIDER}

Client:           {{clientName}}
{{contactLine}}
Date:             {{date}}
Engagement:       {{engagementType}}
Package:          {{packageName}}


SCOPE OF WORK
${DIVIDER}

{{scopeOfWork}}


FEE STRUCTURE
${DIVIDER}

{{feeStructure}}


DOCUMENT SUBMISSION TIMELINE
${DIVIDER}

Onboarding work begins once the engagement fee has been paid and required documents have been received.

  • Documents are due within 10 business days of the engagement fee clearing.
  • If documents are not received within that window, {{brandName}} cannot guarantee the client's place in the active work queue. The engagement will be rescheduled behind clients who are ready to proceed.
  • If documents are not received within 30 days of payment, a $150/month file-maintenance fee applies to keep the engagement open.
  • If documents are not received within 60 days of payment, the engagement will be placed on hold. Scope and pricing will be reconfirmed before work resumes.
  • The engagement fee is fully earned upon signing and is non-refundable regardless of how long document submission takes.


EXCLUSIONS
${DIVIDER}

The following services are not included in this engagement unless separately agreed in writing:

  • Tax preparation, tax planning, or tax filing of any kind
  • CPA, enrolled agent, or licensed tax preparer services
  • Payroll processing (unless separately agreed in writing)
  • Financial statements intended for bank loan applications, audits, or regulatory filings (unless separately agreed in writing)
  • Legal, compliance, or regulatory advice
  • Business consulting beyond the scope of bookkeeping
  • Forensic accounting or fraud investigation


TERMS AND CONDITIONS
${DIVIDER}

1. Confidentiality
All client financial information provided to {{brandName}} will be kept strictly confidential and will not be shared with third parties except as required by law or with written consent from the client.

2. Electronic Communications
{{brandName}} may communicate with the client by email or other electronic means. The client is responsible for keeping its own email accounts, passwords, and devices secure, and {{brandName}} may rely on instructions received from an account the client has identified as its own unless {{brandName}} has reason to believe the communication is not genuine.

3. Client Cooperation
This engagement depends on the client providing complete, accurate, and timely information and records. {{brandName}} is not responsible for errors, omissions, or delays resulting from incomplete or inaccurate information provided by the client.

4. Unanticipated and Out-of-Scope Services
Only the services described in this agreement are included. If an unanticipated need arises, {{brandName}} will provide a separate quote before performing that work. That work will begin only after the client agrees to the pricing and provides signed authorization.

5. Client Responsibilities
The client is responsible for providing accurate, complete records and information, and for making relevant staff and documents available to {{brandName}} as needed to complete the engagement. Final business decisions remain the client's.

6. Ownership of Documents
Original documents provided during this engagement remain the property of the client. {{brandName}} may retain copies of client documents for its own records.

7. Proprietary Materials
The templates, checklists, workflows, and other materials {{brandName}} uses to deliver its services remain {{brandName}}'s property. The client may use materials provided during the engagement for its own internal recordkeeping but may not copy, resell, or share them with a third party without {{brandName}}'s written consent.

8. Record Retention and Third-Party Platforms
{{brandName}} may use third-party or cloud-based platforms for bookkeeping, file storage, and service delivery. The client remains responsible for maintaining its own copies of original documents. {{brandName}} retains engagement records for active clients for the duration of the engagement and for seven (7) years following termination.

9. Termination
Either party may terminate this agreement with seven (7) days written notice. All fees for work completed through the termination date are due upon termination, and any deposit or prepayment on file will be applied against amounts owed as of that date.

10. Payment Terms and Delinquent Accounts
Invoices are due upon receipt unless other terms are agreed to in writing. {{brandName}} may pause work on any engagement with a delinquent invoice until the account is brought current. The client agrees to reimburse {{brandName}} for reasonable collection costs incurred in collecting a delinquent balance.

11. Retainers
{{brandName}} may request a retainer before starting services. Retainer funds are held and applied against future invoices. If the engagement ends with a balance remaining, {{brandName}} will refund the balance within sixty (60) days of termination or upon the client's request, whichever is sooner.

12. Service and Price Guarantee
If the client is dissatisfied with services performed, the client should notify {{brandName}} promptly so it can be addressed, which may include correcting the work, adjusting pricing, or issuing a partial or full credit at {{brandName}}'s discretion.

13. Indemnification
The client agrees to indemnify and hold {{brandName}} harmless from claims, damages, or costs arising out of inaccurate or incomplete information provided by the client, or out of the client's business operations, except to the extent such claims arise from {{brandName}}'s gross negligence or willful misconduct.

14. Limitation of Liability
{{brandName}}'s liability under this agreement is limited to the fees paid under this agreement. {{brandName}} is not liable for tax, legal, audit, or financial outcomes based on the work product of this engagement.

15. Governing Law, Venue, and Attorneys' Fees
This agreement is governed by the laws of the State of Texas. Any action related to this agreement must be brought in the state or federal courts located in Montgomery County, Texas, and both parties consent to the jurisdiction of those courts. The prevailing party in any such action is entitled to recover its reasonable attorneys' fees and court costs.

16. Entire Agreement
This agreement, together with any schedules or exhibits referenced in it, constitutes the entire agreement between the parties and supersedes all prior discussions, understandings, or agreements relating to this engagement.

17. Severability
If any provision of this agreement is found to be invalid or unenforceable, the remaining provisions will remain in full force and effect.

18. Electronic Signature
The client agrees that signing this agreement electronically has the same legal effect as a handwritten signature.


SIGNATURE
${DIVIDER}

By signing below, the client confirms they have read, understood, and agreed to the terms of this agreement.

Business: {{clientName}}
Date: {{date}}`;

export type AgreementRenderInput = {
  brandName: string;
  clientName: string;
  primaryContactName?: string | null;
  primaryContactEmail?: string | null;
  selectedTierLabel?: string | null;
  onboardingFee?: number | null;
  hasCleanup?: boolean;
  recurringMonthlyTotal?: number | null;
  cleanupTotal?: number | null;
  amountDueNow?: number | null;
  creditApplied?: number | null;
  agreementTerm?: "month-to-month" | "12-month" | null;
  selectedCleanupPeriods?: string[];
  selectedAdditionalOptionNames?: string[];
  paymentScheduleVersion?: 2;
  cleanupMonths?: number;
  cleanupMonthlyRate?: number;
  additionalOneTimeTotal?: number;
  /** Required one-time services (already inside additionalOneTimeTotal), listed by name rather than as selected add-ons. */
  requiredOneTime?: { name: string; price: number }[];
  includedServices?: { name: string; description: string }[];
  /**
   * Spec 02 company bundle fee lines (companyBundleFeeLines output). When
   * present and non-empty, the fee structure lists one line per company plus
   * the locations and setup lines, and the monthly total equals the bundle
   * monthly. Absent (or empty) renders byte-identical to today. Grouping
   * keys on the structured `kind`, never on the label text.
   */
  companyFeeLines?: CompanyBundleFeeLine[];
  volumeMonthlyTotal?: number | null;
  volumeBasis?: AccountBasis | null;
  /** Fixed-fee bookkeeping defaults to including the clause; hourly callers must opt out. */
  includeVolumeClause?: boolean;
  /**
   * Pre-selection staff preview shows the cleanup length instead of the
   * wrap-up calendar date, which would go stale before the client selects.
   * The server agreement route (stored checkout plan) never passes this, so
   * signed text keeps the exact dates. Defaults to "exact".
   */
  wrapUpDateWording?: "exact" | "length";
  /**
   * Spec 04 cleanup plan snapshot (stored checkout `cleanupPlan`). When
   * present with hasCleanup, the scope uses the fixed wrap-up start rule,
   * the fee line names the payment plan, and a "Cleanup Wrap-Up and
   * Extension" clause is inserted. Absent renders byte-identical to today.
   */
  cleanupPlan?: CleanupPlan | null;
  /** Stored checkout `cleanupInstallments`; derived from the plan when absent. */
  cleanupInstallments?: CleanupInstallment[] | null;
  /**
   * Spec 03 complexity cleanup weight inside `cleanupTotal`, stored on the
   * checkout. When positive, the fee line itemizes it so the months × rate
   * equation adds up to the displayed total. Absent renders as today.
   */
  complexityCleanupAdd?: number | null;
  /**
   * Per-offer cleanup discount (stored checkout `cleanupDiscountPercent` /
   * `cleanupDiscountLabel`, Tom 2026-12-05). `cleanupTotal` is then the net
   * estimate; the staged fee line shows the original, the discount and the
   * net. `cleanupTotalBeforeDiscount` is the frozen pre-discount total
   * (derived from months × rate + complexity add when absent). 0 or absent
   * renders byte-identical to today.
   */
  cleanupDiscountPercent?: number | null;
  cleanupDiscountLabel?: string | null;
  cleanupTotalBeforeDiscount?: number | null;
  /**
   * Monthly service rate billed by the extension clause. Falls back to
   * recurringMonthlyTotal so callers that only know the monthly total
   * still render the right rate.
   */
  monthlyRate?: number | null;
  /**
   * Spec 06 service start month ("YYYY-MM"). When valid on a staged (v2)
   * agreement it replaces the "confirmed during onboarding" start sentence
   * and adds the full-first-month line; with a cleanup plan the wrap-up
   * rule stays and the month line joins it (same month, exact wording
   * only — pre-selection length wording shows no month). Absent or junk
   * renders byte-identical to today.
   */
  serviceStartMonth?: string | null;
  /**
   * Monthly service runs alongside the cleanup from `serviceStartMonth`
   * (stored checkout `monthlyAlongsideCleanup`, Tom 2026-12-05). On a staged
   * cleanup agreement with a valid month: the first month (or prepaid year)
   * is listed as due today, the start rule names the month, and a late
   * wrap-up bills nothing beyond the running monthly service. Absent renders
   * byte-identical to today.
   */
  monthlyAlongsideCleanup?: boolean | null;
  /**
   * The net cleanup is inside `amountDueNow` (stored checkout
   * `cleanupPaidAtSigning`, Tom 2026-12-07). On a staged cleanup agreement
   * the cleanup line says it is paid at signing and no installment plan is
   * printed. Absent renders the older "not due today" terms.
   */
  cleanupPaidAtSigning?: boolean | null;
  /** Client-readable reason for the applied credit; the default label when absent. */
  firstPaymentCreditReason?: string | null;
  /**
   * Remainder of the first-payment credit for the next invoice, with its
   * reason. Shown as its own fee line only when above zero (legacy: absent).
   */
  creditRemaining?: number | null;
  creditRemainingReason?: string | null;
  date?: Date;
};

function formatCurrency(value: number) {
  return value.toLocaleString("en-US", { style: "currency", currency: "USD" });
}

/**
 * Insert a numbered clause after the first heading matching one of the
 * anchor titles, renumbering every later clause. Anchor titles are tried
 * in order (e.g. a wrap-up clause goes after "Pricing Changes" when
 * present, else after "Service and Price Guarantee"). Returns null when no
 * anchor heading exists so the caller can append the same fallback block.
 */
function insertNumberedClauseAfter(
  rendered: string,
  anchorTitles: [string, ...string[]],
  clauseTitle: string,
  clauseBody: string,
): string | null {
  for (const anchorTitle of anchorTitles) {
    const escaped = anchorTitle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const heading = new RegExp(`^(\\d+)\\.[ \\t]+${escaped}[ \\t]*$`, "m").exec(rendered);
    if (!heading) continue;
    const anchorNumber = Number(heading[1]);
    const afterHeading = rendered.slice(heading.index + heading[0].length);
    const nextHeading = /^(\d+)\.[ \t]+/m.exec(afterHeading);
    const insertAt = nextHeading
      ? heading.index + heading[0].length + nextHeading.index
      : rendered.length;
    const head = rendered.slice(0, insertAt).replace(/\s+$/, "");
    const tail = rendered
      .slice(insertAt)
      .replace(/^(\d+)\. /gm, (line, number: string) => (
        Number(number) > anchorNumber ? `${Number(number) + 1}. ` : line
      ));
    const tailText = tail.replace(/^\s+/, "");
    const clause = `${anchorNumber + 1}. ${clauseTitle}\n${clauseBody}`;
    return tailText ? `${head}\n\n${clause}\n\n${tailText}` : `${head}\n\n${clause}`;
  }
  return null;
}

export function renderAgreementTemplate(template: string, input: AgreementRenderInput) {
  const date = (input.date ?? new Date()).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
  const contactLine = input.primaryContactName
    ? `Contact:          ${input.primaryContactName}${input.primaryContactEmail ? ` | ${input.primaryContactEmail}` : ""}`
    : input.primaryContactEmail
      ? `Contact:          ${input.primaryContactEmail}`
      : "";
  const packageName = input.selectedTierLabel
    ? `${input.selectedTierLabel} package`
    : "Selected bookkeeping package";
  const staged = input.paymentScheduleVersion === 2;
  // Spec 04: only a valid stored plan with cleanup changes anything; every
  // other input renders byte-identical to today.
  const cleanupPlan = input.hasCleanup ? readCleanupPlan(input.cleanupPlan) : null;
  const monthlyRate = typeof input.monthlyRate === "number" && Number.isFinite(input.monthlyRate) && input.monthlyRate >= 0
    ? input.monthlyRate
    : null;
  const extensionRate = monthlyRate ?? (typeof input.recurringMonthlyTotal === "number" && Number.isFinite(input.recurringMonthlyTotal)
    ? Math.max(0, input.recurringMonthlyTotal)
    : 0);
  const cleanupInstallments = cleanupPlan
    ? readCleanupInstallments(input.cleanupInstallments)
      ?? buildCleanupInstallments(Math.round((input.cleanupTotal ?? 0) * 100), cleanupPlan)
    : null;
  const companyFeeLines = (input.companyFeeLines ?? []).filter(
    (line): line is CompanyBundleFeeLine =>
      !!line &&
      typeof line === "object" &&
      typeof (line as CompanyBundleFeeLine).label === "string" &&
      typeof (line as CompanyBundleFeeLine).amount === "number" &&
      typeof (line as CompanyBundleFeeLine).companyName === "string" &&
      typeof (line as CompanyBundleFeeLine).kind === "string",
  );
  // Group by the structured kind (never by label text): monthly kinds roll
  // into the monthly total; everything else lists as a one-time line. An
  // unknown kind falls back to its cadence so forward-compatible lines still
  // land on the right side.
  const isMonthlyLine = (line: CompanyBundleFeeLine) =>
    line.kind === "company-monthly" || line.kind === "tag" || line.kind === "locations" ||
    (line.kind !== "setup" && line.kind !== "migration" && line.cadence === "monthly");
  const companyMonthlyLines = companyFeeLines.filter(isMonthlyLine);
  const companyOneTimeLines = companyFeeLines.filter((line) => !isMonthlyLine(line));
  const companyMonthlyTotal = companyMonthlyLines.reduce((total, line) => total + line.amount, 0);
  const requiredOneTimeTotal = (input.requiredOneTime ?? []).reduce((total, row) => total + row.price, 0);
  // One rule for bundle setup, shared with checkout: checkout's
  // additionalOneTimeTotal already carries the setup charges (due today), and
  // they are itemized exactly once through the companyFeeLines setup lines
  // above — never again through the Selected One-Time Add-ons line.
  const companyOneTimeTotal = companyOneTimeLines.reduce((total, line) => total + line.amount, 0);
  const selectedOneTimeTotal = Math.max(0, Math.round(((input.additionalOneTimeTotal ?? 0) - requiredOneTimeTotal - companyOneTimeTotal) * 100) / 100);
  // Tom, 2026-12-07: the selected cleanup is charged with today's payment.
  const cleanupPaidAtSigning = staged && input.hasCleanup && input.cleanupPaidAtSigning === true;
  const engagementType = cleanupPaidAtSigning
    ? "Onboarding + Discovery; Cleanup and Monthly Bookkeeping"
    : staged && input.hasCleanup
    ? "Onboarding + Discovery; Estimated Cleanup and Monthly Bookkeeping"
    : input.hasCleanup
    ? "Historical Cleanup + Monthly Bookkeeping"
    : "Monthly Bookkeeping";
  // Spec 06: a valid start month on a staged agreement replaces the
  // "confirmed during onboarding" start sentence. With a cleanup plan the
  // month is always the wrap-up month — a stored explicit month is ignored,
  // so the signed text can never name two different months — and the month
  // line joins the wrap-up rule (annual variant on a 12-month term, matching
  // the proposal payment plan). Under pre-selection length wording no month
  // is shown at all. Absent or junk renders byte-identical to today.
  // Monthly alongside cleanup: the explicit month wins over the wrap-up
  // month, and (being a fixed staff date, never a stale default) it shows
  // under length wording too.
  const alongsideStartMonth = staged && input.hasCleanup && input.monthlyAlongsideCleanup === true
    && isServiceStartMonth(input.serviceStartMonth)
    ? input.serviceStartMonth
    : null;
  const planStartMonth = cleanupPlan ? serviceStartMonthForPlan(cleanupPlan) : null;
  const displayStartMonth = !staged ? null
    : alongsideStartMonth ?? planStartMonth ?? (isServiceStartMonth(input.serviceStartMonth) ? input.serviceStartMonth : null);
  const showStartMonth = displayStartMonth !== null && (alongsideStartMonth !== null || input.wrapUpDateWording !== "length");
  const termStartText = input.agreementTerm === "12-month" ? annualServiceStartText : serviceStartText;
  const ongoingStartText = alongsideStartMonth
    ? monthlyAlongsideStartText(alongsideStartMonth, { prepaidAnnual: input.agreementTerm === "12-month" })
    : cleanupPlan
    ? input.wrapUpDateWording === "length"
      ? monthlyStartLengthText({ hasCleanup: true, plan: cleanupPlan, prepaidAnnual: input.agreementTerm === "12-month" })
      : `${monthlyStartText({ hasCleanup: true, plan: cleanupPlan, prepaidAnnual: input.agreementTerm === "12-month" })}${showStartMonth && displayStartMonth ? ` ${termStartText(displayStartMonth)}` : ""}`
    : showStartMonth && displayStartMonth
      ? termStartText(displayStartMonth)
      : input.agreementTerm === "12-month"
        ? (input.hasCleanup ? ANNUAL_PREPAID_CLEANUP_START_TEXT : ANNUAL_PREPAID_START_TEXT)
        : (input.hasCleanup ? CLEANUP_MONTHLY_START_TEXT : NO_CLEANUP_MONTHLY_START_TEXT);
  const scopeLines = [
    `${input.brandName} will provide the ${packageName} for ${input.clientName}.`,
    cleanupPaidAtSigning && alongsideStartMonth
      ? `This initial payment covers onboarding and discovery, the selected historical cleanup in full, ${input.agreementTerm === "12-month" ? "your first 12 months" : "your first month"} of monthly service, plus any separately selected one-time add-ons.`
      : cleanupPaidAtSigning
      ? "This initial payment covers onboarding and discovery and the selected historical cleanup in full, plus any separately selected one-time add-ons."
      : staged && input.hasCleanup && alongsideStartMonth
      ? `This initial payment covers onboarding and discovery, ${input.agreementTerm === "12-month" ? "your first 12 months" : "your first month"} of monthly service, plus any separately selected one-time add-ons. Historical cleanup is estimated only and is not authorized for performance or charged by this payment.`
      : staged && input.hasCleanup
      ? "This initial payment covers onboarding and discovery, plus any separately selected one-time add-ons. Historical cleanup is estimated only and is not authorized for performance or charged by this payment."
      : input.hasCleanup
      ? "This engagement includes historical cleanup/catchup bookkeeping and ongoing monthly bookkeeping."
      : "This engagement includes ongoing monthly bookkeeping.",
    input.selectedCleanupPeriods?.length
      ? `Selected cleanup periods: ${input.selectedCleanupPeriods.map(formatCleanupPeriodKey).join(", ")}.`
      : null,
    input.selectedAdditionalOptionNames?.length
      ? `Selected additional services: ${input.selectedAdditionalOptionNames.join(", ")}.`
      : null,
    "The specific accounts, reporting schedule, and delivery details will be confirmed during onboarding without changing the package and prices stated below unless both parties approve a written change.",
    staged && input.includedServices?.length
      ? `Included package services:\n${input.includedServices.map((item) => `  • ${item.name}${item.description ? `: ${item.description}` : ""}`).join("\n")}` : null,
    staged ? "Stage 1 — Onboarding: provide account access and required records. We confirm receipt and readiness before service work begins." : null,
    cleanupPaidAtSigning
      ? `Stage 2 — Discovery and cleanup: ${CLEANUP_PAID_AT_SIGNING_TEXT}`
      : staged && input.hasCleanup ? `Stage 2 — Discovery and cleanup approval: ${CLEANUP_APPROVAL_TEXT}` : null,
    staged ? `${input.hasCleanup ? "Stage 3" : "Stage 2"} — Ongoing bookkeeping: ${ongoingStartText}` : null,
    staged && showStartMonth ? firstMonthFullText() : null,
  ].filter((line): line is string => Boolean(line));
  const scopeOfWork = scopeLines.join("\n\n");
  // Spec 03 complexity add lives inside cleanupTotal: itemize it so the
  // months × rate equation adds up to the displayed total.
  const complexityAdd = typeof input.complexityCleanupAdd === "number" && Number.isFinite(input.complexityCleanupAdd) && input.complexityCleanupAdd > 0
    ? Math.round(input.complexityCleanupAdd * 100) / 100
    : 0;
  // Per-offer cleanup discount: cleanupTotal is the net; show the original,
  // the discount and the net on the staged estimate line.
  const cleanupDiscount = staged && input.hasCleanup
    ? readCleanupDiscount({ cleanupDiscountPercent: input.cleanupDiscountPercent, cleanupDiscountLabel: input.cleanupDiscountLabel })
    : null;
  const cleanupGrossTotal = cleanupDiscount
    ? typeof input.cleanupTotalBeforeDiscount === "number" && Number.isFinite(input.cleanupTotalBeforeDiscount)
      ? Math.round(input.cleanupTotalBeforeDiscount * 100) / 100
      : Math.round(((input.cleanupMonths ?? 0) * (input.cleanupMonthlyRate ?? 0) + complexityAdd) * 100) / 100
    : null;
  const cleanupDiscountText = cleanupDiscount && cleanupGrossTotal !== null
    ? cleanupDiscountedTotalText(cleanupDiscount, {
        gross: cleanupGrossTotal,
        net: input.cleanupTotal ?? 0,
        discount: Math.round((cleanupGrossTotal - (input.cleanupTotal ?? 0)) * 100) / 100,
      })
    : null;
  const cleanupBaseTotal = cleanupGrossTotal !== null
    ? Math.round((cleanupGrossTotal - complexityAdd) * 100) / 100
    : staged && input.hasCleanup && complexityAdd > 0
    ? Math.round(((input.cleanupTotal ?? 0) - complexityAdd) * 100) / 100
    : (input.cleanupTotal ?? 0);
  const feeLines = [
    ...companyMonthlyLines.map((line) => `${line.label}: ${formatCurrency(line.amount)} per month`),
    `Ongoing Monthly Services: ${formatCurrency(companyMonthlyLines.length > 0 ? companyMonthlyTotal : (input.recurringMonthlyTotal ?? 0))} per month`,
    `Agreement Term:           ${input.agreementTerm === "12-month" ? "12 months" : "Month-to-month"}`,
    cleanupPaidAtSigning
      ? `Cleanup (paid at signing): ${input.cleanupMonths ?? 0} months × ${formatCurrency(input.cleanupMonthlyRate ?? 0)} = ${cleanupDiscountText && complexityAdd <= 0 ? cleanupDiscountText : formatCurrency(cleanupBaseTotal)}`
      : staged && input.hasCleanup
      ? `Estimated Cleanup (not due today): ${input.cleanupMonths ?? 0} months × ${formatCurrency(input.cleanupMonthlyRate ?? 0)} = ${cleanupDiscountText && complexityAdd <= 0 ? cleanupDiscountText : formatCurrency(cleanupBaseTotal)}${cleanupPlan && cleanupInstallments ? `. ${cleanupPaymentPlanText(cleanupPlan, cleanupInstallments)}` : ""}`
      : (input.cleanupTotal ?? 0) > 0
      ? `Selected Cleanup Work:  ${formatCurrency(input.cleanupTotal ?? 0)}`
      : null,
    staged && input.hasCleanup && complexityAdd > 0 ? `Complexity adjustment: ${formatCurrency(complexityAdd)}` : null,
    staged && input.hasCleanup && complexityAdd > 0
      ? `${cleanupPaidAtSigning ? "Cleanup Total (paid at signing)" : "Estimated Cleanup Total"}: ${cleanupDiscountText ?? formatCurrency(input.cleanupTotal ?? 0)}`
      : null,
    (input.onboardingFee ?? 0) > 0
      ? `${staged && input.hasCleanup ? "Onboarding + Discovery" : "Onboarding Fee"}:         ${formatCurrency(input.onboardingFee ?? 0)}`
      : `${staged && input.hasCleanup ? "Onboarding + Discovery" : "Onboarding Fee"}:         Waived`,
    ...companyOneTimeLines.map((line) => `${line.label}: ${formatCurrency(line.amount)} (one-time)`),
    staged && (!input.hasCleanup || alongsideStartMonth)
      ? input.agreementTerm === "12-month"
        ? `12 Months of Service (due today): ${formatCurrency(input.recurringMonthlyTotal ?? 0)} × 12 = ${formatCurrency(Math.round((input.recurringMonthlyTotal ?? 0) * 1200) / 100)}`
        : `First Month (due today): ${formatCurrency(input.recurringMonthlyTotal ?? 0)}`
      : null,
    ...(staged ? (input.requiredOneTime ?? []).map((row) => `${row.name} (due today): ${formatCurrency(row.price)}`) : []),
    staged && selectedOneTimeTotal > 0 ? `Selected One-Time Add-ons (due today): ${formatCurrency(selectedOneTimeTotal)}` : null,
    (input.creditApplied ?? 0) > 0 ? `${creditAppliedLabel(input.firstPaymentCreditReason)}: -${formatCurrency(input.creditApplied ?? 0)}` : null,
    `Total Due Upon Signing: ${formatCurrency(input.amountDueNow ?? 0)}`,
    // Pay-by-bank discount (Tom, 2026-12-10): the total above is the bank price.
    (input.amountDueNow ?? 0) > 0
      ? `Paid by card, the total due upon signing is ${formatCurrency(cardPrice(input.amountDueNow ?? 0))}. Paying by bank transfer (ACH) takes 3% off, for the total above.`
      : null,
    remainingCreditLine(input.creditRemaining, input.creditRemainingReason),
    staged && input.agreementTerm === "12-month"
      ? input.hasCleanup && alongsideStartMonth
        ? `12-Month Service Total: ${formatCurrency(input.recurringMonthlyTotal ?? 0)} × 12 months = ${formatCurrency(Math.round((input.recurringMonthlyTotal ?? 0) * 1200) / 100)}. Paid in full today at the discounted annual rate; excludes onboarding, cleanup, and one-time add-ons. The 12-month term begins on the service start date and runs alongside cleanup.`
        : input.hasCleanup
        ? `12-Month Service Total: ${formatCurrency(input.recurringMonthlyTotal ?? 0)} × 12 months = ${formatCurrency(Math.round((input.recurringMonthlyTotal ?? 0) * 1200) / 100)}. Not due today; billed at the discounted annual rate when monthly service begins after cleanup is complete. Excludes onboarding, cleanup, and one-time add-ons.`
        : `12-Month Service Total: ${formatCurrency(input.recurringMonthlyTotal ?? 0)} × 12 months = ${formatCurrency(Math.round((input.recurringMonthlyTotal ?? 0) * 1200) / 100)}. Paid in full today at the discounted annual rate; excludes onboarding, cleanup, and one-time add-ons. The 12-month term begins on the confirmed service start date.` : null,
    "Recurring monthly services are billed according to the selected term. Any change to scope or pricing requires written agreement.",
  ].filter((line): line is string => Boolean(line));
  const feeStructure = feeLines.join("\n");
  const includeVolumeClause = input.includeVolumeClause !== false;
  const volumeClause = includeVolumeClause
    ? volumeClauseText({ monthlyTotal: input.volumeMonthlyTotal, basis: input.volumeBasis, brandName: input.brandName })
      .replace(/^Pricing\. /, "")
    : "";
  // With includeVolumeClause:false the token renders empty and the stored
  // numbering is left untouched: nothing is inserted or removed.

  const values: Record<(typeof AGREEMENT_TEMPLATE_TOKENS)[number], string> = {
    "{{brandName}}": input.brandName,
    "{{clientName}}": input.clientName,
    "{{contactLine}}": contactLine,
    "{{date}}": date,
    "{{engagementType}}": engagementType,
    "{{packageName}}": packageName,
    "{{scopeOfWork}}": scopeOfWork,
    "{{feeStructure}}": feeStructure,
    "{{volumeClause}}": volumeClause,
  };

  const rendered = AGREEMENT_TEMPLATE_TOKENS.reduce(
    (rendered, token) => rendered.replaceAll(token, values[token]),
    template,
  );
  // Custom templates may omit the dynamic scope or fees. Always include the
  // agreed schedule for new selections; signed agreement text is never rebuilt.
  let withSchedule = staged && (!template.includes("{{scopeOfWork}}") || !template.includes("{{feeStructure}}"))
    ? `${rendered}\n\nSELECTED SERVICES AND PAYMENT SCHEDULE\n${DIVIDER}\n${scopeOfWork}\n\n${feeStructure}`
    : rendered;
  if (includeVolumeClause && !template.includes("{{volumeClause}}")) {
    withSchedule = insertNumberedClauseAfter(withSchedule, ["Service and Price Guarantee"], "Pricing Changes", volumeClause)
      ?? `${withSchedule}\n\nPRICING CHANGES\n${DIVIDER}\n${volumeClause}`;
  }
  if (cleanupPlan && cleanupInstallments) {
    // The monthly service rate replaces the $150 file-maintenance fee for
    // any month past the wrap-up date billed under this clause; never both.
    // Custom templates without that sentence keep generic clause wording.
    const mentionsFileFee = agreementMentionsFileFee(withSchedule);
    withSchedule = withSchedule.replace(
      FILE_MAINTENANCE_SENTENCE,
      `$& ${alongsideStartMonth ? FILE_MAINTENANCE_ALONGSIDE_SENTENCE : FILE_MAINTENANCE_NO_STACKING_SENTENCE}`,
    );
    const wrapUpLine = input.wrapUpDateWording === "length" ? cleanupWrapUpLengthText(cleanupPlan) : cleanupWrapUpText(cleanupPlan);
    const cleanupClauseBody =
      `${wrapUpLine}\n\n${cleanupExtensionClauseText({ monthlyRate: extensionRate, brandName: input.brandName, mentionFileFee: mentionsFileFee, monthlyAlongside: alongsideStartMonth !== null })}`;
    withSchedule = insertNumberedClauseAfter(
      withSchedule,
      ["Pricing Changes", "Service and Price Guarantee"],
      "Cleanup Wrap-Up and Extension",
      cleanupClauseBody,
    ) ?? `${withSchedule}\n\nCLEANUP WRAP-UP AND EXTENSION\n${DIVIDER}\n${cleanupClauseBody}`;
  }
  return withSchedule;
}
