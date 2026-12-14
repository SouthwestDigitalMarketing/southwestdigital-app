"use client";

import { useState } from "react";
import Link from "next/link";
import type { AssessmentState } from "./ProposalCreationWorkspaceDemo";
import { normalizeTierPackageIds, TIER_ORDER } from "./proposalTierRanges";
import { servicePackageIds } from "@/lib/quotes/proposalServices";
import {
  resolveProposalPackageName,
  type PackageId,
} from "./proposalPackageNames";
import type { ServiceConfiguration } from "./proposalServiceConfiguration";
import {
  BUDGET_LINE_COUNT_HELP,
  budgetReportingMonthlyPrice,
  normalizeBudgetLineCount,
} from "@/lib/quotes/budgetReportingPrice";

// `outline-brandnavy` is missing from the brandnavy remap in globals.css, so it
// keeps the literal navy and disappears on dark themes. This is the only focus
// indicator on every control in this editor, so it uses the accent token.
const CONTROL =
  "ui-focus-ring w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900";

export default function ServiceOfferEditor({
  name,
  description,
  initial,
  names,
  catalogHref,
  budgetLineCount,
  onApply,
  onCancel,
}: {
  name: string;
  description: string;
  initial: ServiceConfiguration;
  names: AssessmentState["packageNames"];
  catalogHref?: string;
  /**
   * Budget add-on only: the offer's saved budget line count. When present
   * (including null) the editor shows the line-count input, which re-prices
   * the add-on by the formula; the price field stays editable as an override.
   */
  budgetLineCount?: number | null;
  onApply: (
    config: ServiceConfiguration,
    extras?: { budgetLineCount: number | null },
  ) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [price, setPrice] = useState(String(initial.price));
  const showBudgetLines = budgetLineCount !== undefined;
  const [lines, setLines] = useState(
    budgetLineCount == null ? "" : String(budgetLineCount),
  );
  const validPrice =
    price.trim() !== "" && Number.isFinite(Number(price)) && Number(price) >= 0;
  return (
    <form
      aria-label={`Configure ${name} for this offer`}
      onSubmit={(event) => {
        event.preventDefault();
        if (draft.optional.length > 0 && !validPrice) return;
        onApply(
          {
            ...draft,
            price: validPrice ? Number(price) : initial.price,
          },
          showBudgetLines
            ? { budgetLineCount: normalizeBudgetLineCount(lines) }
            : undefined,
        );
      }}
      className="space-y-5 rounded-xl border border-brandnavy/15 bg-slate-50 p-4 sm:p-5"
    >
      <div>
        <h3 className="font-semibold text-slate-900">{name}</h3>
        <p className="mt-1 text-sm text-slate-600">{description}</p>
        <p className="mt-2 text-xs font-medium text-slate-700">
          Settings for this offer
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="grid gap-2 text-sm font-medium text-slate-700">
          Included at no extra charge
          <TierRangeControl
            label={`Included in ${name}`}
            value={draft.included}
            names={names}
            onChange={(included) =>
              setDraft((saved) => ({
                ...saved,
                included,
                optional: saved.optional.filter((id) => !included.includes(id)),
              }))
            }
          />
        </label>
        <label className="grid gap-2 text-sm font-medium text-slate-700">
          Available to purchase separately
          <TierRangeControl
            label={`Optional in ${name}`}
            value={draft.optional}
            excluded={draft.included}
            names={names}
            onChange={(optional) =>
              setDraft((saved) => ({ ...saved, optional }))
            }
          />
        </label>
        <label className="grid gap-2 text-sm font-medium text-slate-700">
          Service frequency
          <select
            className={CONTROL}
            value={draft.cadence}
            onChange={(event) =>
              setDraft((saved) => ({
                ...saved,
                cadence: event.target.value as ServiceConfiguration["cadence"],
              }))
            }
          >
            <option value="monthly">Recurring monthly</option>
            <option value="one-time">One-time work</option>
          </select>
        </label>
        {draft.optional.length > 0 ? (
          <label className="grid gap-2 text-sm font-medium text-slate-700">
            Add-on price (${" "}
            {draft.cadence === "monthly" ? "per month" : "one time"})
            <input
              required
              type="number"
              min="0"
              step="0.01"
              className={CONTROL}
              value={price}
              onChange={(event) => setPrice(event.target.value)}
            />
            <span className="text-xs font-normal text-slate-500">
              Only charged if the client selects this add-on.
            </span>
          </label>
        ) : (
          <p className="self-center text-sm text-slate-500">
            No separate charge. Package base prices stay unchanged.
          </p>
        )}
        {showBudgetLines ? (
          <label className="grid gap-2 text-sm font-medium text-slate-700">
            Budget lines (P&amp;L accounts with activity)
            <input
              type="number"
              min="0"
              step="1"
              inputMode="numeric"
              className={CONTROL}
              value={lines}
              onChange={(event) => {
                setLines(event.target.value);
                // Re-price by the formula; an empty count prices at the minimum.
                const next = normalizeBudgetLineCount(event.target.value);
                if (event.target.value.trim() === "" || next != null)
                  setPrice(String(budgetReportingMonthlyPrice(next)));
              }}
            />
            <span className="text-xs font-normal text-slate-500">
              {BUDGET_LINE_COUNT_HELP} Changing the count resets the add-on
              price; edit the price afterwards to override it.
            </span>
          </label>
        ) : null}
      </div>
      <label className="flex items-center gap-2 text-sm text-slate-700">
        <input
          type="checkbox"
          checked={draft.visible}
          onChange={(event) =>
            setDraft((saved) => ({ ...saved, visible: event.target.checked }))
          }
        />
        Show this service in the offer
      </label>
      {draft.optional.length > 0 ? (
        <label className="flex items-start gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            className="mt-0.5"
            checked={draft.required === true}
            onChange={(event) =>
              setDraft((saved) => ({ ...saved, required: event.target.checked }))
            }
          />
          <span>
            Required: the client cannot remove it, and it is in the price of
            every package it is offered on
          </span>
        </label>
      ) : null}
      {draft.optional.length > 0 ? (
        <label className="flex items-start gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            className="mt-0.5"
            checked={draft.bonus === true}
            onChange={(event) =>
              setDraft((saved) => ({ ...saved, bonus: event.target.checked }))
            }
          />
          <span>
            Included bonus: shown ticked with this price struck through, and
            charged $0
          </span>
        </label>
      ) : null}
      {draft.optional.length > 0 && !draft.bonus ? (
        <div className="grid gap-3 rounded-lg border border-slate-200 bg-white p-3">
          {draft.cadence === "one-time" ? (
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={draft.waivesOnboardingFee === true}
                onChange={(event) =>
                  setDraft((saved) => ({ ...saved, waivesOnboardingFee: event.target.checked || undefined }))
                }
              />
              Waives the onboarding fee when the client chooses it
            </label>
          ) : null}
          <label className="grid gap-1 text-sm font-medium text-slate-700">
            New QuickBooks Online file (the client picks the plan when they add it)
            <select
              value={draft.qboPlanChoice ?? ""}
              onChange={(event) =>
                setDraft((saved) => ({ ...saved, qboPlanChoice: event.target.value === "real-estate" || event.target.value === "rentals" || event.target.value === "general" ? event.target.value : undefined }))
              }
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal"
            >
              <option value="">No new file</option>
              <option value="real-estate">Yes: real estate is the client&apos;s main business (Plus listed first)</option>
              <option value="rentals">Yes: rentals on the side of another main business (Simple Start listed first)</option>
              <option value="general">Yes: another kind of business (Simple Start listed first)</option>
            </select>
          </label>
          <label className="grid gap-1 text-sm font-medium text-slate-700">
            Compare-at price (shown struck through; blank for none)
            <input
              type="number"
              min={0}
              className={CONTROL}
              value={draft.compareAtPrice ?? ""}
              onChange={(event) =>
                setDraft((saved) => ({ ...saved, compareAtPrice: event.target.value === "" ? undefined : Number(event.target.value) }))
              }
            />
          </label>
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={draft.stepTitle !== undefined}
              onChange={(event) =>
                setDraft((saved) => ({ ...saved, stepTitle: event.target.checked ? name : undefined }))
              }
            />
            Give it a step of its own (instead of a tile with the other add-ons)
          </label>
          {draft.stepTitle !== undefined ? (
            <>
              <label className="grid gap-1 text-sm font-medium text-slate-700">
                Step title
                <input className={CONTROL} value={draft.stepTitle} onChange={(event) => setDraft((saved) => ({ ...saved, stepTitle: event.target.value }))} />
              </label>
              <label className="grid gap-1 text-sm font-medium text-slate-700">
                One-line intro
                <input className={CONTROL} value={draft.stepIntro ?? ""} onChange={(event) => setDraft((saved) => ({ ...saved, stepIntro: event.target.value }))} />
              </label>
              <label className="grid gap-1 text-sm font-medium text-slate-700">
                What is included (one per line)
                <textarea rows={5} className={CONTROL} value={(draft.stepBullets ?? []).join("\n")} onChange={(event) => setDraft((saved) => ({ ...saved, stepBullets: event.target.value.split("\n") }))} />
              </label>
              <label className="grid gap-1 text-sm font-medium text-slate-700">
                Fine print under the price
                <textarea rows={2} className={CONTROL} value={draft.stepNote ?? ""} onChange={(event) => setDraft((saved) => ({ ...saved, stepNote: event.target.value }))} />
              </label>
              <label className="grid gap-1 text-sm font-medium text-slate-700">
                Two choices instead of yes / no: name of the other choice (blank keeps yes / no)
                <input className={CONTROL} value={draft.stepNoLabel ?? ""} onChange={(event) => setDraft((saved) => ({ ...saved, stepNoLabel: event.target.value || undefined }))} />
              </label>
              {draft.stepNoLabel ? (
                <>
                  <label className="grid gap-1 text-sm font-medium text-slate-700">
                    Name of this add-on&apos;s choice
                    <input className={CONTROL} value={draft.stepYesLabel ?? ""} onChange={(event) => setDraft((saved) => ({ ...saved, stepYesLabel: event.target.value }))} />
                  </label>
                  <label className="grid gap-1 text-sm font-medium text-slate-700">
                    What the other choice includes (one per line)
                    <textarea rows={4} className={CONTROL} value={(draft.stepNoBullets ?? []).join("\n")} onChange={(event) => setDraft((saved) => ({ ...saved, stepNoBullets: event.target.value.split("\n") }))} />
                  </label>
                </>
              ) : null}
            </>
          ) : null}
        </div>
      ) : null}
      {!draft.included.length && !draft.optional.length ? (
        <p className="text-sm text-amber-800">
          This service is not assigned to any package.
        </p>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
        {catalogHref ? (
          <Link
            href={catalogHref}
            className="text-xs text-slate-500 underline underline-offset-4"
          >
            Edit shared catalogue definition
          </Link>
        ) : (
          <span />
        )}
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="ui-action-secondary rounded-lg border px-4 py-2 text-sm font-semibold"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={draft.optional.length > 0 && !validPrice}
            className="ui-action-primary rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-50"
          >
            Apply changes
          </button>
        </div>
      </div>
    </form>
  );
}

export function TierRangeControl({
  label,
  value,
  names,
  excluded = [],
  onChange,
}: {
  label: string;
  value: PackageId[];
  names: AssessmentState["packageNames"];
  excluded?: PackageId[];
  onChange: (packages: PackageId[]) => void;
}) {
  const ranges = TIER_ORDER.flatMap((_, start) =>
    TIER_ORDER.slice(start).map((to) =>
      TIER_ORDER.slice(start, TIER_ORDER.indexOf(to) + 1),
    ),
  ).filter((range) => range.every((id) => !excluded.includes(id)));
  const selected = normalizeTierPackageIds(value).join(",");
  const custom =
    selected !== "" && !ranges.some((range) => range.join(",") === selected);
  const name = (id: PackageId) => resolveProposalPackageName(names, id);
  return (
    <select
      aria-label={label}
      className={CONTROL}
      value={selected}
      onChange={(event) =>
        onChange(servicePackageIds(event.target.value.split(",")))
      }
    >
      <option value="">None</option>
      {custom ? (
        <option value={selected} disabled>
          Custom: {value.map(name).join(" + ")} (saved)
        </option>
      ) : null}
      {ranges.map((range) => (
        <option key={range.join(",")} value={range.join(",")}>
          {range.length === 1
            ? name(range[0])
            : `${name(range[0])} through ${name(range[range.length - 1])}`}
        </option>
      ))}
    </select>
  );
}
