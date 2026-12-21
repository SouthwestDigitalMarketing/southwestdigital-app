import Link from "next/link";
import { AGENT_LABEL, type RunItem } from "@/lib/run-sheet/build";
import { PRIORITY_STYLE } from "./priorityStyle";
import { SortButtons } from "./SortButtons";
import { priorityTarget } from "@/lib/run-sheet/priority";
import { ClaudeStar } from "./ClaudeStar";

/**
 * One line; its background is its priority group (agent rows stay white),
 * so no status, SOP or moved icons (Tom, 2026-12-21). Only an agent on the row gets a mark: the
 * working star, or "?" when it waits for an answer. `sorting`: Sort mode,
 * the only place the due date shows (red = overdue), with the four priority buttons instead of the chip.
 */
export function RunRow({ item, today, sorting = false }: { item: RunItem; today: string; sorting?: boolean }) {
  const working = item.agent?.status === "working" ? item.agent : null;
  const target = priorityTarget(item);
  const background = item.kind ? PRIORITY_STYLE[item.priority].row : "bg-white";
  return (
    <li className={`flex min-w-0 items-center ${background}`}>
      <Link
        href={item.href}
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
        ) : null}
        <span className="min-w-0 flex-1 truncate">
          <span className="text-slate-900">{item.title}</span>
          {item.who ? <span className="text-slate-400"> · {item.who}</span> : null}
        </span>
        {sorting ? null : <OwnerChip item={item} />}
        {sorting ? (
          <span
            className={`w-11 shrink-0 text-right text-xs tabular-nums ${item.state === "overdue" ? "text-red-600" : "text-slate-500"}`}
          >
            {item.state === "overdue" ? <span className="sr-only">Overdue </span> : null}
            {dueLabel(item, today)}
          </span>
        ) : null}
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
