import { requireStaffBrand } from "@/lib/brands/staff";
import { PRIORITY_LABEL, type Priority } from "@/lib/run-sheet/build";
import { loadRunSheet } from "@/lib/run-sheet/load";
import { AutoRefresh } from "./AutoRefresh";
import { RunRow } from "./RunRow";

export const dynamic = "force-dynamic";

/** Run Sheet (Tom, 2026-12-10): everything to do this month on one scroll. */
export default async function RunSheetPage() {
  const { brand, isPlatformOperator, session } = await requireStaffBrand();
  const sheet = await loadRunSheet({ brand, isPlatformOperator, actorUserId: session.user.id });
  const month = new Date(`${sheet.monthStart}T12:00:00Z`).toLocaleDateString("en-US", {
    timeZone: "UTC",
    month: "long",
    year: "numeric",
  });

  return (
    <div className="px-4 py-4 sm:p-8">
      <AutoRefresh seconds={8} />
      <div className="flex items-baseline justify-between gap-3">
        <h1 className="text-xl font-semibold text-slate-900">Run Sheet</h1>
        <p className="text-sm text-slate-500">{month}</p>
      </div>
      <p className="mt-1 text-xs text-slate-500">
        {sheet.counts.working} agent{sheet.counts.working === 1 ? "" : "s"} working · {sheet.counts.you} need you ·{" "}
        {sheet.counts.auto} auto · SOPs on {sheet.counts.withSop} of {sheet.counts.now + sheet.counts.later} ·{" "}
        {sheet.counts.trusted} trusted
        {sheet.agentsVisible ? null : " · live agents show only on ripley"}
      </p>

      <h2 className="mt-4 flex items-baseline justify-between px-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
        <span>Now</span>
        <span className="font-normal text-slate-400">{sheet.now.length}</span>
      </h2>
      {sheet.nowGroups.length === 0 ? (
        <p className="mt-2 px-1 text-sm text-slate-500">Nothing due right now.</p>
      ) : (
        // Priority groups, highest first; oldest first inside each (Tom, 2026-12-13).
        sheet.nowGroups.map((group) => (
          <section key={group.key} className="mt-2 overflow-hidden rounded-xl border border-slate-200 bg-white">
            <h3 className="flex items-center gap-2 border-b border-slate-100 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-600">
              <span className={`h-2 w-2 shrink-0 rounded-full ${GROUP_DOT[group.key]}`} aria-hidden />
              <span>{group.key === "agents" ? "Agents at work" : PRIORITY_LABEL[group.key]}</span>
              <span className="text-slate-400">{group.items.length}</span>
            </h3>
            <ul className="divide-y divide-slate-100">
              {group.items.map((item) => (
                <RunRow key={item.id} item={item} today={sheet.today} />
              ))}
            </ul>
          </section>
        ))
      )}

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
                  <RunRow key={item.id} item={item} today={sheet.today} showPriority />
                ))}
              </ul>
            ) : null}
          </section>
        ))
      )}
    </div>
  );
}

const GROUP_DOT: Record<Priority | "agents", string> = {
  agents: "bg-[#d97757]",
  urgent: "bg-red-500",
  high: "bg-amber-400",
  normal: "bg-slate-400",
  low: "bg-slate-200",
};

function dayLabel(date: string) {
  const d = new Date(`${date}T12:00:00Z`);
  const weekday = d.toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short" });
  return `${weekday} ${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
}
