import Link from "next/link";
import { requireStaffBrand } from "@/lib/brands/staff";
import { loadItems } from "@/lib/vehicle/data";
import { byUrgency, formatMiles, intervalLabel, nextDue } from "@/lib/vehicle/isuzu";
import { withBrandDataTransaction } from "@/lib/tenancy/context";
import { MileageForm } from "../forms";
import { DueChip, dueWhen, formatDate, VehicleHeader } from "../shared";

export const dynamic = "force-dynamic";

/** Maintenance (Tom, 2026-12-12): standard upkeep, most urgent first, with when each is next due. */
export default async function IsuzuMaintenancePage() {
  const { dataContext } = await requireStaffBrand();
  const { vehicle, items } = await withBrandDataTransaction(dataContext, (tx) => loadItems(tx, dataContext.brandId, "maintenance"));
  const today = new Date();
  const rows = byUrgency(items.map((item) => ({ ...item, due: nextDue(item, vehicle.mileage, today) })));
  const upcoming = rows.filter((r) => r.due.state === "overdue" || r.due.state === "soon");
  const cell = "block py-3 pr-4";

  return (
    <div className="p-4 sm:p-8">
      <h1 className="text-2xl font-semibold text-slate-900">Maintenance</h1>
      <VehicleHeader description={vehicle.description} mileage={vehicle.mileage} mileageAt={vehicle.mileageAt} />

      <div className="mt-5 max-w-4xl rounded-lg border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-slate-900">Coming up</h2>
        {upcoming.length ? (
          <ul className="mt-2 space-y-1 text-sm text-slate-700">
            {upcoming.map((r) => (
              <li key={r.id}><Link href={`/isuzu/maintenance/${r.slug}`} className="font-medium text-slate-900 underline-offset-2 hover:underline">{r.title}</Link> · <DueChip due={r.due} /> {dueWhen(r.due)}</li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-sm text-slate-600">Nothing is overdue or due in the next 30 days or 500 miles. Rows marked “Last time not recorded” need a date or odometer reading before they can warn you.</p>
        )}
        <div className="mt-4"><MileageForm mileage={vehicle.mileage} /></div>
      </div>

      <div className="mt-6 max-w-4xl overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-slate-500">
            <tr>
              <th className="py-2 pr-4 font-medium">Item</th>
              <th className="py-2 pr-4 font-medium">Every</th>
              <th className="py-2 pr-4 font-medium">Last done</th>
              <th className="py-2 pr-4 font-medium">Next due</th>
              <th className="py-2 font-medium">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {rows.map((r) => {
              const href = `/isuzu/maintenance/${r.slug}`;
              const last = [formatDate(r.lastDoneAt), formatMiles(r.lastDoneMiles)].filter(Boolean).join(" · ");
              return (
                <tr key={r.id} className="hover:bg-slate-50">
                  <td className="align-top"><Link href={href} className={`${cell} font-medium text-slate-900 underline-offset-2 hover:underline`}>{r.title}</Link></td>
                  <td className="align-top"><Link href={href} className={`${cell} text-slate-600`} tabIndex={-1}>{intervalLabel(r).replace(/^Every /, "")}</Link></td>
                  <td className="align-top"><Link href={href} className={`${cell} text-slate-600`} tabIndex={-1}>{last || <span className="text-slate-400">—</span>}</Link></td>
                  <td className="align-top"><Link href={href} className={`${cell} text-slate-600`} tabIndex={-1}>{dueWhen(r.due) || <span className="text-slate-400">—</span>}</Link></td>
                  <td className="align-top"><Link href={href} className={cell} tabIndex={-1}><DueChip due={r.due} /></Link></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
