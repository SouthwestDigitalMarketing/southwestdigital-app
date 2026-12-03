import Link from "next/link";
import { funnelStatus } from "@/lib/speaking/fields";
import { listContactChoices } from "@/lib/speaking/store";
import { loadSpeaking } from "./load";
import { ImportCsv, NewOpportunity, OpportunityFunnel } from "./SpeakingParts";

export const dynamic = "force-dynamic";

/**
 * Speaking opens on the funnel and nothing else (Tom, 2026-12-03: no Today, Calendar or
 * Results tabs). Tap a group for its page; adding and importing sit underneath.
 */
export default async function SpeakingPage() {
  const { rows, today, dataContext } = await loadSpeaking();
  const contacts = await listContactChoices(dataContext);
  return (
    <div className="mx-auto max-w-4xl p-4 text-base text-slate-900 sm:p-8">
      <h1 className="text-3xl font-semibold tracking-tight">Opportunities</h1>
      <OpportunityFunnel today={today} rows={rows.map((row) => ({
        id: row.id, organization: row.organization, category: row.category, city: row.city, status: funnelStatus(row),
        priority: row.priority, nextFollowUp: row.nextFollowUp, nextAction: row.nextAction, eventDate: row.eventDate?.toISOString() ?? null,
        contactName: row.contactName, leads: row._count.leads, region: row.region,
      }))} />
      <div className="mt-6 flex flex-wrap gap-2"><NewOpportunity contacts={contacts} /><ImportCsv /></div>
      <p className="mt-4 text-sm"><Link className="text-slate-600 underline underline-offset-2" href="/speaking/calendar">Calendar link for Zoho</Link></p>
    </div>
  );
}
