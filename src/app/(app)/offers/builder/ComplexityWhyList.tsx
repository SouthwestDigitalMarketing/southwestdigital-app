import type { ComplexityPublicWhy } from "@/lib/quotes/complexityDrivers";

function isPresentable(line: unknown): line is ComplexityPublicWhy {
  if (!line || typeof line !== "object") return false;
  const candidate = line as Record<string, unknown>;
  if (typeof candidate.label !== "string" || typeof candidate.why !== "string") return false;
  return (
    candidate.monthly === null ||
    (typeof candidate.monthly === "number" && Number.isFinite(candidate.monthly) && candidate.monthly >= 0)
  );
}

function formatMonthly(monthly: number): string {
  return `$${monthly.toLocaleString("en-US")}/mo`;
}

/**
 * Client-facing "Why this price" list. Staff preview feeds it from
 * `priceComplexityDrivers` via `toPublicComplexityWhy`; the public page
 * feeds it the selected tier tab's entry of the whitelisted per-tier
 * `complexityWhyByTier` field. Null, undefined or an empty list renders
 * nothing, so legacy proposals read exactly as before.
 *
 * Per-transaction offers (Tom, 2026-12-05) pass `perTransactionLine`: the
 * one sentence with the price math (`perTransactionWhyText`). Callers pass
 * no driver lines for those offers, so the old add-on lines never show next
 * to the new math.
 */
export default function ComplexityWhyList({
  lines,
  tierName,
  perTransactionLine,
}: {
  lines: ComplexityPublicWhy[] | null | undefined;
  tierName?: string;
  perTransactionLine?: string | null;
}) {
  const presentable = Array.isArray(lines) ? lines.filter(isPresentable) : [];
  const basisLine =
    typeof perTransactionLine === "string" && perTransactionLine.trim() ? perTransactionLine : null;
  if (presentable.length === 0 && !basisLine) return null;
  return (
    <section
      aria-label="Why this price"
      className="mx-auto my-6 max-w-2xl rounded-2xl border border-slate-200 bg-white p-4 text-slate-900 sm:p-6"
    >
      <h2 className="text-lg font-bold">
        Why this price{tierName ? ` — ${tierName}` : ""}
      </h2>
      {basisLine ? <p className="mt-3 text-sm font-semibold">{basisLine}</p> : null}
      {presentable.length > 0 ? (
        <ul className="mt-3 space-y-3">
          {presentable.map((line) => (
            <li key={line.id} className="text-sm">
              <p className="font-semibold">
                {line.label} ·{" "}
                {line.monthly === null ? <span className="font-normal text-slate-600">included</span> : formatMonthly(line.monthly)}
              </p>
              <p className="mt-0.5 text-slate-600">{line.why}</p>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
