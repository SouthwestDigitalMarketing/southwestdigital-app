"use client";

import {
  DEFAULT_QBO_SUBSCRIPTION_OPTIONS,
  normalizeQboSubscriptionSelection,
  QBO_PLAN_LABELS,
  qboChargedMonthly,
  qboListMonthly,
  suggestQboPlan,
  type QboBilling,
  type QboPlanId,
  type QboSubscriptionPricingOptions,
  type QboSubscriptionSelection,
} from "@/lib/quotes/qboSubscription";
import {
  hasComplexitySelection,
  normalizeComplexitySelection,
} from "@/lib/quotes/complexityDrivers";
import type { CompanyEntry } from "@/lib/quotes/companyBundle";

export interface QboSuggestionSignals {
  inventory: boolean;
  jobTracking: boolean;
  locationsCount: number;
  classReporting: boolean;
  userCount: number | null;
  advancedNeeds: boolean;
}

/**
 * Suggestion inputs for one own-file company. Inventory / job tracking read
 * the company's own complexity drivers when set, else the main assessment
 * drivers; locations read the company's Spec 02 count; user count, class
 * reporting and advanced needs are the per-company staff inputs on the
 * selection itself. Payroll is never consulted (it never changes the plan).
 */
export function qboSuggestionSignalsForCompany(input: {
  company: CompanyEntry;
  mainDrivers: { inventory: boolean; jobTracking: boolean };
  selection?: QboSubscriptionSelection;
}): QboSuggestionSignals {
  const own = input.company.complexity
    ? normalizeComplexitySelection(input.company.complexity)
    : null;
  const drivers =
    own && hasComplexitySelection(own)
      ? {
          inventory: own.drivers.inventory_cogs.checked === true,
          jobTracking: own.drivers.job_tracking.checked === true,
        }
      : input.mainDrivers;
  const locationsCount =
    typeof input.company.locationsCount === "number" &&
    Number.isFinite(input.company.locationsCount) &&
    input.company.locationsCount > 0
      ? input.company.locationsCount
      : 0;
  const userCount =
    typeof input.selection?.userCount === "number" &&
    Number.isFinite(input.selection.userCount) &&
    input.selection.userCount > 0
      ? input.selection.userCount
      : null;
  return {
    inventory: drivers.inventory,
    jobTracking: drivers.jobTracking,
    locationsCount,
    classReporting: input.selection?.classReporting === true,
    userCount,
    advancedNeeds: input.selection?.advancedNeeds === true,
  };
}

/** Suggested plan for one own-file company from the Spec 10 driver signals. */
export function suggestQboPlanForCompany(input: {
  company: CompanyEntry;
  mainDrivers: { inventory: boolean; jobTracking: boolean };
  selection?: QboSubscriptionSelection;
}): QboPlanId {
  return suggestQboPlan(qboSuggestionSignalsForCompany(input));
}

export interface QboSubscriptionEditorProps {
  /** Own-file companies (the caller filters `ownQboFile === false` tags out). */
  companies: CompanyEntry[];
  /** Raw stored map (`assessment.qboSubscriptions`); junk normalizes per company. */
  selections: unknown;
  /** Main-assessment complexity drivers for companies without their own. */
  mainDrivers: { inventory: boolean; jobTracking: boolean };
  /** Resolved money (per-proposal override, then template, then placeholders). */
  options: QboSubscriptionPricingOptions;
  /** Receives the next full normalized map. */
  onChange: (next: Record<string, QboSubscriptionSelection>) => void;
}

const INPUT_CLASS_NAME =
  "w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 shadow-sm focus:border-brandnavy focus:outline-none focus:ring-brandnavy";

const FIELD_LABEL_CLASS = "mb-1 block text-base font-semibold text-slate-700";

function formatMoney(value: number): string {
  return `$${value.toLocaleString("en-US")}`;
}

function parseCountInput(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (trimmed === "") return undefined;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed <= 0) return undefined;
  return Math.trunc(parsed);
}

function estimateFor(
  plan: QboPlanId | null,
  billing: QboBilling,
  options: QboSubscriptionPricingOptions,
): string {
  if (plan === null) return "To confirm — pick a plan to see the estimate.";
  const amount =
    billing === "billed_by_us"
      ? qboChargedMonthly(plan, billing, options)
      : qboListMonthly(plan, options);
  return `About ${formatMoney(amount)}/month (estimate).`;
}

/**
 * Staff "QuickBooks subscription" section. One card per own-file company
 * (shared-file tags get no line and render nothing): who bills Intuit, the
 * suggested plan with staff override, the suggestion inputs (QuickBooks
 * users, class/location reporting, advanced needs), and the estimate.
 * Payroll is deliberately not asked here — it never changes the plan.
 */
