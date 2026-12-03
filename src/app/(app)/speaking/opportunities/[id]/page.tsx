import Link from "next/link";
import { notFound } from "next/navigation";
import { pinRequired } from "@/lib/app-lock/policy";
import { requireStaffBrand } from "@/lib/brands/staff";
import { firmDateKey } from "@/lib/operations/schedule";
import {
  ADMISSION_LABEL, CATEGORY_LABEL, FORMAT_LABEL, NEXT_STEP, OPEN_STATUSES, STATUS_LABEL, funnelStep, INTENT_LABEL, RECORDING_LABEL, REGION_LABEL, TOPIC_LABEL, funnelStatus,
  type Category,
} from "@/lib/speaking/fields";
import { getOpportunity, getSettings, listContactChoices, listLeadChoices } from "@/lib/speaking/store";
import { card, dueText, localInputValue, talkTime } from "../../format";
import { ActivityForm, DraftCard, EditOpportunity, NewDraft, ReachOut, StatusPill, TalkLeads } from "../../SpeakingParts";

export const dynamic = "force-dynamic";

function Fact({ label, value }: { label: string; value: React.ReactNode }) {
  if (value === null || value === undefined || value === "") return null;
  return <div className="min-w-0"><dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</dt><dd className="mt-0.5 break-words">{value}</dd></div>;
}

function LinkOut({ href, children }: { href: string | null; children?: React.ReactNode }) {
  return href ? <a className="underline underline-offset-2" href={href} target="_blank" rel="noopener noreferrer">{children ?? href}</a> : null;
}

