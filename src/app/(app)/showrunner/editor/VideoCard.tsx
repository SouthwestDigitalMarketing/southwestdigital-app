import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";

/** "Dec 6, 2026", Central time like the rest of the firm's dates. */
export function cardDate(at: Date | string): string {
  return new Date(at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/Chicago" });
}

function scoreClass(score: number | null): string {
  if (score === null) return "bg-slate-100 text-slate-500";
  return score >= 80 ? "bg-emerald-50 text-emerald-800" : score >= 50 ? "bg-amber-50 text-amber-800" : "bg-rose-50 text-rose-800";
}

/**
 * One row of the Videos list (Tom, 2026-12-06: a video in the works looks like a published one). Thumbnail (blank until
 * ripley makes one), title, "date · state", and the score pill: "Score –" until there is one, "~74" for an estimate.
 * `after` sits outside the link (the discard trash).
 */
export function VideoCard({ href, thumbnail, title, line, note, score, estimate = false, highlight = false, prefetch, after }: {
  href: string;
  thumbnail?: string | null;
  title: string;
  line: string;
  /** A second line, e.g. "Performance 82 · top in clicks" under Best performing. */
  note?: string;
  /** null = not scored yet; undefined = no pill (older rows without a scorecard). */
  score?: number | null;
  estimate?: boolean;
  highlight?: boolean;
  /** false for a link whose page writes on open (a moment getting its video). */
  prefetch?: boolean;
  after?: ReactNode;
}) {
  return (
    <li className={`flex items-center gap-1 rounded-xl border bg-white ${after ? "pr-1" : ""} ${highlight ? "border-amber-300" : "border-slate-200"}`}>
      <Link href={href} prefetch={prefetch} className="flex min-w-0 flex-1 items-center gap-3 rounded-xl p-2 hover:bg-slate-50">
        {thumbnail ? (
          // eslint-disable-next-line @next/next/no-img-element -- inline data: JPEG from ripley
          <img src={thumbnail} alt="" className="aspect-video w-28 shrink-0 rounded-lg object-cover" />
        ) : (
          <span className="aspect-video w-28 shrink-0 rounded-lg bg-slate-100" aria-hidden="true" />
        )}
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 text-sm font-semibold leading-snug text-slate-900">{title}</span>
          <span className={`mt-0.5 block text-xs ${highlight ? "font-semibold text-amber-800" : "text-slate-500"}`}>{line}</span>
          {note ? <span className="mt-0.5 block text-xs font-semibold text-slate-700">{note}</span> : null}
          {score !== undefined ? (
            <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${scoreClass(score)}`}>
              Score {score === null ? "–" : estimate ? `~${score}` : score}
            </span>
          ) : null}
        </span>
        <ChevronRight size={16} aria-hidden="true" className="shrink-0 text-slate-400" />
      </Link>
      {after}
    </li>
  );
}
