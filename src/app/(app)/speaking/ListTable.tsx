import Link from "next/link";
import type { ReactNode } from "react";

export type ListItem = {
  id: string;
  title: string;
  /** One short grey line under the name. */
  sub?: string | null;
  /** Status pill, due day or time, kept to a few words. */
  right?: ReactNode;
  rightSub?: string | null;
  /** Red right-hand text, e.g. a late follow-up. */
  urgent?: boolean;
};

/**
 * Speaking lists on the phone (Tom, 2026-12-03): two narrow columns, no sideways
 * scrolling; tapping anywhere on a row opens the opportunity page, where the detail is.
 */
export function ListTable({ items, heads, empty }: { items: ListItem[]; heads: [string, string]; empty: string }) {
  const cell = "block px-3 py-3";
  return (
    <div className="mt-3 overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <table className="w-full table-fixed text-left text-sm">
        <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
          <tr><th className="px-3 py-2">{heads[0]}</th><th className="w-32 px-3 py-2 text-right sm:w-44">{heads[1]}</th></tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {items.map((item) => {
            const href = `/speaking/opportunities/${item.id}`;
            return <tr key={item.id} className="align-top hover:bg-slate-50">
              <td className="p-0"><Link className={`${cell} min-w-0`} href={href}>
                <span className="block break-words font-semibold text-slate-900">{item.title}</span>
                {item.sub ? <span className="mt-0.5 block truncate text-slate-500">{item.sub}</span> : null}
              </Link></td>
              <td className="p-0"><Link className={`${cell} text-right`} href={href} tabIndex={-1} aria-hidden>
                <span className={`block ${item.urgent ? "font-semibold text-red-700" : "text-slate-700"}`}>{item.right ?? ""}</span>
                {item.rightSub ? <span className="mt-0.5 block text-xs text-slate-500">{item.rightSub}</span> : null}
              </Link></td>
            </tr>;
          })}
          {!items.length ? <tr><td colSpan={2} className="px-3 py-4 text-slate-500">{empty}</td></tr> : null}
        </tbody>
      </table>
    </div>
  );
}
