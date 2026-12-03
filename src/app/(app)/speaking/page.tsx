import { pinRequired } from "@/lib/app-lock/policy";
import { addDays, callList, daysLate, deadlineSoon, talksThisWeek } from "@/lib/speaking/fields";
import { firmDateKey } from "@/lib/operations/schedule";
import { outreachCounts } from "@/lib/speaking/store";
import { loadSpeaking } from "./load";
import { card, talkTime } from "./format";
import { ListTable } from "./ListTable";
import { DraftCard, GoalTargets } from "./SpeakingParts";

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
      <p className="mt-1 text-sm text-slate-600">Due today or late, nearest first. Tap one for the number and the call buttons.</p>
      <ListTable heads={["Who", "Due"]} empty="Nothing due today." items={calls.map((row) => {
        const late = daysLate(row.nextFollowUp as string, today);
        const deadline = deadlineSoon(row.applicationDeadline, today);
        return {
          id: row.id,
          title: row.organization,
          sub: row.introducedBy ? `Warm intro: ${row.introducedBy.name}` : row.nextAction ?? row.city,
          right: late ? `${late} day${late === 1 ? "" : "s"} late` : "Today",
          rightSub: deadline !== null ? `Apply in ${deadline} d` : row.contactPhone ? "Has phone" : null,
          urgent: late > 0 || deadline !== null,
        };
      })} />

      <h2 className="mt-8 text-xl font-semibold">Talks in the next 7 days <span className="text-slate-400">{talks.length}</span></h2>
      <ListTable heads={["Organization", "When"]} empty="No talks booked in the next 7 days." items={talks.map((row) => ({
        id: row.id,
        title: row.organization,
        sub: row.venue ?? (row.virtualLink ? "Online" : null),
        right: talkTime(row.eventDate as Date),
      }))} />

      <h2 className="mt-8 text-xl font-semibold">Drafts waiting <span className="text-slate-400">{drafts.length}</span></h2>
      <p className="mt-1 text-sm text-slate-600">Nothing here sends. Approved words go to Donna, who sends only when you say “send”.</p>
      <div className="mt-3 grid gap-3 md:grid-cols-2">
        {drafts.map((draft) => <DraftCard key={draft.id} canApprove={canApprove} showOrganization draft={{ id: draft.id, opportunityId: draft.opportunityId, organization: draft.opportunity.organization, toEmail: draft.toEmail, subject: draft.subject, body: draft.body, status: draft.status }} />)}
        {!drafts.length ? <p className="text-slate-500">No drafts waiting.</p> : null}
      </div>
    </div>
  );
}
