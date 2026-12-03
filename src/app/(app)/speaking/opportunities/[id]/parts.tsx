import type { ReactNode } from "react";

/** One labelled fact; hidden when there is nothing to show. */
export function Fact({ label, value }: { label: string; value: ReactNode }) {
  if (value === null || value === undefined || value === "") return null;
  return <div className="min-w-0"><dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</dt><dd className="mt-0.5 whitespace-pre-line break-words">{value}</dd></div>;
}

export function LinkOut({ href, children }: { href: string | null; children?: ReactNode }) {
  return href ? <a className="underline underline-offset-2" href={href} target="_blank" rel="noopener noreferrer">{children ?? href}</a> : null;
}
