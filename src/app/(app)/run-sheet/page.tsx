import { requireStaffBrand } from "@/lib/brands/staff";
import { loadRunSheet } from "@/lib/run-sheet/load";
import { AutoRefresh } from "./AutoRefresh";
import { RunRow } from "./RunRow";

export const dynamic = "force-dynamic";

/** Run Sheet (Tom, 2026-12-10): everything to do this month on one scroll. */
export default async function RunSheetPage() {
  const { brand, isPlatformOperator } = await requireStaffBrand();
  const sheet = await loadRunSheet({ brand, isPlatformOperator });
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

      <Zone title="Now" count={sheet.now.length}>
        {sheet.now.length === 0 ? (
          <li className="px-3 py-3 text-sm text-slate-500">Nothing due right now.</li>
        ) : (
          sheet.now.map((item) => <RunRow key={item.id} item={item} today={sheet.today} />)
        )}
      </Zone>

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
                  <RunRow key={item.id} item={item} today={sheet.today} />
                ))}
              </ul>
            ) : null}
          </section>
        ))
      )}
    </div>
  );
}

function Zone({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  return (
    <section className="mt-4">
      <h2 className="flex items-baseline justify-between px-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
        <span>{title}</span>
        <span className="font-normal text-slate-400">{count}</span>
      </h2>
      <ul className="mt-2 divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
        {children}
      </ul>
    </section>
  );
}

function dayLabel(date: string) {
  const d = new Date(`${date}T12:00:00Z`);
  const weekday = d.toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short" });
  return `${weekday} ${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
}
