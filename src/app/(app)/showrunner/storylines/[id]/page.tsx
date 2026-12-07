import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAppBrand } from "@/lib/brands/staff";
import { showChannelBrand } from "@/lib/showrunner/channel-brand";
import { isRowId, safeBack, THREADS, type Thread } from "@/lib/showrunner/editorial";
import { createBrandDataContext, withBrandDataTransaction } from "@/lib/tenancy/context";
import { StoryForm } from "../StoryForm";
import { StoryTitle } from "../StoryTitle";
import { parseEpisode } from "@/lib/showrunner/beats";
import { startVideoOnStory } from "../../video/actions";
import { PendingButton } from "@/components/showrunner/phases/PendingButton";
import { WHEEL_PLAN_SELECT, wheelVideos } from "../wheel-data";

export const dynamic = "force-dynamic";

/** A storyline (Tom, 2026-12-06): its title, its facts in Tom's words, and its episodes in order, with New episode. */
export default async function EditStoryPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ back?: string | string[]; tab?: string | string[] }>;
}) {
  const { id } = await params;
  if (!isRowId(id)) notFound();
  const { brand: active, dataContext } = await requireAppBrand();
  const brand = await showChannelBrand(active);
  const context = createBrandDataContext({ brandId: brand.id, actorUserId: dataContext.actorUserId });
  const story = await withBrandDataTransaction(context, (tx) =>
    tx.showrunnerStory.findFirst({
      where: { id, brandId: context.brandId },
      select: {
        title: true,
        question: true,
        destination: true,
        background: true,
        threads: true,
        state: true,
        plans: { select: WHEEL_PLAN_SELECT },
      },
    }),
  );
  if (!story) notFound();
  const query = await searchParams;
  const backTo = safeBack(query.back) ?? "/showrunner/journeys";
  const videos = await wheelVideos(context, story.plans);
  // Oldest first: the order they were started in.
  const episodes = [...story.plans]
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
    .map((plan) => {
      const episode = parseEpisode(plan.phases && typeof plan.phases === "object" ? (plan.phases as Record<string, unknown>).journey : null);
      return { id: plan.id, arc: episode.arc, score: episode.score };
    });
  return (
    <div className="px-4 py-5 sm:p-8">
      <StoryTitle storyId={id} title={story.title} />
      {/* A storyline is its facts and an ordered list of episodes; each episode's hero's journey lives in the video
          (Tom, 2026-12-06). */}
      <StoryForm
        // Remount on a rename so the form's hidden title is the new one (a later save must not restore the old title).
        key={story.title}
        momentId={null}
        back={backTo}
        storyId={id}
        initial={{
          title: story.title,
          question: story.question ?? "",
          destination: story.destination ?? "",
          background: story.background ?? "",
          threads: story.threads.filter((thread): thread is Thread => (THREADS as readonly string[]).includes(thread)),
          state: story.state,
        }}
      />
      <h2 className="mt-6 text-lg font-bold text-slate-900">Episodes</h2>
      {episodes.length ? (
        <div className="mt-2 overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-[360px] text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th scope="col" className="px-3 py-2">#</th>
                <th scope="col" className="px-3 py-2">Episode</th>
                <th scope="col" className="px-3 py-2 text-center">Score</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {episodes.map((plan, at) => {
                const video = videos[plan.id];
                return (
                  <tr key={plan.id} className="relative align-middle transition-colors duration-150 hover:bg-slate-100">
                    <td className="px-3 py-3 font-semibold tabular-nums text-slate-500">{at + 1}</td>
                    <td className="px-3 py-3">
                      <Link href={`/showrunner/video/${encodeURIComponent(plan.id)}`} className="font-semibold text-slate-900 after:absolute after:inset-0">
                        {video?.title || plan.arc || "New episode"}
                      </Link>
                      <p className="mt-0.5 text-xs text-slate-500">{video?.line}</p>
                    </td>
                    <td className="px-3 py-3 text-center font-bold tabular-nums text-slate-700">{video?.actual ?? plan.score ?? video?.score ?? "–"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
      <form action={startVideoOnStory.bind(null, id)} className="mt-3">
        <PendingButton pendingText="Opening…" className="flex min-h-12 w-full items-center justify-center rounded-xl bg-[#ff0000] px-4 text-base font-semibold text-white hover:bg-red-700">
          New episode
        </PendingButton>
      </form>
    </div>
  );
}
