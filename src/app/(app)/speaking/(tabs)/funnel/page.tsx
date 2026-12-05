import { funnelStatus } from "@/lib/speaking/fields";
import { listContactChoices } from "@/lib/speaking/store";
import { loadSpeaking } from "../../load";
import { ImportCsv, NewOpportunity, OpportunityFunnel } from "../../SpeakingParts";

export const dynamic = "force-dynamic";

/**
 * Funnel tab: speaking engagement leads by step (the dashboard funnel card). Tap a group
 * for its page; adding and importing sit underneath.
 */
export default async function SpeakingFunnelPage() {
  const { rows, today, dataContext } = await loadSpeaking();
  const contacts = await listContactChoices(dataContext);
  return (
    <div className="mx-auto max-w-4xl p-4 text-base text-slate-900 sm:p-8">
      <h1 className="text-3xl font-semibold tracking-tight">Leads funnel</h1>
      <OpportunityFunnel today={today} rows={rows.map((row) => ({
        id: row.id, organization: row.organization, category: row.category, city: row.city, status: funnelStatus(row),
        priority: row.priority, nextFollowUp: row.nextFollowUp, nextAction: row.nextAction, eventDate: row.eventDate?.toISOString() ?? null,
        contactName: row.contactName, leads: row._count.leads, region: row.region,
      }))} />
      <div className="mt-6 flex flex-wrap gap-2"><NewOpportunity contacts={contacts} /><ImportCsv /></div>
    </div>
  );
}
