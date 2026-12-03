import Link from "next/link";
import { pinRequired } from "@/lib/app-lock/policy";
import { addDays, callList, daysLate, deadlineSoon, effectiveStatus, talksThisWeek } from "@/lib/speaking/fields";
import { firmDateKey } from "@/lib/operations/schedule";
import { outreachCounts } from "@/lib/speaking/store";
import { loadSpeaking } from "./load";
import { card, talkTime } from "./format";
import { CallCard, DraftCard, GoalTargets } from "./SpeakingParts";

export const dynamic = "force-dynamic";

function Goal({ label, value, target }: { label: string; value: number; target: number }) {
  return (
    <div className="min-w-0">
      <p className="text-sm text-slate-600">{label}</p>
      <p className="text-2xl font-semibold tabular-nums">{value} <span className="text-base font-normal text-slate-500">of {target}</span></p>
    </div>
  );
}

/**
 * Today, built for the phone (Tom, 2026-12-03): goals, the call list (nearest first),
 * talks coming up, drafts waiting.
 */
export default async function SpeakingTodayPage() {
  const { rows, settings, drafts, today, session, dataContext } = await loadSpeaking();
  const counts = await outreachCounts(dataContext, today);
  const booked = talksThisWeek(rows, today);
  const calls = callList(rows, today);
  const weekEnd = addDays(today, 7);
  const talks = rows.filter((row) => row.status === "booked" && row.eventDate)
    .filter((row) => { const key = firmDateKey(row.eventDate as Date); return key >= today && key <= weekEnd; })
    .sort((a, b) => (a.eventDate as Date).getTime() - (b.eventDate as Date).getTime());
  const bookedAhead = rows.filter((row) => row.status === "booked").length;
  const given = rows.filter((row) => row.status === "done").length;
  const canApprove = pinRequired(session.user.email);
  return (
    <div className="mx-auto max-w-6xl p-4 text-base text-slate-900 sm:p-8">
      <h1 className="text-3xl font-semibold tracking-tight">Speaking</h1>
      <section className={`${card} mt-4`} aria-label="Goals">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Goal label="Talks booked this week" value={booked} target={settings.weeklyTarget} />
          <Goal label="Calls today" value={counts.callsToday} target={settings.dailyCallTarget} />
          <Goal label="Organizers reached this month" value={counts.reachedThisMonth} target={settings.monthlyContactTarget} />
          <div className="min-w-0"><p className="text-sm text-slate-600">Booked ahead · given</p><p className="text-2xl font-semibold tabular-nums">{bookedAhead} · {given}</p></div>
        </div>
        <div className="mt-2"><GoalTargets weekly={settings.weeklyTarget} daily={settings.dailyCallTarget} monthly={settings.monthlyContactTarget} /></div>
      </section>

      <h2 className="mt-8 text-xl font-semibold">Call list <span className="text-slate-400">{calls.length}</span></h2>
      <p className="mt-1 text-sm text-slate-600">Due today or late, nearest first. Logging a call sets the next follow-up; nothing here calls or emails anyone for you.</p>
      <div className="mt-3 grid gap-3 md:grid-cols-2">
        {calls.map((row) => <CallCard key={row.id} item={{
          id: row.id, organization: row.organization, contactName: row.contactName, contactId: row.contactId,
          phone: row.contactPhone, email: row.contactEmail, site: row.contactFormUrl ?? row.sourceUrl, city: row.city, region: row.region,
          nextEvent: row.nextEventAt ? talkTime(row.nextEventAt) : null, status: effectiveStatus(row, today), nextAction: row.nextAction,
          due: row.nextFollowUp as string, late: daysLate(row.nextFollowUp as string, today), deadlineIn: deadlineSoon(row.applicationDeadline, today),
          introducedBy: row.introducedBy?.name ?? null, contacted: row.status !== "researching",
        }} />)}
        {!calls.length ? <p className="text-slate-500">Nothing due today.</p> : null}
      </div>

      <h2 className="mt-8 text-xl font-semibold">Talks in the next 7 days <span className="text-slate-400">{talks.length}</span></h2>
      <div className={`${card} mt-3 overflow-x-auto p-0 sm:p-0`}>
        <table className="w-full min-w-[560px] text-left text-sm">
          <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-3 py-2">When</th><th className="px-3 py-2">Organization</th><th className="px-3 py-2">Where</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {talks.map((row) => <tr key={row.id} className="align-top">
              <td className="px-3 py-2 whitespace-nowrap">{talkTime(row.eventDate as Date)}</td>
              <td className="px-3 py-2"><Link className="font-medium underline-offset-2 hover:underline" href={`/speaking/opportunities/${row.id}`}>{row.organization}</Link></td>
              <td className="px-3 py-2 text-slate-600">{row.venue ?? (row.virtualLink ? <a className="underline" href={row.virtualLink} target="_blank" rel="noopener noreferrer">Video link</a> : "—")}</td>
            </tr>)}
            {!talks.length ? <tr><td colSpan={3} className="px-3 py-4 text-slate-500">No talks booked in the next 7 days.</td></tr> : null}
          </tbody>
        </table>
      </div>

      <h2 className="mt-8 text-xl font-semibold">Drafts waiting <span className="text-slate-400">{drafts.length}</span></h2>
      <p className="mt-1 text-sm text-slate-600">Nothing here sends. Approved words go to Donna, who sends only when you say “send”.</p>
      <div className="mt-3 grid gap-3 md:grid-cols-2">
        {drafts.map((draft) => <DraftCard key={draft.id} canApprove={canApprove} showOrganization draft={{ id: draft.id, opportunityId: draft.opportunityId, organization: draft.opportunity.organization, toEmail: draft.toEmail, subject: draft.subject, body: draft.body, status: draft.status }} />)}
        {!drafts.length ? <p className="text-slate-500">No drafts waiting.</p> : null}
      </div>
    </div>
  );
}
