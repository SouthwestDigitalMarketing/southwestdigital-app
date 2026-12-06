import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { ThreadPills } from "@/components/showrunner/editorial/ThreadPills";
import { OUTCOME_INFO, THREADS, type Thread } from "@/lib/showrunner/editorial";
import type { Moment, Story } from "@/lib/showrunner/moment-load";
import { setStoryState } from "../moment/actions";
import { DiscardVideo } from "./DiscardVideo";

const STATE_NAME: Record<string, string> = { open: "Open", developing: "Developing", resolved: "Resolved" };

function MomentRow({ moment }: { moment: Moment }) {
  const take = moment.assessment;
  return (
    <li className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white pr-1">
      <Link
        href={`/showrunner/moment/${encodeURIComponent(moment.id)}`}
        className="flex min-h-12 min-w-0 flex-1 items-center gap-3 rounded-xl p-3 hover:bg-slate-50"
      >
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 text-sm font-semibold leading-snug text-slate-900">{take?.title || moment.text.slice(0, 90)}</span>
          <span className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
            {take ? <span>{OUTCOME_INFO[take.outcome].name}</span> : <span>No take yet</span>}
            {take ? <ThreadPills threads={take.threads} /> : null}
          </span>
        </span>
        <ChevronRight size={16} aria-hidden="true" className="shrink-0 text-slate-400" />
      </Link>
      <DiscardVideo momentId={moment.id} />
    </li>
  );
}

/**
 * The editorial lists on the Videos page (Tom, 2026-12-06): Johnny's takes waiting on Tom, moments kept for later
 * (private), and the storylines with their state. Hidden when empty.
 */
export function Editorial({ waiting, later, stories }: { waiting: Moment[]; later: Moment[]; stories: Story[] }) {
  return (
    <>
      {waiting.length ? (
        <section className="mt-5">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Waiting on you</h2>
          <ul className="mt-2 flex flex-col gap-2">{waiting.map((moment) => <MomentRow key={moment.id} moment={moment} />)}</ul>
        </section>
      ) : null}
      {later.length ? (
        <details className="mt-5">
          <summary className="cursor-pointer text-sm font-semibold uppercase tracking-wide text-slate-500">Kept for later ({later.length})</summary>
          <ul className="mt-2 flex flex-col gap-2">{later.map((moment) => <MomentRow key={moment.id} moment={moment} />)}</ul>
        </details>
      ) : null}
      {stories.length ? (
        <details className="mt-5">
          <summary className="cursor-pointer text-sm font-semibold uppercase tracking-wide text-slate-500">Storylines ({stories.length})</summary>
          <ul className="mt-2 flex flex-col gap-2">
            {stories.map((story) => (
              <li key={story.id} className="rounded-xl border border-slate-200 bg-white p-3">
                <p className="text-sm font-semibold text-slate-900">{story.title}</p>
                {story.question ? <p className="mt-0.5 text-xs text-slate-600">{story.question}</p> : null}
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <ThreadPills threads={story.threads.filter((thread): thread is Thread => (THREADS as readonly string[]).includes(thread))} />
                  <span>{STATE_NAME[story.state] ?? story.state} · {story.moments} {story.moments === 1 ? "moment" : "moments"}</span>
                </div>
                <form className="mt-2 flex gap-2">
                  {story.state !== "resolved" ? (
                    <button formAction={setStoryState.bind(null, story.id, "resolved")} className="min-h-9 rounded-lg border border-slate-300 px-3 text-xs font-semibold text-slate-700">
                      Resolved
                    </button>
                  ) : (
                    <button formAction={setStoryState.bind(null, story.id, "developing")} className="min-h-9 rounded-lg border border-slate-300 px-3 text-xs font-semibold text-slate-700">
                      Reopen
                    </button>
                  )}
                  <button formAction={setStoryState.bind(null, story.id, "archived")} className="min-h-9 rounded-lg border border-slate-300 px-3 text-xs font-semibold text-slate-700">
                    Archive
                  </button>
                </form>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </>
  );
}
