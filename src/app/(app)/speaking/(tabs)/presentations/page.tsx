import Link from "next/link";
import { PRESENTATION_STATUS_LABEL } from "@/lib/speaking/fields";
import { listPresentations } from "@/lib/speaking/store";
import { loadSpeaking } from "../../load";
import { card } from "../../format";
import { EditPresentation, NewPresentation } from "../../SpeakingParts";

export const dynamic = "force-dynamic";

const STATUS_STYLE: Record<string, string> = {
  draft: "bg-amber-50 text-amber-800",
  ready: "bg-emerald-50 text-emerald-800",
  retired: "bg-slate-200 text-slate-500",
};

/**
 * Presentations tab (Tom, 2026-12-05): the talks Tom gives, each with who it is for, what
 * it covers, lengths, slides, and the groups that booked it or heard it.
 */
export default async function SpeakingPresentationsPage() {
  const { rows, dataContext } = await loadSpeaking();
  const talks = await listPresentations(dataContext);
  return (
    <div className="mx-auto max-w-4xl p-4 text-base text-slate-900 sm:p-8">
      <h1 className="text-3xl font-semibold tracking-tight">Presentations</h1>
      <div className="mt-4 grid gap-4">
        {talks.map((talk) => {
          const groups = talk.topic ? rows.filter((row) => row.topic === talk.topic) : [];
          const booked = groups.filter((row) => row.status === "booked");
          const given = groups.filter((row) => row.status === "done");
          return <article key={talk.id} className={card}>
            <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS_STYLE[talk.status] ?? STATUS_STYLE.draft}`}>{PRESENTATION_STATUS_LABEL[talk.status as keyof typeof PRESENTATION_STATUS_LABEL] ?? talk.status}</span>
            <h2 className="mt-2 text-xl font-semibold">{talk.title}</h2>
            {talk.audience ? <p className="mt-1 text-sm text-slate-600"><span className="font-semibold">For:</span> {talk.audience}</p> : null}
            {talk.summary ? <p className="mt-2 whitespace-pre-line">{talk.summary}</p> : null}
            {talk.lengths ? <p className="mt-2 text-sm text-slate-600"><span className="font-semibold">Lengths:</span> {talk.lengths}</p> : null}
            {talk.slidesUrl ? <p className="mt-2 text-sm"><a className="underline underline-offset-2" href={talk.slidesUrl} target="_blank" rel="noopener noreferrer">Open slides</a></p> : null}
            {talk.notes ? <p className="mt-2 whitespace-pre-line text-sm text-slate-600">{talk.notes}</p> : null}
            {talk.topic ? <p className="mt-3 text-sm text-slate-700">
              Groups that want this talk: {groups.length} · booked {booked.length} · given {given.length}
              {[...booked, ...given].map((row) => <Link key={row.id} className="block underline underline-offset-2" href={`/speaking/opportunities/${row.id}`}>{row.organization}</Link>)}
            </p> : null}
            <div className="mt-3"><EditPresentation id={talk.id} initial={{ title: talk.title, topic: talk.topic, audience: talk.audience, summary: talk.summary, lengths: talk.lengths, status: talk.status, slidesUrl: talk.slidesUrl, notes: talk.notes, sortOrder: talk.sortOrder }} /></div>
          </article>;
        })}
        {!talks.length ? <p className="text-slate-500">No presentations yet.</p> : null}
      </div>
      <div className="mt-6"><NewPresentation /></div>
    </div>
  );
}
