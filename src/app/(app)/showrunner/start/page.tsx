import Link from "next/link";
import { Plus } from "lucide-react";
import { PendingButton } from "@/components/showrunner/phases/PendingButton";
import { ThreadPills } from "@/components/showrunner/editorial/ThreadPills";
import { requireAppBrand } from "@/lib/brands/staff";
import { showChannelBrand } from "@/lib/showrunner/channel-brand";
import { THREADS, type Thread } from "@/lib/showrunner/editorial";
import { listStories } from "@/lib/showrunner/moment-load";
import { createBrandDataContext } from "@/lib/tenancy/context";
import { startVideoOnStory } from "../video/actions";

export const dynamic = "force-dynamic";

/**
 * New video starts here (Tom, 2026-12-06): pick the storyline it moves forward, or make a new one. Videos are driven by
 * storylines; "No storyline" is still allowed.
 */
export default async function StartPage() {
  const { brand: active, dataContext } = await requireAppBrand();
  const brand = await showChannelBrand(active);
  const stories = (await listStories(createBrandDataContext({ brandId: brand.id, actorUserId: dataContext.actorUserId }))).filter(
    (story) => story.state !== "resolved",
  );
  return (
    <div className="px-4 py-5 sm:p-8">
      <h1 className="text-xl font-semibold text-slate-900">New video</h1>
      <p className="mt-1 text-sm text-slate-600">Which storyline does it move forward?</p>
      <ul className="mt-4 grid gap-3 lg:grid-cols-2">
        {stories.map((story) => (
          <li key={story.id} className="flex flex-col rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex-1">
              <p className="text-base font-semibold text-slate-900">{story.title}</p>
              {story.question ? <p className="mt-1 text-sm text-slate-600">{story.question}</p> : null}
              {story.destination ? <p className="mt-1 text-sm text-slate-600"><b>Going to:</b> {story.destination}</p> : null}
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <ThreadPills threads={story.threads.filter((thread): thread is Thread => (THREADS as readonly string[]).includes(thread))} />
                <span>{story.moments} {story.moments === 1 ? "video idea" : "video ideas"} so far</span>
              </div>
            </div>
            <div className="mt-3 flex gap-2">
              <form action={startVideoOnStory.bind(null, story.id)} className="flex-1">
                <PendingButton pendingText="Opening…" className="flex min-h-11 w-full items-center justify-center rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-800">
                  New video on this storyline
                </PendingButton>
              </form>
              <Link
                href={`/showrunner/storylines/${encodeURIComponent(story.id)}?back=/showrunner/start`}
                className="inline-flex min-h-11 items-center rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700"
              >
                Edit
              </Link>
            </div>
          </li>
        ))}
      </ul>
      {stories.length === 0 ? <p className="mt-4 text-sm text-slate-500">No storylines yet. Start one: a question several videos will answer.</p> : null}
      <Link
        href="/showrunner/storylines/new?back=/showrunner/start"
        className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#ff0000] px-4 text-base font-semibold text-white hover:bg-red-700"
      >
        <Plus size={18} aria-hidden="true" /> New storyline
      </Link>
      <form action={startVideoOnStory.bind(null, "")} className="mt-3 text-center">
        <PendingButton pendingText="Opening…" className="min-h-11 text-sm font-semibold text-slate-600 underline underline-offset-2">
          New video with no storyline
        </PendingButton>
      </form>
    </div>
  );
}
