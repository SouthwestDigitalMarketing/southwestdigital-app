"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";

/** Long text Tom typed or dictated, folded to a few lines with Show all (Tom, 2026-12-03: it took up the screen). */
export function FoldText({ label, text, lines = 3 }: { label: string; text: string; lines?: number }) {
  const [open, setOpen] = useState(false);
  const long = text.length > 220 || text.split("\n").length > lines;
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p
        className="mt-1 whitespace-pre-line text-sm text-slate-600"
        style={open || !long ? undefined : { display: "-webkit-box", WebkitLineClamp: lines, WebkitBoxOrient: "vertical", overflow: "hidden" }}
      >
        {text}
      </p>
      {long ? (
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="mt-1 inline-flex items-center gap-1 text-sm font-semibold text-slate-700 underline">
          {open ? "Show less" : "Show all"}
          <ChevronDown size={14} className={open ? "rotate-180" : ""} aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}
