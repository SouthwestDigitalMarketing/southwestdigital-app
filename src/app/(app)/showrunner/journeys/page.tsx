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
import { DiscardVideo } from "../editor/DiscardVideo";

export const dynamic = "force-dynamic";

/**
 * The Journeys tab (Tom, 2026-12-06; was /showrunner/start): the storylines, and New video starts here: pick the
 * storyline it moves forward, or make a new one. Videos are driven by
 * storylines; "No storyline" is still allowed.
 */
export default async function JourneysPage({ searchParams }: { searchParams: Promise<{ added?: string | string[] }> }) {
  const { added } = await searchParams;
  const { brand: active, dataContext } = await requireAppBrand();
  const brand = await showChannelBrand(active);
  const stories = (await listStories(createBrandDataContext({ brandId: brand.id, actorUserId: dataContext.actorUserId }))).filter(
    (story) => story.state !== "resolved",
  );
  return (
    <div className="px-4 py-5 sm:p-8">
      <style>{"@keyframes story-added { 0%, 30% { background-color: #d1fae5; } 100% { background-color: transparent; } }"}</style>
      <h1 className="text-xl font-semibold text-slate-900">Journeys</h1>
      <p className="mt-1 text-sm text-slate-600">Every video moves a storyline forward. Pick one to start a video on it.</p>
      {stories.length ? (
        // A table of storylines (Tom, 2026-12-06), the create button under it. Scrolls sideways on a narrow phone.
        <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th scope="col" className="px-3 py-2">Storyline</th>
                <th scope="col" className="px-3 py-2">Going to</th>
                <th scope="col" className="px-3 py-2">Threads</th>
                <th scope="col" className="px-3 py-2 text-right">Videos</th>
                <th scope="col" className="px-3 py-2"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {stories.map((story) => (
                <tr
                  key={story.id}
                  className="align-middle"
                  // Just added or edited: the row flashes green and fades (Tom, 2026-12-06).
                  style={story.id === added ? { animation: "story-added 3.5s ease-out" } : undefined}
                >
                  <td className="px-3 py-3">
                    <p className="font-semibold text-slate-900">{story.title}</p>
                    {story.question ? <p className="mt-0.5 text-slate-600">{story.question}</p> : null}
                  </td>
                  <td className="px-3 py-3 text-slate-600">{story.destination || "–"}</td>
                  <td className="px-3 py-3">
                    <ThreadPills threads={story.threads.filter((thread): thread is Thread => (THREADS as readonly string[]).includes(thread))} />
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums text-slate-700">{story.moments}</td>
                  <td className="px-3 py-3">
                    <div className="flex items-center justify-end gap-2">
                      <form action={startVideoOnStory.bind(null, story.id)} className="flex">
                        <PendingButton pendingText="Opening…" className="inline-flex h-10 items-center whitespace-nowrap rounded-lg border border-slate-900 bg-slate-900 px-3 text-sm font-semibold text-white hover:bg-slate-800">
                          New video
                        </PendingButton>
                      </form>
                      <Link
                        href={`/showrunner/storylines/${encodeURIComponent(story.id)}?back=/showrunner/journeys`}
                        className="inline-flex h-10 items-center rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700"
                      >
                        Edit
                      </Link>
                      <DiscardVideo storyId={story.id} />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="mt-4 text-sm text-slate-500">No storylines yet. Start one: a question several videos will answer.</p>
      )}
      <Link
        href="/showrunner/storylines/new?back=/showrunner/journeys"
        className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#ff0000] px-4 text-base font-semibold text-white hover:bg-red-700"
      >
        <Plus size={18} aria-hidden="true" /> Create new storyline
      </Link>
      <form action={startVideoOnStory.bind(null, "")} className="mt-3 text-center">
        <PendingButton pendingText="Opening…" className="min-h-11 text-sm font-semibold text-slate-600 underline underline-offset-2">
          New video with no storyline
        </PendingButton>
      </form>
    </div>
  );
}
