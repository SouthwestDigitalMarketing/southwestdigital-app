"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowDownUp, Check } from "lucide-react";
import { Sheet } from "@/components/showrunner/phases/improve/Sheet";
import { SORTS, type SortId } from "./sorts";

/** Sort for the published videos (Tom, 2026-12-06): a button that opens a sheet of options; the choice is ?sort=. */
export function SortButton({ current }: { current: SortId }) {
  const [open, setOpen] = useState(false);
  const label = SORTS.find((sort) => sort.id === current)?.label ?? SORTS[0].label;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
      >
        <ArrowDownUp size={16} aria-hidden="true" /> Sort<span className="sr-only">: {label}</span>
      </button>
      {open ? (
        <Sheet id="sort-videos" kicker="Published videos" heading="Sort by" onClose={() => setOpen(false)}>
          <ul className="flex flex-col gap-1">
            {SORTS.map((sort) => (
              <li key={sort.id}>
                <Link
                  href={sort.id === SORTS[0].id ? "?" : `?sort=${sort.id}`}
                  scroll={false}
                  onClick={() => setOpen(false)}
                  aria-current={sort.id === current ? "true" : undefined}
                  className={`flex min-h-12 items-center justify-between rounded-xl px-3 text-base ${
                    sort.id === current ? "bg-slate-100 font-semibold text-slate-900" : "text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  {sort.label}
                  {sort.id === current ? <Check size={18} aria-hidden="true" className="text-slate-900" /> : null}
                </Link>
              </li>
            ))}
          </ul>
        </Sheet>
      ) : null}
    </>
  );
}
