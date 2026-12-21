"use client";

import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { FOLD_COOKIE, PANE_LABEL, type Pane } from "@/lib/run-sheet/panes";

type PaneView = { count: number; needYou: number; body: ReactNode };

function remember(folded: Pane | null) {
  document.cookie = `${FOLD_COOKIE}=${folded ?? ""}; path=/run-sheet; max-age=31536000; samesite=lax`;
}

const HEADER = "flex w-full items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900";

/**
 * Clients | Everything else, split down the middle; stacked on a phone. The Clients header is a
 * drop-down that filters by client, and two small arrows on the divider fold a pane away
 * (Tom, 2026-12-21). An arrow pushes the divider its way: first back to the middle, then to the edge.
 */
export function Panes({
  folded: initial,
  client,
  choices,
  total,
  panes,
}: {
  folded: Pane | null;
  client: string | null;
  choices: Array<{ name: string; count: number }>;
  total: number;
  panes: Record<Pane, PaneView>;
}) {
  const [folded, setFolded] = useState(initial);
  const fold = (pane: Pane | null) => {
    setFolded(pane);
    remember(pane);
  };
  const toward = (pane: Pane) => {
    const across: Pane = pane === "clients" ? "other" : "clients";
    return {
      label: folded === across ? `Show ${PANE_LABEL[across]}` : `Hide ${PANE_LABEL[pane]}`,
      disabled: folded === pane,
      onClick: () => fold(folded === across ? null : pane),
    };
  };
  const width = (pane: Pane) => (folded === pane ? "hidden" : "min-w-0 lg:flex-1 lg:basis-0");
  return (
    <div className="mt-3 flex flex-col lg:flex-row">
      <section aria-label={PANE_LABEL.clients} className={width("clients")}>
        <ClientFilter client={client} choices={choices} total={total} view={panes.clients} />
        {panes.clients.body}
      </section>

      <div className="relative my-8 h-px shrink-0 bg-slate-300 lg:mx-4 lg:my-0 lg:h-auto lg:w-px">
        <div className="absolute left-1/2 top-1/2 z-10 flex -translate-x-1/2 -translate-y-1/2 flex-col gap-0.5 lg:sticky lg:left-auto lg:top-4 lg:w-5 lg:-translate-x-[calc(50%-0.5px)] lg:translate-y-0">
          <Arrow {...toward("clients")}>
            <ChevronLeft className="hidden h-3.5 w-3.5 lg:block" aria-hidden />
            <ChevronUp className="h-3.5 w-3.5 lg:hidden" aria-hidden />
          </Arrow>
          <Arrow {...toward("other")}>
            <ChevronRight className="hidden h-3.5 w-3.5 lg:block" aria-hidden />
            <ChevronDown className="h-3.5 w-3.5 lg:hidden" aria-hidden />
          </Arrow>
        </div>
      </div>

      <section aria-label={PANE_LABEL.other} className={width("other")}>
        <h2 className={HEADER}>
          {PANE_LABEL.other}
          <Counts view={panes.other} />
        </h2>
        {panes.other.body}
      </section>
    </div>
  );
}

function Counts({ view }: { view: PaneView }) {
  return (
    <>
      <span className="font-normal text-slate-500">{view.count}</span>
      <span className="ml-auto shrink-0 text-xs font-normal text-slate-500">{view.needYou} need you</span>
    </>
  );
}

function Arrow({ label, disabled, onClick, children }: { label: string; disabled: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="flex h-5 w-5 items-center justify-center rounded border border-slate-300 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-40"
    >
      {children}
    </button>
  );
}

/** The whole header is the drop-down: a native select laid over it, so a phone shows its own picker. */
function ClientFilter({
  client,
  choices,
  total,
  view,
}: {
  client: string | null;
  choices: Array<{ name: string; count: number }>;
  total: number;
  view: PaneView;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const [pending, start] = useTransition();
  const choose = (name: string) => {
    const next = new URLSearchParams(search.toString());
    if (name) next.set("client", name);
    else next.delete("client");
    const query = next.toString();
    start(() => router.push(query ? `${pathname}?${query}` : pathname, { scroll: false }));
  };
  return (
    <h2 className={`${HEADER} relative hover:bg-slate-50 has-focus-visible:ring-2 has-focus-visible:ring-sky-500 ${pending ? "opacity-60" : ""}`}>
      <span className="truncate">{client ?? PANE_LABEL.clients}</span>
      <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" aria-hidden />
      <Counts view={view} />
      <select
        aria-label="Filter by client"
        value={client ?? ""}
        onChange={(event) => choose(event.target.value)}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
      >
        <option value="">All clients ({total})</option>
        {/* A client whose last row was just finished stays picked, showing an empty list. */}
        {client && !choices.some((c) => c.name === client) ? <option value={client}>{client} (0)</option> : null}
        {choices.map((c) => (
          <option key={c.name} value={c.name}>
            {c.name} ({c.count})
          </option>
        ))}
      </select>
    </h2>
  );
}
