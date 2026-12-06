import Link from "next/link";
import { ChevronRight, Mic, Plus } from "lucide-react";
import { PendingButton } from "@/components/showrunner/phases/PendingButton";
import { requireAppBrand } from "@/lib/brands/staff";
import { showChannelBrand } from "@/lib/showrunner/channel-brand";
import { loadEpisodes } from "@/lib/showrunner/load";
import { planIdFromInstructions } from "@/lib/showrunner/plan";
import { listPlans } from "@/lib/showrunner/plan-load";
import { existingPlanIds, plansInPlanning } from "@/lib/showrunner/phase-load";
import { isWaitingForYou } from "@/lib/showrunner/production";
import { isInProgressSend, listedVideos, videoListStatus, videoListTitle } from "@/lib/showrunner/video-list";
import { createBrandDataContext } from "@/lib/tenancy/context";
import { startVideo, startVideoFromMoment } from "../video/actions";
import { DiscardVideo } from "./DiscardVideo";
import { Editorial } from "./Editorial";
import { listOpenMoments, listStories, loadTalkCounts } from "@/lib/showrunner/moment-load";
import { TALK_GOAL } from "@/lib/showrunner/talks";

export const dynamic = "force-dynamic";

/**
 * Editor tab (Tom, 2026-11-25): choose the episode to change, newest first. Live phone sends sit at the top. Cards fill
 * the width and a New video button sits over them, as on Overview (Tom, 2026-12-05). A video still in Planning (not
 * sent to filming) has a trash icon to discard it (DiscardVideo).
 *
 * Editorial layer (Tom, 2026-12-06): the 100-talk counter on top, then What just happened? as the one red button (a
 * real event first, then the video); New video stays for a video started from a blank page. Johnny's takes waiting on
 * Tom, moments kept for later and the storylines sit above the videos.
 */
export default async function EditorPage() {
  const { brand: active, dataContext } = await requireAppBrand();
  const brand = await showChannelBrand(active);
  const context = createBrandDataContext({ brandId: brand.id, actorUserId: dataContext.actorUserId });
  const [all, plans, talks, moments, stories] = await Promise.all([
    loadEpisodes(context),
    listPlans(context),
    loadTalkCounts(active, dataContext.actorUserId),
    listOpenMoments(context),
    listStories(context),
  ]);
  const episodes = listedVideos(all);
  const planIds = await existingPlanIds(context, episodes.flatMap((episode) => planIdFromInstructions(episode.instructions) ?? []));
  const planning = plansInPlanning(plans);
  return (
    <div className="px-4 py-5 sm:p-8">
      <h1 className="text-lg font-semibold text-slate-900">Videos</h1>
      {talks ? (
        <Link href="/speaking" className="mt-3 flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 hover:bg-slate-50">
          <span className="text-3xl font-bold tabular-nums text-blue-800">{talks.delivered}<span className="text-base font-semibold text-slate-500"> / {TALK_GOAL}</span></span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-slate-900">Talks given</span>
            <span className="block text-xs text-slate-500">{talks.booked} booked · {talks.talking} in talks</span>
          </span>
          <ChevronRight size={16} aria-hidden="true" className="shrink-0 text-slate-400" />
        </Link>
      ) : null}
      {/* What just happened? starts a new video and opens its Spark step with the mic on (Tom, 2026-12-06). */}
      <form action={startVideoFromMoment} className="mt-3">
        <PendingButton className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#ff0000] px-3 py-3 text-base font-semibold text-white hover:bg-red-700">
          <Mic size={18} aria-hidden="true" /> What just happened?
        </PendingButton>
      </form>
      <form action={startVideo} className="mt-2">
        <PendingButton className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-800 hover:bg-slate-50">
          <Plus size={16} aria-hidden="true" /> New video from scratch
        </PendingButton>
      </form>
      <Editorial waiting={moments.waiting} later={moments.later} stories={stories} />
      {planning.length ? (
        <section className="mt-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Planning</h2>
          <ul className="mt-2 flex flex-col gap-2">
            {planning.map((plan) => {
              const latest = plan.versions.at(-1)?.plan;
              const title = latest?.options[Math.min(plan.picked, latest.options.length - 1)]?.title;
              return (
                <li key={plan.id} className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white pr-1">
                  <Link
                    href={`/showrunner/video/${encodeURIComponent(plan.id)}`}
                    className="flex min-h-12 min-w-0 flex-1 items-center gap-3 rounded-xl p-3 hover:bg-slate-50"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 text-sm font-semibold leading-snug text-slate-900">{title ?? (plan.concept.slice(0, 80) || "New video")}</span>
                      <span className="mt-0.5 block text-xs text-slate-500">{latest ? "Planned, not filmed yet" : "Not planned yet"}</span>
                    </span>
                    <ChevronRight size={16} aria-hidden="true" className="shrink-0 text-slate-400" />
                  </Link>
                  <DiscardVideo planId={plan.id} />
                </li>
              );
            })}
          </ul>
          <h2 className="mt-5 text-sm font-semibold uppercase tracking-wide text-slate-500">Made</h2>
        </section>
      ) : null}
      {episodes.length === 0 ? (
        <p className="mt-4 text-sm text-slate-500">No episodes from ripley yet.</p>
      ) : (
        <ul className="mt-3 flex flex-col gap-2">
          {episodes.map((episode) => {
            const sending = isInProgressSend(episode);
            const waiting = !episode.url && isWaitingForYou(
              Array.isArray(episode.steps) ? (episode.steps as { state: string; label: string }[]) : null,
              episode.stage,
            );
            // Filmed from a plan: the video phases page (Tom, 2026-12-05); older videos keep the episode page.
            const found = planIdFromInstructions(episode.instructions);
            const planId = found && planIds.has(found) ? found : null;
            return (
              <li key={episode.batch}>
                <Link
                  href={planId ? `/showrunner/video/${encodeURIComponent(planId)}` : `/showrunner/editor/${encodeURIComponent(episode.batch)}`}
                  className={`flex items-center gap-3 rounded-xl border bg-white p-2 hover:bg-slate-50 ${waiting || sending ? "border-amber-300" : "border-slate-200"}`}
                >
                  {episode.thumbnail ? (
                    // eslint-disable-next-line @next/next/no-img-element -- inline data: JPEG from ripley
                    <img src={episode.thumbnail} alt="" className="aspect-video w-28 shrink-0 rounded-lg object-cover" />
                  ) : (
                    <span className="aspect-video w-28 shrink-0 rounded-lg bg-slate-100" aria-hidden="true" />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 text-sm font-semibold leading-snug text-slate-900">{videoListTitle(episode)}</span>
                    <span className={`mt-0.5 block text-xs ${waiting || sending ? "font-semibold text-amber-800" : "text-slate-500"}`}>
                      {videoListStatus(episode, waiting)}
                    </span>
                    {episode.review ? (
                      <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${
                        episode.review.score >= 80 ? "bg-emerald-50 text-emerald-800" : episode.review.score >= 50 ? "bg-amber-50 text-amber-800" : "bg-rose-50 text-rose-800"
                      }`}>
                        Score {episode.review.score}
                      </span>
                    ) : null}
                  </span>
                  <ChevronRight size={16} aria-hidden="true" className="shrink-0 text-slate-400" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
