import type { Priority } from "@/lib/run-sheet/build";

/**
 * One colour per priority group: red, yellow, white, grey, strong enough to tell apart at a glance
 * (Tom, 2026-12-13: the pale red and orange were hard to discern). The row's background is the
 * group (Tom: "a background colour ... doesn't require any additional columns or other elements");
 * `on` colours the selected Sort button, `swatch` the key above the list.
 */
export const PRIORITY_STYLE: Record<Priority, { row: string; swatch: string; on: string; letter: string }> = {
  urgent: { row: "bg-red-200", swatch: "bg-red-300", on: "border-red-600 bg-red-600 text-white", letter: "U" },
  high: { row: "bg-yellow-100", swatch: "bg-yellow-200", on: "border-yellow-500 bg-yellow-500 text-white", letter: "H" },
  normal: { row: "bg-white", swatch: "bg-white", on: "border-slate-600 bg-slate-600 text-white", letter: "N" },
  low: { row: "bg-slate-200", swatch: "bg-slate-300", on: "border-slate-400 bg-slate-400 text-white", letter: "L" },
};
