import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { requireAppBrand } from "@/lib/brands/staff";
import { VideosInProgress } from "@/components/showrunner/VideosInProgress";
import { showChannelBrand } from "@/lib/showrunner/channel-brand";
import { loadEpisodes, videoCardFromStatus } from "@/lib/showrunner/load";
import { createBrandDataContext } from "@/lib/tenancy/context";
import { requestReview } from "../actions";
import { OnItsWay } from "@/components/showrunner/OnItsWay";
import { Scorecard } from "./Scorecard";
import { Collapsible } from "@/components/showrunner/Collapsible";
import { EpisodeClips } from "@/components/showrunner/EpisodeClips";
import { RequestChanges } from "@/components/showrunner/RequestChanges";
import { PlanView } from "@/components/showrunner/PlanView";
import { planIdFromInstructions } from "@/lib/showrunner/plan";
import { loadPlan } from "@/lib/showrunner/plan-load";

export const dynamic = "force-dynamic";

/**
 * One episode (Tom, 2026-11-27): the Videos card and the top status bar both open this page.
 * Steps and render bars, optional thumbnail wording change, transcript, Add clips, Request changes once it is on
 * YouTube, every clip on the video, and the scorecard (folds away) once it is live.
 */
export default async function EditEpisodePage({ params }: { params: Promise<{ batch: string }> }) {
  const { batch } = await params;
  const { brand: active, dataContext } = await requireAppBrand();
  const brand = await showChannelBrand(active);
  const context = createBrandDataContext({ brandId: brand.id, actorUserId: dataContext.actorUserId });
  const episode = (await loadEpisodes(context)).find((row) => row.batch === batch);
  if (!episode) {
    // The app opens this page right after a pick, before ripley has listed the batch (Tom, 2026-12-02).
    if (!/^[a-z0-9]{6,12}-[a-z0-9]{6}$/.test(batch)) notFound();
    return (
      <div className="px-4 py-5 sm:p-8">
        <Link href="/showrunner/editor" className="inline-flex items-center gap-1 text-sm font-semibold text-slate-600">
          <ChevronLeft size={16} aria-hidden="true" /> All episodes
        </Link>
        <div className="mt-3">
          <OnItsWay />
        </div>
      </div>
    );
  }
  const video = videoCardFromStatus(episode);
  // The plan Tom filmed from (Plan a video, 2026-12-03), found by the marker Start filming puts in the instructions.
  const planId = planIdFromInstructions(episode.instructions);
  const saved = planId ? await loadPlan(context, planId) : null;
  const plan = saved?.versions.at(-1)?.plan;
  return (
    <div className="px-4 py-5 sm:p-8 [&_section]:mt-3">
      <Link href="/showrunner/editor" className="inline-flex items-center gap-1 text-sm font-semibold text-slate-600">
        <ChevronLeft size={16} aria-hidden="true" /> All episodes
      </Link>
      <h1 className="sr-only">{video.title ?? video.project ?? "Video"}</h1>
      <VideosInProgress videos={[video]} copyBatch={video.batch} heading={false} />
      {episode.url ? (
        <form action={requestReview.bind(null, episode.batch)} className="mt-4 flex max-w-3xl items-center gap-3">
          <button
            type="submit"
            disabled={episode.reviewRequestedAt !== null}
            className="rounded-full bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white disabled:bg-slate-300"
          >
            {episode.review ? "Run review again" : "Run review"}
          </button>
          {episode.reviewRequestedAt ? <span className="text-sm text-slate-600">Reviewing on ripley. Takes a few minutes.</span> : null}
        </form>
      ) : null}
      {episode.url || episode.changes || episode.changeRequestedAt ? (
        <RequestChanges
          batch={episode.batch}
          pending={episode.changeRequestedAt !== null}
          pendingText={episode.changeRequest}
          changes={episode.changes}
        />
      ) : null}
      <EpisodeClips footage={episode.footage} files={video.files ?? null} />
      {saved && plan ? (
        <Collapsible storageKey="showrunner.episode.plan" title="Plan" summary={plan.options[Math.min(saved.picked, plan.options.length - 1)]?.title ?? ""}>
          <section className="mt-2 max-w-3xl rounded-2xl border border-slate-200 bg-white p-4">
            <PlanView plan={plan} picked={saved.picked} />
          </section>
        </Collapsible>
      ) : null}
      {episode.review ? (
        <Collapsible storageKey="showrunner.episode.scorecard" title="Scorecard" summary={`${episode.review.score}/100`}>
          <Scorecard review={episode.review} />
        </Collapsible>
      ) : (
        <p className="mt-4 max-w-3xl rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
          {episode.url ? "No scorecard yet." : "The scorecard comes after the video is published."}
        </p>
      )}
    </div>
  );
}
