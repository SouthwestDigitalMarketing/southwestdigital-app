import { CircleHelp } from "lucide-react";
import {
  ESTIMATE_NOTICE_TEXT,
  volumeClauseText,
  type PublicAccountInventory,
} from "@/lib/quotes/accountInventory";

const COLUMN_TIPS = {
  kind: "The type of account: checking, credit card, loan, payment app, and so on.",
  account: "The account name and the last four digits of its number.",
  volume: "About how many transactions this account has in a typical month. We use it to size the monthly work.",
  basis: "Measured means we counted it from your books or statements. Estimated means our best guess until we can count it.",
} as const;

function ColumnHeader({ label, tip, align = "left", className }: { label: string; tip: string; align?: "left" | "right"; className: string }) {
  return (
    <th scope="col" className={className}>
      <span className={`group relative inline-flex items-center gap-1 ${align === "right" ? "flex-row-reverse" : ""}`}>
        {label}
        <button type="button" aria-label={`What ${label} means`} className="ui-focus-ring rounded-full text-slate-400 hover:text-brandnavy focus:text-brandnavy focus:outline-none">
          <CircleHelp className="h-3.5 w-3.5" />
        </button>
        <span role="tooltip" className={`ui-tooltip pointer-events-none absolute top-full z-20 mt-2 hidden w-56 rounded-lg px-3 py-2 text-left text-xs font-normal normal-case leading-5 shadow-lg group-hover:block group-focus-within:block ${align === "right" ? "right-0" : "left-0"}`}>
          {tip}
        </span>
      </span>
    </th>
  );
}

function CompanyAccountsTable({ inventory }: { inventory: PublicAccountInventory }) {
  // Grouped by kind so like accounts sit together; same-kind rows keep a stable name order.
  const accounts = [...inventory.accounts].sort(
    (a, b) => a.kindLabel.localeCompare(b.kindLabel) || a.label.localeCompare(b.label),
  );
  return (
    <div className="mt-3 overflow-x-auto">
      <table className="w-full text-left text-[13px]">
        <caption className="sr-only">Open accounts and average monthly transaction counts</caption>
        <thead className="border-b border-slate-200 text-slate-600">
          <tr>
            <ColumnHeader label="Kind" tip={COLUMN_TIPS.kind} className="py-2 pr-3" />
            <ColumnHeader label="Account" tip={COLUMN_TIPS.account} className="py-2 pr-3" />
            <ColumnHeader label="Avg. transactions/mo." tip={COLUMN_TIPS.volume} align="right" className="py-2 pr-3 text-right" />
            <ColumnHeader label="Basis" tip={COLUMN_TIPS.basis} align="right" className="py-2" />
          </tr>
        </thead>
        <tbody>
          {accounts.map((account, index) => (
            <tr key={index} className="border-b border-slate-100">
              <td className="py-2 pr-3">{account.kindLabel}</td>
              <td className="py-2 pr-3">{account.label}{account.last4 ? ` ••${account.last4}` : ""}</td>
              <td className="py-2 pr-3 text-right tabular-nums">{account.monthlyTransactions.toLocaleString("en-US")}</td>
              <td className="py-2">{account.basis === "measured" ? "Measured" : "Estimated"}</td>
            </tr>
          ))}
        </tbody>
        <tfoot><tr className="font-bold"><th scope="row" colSpan={2} className="py-2 pr-3">Total average transactions per month</th><td className="py-2 pr-3 text-right tabular-nums">{inventory.monthlyTotal.toLocaleString("en-US")}</td><td /></tr></tfoot>
      </table>
    </div>
  );
}

/** Shared by the draft preview and the snapshot-only public proposal. */
export default function HowWeSizedThis({
  inventory,
  brandName,
  companies,
}: {
  inventory?: PublicAccountInventory | null;
  brandName: string;
  /**
   * Spec 02 per-company tables: one entry per company with its own public
   * inventory. Shown only when the payload has a bundle; null/undefined
   * renders exactly the legacy single table below.
   */
  companies?: { name: string; inventory: PublicAccountInventory | null }[] | null;
}) {
  if (companies && companies.length > 0) {
    const withAccounts = companies.filter((company) => (company.inventory?.accounts.length ?? 0) > 0);
    if (withAccounts.length === 0) return null;
    const hasEstimated = withAccounts.some((company) => company.inventory?.hasEstimated);
    return (
      <section className="mx-auto my-6 max-w-2xl rounded-2xl border border-slate-200 bg-white p-4 text-slate-900 sm:p-6" aria-label="How we sized this">
        <h2 className="text-lg font-bold">How we sized this</h2>
        {withAccounts.map((company, index) => (
          <div key={index} className="mt-4 first:mt-3">
            <h3 className="text-sm font-bold">{company.name}</h3>
            <CompanyAccountsTable inventory={company.inventory!} />
          </div>
        ))}
        {hasEstimated ? <p className="mt-3 text-sm text-amber-800">{ESTIMATE_NOTICE_TEXT}</p> : null}
        {inventory ? (
          <>
            <h3 className="mt-5 text-sm font-bold">Pricing</h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">{volumeClauseText({ monthlyTotal: inventory.monthlyTotal, basis: inventory.basis, brandName }).replace(/^Pricing\. /, "")}</p>
          </>
        ) : null}
      </section>
    );
  }
  if (!inventory?.accounts.length) return null;
  return (
    <section className="mx-auto my-6 max-w-2xl rounded-2xl border border-slate-200 bg-white p-4 text-slate-900 sm:p-6" aria-label="How we sized this">
      <h2 className="text-lg font-bold">How we sized this</h2>
      <CompanyAccountsTable inventory={inventory} />
      {inventory.hasEstimated ? <p className="mt-3 text-sm text-amber-800">{ESTIMATE_NOTICE_TEXT}</p> : null}
      <h3 className="mt-5 text-sm font-bold">Pricing</h3>
      <p className="mt-2 text-sm leading-relaxed text-slate-600">{volumeClauseText({ monthlyTotal: inventory.monthlyTotal, basis: inventory.basis, brandName }).replace(/^Pricing\. /, "")}</p>
    </section>
  );
}
