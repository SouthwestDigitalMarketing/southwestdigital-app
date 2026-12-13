import { requireStaffBrand } from "@/lib/brands/staff";
import { PRIORITY_LABEL } from "@/lib/run-sheet/build";
import { loadRunSheet } from "@/lib/run-sheet/load";
import Link from "next/link";
import { AutoRefresh } from "./AutoRefresh";
import { PRIORITY_STYLE } from "./priorityStyle";
import { RunRow } from "./RunRow";

export const dynamic = "force-dynamic";

/** Run Sheet (Tom, 2026-12-10): everything to do this month on one scroll. */
export default async function RunSheetPage({ searchParams }: { searchParams: Promise<{ sort?: string }> }) {
  const { brand, isPlatformOperator, session } = await requireStaffBrand();
  // Sort mode (Tom, 2026-12-13): U H N L on every row; only the firm owner can change priority.
  const sorting = isPlatformOperator && (await searchParams).sort === "1";
  const sheet = await loadRunSheet({ brand, isPlatformOperator, actorUserId: session.user.id });
  const month = new Date(`${sheet.monthStart}T12:00:00Z`).toLocaleDateString("en-US", {
    timeZone: "UTC",
    month: "long",
    year: "numeric",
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
              href={sorting ? "/run-sheet" : "/run-sheet?sort=1"}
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
      {sorting ? (
        <p className="mt-3 rounded-lg bg-slate-900 px-3 py-2 text-sm text-white">
          Tap U, H, N or L on a row to move it to Urgent, High, Normal or Low. It applies to every item of that kind.
        </p>
      ) : null}

      <h2 className="mt-4 flex items-baseline justify-between px-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
        <span>Now</span>
        <span className="font-normal text-slate-400">{sheet.now.length}</span>
      </h2>
      {/* Priority groups, highest first; oldest first inside each. All four always show (Tom, 2026-12-13). */}
      {sheet.nowGroups.map((group) => {
        const priority = group.key === "agents" ? null : PRIORITY_STYLE[group.key];
        return (
          <section key={group.key} className="mt-3 overflow-hidden rounded-xl border border-slate-200 bg-white">
            <h3
              className={`flex items-center gap-2 border-b border-slate-100 bg-slate-50 px-3 py-2 text-sm font-semibold ${
                priority?.text ?? "text-slate-700"
              }`}
            >
              <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${priority?.dot ?? "bg-[#d97757]"}`} aria-hidden />
              <span>{group.key === "agents" ? "Agents at work" : PRIORITY_LABEL[group.key]}</span>
              <span className="font-normal text-slate-400">{group.items.length}</span>
            </h3>
            {group.items.length === 0 ? (
              <p className="px-3 py-2 text-xs text-slate-400">
                Nothing here.{isPlatformOperator && !sorting ? " Use Sort to move items in." : ""}
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {group.items.map((item) => (
                  <RunRow key={item.id} item={item} today={sheet.today} sorting={sorting} />
                ))}
              </ul>
            )}
          </section>
        );
      })}

      <h2 className="mt-6 px-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Later this month</h2>
      {sheet.later.length === 0 ? (
        <p className="mt-2 px-1 text-sm text-slate-500">Nothing else this month.</p>
      ) : (
        sheet.later.map((day) => (
          <section key={day.date} className="mt-2 overflow-hidden rounded-xl border border-slate-200 bg-white">
            <h3 className="truncate border-b border-slate-100 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-600">
              {dayLabel(day.date)}
              {day.marks.map((mark) => (
                <span key={mark} className="text-slate-900"> · {mark}</span>
              ))}
            </h3>
            {day.items.length > 0 ? (
              <ul className="divide-y divide-slate-100">
                {day.items.map((item) => (
                  <RunRow key={item.id} item={item} today={sheet.today} showPriority sorting={sorting} />
                ))}
              </ul>
            ) : null}
          </section>
        ))
      )}
    </div>
  );
}

function dayLabel(date: string) {
  const d = new Date(`${date}T12:00:00Z`);
  const weekday = d.toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short" });
  return `${weekday} ${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
}
