import Link from "next/link";
import { CATEGORY_LABEL, type Category } from "@/lib/speaking/fields";
import { loadSpeaking } from "../load";
import { card, talkTime } from "../format";

export const dynamic = "force-dynamic";

/** Results (Donna's view 3): talks given, with the leads and clients each brought in, by type. */
export default async function SpeakingResultsPage() {
  const { rows } = await loadSpeaking();
  const done = rows.filter((row) => row.status === "done")
    .sort((a, b) => (b.eventDate?.getTime() ?? 0) - (a.eventDate?.getTime() ?? 0));
  const leadsOf = (row: (typeof done)[number]) => Math.max(row.leadsGenerated, row._count.leads);
  const byCategory = new Map<string, { talks: number; leads: number; clients: number }>();
  for (const row of done) {
    const entry = byCategory.get(row.category) ?? { talks: 0, leads: 0, clients: 0 };
    entry.talks += 1; entry.leads += leadsOf(row); entry.clients += row.clientsWon;
    byCategory.set(row.category, entry);
  }
  const totals = [...byCategory.values()].reduce((sum, entry) => ({ talks: sum.talks + entry.talks, leads: sum.leads + entry.leads, clients: sum.clients + entry.clients }), { talks: 0, leads: 0, clients: 0 });
  const cell = "px-3 py-2";
  return (
    <div className="mx-auto max-w-4xl p-4 text-base text-slate-900 sm:p-8">
      <h1 className="text-3xl font-semibold tracking-tight">Results</h1>
      <p className="mt-2 text-slate-600">Leads are the larger of the count typed in and the CRM leads linked to the talk.</p>

      <h2 className="mt-6 text-xl font-semibold">By type of group</h2>
      <div className={`${card} mt-3 overflow-x-auto p-0 sm:p-0`}>
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500"><tr><th className={cell}>Type</th><th className={`${cell} text-right`}>Talks</th><th className={`${cell} text-right`}>Leads</th><th className={`${cell} text-right`}>Clients</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {[...byCategory.entries()].sort((a, b) => b[1].leads - a[1].leads).map(([category, entry]) => <tr key={category}>
              <td className={cell}>{CATEGORY_LABEL[category as Category] ?? category}</td><td className={`${cell} text-right tabular-nums`}>{entry.talks}</td><td className={`${cell} text-right tabular-nums`}>{entry.leads}</td><td className={`${cell} text-right tabular-nums`}>{entry.clients}</td>
            </tr>)}
            <tr className="font-semibold"><td className={cell}>Total</td><td className={`${cell} text-right tabular-nums`}>{totals.talks}</td><td className={`${cell} text-right tabular-nums`}>{totals.leads}</td><td className={`${cell} text-right tabular-nums`}>{totals.clients}</td></tr>
          </tbody>
        </table>
      </div>

      <h2 className="mt-8 text-xl font-semibold">Talks given <span className="text-slate-400">{done.length}</span></h2>
      <div className={`${card} mt-3 overflow-x-auto p-0 sm:p-0`}>
        <table className="w-full min-w-[520px] text-left text-sm">
          <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500"><tr><th className={cell}>When</th><th className={cell}>Organization</th><th className={`${cell} text-right`}>Leads</th><th className={`${cell} text-right`}>Clients</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {done.map((row) => <tr key={row.id}>
              <td className={`${cell} whitespace-nowrap`}>{row.eventDate ? talkTime(row.eventDate) : "—"}</td>
              <td className={cell}><Link className="underline underline-offset-2" href={`/speaking/opportunities/${row.id}`}>{row.organization}</Link></td>
              <td className={`${cell} text-right tabular-nums`}>{leadsOf(row)}</td><td className={`${cell} text-right tabular-nums`}>{row.clientsWon}</td>
            </tr>)}
            {!done.length ? <tr><td colSpan={4} className={`${cell} text-slate-500`}>No talks given yet.</td></tr> : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
