import Link from "next/link";
import { AGENT_LABEL, type RunItem, type RunState } from "@/lib/run-sheet/build";
import { PRIORITY_STYLE } from "./priorityStyle";
import { SortButtons } from "./SortButtons";
import { priorityTarget } from "@/lib/run-sheet/priority";
import { ClaudeStar } from "./ClaudeStar";

/** Static glyphs for rows no agent is on. Monospace, so they line up. */
const GLYPH: Record<RunState, { char: string; className: string; label: string }> = {
  blocked: { char: "?", className: "text-amber-600", label: "Waiting for you" },
  overdue: { char: "!", className: "text-red-600", label: "Overdue" },
  due: { char: "○", className: "text-slate-500", label: "Due" },
  waiting: { char: "◷", className: "text-amber-500", label: "Waiting" },
  scheduled: { char: "·", className: "text-slate-400", label: "Later" },
};

/**
 * One line; its background is its priority group (agent rows stay white). `sorting`: Sort mode,
 * with the four priority buttons in place of the chip and due date.
 */
export function RunRow({
  item,
  today,
  sorting = false,
  chat = false,
}: {
  item: RunItem;
  today: string;
  sorting?: boolean;
  /** Tapping opens the item's chat over the list (the firm owner). */
  chat?: boolean;
}) {
  const glyph = GLYPH[item.state];
  const working = item.agent?.status === "working" ? item.agent : null;
  const target = priorityTarget(item);
  const background = item.kind ? PRIORITY_STYLE[item.priority].row : "bg-white";
  return (
    <li className={`flex min-w-0 items-center ${background}`}>
      <Link
        // The firm owner gets the item's chat over the list; everyone else its details page.
        href={chat ? `/run-sheet?${sorting ? "sort=1&" : ""}item=${encodeURIComponent(item.id)}` : item.href}
        scroll={false}
        className="flex min-w-0 flex-1 items-center gap-2 px-3 py-2 text-sm hover:bg-black/[0.04] focus-visible:bg-black/[0.04] focus-visible:outline-none"
      >
        {working ? (
          <ClaudeStar label={`${AGENT_LABEL[working.kind]} · ${working.name} · working`} />
        ) : item.agent?.status === "blocked" ? (
          <span
            role="img"
            aria-label="Agent waiting for your answer"
            title={`${AGENT_LABEL[item.agent.kind]} · ${item.agent.name} · waiting for you`}
            className="inline-flex w-4 shrink-0 justify-center font-mono text-sm leading-none text-amber-600"
          >
            ?
          </span>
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
          <span className="text-slate-900">{item.title}</span>
          {item.priorityMoved ? (
            <span
              className="ml-1 text-xs font-semibold text-violet-600"
              title={`The agent moved this ${item.priorityMoved} today: ${item.priorityReason}`}
              aria-label={`Moved ${item.priorityMoved} by the agent today`}
            >
              {item.priorityMoved === "up" ? "↑" : "↓"}
            </span>
          ) : null}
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
      {sorting && target ? <SortButtons target={target} kind={item.kind} itemId={item.id} priority={item.priority} /> : null}
    </li>
  );
}

function OwnerChip({ item }: { item: RunItem }) {
  if (item.trusted) {
    return (
      <span className="shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-800 ring-1 ring-inset ring-emerald-300">
        Trusted
      </span>
    );
  }
  if (item.owner === "you") {
    return (
      <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-900 ring-1 ring-inset ring-amber-300">
        Needs you
      </span>
    );
  }
  return (
    <span className="shrink-0 rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 ring-1 ring-inset ring-slate-300">Auto</span>
  );
}

function dueLabel(item: RunItem, today: string) {
  if (item.agent?.status === "working" && !item.dueOn) return "now";
  if (!item.dueOn) return "";
  if (item.dueOn === today) return "today";
  const [, m, d] = item.dueOn.split("-").map(Number);
  return `${m}/${d}`;
}
