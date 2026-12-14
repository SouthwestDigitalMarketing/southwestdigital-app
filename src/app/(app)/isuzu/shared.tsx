import Link from "next/link";
import { notFound } from "next/navigation";
import { requireStaffBrand } from "@/lib/brands/staff";
import { loadItem, loadItems } from "@/lib/vehicle/data";
import { formatMiles, intervalLabel, KIND_PATH, nextDue, statusesFor, type Due, type VehicleKind } from "@/lib/vehicle/isuzu";
import { withBrandDataTransaction } from "@/lib/tenancy/context";
import { ItemForm } from "./forms";

export function formatDate(d: Date | null | undefined) {
  return d ? d.toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" }) : "";
}

export function VehicleHeader({ description, mileage, mileageAt }: { description: string; mileage: number | null; mileageAt: Date | null }) {
  return (
    <p className="mt-1 text-sm text-slate-600">
      {description}
      {mileage != null ? ` · ${formatMiles(mileage)}${mileageAt ? ` (as of ${formatDate(mileageAt)})` : ""}` : ""}
    </p>
  );
}

const STATUS_TONE: Record<string, string> = {
  "To do": "bg-amber-100 text-amber-900",
  Waiting: "bg-sky-100 text-sky-900",
  "In progress": "bg-indigo-100 text-indigo-900",
  Done: "bg-emerald-100 text-emerald-900",
  Idea: "bg-slate-100 text-slate-700",
  Planned: "bg-sky-100 text-sky-900",
};

export function StatusChip({ status }: { status: string }) {
  return <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_TONE[status] ?? "bg-slate-100 text-slate-700"}`}>{status || "—"}</span>;
}

const DUE_TEXT: Record<Due["state"], [string, string]> = {
  overdue: ["Overdue", "bg-red-100 text-red-900"],
  soon: ["Due soon", "bg-amber-100 text-amber-900"],
  ok: ["OK", "bg-emerald-100 text-emerald-900"],
  unknown: ["Last time not recorded", "bg-slate-100 text-slate-700"],
  "no-interval": ["No interval set", "bg-slate-100 text-slate-500"],
};

export function DueChip({ due }: { due: Due }) {
  const [text, tone] = DUE_TEXT[due.state];
  return <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${tone}`}>{text}</span>;
}

export function dueWhen(due: Due) {
  return [due.miles != null ? formatMiles(due.miles) : "", due.date ? formatDate(due.date) : ""].filter(Boolean).join(" or ");
}

/** Repairs and Upgrades: one table, each row opens its details page. */
export async function ItemsTable({ kind, title, intro }: { kind: Exclude<VehicleKind, "maintenance">; title: string; intro: string }) {
  const { dataContext } = await requireStaffBrand();
  const { vehicle, items } = await withBrandDataTransaction(dataContext, (tx) => loadItems(tx, dataContext.brandId, kind));
  const path = `/isuzu/${KIND_PATH[kind]}`;
  const cell = "block py-3 pr-4";
  return (
    <div className="p-4 sm:p-8">
      <h1 className="text-2xl font-semibold text-slate-900">{title}</h1>
      <VehicleHeader description={vehicle.description} mileage={vehicle.mileage} mileageAt={vehicle.mileageAt} />
      <p className="mt-3 max-w-2xl text-sm text-slate-600">{intro}</p>
      <div className="mt-5 max-w-4xl overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-slate-500">
            <tr>
              <th className="py-2 pr-4 font-medium">Item</th>
              <th className="py-2 pr-4 font-medium">Status</th>
              <th className="py-2 font-medium">Summary</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {items.map((item) => (
              <tr key={item.id} className="hover:bg-slate-50">
                <td className="align-top"><Link href={`${path}/${item.slug}`} className={`${cell} font-medium text-slate-900 underline-offset-2 hover:underline`}>{item.title}</Link></td>
                <td className="align-top"><Link href={`${path}/${item.slug}`} className={cell} tabIndex={-1}><StatusChip status={item.status} /></Link></td>
                <td className="align-top"><Link href={`${path}/${item.slug}`} className={`${cell} text-slate-600`} tabIndex={-1}>{item.summary || <span className="text-slate-400">Nothing yet</span>}</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** The details page behind any row. */
export async function ItemDetail({ kind, slug, children }: { kind: VehicleKind; slug: string; children?: React.ReactNode }) {
  const { dataContext } = await requireStaffBrand();
  const { vehicle, item } = await withBrandDataTransaction(dataContext, (tx) => loadItem(tx, dataContext.brandId, kind, slug));
  if (!item) notFound();
  const path = `/isuzu/${KIND_PATH[kind]}`;
  const tab = { maintenance: "Maintenance", repair: "Repairs", upgrade: "Upgrades" }[kind];
  const today = new Date();
  const due = kind === "maintenance" ? nextDue(item, vehicle.mileage, today) : null;
  return (
    <div className="p-4 sm:p-8">
      <Link href={path} className="text-sm text-slate-600 underline-offset-2 hover:underline">← {tab}</Link>
      <h1 className="mt-2 text-2xl font-semibold text-slate-900">{item.title}</h1>
      <VehicleHeader description={vehicle.description} mileage={vehicle.mileage} mileageAt={vehicle.mileageAt} />
      {due ? (
        <p className="mt-3 flex flex-wrap items-center gap-2 text-sm text-slate-700">
          <DueChip due={due} />
          <span>{intervalLabel(item)}</span>
          {dueWhen(due) ? <span>· next due {dueWhen(due)}</span> : null}
        </p>
      ) : (
        <p className="mt-3"><StatusChip status={item.status} /> <span className="ml-2 text-xs text-slate-500">Updated {formatDate(item.updatedAt)}</span></p>
      )}
      {children}
      <ItemForm
        item={{ ...item, kind, lastDoneAt: item.lastDoneAt ? item.lastDoneAt.toISOString().slice(0, 10) : null }}
        statuses={statusesFor(kind)}
        today={today.toISOString().slice(0, 10)}
        mileage={vehicle.mileage}
      />
    </div>
  );
}
