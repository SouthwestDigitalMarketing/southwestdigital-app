export interface QboSubscriptionSummaryLine {
  companyName: string;
  planLabel: string;
  /** Who pays Intuit for this company's file. */
  billing: "client_pays_intuit" | "billed_by_us";
  /** Monthly amount shown: the billed-by-us charge, or the list price for client-pays lines. */
  amountMonthly: number;
  /** Partner discount percent shown on billed-by-us lines. */
  discountPct: number;
}

function formatMoney(value: number): string {
  return `$${value.toLocaleString("en-US")}`;
}

/**
 * Client-facing QuickBooks subscription block. Fed from the live price in
 * the staff preview and from the whitelisted public `qboSubscription` lines
 * on the public page. Null or an empty line list renders nothing, so legacy
 * proposals read exactly as before. Every figure is an estimate — the copy
 * is fixed here (never staff free text), so the Spec 07 promise scanner,
 * which scans only staff-editable fields, ignores it.
 */
export default function QboSubscriptionSummary({
  lines,
}: {
  lines: QboSubscriptionSummaryLine[] | null | undefined;
}) {
  const presentable = Array.isArray(lines)
    ? lines.filter(
        (line): line is QboSubscriptionSummaryLine =>
          !!line &&
          typeof line === "object" &&
          typeof (line as QboSubscriptionSummaryLine).companyName === "string" &&
          typeof (line as QboSubscriptionSummaryLine).planLabel === "string" &&
          ((line as QboSubscriptionSummaryLine).billing === "billed_by_us" ||
            (line as QboSubscriptionSummaryLine).billing === "client_pays_intuit") &&
          typeof (line as QboSubscriptionSummaryLine).amountMonthly === "number" &&
          Number.isFinite((line as QboSubscriptionSummaryLine).amountMonthly),
      )
    : [];
  if (presentable.length === 0) return null;
  const billed = presentable.filter((line) => line.billing === "billed_by_us");
  return (
    <section
      aria-label="QuickBooks subscription"
      className="my-6 rounded-2xl border border-slate-200 bg-white p-4 text-slate-900 sm:p-6"
    >
      <h2 className="text-lg font-bold">QuickBooks Subscription (estimate)</h2>
      <ul className="mt-3 space-y-1.5 text-sm">
        {presentable.map((line, index) => (
          <li key={index} className="flex justify-between gap-3">
            <span className="text-slate-600">
              {line.billing === "billed_by_us"
                ? `QuickBooks ${line.planLabel} for ${line.companyName} (billed by us, ${line.discountPct}% off list): about ${formatMoney(line.amountMonthly)}/month (estimate)`
                : `You pay Intuit directly for QuickBooks ${line.planLabel} for ${line.companyName}, about ${formatMoney(line.amountMonthly)}/month (estimate)`}
            </span>
            <span className="shrink-0 font-semibold tabular-nums">
              {line.billing === "billed_by_us" ? `${formatMoney(line.amountMonthly)}/mo` : "Not in our total"}
            </span>
          </li>
        ))}
      </ul>
      {billed.length > 0 ? (
        <p className="mt-3 flex justify-between gap-3 border-t border-slate-200 pt-3 text-sm font-bold">
          <span>QuickBooks billed by us</span>
          <span className="tabular-nums">
            {formatMoney(
              Math.round(billed.reduce((total, line) => total + line.amountMonthly, 0) * 100) / 100,
            )}
            /mo
          </span>
        </p>
      ) : null}
      <p className="mt-2 text-sm text-slate-600">
        QuickBooks prices are set by Intuit and may change.
      </p>
    </section>
  );
}
