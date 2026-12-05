import type { SearchTerm } from "@/lib/showrunner/search-demand";
import type { MapTopic } from "@/lib/showrunner/channel-map";

const SHOWN = 6;

/** G and YT badges: which autocomplete offered the phrase. */
export function SourceBadges({ term }: { term: Pick<SearchTerm, "google" | "youtube"> }) {
  return (
    <span className="inline-flex shrink-0 gap-1">
      {term.google ? <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[11px] font-bold text-sky-800" title="Google">G</span> : null}
      {term.youtube ? <span className="rounded bg-red-100 px-1.5 py-0.5 text-[11px] font-bold text-red-700" title="YouTube">YT</span> : null}
    </span>
  );
}

function TermRow({ term }: { term: SearchTerm }) {
  return (
    <li className="flex items-start justify-between gap-2 py-1.5 text-sm text-slate-800">
      <span className="min-w-0 break-words">{term.term}</span>
      <SourceBadges term={term} />
    </li>
  );
}

/** "What people search for": the top terms grouped by topic, busiest topic first. */
export function SearchTerms({ terms, topics }: { terms: SearchTerm[]; topics: MapTopic[] }) {
  const groups = new Map<string, SearchTerm[]>();
  for (const term of terms) {
    const key = term.topic ?? "Other";
    groups.set(key, [...(groups.get(key) ?? []), term]);
  }
  const order = [...topics].sort((a, b) => b.demand - a.demand).map((topic) => topic.name);
  const names = [...order.filter((name) => groups.has(name)), ...[...groups.keys()].filter((name) => !order.includes(name))];
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {names.map((name) => {
        const list = groups.get(name)!;
        return (
          <div key={name} className="rounded-xl border border-slate-200 p-3">
            <h4 className="text-sm font-semibold text-slate-900">{name}</h4>
            <ul className="mt-1 divide-y divide-slate-100">
              {list.slice(0, SHOWN).map((term) => (
                <TermRow key={term.term} term={term} />
              ))}
            </ul>
            {list.length > SHOWN ? (
              <details className="mt-1">
                <summary className="flex min-h-10 cursor-pointer items-center text-sm font-semibold text-slate-600">{list.length - SHOWN} more</summary>
                <ul className="divide-y divide-slate-100">
                  {list.slice(SHOWN).map((term) => (
                    <TermRow key={term.term} term={term} />
                  ))}
                </ul>
              </details>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
