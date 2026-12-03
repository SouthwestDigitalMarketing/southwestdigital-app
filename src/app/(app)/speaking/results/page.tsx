import { CATEGORY_LABEL, type Category } from "@/lib/speaking/fields";
import { loadSpeaking } from "../load";
import { card, talkTime } from "../format";
import { ListTable } from "../ListTable";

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
      <ListTable heads={["Organization", "Brought in"]} empty="No talks given yet." items={done.map((row) => ({
        id: row.id,
        title: row.organization,
        sub: row.eventDate ? talkTime(row.eventDate) : null,
        right: `${leadsOf(row)} leads`,
        rightSub: `${row.clientsWon} clients`,
      }))} />
    </div>
  );
}
