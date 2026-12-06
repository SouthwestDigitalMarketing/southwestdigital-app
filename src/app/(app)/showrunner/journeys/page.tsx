import Link from "next/link";
import { Plus } from "lucide-react";
import { requireAppBrand } from "@/lib/brands/staff";
import { showChannelBrand } from "@/lib/showrunner/channel-brand";
import { listStories } from "@/lib/showrunner/moment-load";
import { createBrandDataContext } from "@/lib/tenancy/context";

export const dynamic = "force-dynamic";

/**
 * The Journeys tab (Tom, 2026-12-06; was /showrunner/start): the storylines, and New video starts here: pick the
 * storyline it moves forward, or make a new one. Every new video starts on a storyline (Tom, 2026-12-06: the
 * no-storyline link was removed).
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
      <p className="mt-1 text-sm text-slate-600">Every video moves a storyline forward. Open one to see its hero’s journey.</p>
      {stories.length ? (
        // A table of storylines (Tom, 2026-12-06), the create button under it. Scrolls sideways on a narrow phone.
        <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-[420px] text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th scope="col" className="px-3 py-2">Storyline</th>
                <th scope="col" className="px-3 py-2 text-center">Videos</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {stories.map((story) => (
                <tr
                  key={story.id}
                  // The whole row opens the storyline (Tom, 2026-12-06): the link's ::after covers the row.
                  className="relative align-middle transition-colors duration-150 hover:bg-slate-100"
                  // Just added or edited: the row flashes green and fades (Tom, 2026-12-06).
                  style={story.id === added ? { animation: "story-added 3.5s ease-out" } : undefined}
                >
                  <td className="px-3 py-3">
                    <Link
                      href={`/showrunner/storylines/${encodeURIComponent(story.id)}?tab=journey&back=/showrunner/journeys`}
                      className="font-semibold text-slate-900 after:absolute after:inset-0"
                    >
                      {story.title}
                    </Link>
                    {story.question ? <p className="mt-0.5 text-slate-600">{story.question}</p> : null}
                  </td>
                  <td className="px-3 py-3 text-center tabular-nums text-slate-700">{story.moments}</td>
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
    </div>
  );
}
