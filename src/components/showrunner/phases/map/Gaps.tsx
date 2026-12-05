import Link from "next/link";
import { Sparkles } from "lucide-react";
import type { TopicGap } from "@/lib/showrunner/channel-map";
import { SourceBadges } from "./SearchTerms";

const MAX_GAPS = 4;

/** Gaps: topics people search for more than the channel covers them, each with its top searches and a Spark link. */
export function Gaps({ gaps, planId }: { gaps: TopicGap[]; planId: string }) {
  const open = gaps.filter((gap) => gap.gap > 0 && gap.demand > 0).slice(0, MAX_GAPS);
  if (!open.length) return <p className="text-sm text-slate-600">No clear gaps right now. Our videos cover what people search for.</p>;
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {open.map((gap) => (
        <li key={gap.topic} className="flex flex-col rounded-xl border border-slate-200 p-3">
          <p className="text-base font-semibold text-slate-900">{gap.topic}</p>
          <p className="text-xs text-slate-500">
            {gap.videos === 0 ? "No videos yet" : gap.videos === 1 ? "1 video" : `${gap.videos} videos`} · {gap.demand} search hits
          </p>
          <ul className="mt-2 space-y-1">
            {gap.terms.map((term) => (
              <li key={term.term} className="flex items-start justify-between gap-2 text-sm text-slate-800">
                <span className="min-w-0 break-words">{term.term}</span>
                <SourceBadges term={term} />
              </li>
            ))}
          </ul>
          <Link
            href={`/showrunner/video/${encodeURIComponent(planId)}?phase=ideas&focus=${encodeURIComponent(gap.topic)}`}
            className="mt-3 inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-800"
          >
            <Sparkles size={16} aria-hidden="true" /> Spark ideas for this
          </Link>
        </li>
      ))}
    </ul>
  );
}
