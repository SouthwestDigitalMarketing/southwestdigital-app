import Link from "next/link";
import { listCompanyContacts, organizerCompany } from "@/lib/speaking/store";
import { card } from "../../../format";
import { loadOpportunity } from "../load";

export const dynamic = "force-dynamic";

type Person = { id: string; name: string; roleTitle: string | null; email: string | null; phoneNumber: string | null; notes: string | null };

function PersonCard({ person, badge }: { person: Person; badge?: string }) {
  const tel = person.phoneNumber ? `tel:${person.phoneNumber.replace(/[^\d+]/g, "")}` : null;
  return (
    <article className={card}>
      {badge ? <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{badge}</p> : null}
      <Link className="text-lg font-semibold underline-offset-2 hover:underline" href={`/contacts/${person.id}`}>{person.name}</Link>
      {person.roleTitle ? <p className="text-slate-600">{person.roleTitle}</p> : null}
      <p className="mt-1 text-sm text-slate-600">
        {tel ? <a className="underline underline-offset-2" href={tel}>{person.phoneNumber}</a> : null}
        {tel && person.email ? " · " : null}
        {person.email ? <a className="underline underline-offset-2" href={`mailto:${person.email}`}>{person.email}</a> : null}
      </p>
      {person.notes ? <p className="mt-3 whitespace-pre-line text-sm text-slate-700">{person.notes}</p> : <p className="mt-3 text-sm text-slate-500">No research on this person yet.</p>}
    </article>
  );
}

/** Contacts tab: the people we will talk to, from Contacts (the one address book). */
export default async function ContactsTab({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { row, dataContext } = await loadOpportunity(id);
  const others = (await listCompanyContacts(dataContext, row.organization)).filter((person) => person.id !== row.contact?.id);
  return (
    <div className="grid gap-3">
      {row.contact ? <PersonCard person={row.contact} badge="Who to talk to" /> : <p className={`${card} text-slate-600`}>No organizer in Contacts yet. Ask who books speakers, then add them.</p>}
      {others.map((person) => <PersonCard key={person.id} person={person} badge={`Also at ${organizerCompany(row.organization)}`} />)}
      {row.introducedBy ? <p className="text-sm text-slate-500">Introduced by <Link className="underline underline-offset-2" href={`/contacts/${row.introducedBy.id}`}>{row.introducedBy.name}</Link>{row.introducedBy.company ? ` (${row.introducedBy.company})` : ""}</p> : null}
    </div>
  );
}
