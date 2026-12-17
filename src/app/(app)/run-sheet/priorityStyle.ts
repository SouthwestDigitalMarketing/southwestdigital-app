import type { Priority } from "@/lib/run-sheet/build";

/**
 * One colour per priority group. The row's background is the group (Tom, 2026-12-13: "a background
 * colour ... doesn't require any additional columns or other elements"); `on` colours the selected
 * Sort button, `swatch` the key above the list.
 */
export const PRIORITY_STYLE: Record<Priority, { row: string; swatch: string; on: string; letter: string }> = {
  urgent: { row: "bg-red-100", swatch: "bg-red-200", on: "border-red-600 bg-red-600 text-white", letter: "U" },
  high: { row: "bg-orange-100", swatch: "bg-orange-200", on: "border-orange-500 bg-orange-500 text-white", letter: "H" },
  normal: { row: "bg-white", swatch: "bg-white", on: "border-slate-600 bg-slate-600 text-white", letter: "N" },
  low: { row: "bg-slate-100", swatch: "bg-slate-200", on: "border-slate-400 bg-slate-400 text-white", letter: "L" },
};
