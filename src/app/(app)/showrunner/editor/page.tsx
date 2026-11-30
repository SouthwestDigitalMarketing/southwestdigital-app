import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { requireAppBrand } from "@/lib/brands/staff";
import { showChannelBrand } from "@/lib/showrunner/channel-brand";
import { loadEpisodes } from "@/lib/showrunner/load";
import { isWaitingForYou } from "@/lib/showrunner/production";
import { isInProgressSend, listedVideos, videoListStatus, videoListTitle } from "@/lib/showrunner/video-list";
import { parseClipFiles } from "@/lib/showrunner/video-status";
import { ClipTransfers } from "@/components/showrunner/ClipTransfers";
import { createBrandDataContext } from "@/lib/tenancy/context";

export const dynamic = "force-dynamic";

/** Editor tab (Tom, 2026-11-25): choose the episode to change, newest first. Live phone sends sit at the top. */
export default async function EditorPage() {
  const { brand: active, dataContext } = await requireAppBrand();
  const brand = await showChannelBrand(active);
  const episodes = listedVideos(await loadEpisodes(createBrandDataContext({ brandId: brand.id, actorUserId: dataContext.actorUserId })));
  return (
    <div className="px-4 py-5 sm:p-8">
      <h1 className="text-lg font-semibold text-slate-900">Videos</h1>
      {episodes.length === 0 ? (
        <p className="mt-4 text-sm text-slate-500">No episodes from ripley yet.</p>
      ) : (
        <ul className="mt-3 flex max-w-3xl flex-col gap-2">
          {episodes.map((episode) => {
            const sending = isInProgressSend(episode);
            const waiting = !episode.url && isWaitingForYou(
              Array.isArray(episode.steps) ? (episode.steps as { state: string; label: string }[]) : null,
              episode.stage,
            );
            const files = !episode.url ? parseClipFiles(episode.files) : null;
            return (
              <li key={episode.batch}>
                <Link
                  href={`/showrunner/editor/${encodeURIComponent(episode.batch)}`}
                  className={`block rounded-xl border bg-white p-2 hover:bg-slate-50 ${waiting || sending ? "border-amber-300" : "border-slate-200"}`}
                >
                  <span className="flex items-center gap-3">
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
                  </span>
                  {files ? <ClipTransfers files={files} /> : null}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
