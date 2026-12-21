import { requireStaffBrand } from "@/lib/brands/staff";
import { PRIORITIES, PRIORITY_LABEL } from "@/lib/run-sheet/build";
import { loadRunSheet } from "@/lib/run-sheet/load";
import { clientChoices, FOLD_COOKIE, foldedPane, onlyClient, paneSheet, type PaneSheet } from "@/lib/run-sheet/panes";
import { cookies } from "next/headers";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { AddTask } from "./AddTask";
import { AutoRefresh } from "./AutoRefresh";
import { Panes } from "./Panes";
import { PRIORITY_STYLE } from "./priorityStyle";
import { RunRow } from "./RunRow";

export const dynamic = "force-dynamic";

/** Run Sheet (Tom, 2026-12-10): everything to do this month on one scroll. */
export default async function RunSheetPage({
  searchParams,
}: {
  searchParams: Promise<{ sort?: string; preview?: string; client?: string }>;
}) {
  const { brand, isPlatformOperator, session } = await requireStaffBrand();
  // Sort mode (Tom, 2026-12-13): U H N L on every row; only the firm owner can change priority.
  const params = await searchParams;
  const sorting = isPlatformOperator && params.sort === "1";
  const loaded = await loadRunSheet({ brand, isPlatformOperator, actorUserId: session.user.id });
  // Dev server only: ?preview=shimmer shows the working star on the first three Now rows, so the
  // look can be seen when no agent happens to be working (Tom, 2026-12-13). Never in production.
  const previewShimmer = process.env.NODE_ENV === "development" && params.preview === "shimmer";
  const sheet = previewShimmer ? withShimmerPreview(loaded) : loaded;
  const brands = isPlatformOperator
    ? await prisma.brand.findMany({ where: { deletedAt: null }, select: { slug: true, name: true }, orderBy: { name: "asc" } })
    : [];
  const everything = [...sheet.now, ...sheet.later.flatMap((day) => day.items)];
  const movedUp = everything.filter((item) => item.priorityMoved === "up").length;
  const movedDown = everything.filter((item) => item.priorityMoved === "down").length;
  const month = new Date(`${sheet.monthStart}T12:00:00Z`).toLocaleDateString("en-US", {
    timeZone: "UTC",
    month: "long",
    year: "numeric",
  });

  // ?client=<name> filters the Clients pane (Tom, 2026-12-21). In the address, so Back keeps it.
  const client = typeof params.client === "string" && params.client ? params.client : null;
  const allClients = paneSheet(sheet, "clients");
  const choices = clientChoices(allClients);
  const clientRows = client ? onlyClient(allClients, client) : allClients;
  const pane = (rows: PaneSheet) => ({
    count: rows.count,
    needYou: rows.needYou,
    body: <PaneBody rows={rows} today={sheet.today} sorting={sorting} />,
  });

  return (
    <div className="px-4 py-4 sm:p-8">
      {/* No refresh while sorting: rows would jump under a finger between taps. */}
      {sorting ? null : <AutoRefresh seconds={8} />}
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-xl font-semibold text-slate-900">Run Sheet</h1>
        <div className="flex items-center gap-3">
          <p className="text-sm text-slate-500">{month}</p>
          {isPlatformOperator ? (
            <Link
              href={sheetHref({ sort: !sorting, client })}
              className={`rounded-lg px-3 py-1.5 text-sm font-medium ${
                sorting ? "bg-slate-900 text-white" : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              {sorting ? "Done sorting" : "Sort"}
            </Link>
          ) : null}
        </div>
      </div>
      <p className="mt-1 text-xs text-slate-500">
        {sheet.counts.working} agent{sheet.counts.working === 1 ? "" : "s"} working · {sheet.counts.you} need you ·{" "}
        {sheet.counts.auto} auto · SOPs on {sheet.counts.withSop} of {sheet.counts.now + sheet.counts.later} ·{" "}
        {sheet.counts.trusted} trusted
        {sheet.agentsVisible ? null : " · live agents show only on ripley"}
      </p>
      {movedUp + movedDown > 0 ? (
        <p className="mt-1 text-xs text-violet-700">
          The agent moved {movedUp} up and {movedDown} down today (marked ↑ ↓; open an item to see why).
        </p>
      ) : null}
      {isPlatformOperator && !sorting ? (
        <div className="mt-3">
          <AddTask brands={brands} defaultBrand={brand.slug} />
        </div>
      ) : null}
      {sorting ? (
        <p className="mt-3 rounded-lg bg-slate-900 px-3 py-2 text-sm text-white">
          Tap U, H, N or L on a row to move it to Urgent, High, Normal or Low. It applies to every item of that kind.
        </p>
      ) : null}

      <div className="mt-4 flex justify-end px-1 text-xs text-slate-500">
        <PriorityKey />
      </div>
      <Panes
        folded={foldedPane((await cookies()).get(FOLD_COOKIE)?.value)}
        client={client}
        choices={choices}
        total={allClients.count}
        panes={{ clients: pane(clientRows), other: pane(paneSheet(sheet, "other")) }}
      />
    </div>
  );
}

/** One pane: Now, then Later this month. */
function PaneBody({ rows, today, sorting }: { rows: PaneSheet; today: string; sorting: boolean }) {
  return (
    <>
      <h3 className="mt-3 px-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
        Now <span className="font-normal text-slate-400">{rows.now.length}</span>
      </h3>
      {/* One card. Highest priority first, oldest first inside each; the row colour is the priority (Tom, 2026-12-13). */}
      {rows.now.length === 0 ? (
        <p className="mt-2 px-1 text-sm text-slate-500">Nothing due right now.</p>
      ) : (
        <ul className="mt-2 divide-y divide-slate-200/70 overflow-hidden rounded-xl border border-slate-200 bg-white">
          {rows.now.map((item) => (
            <RunRow key={item.id} item={item} today={today} sorting={sorting} />
          ))}
        </ul>
      )}

      <h3 className="mt-6 px-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Later this month</h3>
      {rows.later.length === 0 ? (
        <p className="mt-2 px-1 text-sm text-slate-500">Nothing else this month.</p>
      ) : (
        // One card, like Now (Tom, 2026-12-13: no card per day). A slim date line starts each day,
        // naming the day when it is special (Reminder Day, an offer that expires).
        <ul className="mt-2 divide-y divide-slate-200/70 overflow-hidden rounded-xl border border-slate-200 bg-white">
          {rows.later.flatMap((day) => [
            <li key={`day-${day.date}`} className="truncate bg-slate-50 px-3 py-1 text-[11px] font-medium text-slate-500">
              {dayLabel(day.date)}
              {day.marks.map((mark) => (
                <span key={mark} className="text-slate-800"> · {mark}</span>
              ))}
            </li>,
            ...day.items.map((item) => <RunRow key={item.id} item={item} today={today} sorting={sorting} />),
          ])}
        </ul>
      )}
    </>
  );
}

function sheetHref({ sort, client }: { sort: boolean; client: string | null }) {
  const query = new URLSearchParams({ ...(sort ? { sort: "1" } : {}), ...(client ? { client } : {}) }).toString();
  return query ? `/run-sheet?${query}` : "/run-sheet";
}

function withShimmerPreview(sheet: Awaited<ReturnType<typeof loadRunSheet>>) {
  const now = sheet.now.map((item, index) =>
    index < 3 && !item.agent
      ? { ...item, agent: { kind: "claude" as const, name: "preview", status: "working" as const, title: "", paneId: "preview" } }
      : item,
  );
  return { ...sheet, now };
}

/** What the row colours mean. */
function PriorityKey() {
  return (
    <span className="flex items-center gap-2 font-normal normal-case tracking-normal">
      {PRIORITIES.map((p) => (
        <span key={p} className="flex items-center gap-1">
          <span className={`h-3 w-3 rounded-sm ring-1 ring-inset ring-slate-300 ${PRIORITY_STYLE[p].swatch}`} aria-hidden />
          {PRIORITY_LABEL[p]}
        </span>
      ))}
    </span>
  );
}

function dayLabel(date: string) {
  const d = new Date(`${date}T12:00:00Z`);
  const weekday = d.toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short" });
  return `${weekday} ${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
}