export default async function SpeakingOpportunityPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { dataContext, session } = await requireStaffBrand();
  const [row, leadChoices, settings, contacts] = await Promise.all([getOpportunity(dataContext, id), listLeadChoices(dataContext), getSettings(dataContext), listContactChoices(dataContext)]);
  if (!row) notFound();
  const today = firmDateKey(new Date());
  const status = funnelStatus(row);
  const step = funnelStep(status);
  const due = OPEN_STATUSES.includes(status) ? dueText(row.nextFollowUp, today) : null;
  const edit: Record<string, string> = Object.fromEntries(Object.entries(row).flatMap(([key, value]) =>
    value === null || typeof value === "object" ? [] : [[key, String(value)]]));
  edit.eventDate = localInputValue(row.eventDate);
  edit.nextEventAt = localInputValue(row.nextEventAt);
  const label = <T extends string>(labels: Record<T, string>, value: string | null) => (value ? labels[value as T] ?? value : null);
  return (
    <div className="mx-auto max-w-4xl p-4 text-base text-slate-900 sm:p-8">
      <Link href="/speaking/opportunities" className="text-sm text-slate-600 underline underline-offset-2">All opportunities</Link>
      <header className="mt-2 flex flex-wrap items-center gap-3">
        <h1 className="text-3xl font-semibold tracking-tight">{row.organization}</h1>
        <StatusPill status={status} />
        <span className="text-sm text-slate-500">Priority {row.priority}</span>
      </header>
      <p className="mt-1 text-slate-600">{CATEGORY_LABEL[row.category as Category] ?? row.category}{row.format ? ` · ${FORMAT_LABEL[row.format as keyof typeof FORMAT_LABEL] ?? row.format}` : ""}{row.city ? ` · ${row.city}` : ""}</p>

      <section className={`${card} mt-4`} aria-label="Reach out">
        {step ? <div className="mb-3" aria-label={`Step ${step} of 5`}>
          <div className="flex gap-1" aria-hidden>{[1, 2, 3, 4, 5].map((n) => <span key={n} className={`h-2 flex-1 rounded-full ${n <= step ? "bg-emerald-600" : "bg-slate-200"}`} />)}</div>
          <p className="mt-2 text-sm text-slate-600">Step {step} of 5 · {STATUS_LABEL[status]}. To move on: {NEXT_STEP[status].toLowerCase()}.</p>
        </div> : null}
        <p className="mb-3 font-semibold">{row.nextAction ?? NEXT_STEP[status]}{due ? <span className={`font-normal ${due.late ? "text-red-700" : "text-slate-500"}`}> · {due.text}</span> : null}</p>
        <p className="mb-3 text-lg">
          <span className="text-sm text-slate-500">Who to talk to: </span>
          {row.contact && !/^unknown\b/i.test(row.contact.name)
            ? <Link className="font-semibold underline underline-offset-2" href={`/contacts/${row.contact.id}`}>{row.contact.name}</Link>
            : row.contactName ? <span className="font-semibold">{row.contactName}</span>
            : <span className="font-semibold text-amber-800">No name yet: ask who books speakers</span>}
        </p>
        <ReachOut id={row.id} phone={row.contactPhone} email={row.contactEmail} site={row.contactFormUrl ?? row.sourceUrl} contacted={row.status !== "researching"} />
      </section>

      <section className={`${card} mt-4`}>
        <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Fact label="Talk" value={row.eventDate ? talkTime(row.eventDate) : null} />
          <Fact label="Their next event" value={row.nextEventAt ? talkTime(row.nextEventAt) : null} />
          <Fact label="Area" value={label(REGION_LABEL, row.region)} />
          <Fact label="Attend or pitch" value={label(INTENT_LABEL, row.intent)} />
          <Fact label="Best talk" value={label(TOPIC_LABEL, row.topic)} />
          <Fact label="Introduced by" value={row.introducedBy ? <Link className="underline underline-offset-2" href={`/contacts/${row.introducedBy.id}`}>{row.introducedBy.name}</Link> : null} />
          <Fact label="Audience fit" value={row.audienceFit ? `${row.audienceFit} of 5` : null} />
          <Fact label="Speaker application" value={row.applicationDeadline || row.applicationUrl ? <>{row.applicationDeadline ? `Due ${row.applicationDeadline} ` : ""}<LinkOut href={row.applicationUrl}>Apply</LinkOut></> : null} />
          <Fact label="Speaker admission" value={label(ADMISSION_LABEL, row.speakerAdmission)} />
          <Fact label="Costs" value={row.costNotes} />
          <Fact label="Recording" value={label(RECORDING_LABEL, row.recording)} />
          <Fact label="Next follow-up" value={row.nextFollowUp ? `${row.nextFollowUp}${row.nextAction ? ` · ${row.nextAction}` : ""}` : null} />
          <Fact label="Organizer" value={row.contact || row.contactName || row.contactEmail || row.contactPhone ? <>
            {row.contact ? <Link className="underline underline-offset-2" href={`/contacts/${row.contact.id}`}>{row.contact.name}</Link> : row.contactName}
            {row.contactEmail ? <span className="block text-sm text-slate-600">{row.contactEmail}</span> : null}
            {row.contactPhone ? <span className="block text-sm text-slate-600">{row.contactPhone}</span> : null}
          </> : null} />
          <Fact label="Contact form" value={<LinkOut href={row.contactFormUrl}>Open form</LinkOut>} />
          <Fact label="How they book" value={row.howTheyBook} />
          <Fact label="Meets" value={[row.meetingCadence, row.meetingDayTime].filter(Boolean).join(" · ")} />
          <Fact label="Venue" value={row.venue} />
          <Fact label="Video link" value={<LinkOut href={row.virtualLink} />} />
          <Fact label="Audience" value={[row.audience, row.audienceSize ? `about ${row.audienceSize}` : null].filter(Boolean).join(" · ")} />
          <Fact label="Talk title" value={row.talkTitle} />
          <Fact label="Follow-ups so far" value={row.followUpCount ? String(row.followUpCount) : null} />
          <Fact label="Last contact" value={row.lastContactAt} />
          <Fact label="Found through" value={row.leadSource} />
          <Fact label="Source" value={<LinkOut href={row.sourceUrl}>Where the contact came from</LinkOut>} />
          <Fact label="Results" value={row.status === "done" ? `${row.leadsGenerated} leads · ${row.clientsWon} clients won` : null} />
        </dl>
        {row.notes ? <p className="mt-4 whitespace-pre-line text-sm text-slate-700">{row.notes}</p> : null}
        <div className="mt-4"><EditOpportunity id={row.id} initial={edit} contacts={contacts} /></div>
      </section>

      <section className={`${card} mt-6`}>
        <h2 className="text-xl font-semibold">Log what happened</h2>
        <div className="mt-3"><ActivityForm id={row.id} followUpCount={row.followUpCount} /></div>
        <ul className="mt-5 divide-y divide-slate-100 text-sm">
          {row.activities.map((activity) => <li key={activity.id} className="py-2">
            <span className="text-slate-500">{talkTime(activity.at)}</span> · <span className="font-medium">{activity.kind.replace("_", " ")}</span>{activity.note ? ` · ${activity.note}` : ""}{activity.actor ? <span className="text-slate-500"> · {activity.actor}</span> : null}
          </li>)}
        </ul>
      </section>

      <section className={`${card} mt-6`}>
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-xl font-semibold">Outreach drafts</h2><NewDraft opportunityId={row.id} defaultTo={row.contactEmail} bookingUrl={settings.bookingUrl} /></div>
        <p className="mt-1 text-sm text-slate-600">Nothing here sends. Approved words go to Donna, who sends only when you say “send”.</p>
        <div className="mt-3 grid gap-3">
          {row.drafts.map((draft) => <DraftCard key={draft.id} canApprove={pinRequired(session.user.email)} draft={{ id: draft.id, opportunityId: row.id, toEmail: draft.toEmail, subject: draft.subject, body: draft.body, status: draft.status }} />)}
        </div>
      </section>

      <section className={`${card} mt-6`}>
        <h2 className="text-xl font-semibold">Leads from this talk</h2>
        <div className="mt-3"><TalkLeads id={row.id} linked={row.leads.map((link) => link.lead)} choices={leadChoices} /></div>
      </section>
    </div>
  );
}
