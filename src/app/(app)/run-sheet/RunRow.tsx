import Link from "next/link";
import type { RunItem, RunState } from "@/lib/run-sheet/build";
import { AgentSpinner } from "./AgentSpinner";
import { PRIORITY_STYLE } from "./priorityStyle";
import { SortButtons } from "./SortButtons";

/** Static glyphs for rows no agent is on. Monospace, so they line up with the spinners. */
const GLYPH: Record<RunState, { char: string; className: string; label: string }> = {
  blocked: { char: "?", className: "text-amber-600", label: "Waiting for you" },
  overdue: { char: "!", className: "text-red-600", label: "Overdue" },
  due: { char: "○", className: "text-slate-500", label: "Due" },
  waiting: { char: "◷", className: "text-amber-500", label: "Waiting" },
  scheduled: { char: "·", className: "text-slate-400", label: "Later" },
};

/**
 * One line. The left stripe is the row's priority colour. `showPriority`: rows outside the
 * priority groups (Later) also name Urgent and High before the title. `sorting`: Sort mode, with
 * the four priority buttons in place of the chip and due date.
 */
export function RunRow({
  item,
  today,
  showPriority = false,
  sorting = false,
}: {
  item: RunItem;
  today: string;
  showPriority?: boolean;
  sorting?: boolean;
}) {
  const glyph = GLYPH[item.state];
  const stripe = item.kind ? PRIORITY_STYLE[item.priority].stripe : "border-l-transparent";
  return (
    <li className={`flex min-w-0 items-center border-l-4 ${stripe}`}>
      <Link
        href={item.href}
        className="flex min-w-0 flex-1 items-center gap-2 px-3 py-2 text-sm hover:bg-slate-50 focus-visible:bg-slate-50 focus-visible:outline-none"
      >
        {item.agent ? (
          <AgentSpinner agent={item.agent} />
        ) : (
          <span
            role="img"
            aria-label={glyph.label}
            title={glyph.label}
            className={`inline-flex w-4 shrink-0 justify-center font-mono text-sm leading-none ${glyph.className}`}
          >
            {glyph.char}
          </span>
        )}
        <span className="min-w-0 flex-1 truncate">
          {showPriority && (item.priority === "urgent" || item.priority === "high") ? (
            <span className={`font-medium ${PRIORITY_STYLE[item.priority].text}`}>
              {item.priority === "urgent" ? "Urgent" : "High"} ·{" "}
            </span>
          ) : null}
          <span className="text-slate-900">{item.title}</span>
          {item.who ? <span className="text-slate-400"> · {item.who}</span> : null}
        </span>
        {!sorting && item.kind ? (
          <span
            role="img"
            aria-label={item.sop ? `SOP: ${item.sop.title}` : "No SOP yet"}
            title={item.sop ? item.sop.title : "No SOP yet"}
            className={`shrink-0 text-[10px] leading-none ${item.sop ? "text-emerald-600" : "text-slate-300"}`}
          >
            {item.sop ? "●" : "○"}
          </span>
        ) : null}
        {sorting ? null : <OwnerChip item={item} />}
        {sorting ? null : (
          <span
            className={`w-11 shrink-0 text-right text-xs tabular-nums ${item.state === "overdue" ? "text-red-600" : "text-slate-500"}`}
          >
            {dueLabel(item, today)}
          </span>
        )}
      </Link>
      {sorting && item.kind ? <SortButtons kind={item.kind} itemId={item.id} priority={item.priority} /> : null}
    </li>
  );
}

function OwnerChip({ item }: { item: RunItem }) {
  if (item.trusted) {
    return (
      <span className="shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-800">
        Trusted
      </span>
    );
  }
  if (item.owner === "you") {
    return (
      <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-900">
        Needs you
      </span>
    );
  }
  return (
    <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">Auto</span>
  );
}

function dueLabel(item: RunItem, today: string) {
  if (item.agent?.status === "working" && !item.dueOn) return "now";
  if (!item.dueOn) return "";
  if (item.dueOn === today) return "today";
  const [, m, d] = item.dueOn.split("-").map(Number);
  return `${m}/${d}`;
}
