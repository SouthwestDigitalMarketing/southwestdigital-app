import type { Priority } from "@/lib/run-sheet/build";

/** One colour per priority group (Tom, 2026-12-13: make the groups obvious at a glance). */
export const PRIORITY_STYLE: Record<Priority, { stripe: string; dot: string; text: string; on: string; letter: string }> = {
  urgent: { stripe: "border-l-red-500", dot: "bg-red-500", text: "text-red-700", on: "border-red-600 bg-red-600 text-white", letter: "U" },
  high: { stripe: "border-l-amber-400", dot: "bg-amber-400", text: "text-amber-700", on: "border-amber-500 bg-amber-500 text-white", letter: "H" },
  normal: { stripe: "border-l-slate-300", dot: "bg-slate-400", text: "text-slate-600", on: "border-slate-600 bg-slate-600 text-white", letter: "N" },
  low: { stripe: "border-l-slate-100", dot: "bg-slate-200", text: "text-slate-400", on: "border-slate-400 bg-slate-400 text-white", letter: "L" },
};
