import Link from "next/link";
import { Sparkles } from "lucide-react";
import type { TopicGap } from "@/lib/showrunner/channel-map";
import { SourceBadges } from "./SearchTerms";

const MAX_GAPS = 4;

/**
 * Gaps: topics people search for more than the channel covers them, each with its top searches and a Spark link. The
 * first is the best next topic and carries the screen's one red button (Tom, 2026-12-05).
 */
export function Gaps({ gaps, planId }: { gaps: TopicGap[]; planId: string }) {
  const open = gaps.filter((gap) => gap.gap > 0 && gap.demand > 0).slice(0, MAX_GAPS);
  if (!open.length) return <p className="text-sm text-slate-600">No clear gaps right now. Our videos cover what people search for.</p>;
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {open.map((gap, at) => (
        <li key={gap.topic} className={`flex flex-col rounded-xl border p-3 ${at === 0 ? "border-slate-900" : "border-slate-200"}`}>
          {at === 0 ? <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Best next topic</p> : null}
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
            className={`mt-3 inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-4 text-sm font-semibold ${
              at === 0 ? "bg-[#ff0000] text-white hover:bg-red-700" : "border border-slate-300 bg-white text-slate-800 hover:bg-slate-50"
            }`}
          >
            <Sparkles size={16} aria-hidden="true" /> Spark ideas for this
          </Link>
        </li>
      ))}
    </ul>
  );
}
