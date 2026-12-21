import { Check } from "lucide-react";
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
 * the only place the due date shows (red = overdue), with the four priority buttons instead of the owner icon.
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
        {sorting ? null : <OwnerIcon item={item} />}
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

/** Who does it, as an icon (Tom, 2026-12-21): Claude's burst = Auto, ! = Needs you, check = Trusted. */
function OwnerIcon({ item }: { item: RunItem }) {
  const [label, look] = item.trusted
    ? ["Trusted: the AI does it by the SOP", "bg-emerald-100 text-emerald-800 ring-emerald-300"]
    : item.owner === "you"
      ? ["Needs you", "bg-amber-100 text-amber-900 ring-amber-400"]
      : ["Auto: an agent does it", "bg-white text-[#d97757] ring-slate-300"];
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full ring-1 ring-inset ${look}`}
    >
      {item.trusted ? (
        <Check className="h-3 w-3" strokeWidth={3} aria-hidden />
      ) : item.owner === "you" ? (
        <span className="text-xs font-bold leading-none" aria-hidden>
          !
        </span>
      ) : (
        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" aria-hidden>
          <path d="M13.6 12.2L22.5 13.5M13.2 13.1L19.0 18.3M12.6 13.5L15.9 21.6M11.7 13.6L10.1 21.0M11.0 13.3L5.5 20.4M10.5 12.5L2.9 15.0M10.4 11.8L1.9 10.6M10.8 10.9L5.1 5.8M11.4 10.5L8.0 2.2M12.3 10.4L14.0 2.8M13.0 10.7L18.3 3.9M13.5 11.5L21.0 9.1" />
        </svg>
      )}
    </span>
  );
}

function dueLabel(item: RunItem, today: string) {
  if (item.agent?.status === "working" && !item.dueOn) return "now";
  if (!item.dueOn) return "";
  if (item.dueOn === today) return "today";
  const [, m, d] = item.dueOn.split("-").map(Number);
  return `${m}/${d}`;
}
