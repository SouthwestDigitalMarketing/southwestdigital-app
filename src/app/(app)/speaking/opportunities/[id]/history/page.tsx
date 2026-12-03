import { pinRequired } from "@/lib/app-lock/policy";
import { getSettings, listLeadChoices } from "@/lib/speaking/store";
import { card, talkTime } from "../../../format";
import { ActivityForm, DraftCard, NewDraft, TalkLeads } from "../../../SpeakingParts";
import { loadOpportunity } from "../load";

export const dynamic = "force-dynamic";

/** History tab: what happened so far, logging by hand, drafts, and leads from the talk. */
export default async function HistoryTab({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { row, dataContext, session } = await loadOpportunity(id);
  const [leadChoices, settings] = await Promise.all([listLeadChoices(dataContext), getSettings(dataContext)]);
  return (
    <div className="grid gap-6">
      <section className={card}>
        <h2 className="text-xl font-semibold">Log what happened</h2>
        <div className="mt-3"><ActivityForm id={row.id} followUpCount={row.followUpCount} /></div>
        <ul className="mt-5 divide-y divide-slate-100 text-sm">
          {row.activities.map((activity) => <li key={activity.id} className="py-2">
            <span className="text-slate-500">{talkTime(activity.at)}</span> · <span className="font-medium">{activity.kind.replace("_", " ")}</span>{activity.note ? ` · ${activity.note}` : ""}{activity.actor ? <span className="text-slate-500"> · {activity.actor}</span> : null}
          </li>)}
        </ul>
      </section>
      <section className={card}>
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-xl font-semibold">Email drafts</h2><NewDraft opportunityId={row.id} defaultTo={row.contactEmail} bookingUrl={settings.bookingUrl} /></div>
        <p className="mt-1 text-sm text-slate-600">Nothing here sends. Approved words wait for your “send”.</p>
        <div className="mt-3 grid gap-3">
          {row.drafts.map((draft) => <DraftCard key={draft.id} canApprove={pinRequired(session.user.email)} draft={{ id: draft.id, opportunityId: row.id, toEmail: draft.toEmail, subject: draft.subject, body: draft.body, status: draft.status }} />)}
        </div>
      </section>
      <section className={card}>
        <h2 className="text-xl font-semibold">Leads from this talk</h2>
        <div className="mt-3"><TalkLeads id={row.id} linked={row.leads.map((link) => link.lead)} choices={leadChoices} /></div>
      </section>
    </div>
  );
}
