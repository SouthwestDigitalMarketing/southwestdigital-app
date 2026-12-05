import type { GeneratedIdea } from "@/lib/showrunner/idea-generator";

/**
 * Why an idea, from real data (Spark's evidence, Tom 2026-12-05): the searches it answers, the gap it fills and the
 * video it sits next to. The route keeps only searches, topics and titles that really exist.
 */
export function IdeaEvidence({ evidence }: { evidence: GeneratedIdea["evidence"] }) {
  if (!evidence) return null;
  const { searches, gap, nextTo } = evidence;
  if (!searches.length && !gap && !nextTo) return null;
  return (
    <div className="mt-3 space-y-1.5 rounded-xl bg-slate-50 p-3">
      {searches.length ? (
        <div>
          <p className="text-xs font-semibold text-slate-600">People search:</p>
          <ul className="mt-1 flex flex-wrap gap-1.5">
            {searches.map((term) => (
              <li key={term} className="max-w-full break-words rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-800">
                {term}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {gap ? (
        <p className="text-sm text-slate-700">
          <span className="font-semibold">Fills a gap in</span> {gap}
        </p>
      ) : null}
      {nextTo ? (
        <p className="text-sm text-slate-700">
          <span className="font-semibold">Sits next to</span> {nextTo}
        </p>
      ) : null}
    </div>
  );
}
