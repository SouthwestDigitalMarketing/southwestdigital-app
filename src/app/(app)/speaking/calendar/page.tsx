import { headers } from "next/headers";
import Link from "next/link";
import { firmDateKey } from "@/lib/operations/schedule";
import { morningLines, signFeedToken } from "@/lib/speaking/ics";
import { loadSpeaking } from "../load";
import { card, dayLabel, talkTime } from "../format";
import { CalendarSettings } from "../SpeakingParts";

export const dynamic = "force-dynamic";

async function origin() {
  const list = await headers();
  const host = list.get("x-forwarded-host") ?? list.get("host") ?? "localhost:3000";
  const proto = list.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  return `${proto}://${host}`;
}

/** Calendar: the same days and talks the Zoho feed carries, plus the feed link. */
export default async function SpeakingCalendarPage() {
  const { rows, settings, today, dataContext } = await loadSpeaking();
  const talks = rows.filter((row) => (row.status === "booked" || row.status === "done") && row.eventDate)
    .sort((a, b) => (a.eventDate as Date).getTime() - (b.eventDate as Date).getTime());
  const upcoming = talks.filter((row) => firmDateKey(row.eventDate as Date) >= today);
  const past = talks.filter((row) => firmDateKey(row.eventDate as Date) < today).reverse();
  const days = morningLines(rows, upcoming.map((row) => ({ eventDate: row.eventDate as Date })), today);
  const secret = process.env.AUTH_SECRET?.trim();
  const feedUrl = settings.feedVersion > 0 && settings.feedUserId && secret
    ? `${await origin()}/api/speaking/feed/${signFeedToken(dataContext.brandId, settings.feedUserId, settings.feedVersion, secret)}.ics`
    : null;
  return (
    <div className="mx-auto max-w-4xl p-4 text-base text-slate-900 sm:p-8">
      <Link href="/speaking" className="text-sm text-slate-600 underline underline-offset-2">Opportunities</Link>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight">Calendar</h1>
      <section className={`${card} mt-4`}><CalendarSettings feedUrl={feedUrl} bookingUrl={settings.bookingUrl} /></section>

      <h2 className="mt-8 text-xl font-semibold">Coming up</h2>
      <ul className={`${card} mt-3 divide-y divide-slate-100`}>
        {days.map((day) => <li key={day.date} className="py-2 first:pt-0 last:pb-0">
          <p className="font-medium">{day.date === today ? "Today" : dayLabel(day.date)} · <span className="font-normal text-slate-700">{day.summary}</span></p>
          {upcoming.filter((row) => firmDateKey(row.eventDate as Date) === day.date).map((row) => <p key={row.id} className="mt-1 text-sm"><Link className="underline underline-offset-2" href={`/speaking/opportunities/${row.id}`}>{talkTime(row.eventDate as Date)} · {row.organization}</Link></p>)}
        </li>)}
        {!days.length ? <li className="text-slate-500">Nothing in the next 60 days.</li> : null}
      </ul>

      {past.length ? <>
        <h2 className="mt-8 text-xl font-semibold">Past talks</h2>
        <ul className={`${card} mt-3 divide-y divide-slate-100`}>
          {past.map((row) => <li key={row.id} className="py-2 first:pt-0 last:pb-0"><Link className="underline underline-offset-2" href={`/speaking/opportunities/${row.id}`}>{talkTime(row.eventDate as Date)} · {row.organization}</Link></li>)}
        </ul>
      </> : null}
    </div>
  );
}
