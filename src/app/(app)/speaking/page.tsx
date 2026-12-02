import Link from "next/link";
import { pinRequired } from "@/lib/app-lock/policy";
import { addDays, daysLate, dueFollowUps, effectiveStatus, talksThisWeek } from "@/lib/speaking/fields";
import { firmDateKey } from "@/lib/operations/schedule";
import { loadSpeaking } from "./load";
import { card, talkTime } from "./format";
import { DraftCard, StatusPill, WeeklyTarget } from "./SpeakingParts";

export const dynamic = "force-dynamic";

/** Today (Tom, 2026-12-02): the goal line, today's follow-ups, the next week's talks, drafts waiting. */
export default async function SpeakingTodayPage() {
  const { rows, settings, drafts, today, session } = await loadSpeaking();
  const booked = talksThisWeek(rows, today);
  const followUps = dueFollowUps(rows, today);
  const weekEnd = addDays(today, 7);
  const talks = rows.filter((row) => row.status === "booked" && row.eventDate)
    .filter((row) => { const key = firmDateKey(row.eventDate as Date); return key >= today && key <= weekEnd; })
    .sort((a, b) => (a.eventDate as Date).getTime() - (b.eventDate as Date).getTime());
  const canApprove = pinRequired(session.user.email);
  return (
    <div className="mx-auto max-w-6xl p-4 text-base text-slate-900 sm:p-8">
      <h1 className="text-3xl font-semibold tracking-tight">Speaking</h1>
      <section className={`${card} mt-4`} aria-label="Weekly goal">
        <p className="text-2xl font-semibold">Talks booked this week: {booked} of {settings.weeklyTarget}</p>
        <p className="mt-1 text-sm text-slate-600">Talks dated Monday to Sunday this week. <WeeklyTarget target={settings.weeklyTarget} /></p>
      </section>

      <h2 className="mt-8 text-xl font-semibold">Follow-ups due <span className="text-slate-400">{followUps.length}</span></h2>
      <div className={`${card} mt-3 overflow-x-auto p-0 sm:p-0`}>
        <table className="w-full min-w-[560px] text-left text-sm">
          <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-3 py-2">Organization</th><th className="px-3 py-2">Contact</th><th className="px-3 py-2">Next step</th><th className="px-3 py-2">Due</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {followUps.map((row) => {
              const late = daysLate(row.nextFollowUp as string, today);
              return <tr key={row.id} className="align-top">
                <td className="px-3 py-2"><Link className="font-medium underline-offset-2 hover:underline" href={`/speaking/opportunities/${row.id}`}>{row.organization}</Link> <span className="text-xs text-slate-500">P{row.priority}</span></td>
                <td className="px-3 py-2 text-slate-600">{row.contactName ?? "—"}</td>
                <td className="px-3 py-2 text-slate-600">{row.nextAction ?? <StatusPill status={effectiveStatus(row, today)} />}</td>
                <td className={`px-3 py-2 ${late ? "font-semibold text-red-700" : "text-slate-600"}`}>{late ? `${late} day${late === 1 ? "" : "s"} late` : "Today"}</td>
              </tr>;
            })}
            {!followUps.length ? <tr><td colSpan={4} className="px-3 py-4 text-slate-500">No follow-ups due today.</td></tr> : null}
          </tbody>
        </table>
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
