import { headers } from "next/headers";
import Link from "next/link";
import { firmDateKey } from "@/lib/operations/schedule";
import { OPEN_STATUSES, TOPIC_LABEL, addDays, funnelStatus } from "@/lib/speaking/fields";
import { signFeedToken } from "@/lib/speaking/ics";
import { loadSpeaking } from "../load";
import { card, talkTime } from "../format";
import { CalendarSettings } from "../SpeakingParts";

export const dynamic = "force-dynamic";

async function origin() {
  const list = await headers();
  const host = list.get("x-forwarded-host") ?? list.get("host") ?? "localhost:3000";
  const proto = list.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  return `${proto}://${host}`;
}

type Row = Awaited<ReturnType<typeof loadSpeaking>>["rows"][number];

function EventList({ rows, at, empty }: { rows: Row[]; at: (row: Row) => Date; empty: string }) {
  return (
    <ul className={`${card} mt-3 divide-y divide-slate-100`}>
      {rows.map((row) => <li key={row.id} className="py-3 first:pt-0 last:pb-0">
        <p className="text-sm font-semibold text-slate-500">{talkTime(at(row))}</p>
        <Link className="text-lg font-semibold underline-offset-2 hover:underline" href={`/speaking/opportunities/${row.id}`}>{row.organization}</Link>
        {row.topic ? <p className="text-sm text-slate-700">{TOPIC_LABEL[row.topic as keyof typeof TOPIC_LABEL] ?? row.topic}</p> : null}
        {row.venue || row.city ? <p className="text-sm text-slate-600">{row.venue ?? row.city}</p> : null}
      </li>)}
      {!rows.length ? <li className="text-slate-500">{empty}</li> : null}
    </ul>
  );
}

/**
 * Calendar tab, opened first (Tom, 2026-12-05): booked speaking engagements, then the
 * groups' own events worth going to, past talks, and the Zoho subscription link last.
 */
export default async function SpeakingCalendarPage() {
  const { rows, settings, today, dataContext } = await loadSpeaking();
  const day = (at: Date) => firmDateKey(at);
  const talks = rows.filter((row) => (row.status === "booked" || row.status === "done") && row.eventDate)
    .sort((a, b) => (a.eventDate as Date).getTime() - (b.eventDate as Date).getTime());
  const upcoming = talks.filter((row) => day(row.eventDate as Date) >= today);
  const past = talks.filter((row) => day(row.eventDate as Date) < today).reverse();
  const horizon = addDays(today, 30);
  const theirEvents = rows.filter((row) => row.nextEventAt && OPEN_STATUSES.includes(funnelStatus(row)))
    .filter((row) => { const key = day(row.nextEventAt as Date); return key >= today && key <= horizon; })
    .sort((a, b) => (a.nextEventAt as Date).getTime() - (b.nextEventAt as Date).getTime());
  const secret = process.env.AUTH_SECRET?.trim();
  const feedUrl = settings.feedVersion > 0 && settings.feedUserId && secret
    ? `${await origin()}/api/speaking/feed/${signFeedToken(dataContext.brandId, settings.feedUserId, settings.feedVersion, secret)}.ics`
    : null;
  return (
    <div className="mx-auto max-w-4xl p-4 text-base text-slate-900 sm:p-8">
      <h1 className="text-3xl font-semibold tracking-tight">Upcoming speaking engagements</h1>
      <EventList rows={upcoming} at={(row) => row.eventDate as Date} empty="No talks booked yet. Booked talks from the Funnel show here." />

      <h2 className="mt-8 text-xl font-semibold">Their events in the next 30 days</h2>
      <p className="mt-1 text-sm text-slate-600">Meetings of groups you are working on: a chance to show up and meet the organizer.</p>
      <EventList rows={theirEvents} at={(row) => row.nextEventAt as Date} empty="None in the next 30 days." />

      {past.length ? <>
        <h2 className="mt-8 text-xl font-semibold">Past talks</h2>
        <EventList rows={past} at={(row) => row.eventDate as Date} empty="" />
      </> : null}

      <details className={`${card} mt-8`}>
        <summary className="cursor-pointer font-semibold">Zoho calendar and booking links</summary>
        <div className="mt-3"><CalendarSettings feedUrl={feedUrl} bookingUrl={settings.bookingUrl} /></div>
      </details>
    </div>
  );
}
