import { funnelStatus } from "@/lib/speaking/fields";
import { listContactChoices } from "@/lib/speaking/store";
import { loadSpeaking } from "../load";
import { ImportCsv, NewOpportunity, OpportunityFunnel } from "../SpeakingParts";

export const dynamic = "force-dynamic";

export default async function SpeakingOpportunitiesPage() {
  const { rows, today, dataContext } = await loadSpeaking();
  const contacts = await listContactChoices(dataContext);
  return (
    <div className="mx-auto max-w-6xl p-4 text-base text-slate-900 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-semibold tracking-tight">Opportunities <span className="text-slate-400">{rows.length}</span></h1>
        <div className="flex flex-wrap gap-2"><ImportCsv /><NewOpportunity contacts={contacts} /></div>
      </div>
      <OpportunityFunnel today={today} rows={rows.map((row) => ({
        id: row.id, organization: row.organization, category: row.category, city: row.city, status: funnelStatus(row),
        priority: row.priority, nextFollowUp: row.nextFollowUp, nextAction: row.nextAction, eventDate: row.eventDate?.toISOString() ?? null,
        contactName: row.contactName, leads: row._count.leads, region: row.region,
      }))} />
    </div>
  );
}
