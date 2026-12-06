import Link from "next/link";
import { Plus } from "lucide-react";
import { ThreadPills } from "@/components/showrunner/editorial/ThreadPills";
import { requireAppBrand } from "@/lib/brands/staff";
import { showChannelBrand } from "@/lib/showrunner/channel-brand";
import { THREADS, type Thread } from "@/lib/showrunner/editorial";
import { listStories } from "@/lib/showrunner/moment-load";
import { createBrandDataContext } from "@/lib/tenancy/context";
import { setStoryState } from "../moment/actions";

export const dynamic = "force-dynamic";

const STATE_NAME: Record<string, string> = { open: "Open", developing: "Developing", resolved: "Resolved" };

/** Storylines (Tom, 2026-12-06): every storyline with its question, threads, state and moment count; add one here too. */
export default async function StorylinesPage({ searchParams }: { searchParams: Promise<{ added?: string | string[] }> }) {
  const { added } = await searchParams;
  const { brand: active, dataContext } = await requireAppBrand();
  const brand = await showChannelBrand(active);
  const stories = await listStories(createBrandDataContext({ brandId: brand.id, actorUserId: dataContext.actorUserId }));
  return (
    <div className="px-4 py-5 sm:p-8">
      <style>{"@keyframes story-added { 0%, 30% { background-color: #d1fae5; } 100% { background-color: #ffffff; } }"}</style>
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-xl font-semibold text-slate-900">Storylines</h1>
        <Link
          href="/showrunner/storylines/new?back=/showrunner/storylines"
          className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          <Plus size={16} aria-hidden="true" /> New storyline
        </Link>
      </div>
      {stories.length === 0 ? <p className="mt-4 text-sm text-slate-500">No storylines yet.</p> : null}
      <ul className="mt-4 flex flex-col gap-2">
        {stories.map((story) => (
          <li
            key={story.id}
            className="rounded-xl border border-slate-200 bg-white p-3"
            style={story.id === added ? { animation: "story-added 3.5s ease-out" } : undefined}
          >
            <p className="text-base font-semibold text-slate-900">{story.title}</p>
            {story.question ? <p className="mt-0.5 text-sm text-slate-600">{story.question}</p> : null}
            {story.destination ? <p className="mt-0.5 text-sm text-slate-600"><b>Going to:</b> {story.destination}</p> : null}
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <ThreadPills threads={story.threads.filter((thread): thread is Thread => (THREADS as readonly string[]).includes(thread))} />
              <span>{STATE_NAME[story.state] ?? story.state} · {story.moments} {story.moments === 1 ? "video idea" : "video ideas"}</span>
            </div>
            <form className="mt-2 flex gap-2">
              <Link href={`/showrunner/storylines/${encodeURIComponent(story.id)}`} className="inline-flex min-h-9 items-center rounded-lg border border-slate-300 px-3 text-xs font-semibold text-slate-700">
                Edit
              </Link>
              <button
                formAction={setStoryState.bind(null, story.id, story.state === "resolved" ? "developing" : "resolved")}
                className="min-h-9 rounded-lg border border-slate-300 px-3 text-xs font-semibold text-slate-700"
              >
                {story.state === "resolved" ? "Reopen" : "Resolved"}
              </button>
              <button formAction={setStoryState.bind(null, story.id, "archived")} className="min-h-9 rounded-lg border border-slate-300 px-3 text-xs font-semibold text-slate-700">
                Archive
              </button>
            </form>
          </li>
        ))}
      </ul>
    </div>
  );
}
