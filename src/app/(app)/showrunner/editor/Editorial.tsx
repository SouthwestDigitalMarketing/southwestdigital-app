import Link from "next/link";
import { ThreadPills } from "@/components/showrunner/editorial/ThreadPills";
import { THREADS, type Thread } from "@/lib/showrunner/editorial";
import type { Moment, Story } from "@/lib/showrunner/moment-load";
import { setStoryState } from "../moment/actions";
import { DiscardVideo } from "./DiscardVideo";
import { VideoCard, cardDate } from "./VideoCard";

const STATE_NAME: Record<string, string> = { open: "Open", developing: "Developing", resolved: "Resolved" };

function MomentRow({ moment }: { moment: Moment }) {
  const take = moment.assessment;
  return (
    <VideoCard
      href={`/showrunner/moment/${encodeURIComponent(moment.id)}`}
      title={take?.title || moment.text.slice(0, 90)}
      line={`${cardDate(moment.createdAt)} · Kept for later`}
      score={null}
      prefetch={false}
      after={<DiscardVideo momentId={moment.id} />}
    />
  );
}

/**
 * The editorial lists under the Videos list (Tom, 2026-12-06): moments kept for later (private) and the storylines
 * with their state. Hidden when empty. Moments waiting on Tom sit in the Videos list itself, as video cards.
 */
export function Editorial({ later, stories }: { later: Moment[]; stories: Story[] }) {
  return (
    <>
      {later.length ? (
        <details className="mt-5">
          <summary className="cursor-pointer text-sm font-semibold uppercase tracking-wide text-slate-500">Kept for later ({later.length})</summary>
          <ul className="mt-2 flex flex-col gap-2">{later.map((moment) => <MomentRow key={moment.id} moment={moment} />)}</ul>
        </details>
      ) : null}
      {stories.length ? (
        <details className="mt-5">
          <summary className="cursor-pointer text-sm font-semibold uppercase tracking-wide text-slate-500">Storylines ({stories.length})</summary>
          <Link href="/showrunner/storylines" className="mt-2 inline-flex min-h-10 items-center text-sm font-semibold text-slate-600 underline underline-offset-2">
            Manage storylines
          </Link>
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
