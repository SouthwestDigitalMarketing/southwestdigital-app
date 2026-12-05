import Link from "next/link";
import { SectionTabs, SwipeBetweenTabs, type SectionTab } from "@/components/SectionTabs";
import { firmDateKey } from "@/lib/operations/schedule";
import { CATEGORY_LABEL, FORMAT_LABEL, NEXT_STEP, OPEN_STATUSES, STATUS_LABEL, funnelStatus, funnelStep, type Category } from "@/lib/speaking/fields";
import { card, dueText } from "../../format";
import { ReachOut, StatusPill } from "../../SpeakingParts";
import { loadOpportunity } from "./load";

/**
 * A speaking group's page (Tom, 2026-12-03): the step, who to talk to and the call buttons
 * stay on top; under them the tabs Organization, Contacts, Needs (from the call) and History.
 */
export default async function SpeakingOpportunityLayout({ params, children }: { params: Promise<{ id: string }>; children: React.ReactNode }) {
  const { id } = await params;
  const { row } = await loadOpportunity(id);
  const base = `/speaking/opportunities/${row.id}`;
  const tabs: SectionTab[] = [
    { label: "Organization", href: base, exact: true },
    { label: "Contacts", href: `${base}/contacts` },
    { label: "Needs", href: `${base}/needs` },
    { label: "History", href: `${base}/history` },
  ];
  const status = funnelStatus(row);
  const step = funnelStep(status);
  const due = OPEN_STATUSES.includes(status) ? dueText(row.nextFollowUp, firmDateKey(new Date())) : null;
  const person = row.contact && !/^unknown\b/i.test(row.contact.name) ? row.contact : null;
  return (
    <div className="mx-auto max-w-4xl text-base text-slate-900">
      <div className="p-4 pb-0 sm:p-8 sm:pb-0">
        <Link href="/speaking/funnel" className="text-sm text-slate-600 underline underline-offset-2">Funnel</Link>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight">{row.organization}</h1>
        <p className="mt-2 flex flex-wrap items-center gap-2 text-slate-600"><StatusPill status={status} /><span>{CATEGORY_LABEL[row.category as Category] ?? row.category}{row.format ? ` · ${FORMAT_LABEL[row.format as keyof typeof FORMAT_LABEL] ?? row.format}` : ""}{row.city ? ` · ${row.city}` : ""}</span></p>

        <section className={`${card} mt-4`} aria-label="Reach out">
          {step ? <div className="mb-3" aria-label={`Step ${step} of 5`}>
            <div className="flex gap-1" aria-hidden>{[1, 2, 3, 4, 5].map((n) => <span key={n} className={`h-2 flex-1 rounded-full ${n <= step ? "bg-emerald-600" : "bg-slate-200"}`} />)}</div>
            <p className="mt-2 text-sm text-slate-600">Step {step} of 5 · {STATUS_LABEL[status]}. To move on: {NEXT_STEP[status].toLowerCase()}.</p>
          </div> : null}
          <p className="mb-3 font-semibold">{row.nextAction ?? NEXT_STEP[status]}{due ? <span className={`font-normal ${due.late ? "text-red-700" : "text-slate-500"}`}> · {due.text}</span> : null}</p>
          <p className="mb-3 text-lg">
            <span className="text-sm text-slate-500">Who to talk to: </span>
            {person
              ? <Link className="font-semibold underline underline-offset-2" href={`${base}/contacts`}>{person.name}</Link>
              : row.contactName ? <span className="font-semibold">{row.contactName}</span>
              : <span className="font-semibold text-amber-800">No name yet: ask who books speakers</span>}
            {person?.roleTitle ? <span className="block text-sm text-slate-500">{person.roleTitle}</span> : null}
          </p>
          <ReachOut id={row.id} phone={row.contactPhone} email={row.contactEmail} site={row.contactFormUrl ?? row.sourceUrl} contacted={row.status !== "researching"} />
        </section>
      </div>
      <div className="mt-4"><SectionTabs tabs={tabs} label={`${row.organization} sections`} /></div>
      <SwipeBetweenTabs tabs={tabs}><div className="p-4 sm:p-8">{children}</div></SwipeBetweenTabs>
    </div>
  );
}
