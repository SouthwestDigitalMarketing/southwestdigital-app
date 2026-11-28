import {
  HOUSEHOLD_SCOPE_EXCLUSION_LINE,
  HOUSEHOLD_SCOPE_LINES,
} from "@/lib/quotes/companyBundle";

/**
 * Spec 09 personal-books scope block on the proposal (staff preview and the
 * public page): one section per household row with the fixed scope lines and
 * the explicit exclusion line. Code copy — the agreement's WHAT'S INCLUDED
 * carries the same wording via `agreementWhatsIncluded`.
 */
export default function HouseholdScopeList({ households }: { households: Array<{ name: string }> }) {
  if (households.length === 0) return null;
  return (
    <section className="my-6 rounded-2xl border border-slate-200 bg-white p-4 text-slate-900 sm:p-6" aria-label="Personal books scope">
      <h2 className="text-lg font-bold">Personal books scope</h2>
      {households.map((household, index) => (
        <div key={index} className="mt-4 first:mt-3">
          <h3 className="text-sm font-bold">Personal books — {household.name}</h3>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-600">
            {HOUSEHOLD_SCOPE_LINES.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <p className="mt-2 text-sm font-medium text-slate-700">{HOUSEHOLD_SCOPE_EXCLUSION_LINE}</p>
        </div>
      ))}
    </section>
  );
}
