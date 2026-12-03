import { ADMISSION_LABEL, INTENT_LABEL, RECORDING_LABEL, REGION_LABEL, TOPIC_LABEL } from "@/lib/speaking/fields";
import { listContactChoices } from "@/lib/speaking/store";
import { card, localInputValue, talkTime } from "../../format";
import { EditOpportunity } from "../../SpeakingParts";
import { loadOpportunity } from "./load";
import { Fact, LinkOut } from "./parts";

export const dynamic = "force-dynamic";

/** Organization tab: what the group is, when and where it meets, and the research notes. */
export default async function OrganizationTab({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { row, dataContext } = await loadOpportunity(id);
  const contacts = await listContactChoices(dataContext);
  const edit: Record<string, string> = Object.fromEntries(Object.entries(row).flatMap(([key, value]) =>
    value === null || typeof value === "object" ? [] : [[key, String(value)]]));
  edit.eventDate = localInputValue(row.eventDate);
  edit.nextEventAt = localInputValue(row.nextEventAt);
  const label = <T extends string>(labels: Record<T, string>, value: string | null) => (value ? labels[value as T] ?? value : null);
  return (
    <section className={card}>
      <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Fact label="Audience" value={[row.audience, row.audienceSize ? `about ${row.audienceSize}` : null].filter(Boolean).join(" · ")} />
        <Fact label="Meets" value={[row.meetingCadence, row.meetingDayTime].filter(Boolean).join(" · ")} />
        <Fact label="Their next event" value={row.nextEventAt ? talkTime(row.nextEventAt) : null} />
        <Fact label="Venue" value={row.venue} />
        <Fact label="Area" value={label(REGION_LABEL, row.region)} />
        <Fact label="Best talk" value={label(TOPIC_LABEL, row.topic)} />
        <Fact label="Attend or pitch" value={label(INTENT_LABEL, row.intent)} />
        <Fact label="How they book speakers" value={row.howTheyBook} />
        <Fact label="Speaker application" value={row.applicationDeadline || row.applicationUrl ? <>{row.applicationDeadline ? `Due ${row.applicationDeadline} ` : ""}<LinkOut href={row.applicationUrl}>Apply</LinkOut></> : null} />
        <Fact label="Speaker admission" value={label(ADMISSION_LABEL, row.speakerAdmission)} />
        <Fact label="Costs" value={row.costNotes} />
        <Fact label="Recording" value={label(RECORDING_LABEL, row.recording)} />
        <Fact label="Our talk" value={row.eventDate ? `${talkTime(row.eventDate)}${row.talkTitle ? ` · ${row.talkTitle}` : ""}` : null} />
        <Fact label="Website" value={<LinkOut href={row.sourceUrl}>Open</LinkOut>} />
        <Fact label="Contact form" value={<LinkOut href={row.contactFormUrl}>Open</LinkOut>} />
        <Fact label="Video link" value={<LinkOut href={row.virtualLink} />} />
      </dl>
      {row.notes ? <><h2 className="mt-6 text-xs font-semibold uppercase tracking-wide text-slate-500">Research</h2><p className="mt-1 whitespace-pre-line text-sm text-slate-700">{row.notes}</p></> : null}
      <div className="mt-4"><EditOpportunity id={row.id} initial={edit} contacts={contacts} /></div>
    </section>
  );
}