export default function QboSubscriptionEditor({
  companies,
  selections,
  mainDrivers,
  options,
  onChange,
}: QboSubscriptionEditorProps) {
  const record =
    selections && typeof selections === "object" && !Array.isArray(selections)
      ? (selections as Record<string, unknown>)
      : {};
  const setSelection = (companyId: string, next: QboSubscriptionSelection) => {
    const nextMap: Record<string, QboSubscriptionSelection> = {};
    for (const [id, entry] of Object.entries(record)) {
      nextMap[id] = normalizeQboSubscriptionSelection(entry);
    }
    nextMap[companyId] = next;
    onChange(nextMap);
  };

  if (companies.length === 0) return null;

  return (
    <div className="space-y-4 px-5 py-4">
      <p className="text-base text-slate-600">
        Prices last checked 2026-11-27. Every figure below is an estimate —
        QuickBooks prices are set by Intuit and may change.
      </p>
      {companies.map((company) => {
        const selection = normalizeQboSubscriptionSelection(record[company.id]);
        const suggested = suggestQboPlanForCompany({ company, mainDrivers, selection });
        const setBilling = (billing: QboBilling) => setSelection(company.id, { ...selection, billing });
        const setPlan = (plan: QboPlanId | null) => setSelection(company.id, { ...selection, plan });
        return (
          <div key={company.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-base font-semibold text-slate-900">{company.name}</p>
            <p className="mt-1 text-sm text-slate-500">
              Suggested plan: {QBO_PLAN_LABELS[suggested]} (from inventory, job
              tracking, locations, reporting, and user count — payroll does not
              change the plan).
            </p>
            <div className="mt-3 grid gap-4 md:grid-cols-2">
              <div>
                <p className={FIELD_LABEL_CLASS}>Who pays Intuit</p>
                <div className="flex flex-col gap-2">
                  <label className="inline-flex items-center gap-2 text-base font-medium text-slate-700">
                    <input
                      type="radio"
                      name={`qbo-billing-${company.id}`}
                      checked={selection.billing === "client_pays_intuit"}
                      onChange={() => setBilling("client_pays_intuit")}
                      className="h-4 w-4 border-slate-300 text-brandnavy focus:ring-brandnavy"
                    />
                    Client pays Intuit directly
                  </label>
                  <label className="inline-flex items-center gap-2 text-base font-medium text-slate-700">
                    <input
                      type="radio"
                      name={`qbo-billing-${company.id}`}
                      checked={selection.billing === "billed_by_us"}
                      onChange={() => setBilling("billed_by_us")}
                      className="h-4 w-4 border-slate-300 text-brandnavy focus:ring-brandnavy"
                    />
                    We bill it — {options.billedByUsDiscountPct}% off list
                  </label>
                </div>
              </div>
              <div>
                <label className={FIELD_LABEL_CLASS} htmlFor={`qbo-plan-${company.id}`}>
                  Plan (staff override)
                </label>
                <select
                  id={`qbo-plan-${company.id}`}
                  value={selection.plan ?? ""}
                  onChange={(event) =>
                    setPlan((event.target.value || null) as QboPlanId | null)
                  }
                  className={INPUT_CLASS_NAME}
                >
                  <option value="">To confirm</option>
                  {(Object.keys(QBO_PLAN_LABELS) as QboPlanId[]).map((plan) => (
                    <option key={plan} value={plan}>
                      {QBO_PLAN_LABELS[plan]}
                      {plan === suggested ? " (suggested)" : ""}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={FIELD_LABEL_CLASS} htmlFor={`qbo-users-${company.id}`}>
                  Number of QuickBooks users
                </label>
                <input
                  id={`qbo-users-${company.id}`}
                  type="number"
                  min={1}
                  step={1}
                  value={selection.userCount ?? ""}
                  placeholder="Blank = 1"
                  onChange={(event) => {
                    const parsed = parseCountInput(event.target.value);
                    const next = { ...selection };
                    if (parsed === undefined) {
                      delete next.userCount;
                    } else {
                      next.userCount = parsed;
                    }
                    setSelection(company.id, next);
                  }}
                  className={INPUT_CLASS_NAME}
                />
              </div>
              <div className="flex flex-col justify-end gap-2 pb-1">
                <label className="inline-flex items-center gap-2 text-base font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={selection.classReporting === true}
                    onChange={(event) => {
                      const next = { ...selection };
                      if (event.target.checked) {
                        next.classReporting = true;
                      } else {
                        delete next.classReporting;
                      }
                      setSelection(company.id, next);
                    }}
                    className="h-4 w-4 rounded border-slate-300 text-brandnavy focus:ring-brandnavy"
                  />
                  Class / location reporting
                </label>
                <label className="inline-flex items-center gap-2 text-base font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={selection.advancedNeeds === true}
                    onChange={(event) => {
                      const next = { ...selection };
                      if (event.target.checked) {
                        next.advancedNeeds = true;
                      } else {
                        delete next.advancedNeeds;
                      }
                      setSelection(company.id, next);
                    }}
                    className="h-4 w-4 rounded border-slate-300 text-brandnavy focus:ring-brandnavy"
                  />
                  Advanced needs (more than 25 users or advanced features)
                </label>
              </div>
            </div>
            <p className="mt-3 text-base font-semibold text-slate-800">
              {estimateFor(selection.plan, selection.billing, options)}
            </p>
          </div>
        );
      })}
      <p className="text-xs text-slate-500">
        Placeholders: Simple Start {formatMoney(DEFAULT_QBO_SUBSCRIPTION_OPTIONS.simpleStartMonthly)}, Essentials{" "}
        {formatMoney(DEFAULT_QBO_SUBSCRIPTION_OPTIONS.essentialsMonthly)}, Plus{" "}
        {formatMoney(DEFAULT_QBO_SUBSCRIPTION_OPTIONS.plusMonthly)}, Advanced{" "}
        {formatMoney(DEFAULT_QBO_SUBSCRIPTION_OPTIONS.advancedMonthly)} — edit them in the options template.
      </p>
    </div>
  );
}
