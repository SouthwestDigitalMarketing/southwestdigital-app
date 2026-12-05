import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { requireAppBrand } from "@/lib/brands/staff";
import { VideosInProgress } from "@/components/showrunner/VideosInProgress";
import { showChannelBrand } from "@/lib/showrunner/channel-brand";
import { loadEpisodes, videoCardFromStatus } from "@/lib/showrunner/load";
import { createBrandDataContext } from "@/lib/tenancy/context";
import { requestReview } from "../actions";
import { OnItsWay } from "@/components/showrunner/OnItsWay";
import { Scorecard } from "./Scorecard";
import { EpisodeClips } from "@/components/showrunner/EpisodeClips";
import { RequestChanges } from "@/components/showrunner/RequestChanges";
import { PlanView } from "@/components/showrunner/PlanView";
import { planIdFromInstructions } from "@/lib/showrunner/plan";
import { loadPlan } from "@/lib/showrunner/plan-load";
import { EpisodeGraphics } from "@/components/showrunner/EpisodeGraphics";
import { EditorsRoom } from "@/components/showrunner/EditorsRoom";

export const dynamic = "force-dynamic";

/**
 * One episode (Tom, 2026-11-27): the Videos card and the top status bar both open this page.
 * Steps and render bars, optional thumbnail wording change, transcript, Add clips, Request changes once it is on
 * YouTube, every clip on the video, and the scorecard (folds away) once it is live.
 */
const TABS = [
  { id: "status", label: "Status" },
  { id: "editors", label: "Editors" },
  { id: "graphics", label: "Graphics" },
  { id: "clips", label: "Clips" },
  { id: "plan", label: "Plan" },
  { id: "scorecard", label: "Scorecard" },
] as const;
type Tab = (typeof TABS)[number]["id"];

export default async function EditEpisodePage({
  params,
  searchParams,
}: {
  params: Promise<{ batch: string }>;
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const { batch } = await params;
  const { tab: tabParam } = await searchParams;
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
  // Filmed from a plan: links to the episode land on the video phases page (Tom, 2026-12-05). This page stays
  // reachable with ?tab= (the phases page links here as "Old episode page").
  if (saved && tabParam === undefined) redirect(`/showrunner/video/${encodeURIComponent(saved.id)}`);
  // Tabs (Tom, 2026-12-03): Status, Graphics (numbered, to name in Request changes), Clips, Plan, Scorecard.
  const tabs = TABS.filter((item) => item.id !== "plan" || (saved && plan));
  const tab: Tab = tabs.find((item) => item.id === tabParam)?.id ?? "status";
  const canChange = Boolean(episode.url || episode.changes || episode.changeRequestedAt);
  const requestChanges = (placeholder?: string) =>
    canChange ? (
      <RequestChanges
        batch={episode.batch}
        pending={episode.changeRequestedAt !== null}
        pendingText={episode.changeRequest}
        changes={episode.changes}
        placeholder={placeholder}
      />
    ) : null;
  // Always carry the tab: a bare link would send a planned video back to the phases page (redirect above).
  const href = (id: Tab) => `/showrunner/editor/${encodeURIComponent(episode.batch)}?tab=${id}`;
  return (
    <div className="px-4 py-5 sm:p-8 [&_section]:mt-3">
      <Link href="/showrunner/editor" className="inline-flex items-center gap-1 text-sm font-semibold text-slate-600">
        <ChevronLeft size={16} aria-hidden="true" /> All episodes
      </Link>
      <h1 className="mt-2 max-w-3xl text-xl font-semibold text-slate-900">{video.title ?? video.project ?? "Video"}</h1>
      <nav aria-label="Video sections" className="-mx-4 mt-3 overflow-x-auto border-b border-slate-200 px-4 sm:mx-0 sm:px-0">
        <ul className="flex min-w-max gap-5">
          {tabs.map((item) => (
            <li key={item.id}>
              <Link
                href={href(item.id)}
                aria-current={tab === item.id ? "page" : undefined}
                className={`block border-b-2 pb-2 text-sm font-semibold ${tab === item.id ? "border-[#ff0000] text-slate-900" : "border-transparent text-slate-500"}`}
              >
                {item.label}
                {item.id === "graphics" && episode.graphics?.length ? ` (${episode.graphics.length})` : ""}
                {item.id === "scorecard" && episode.review ? ` ${episode.review.score}` : ""}
                {item.id === "editors" && episode.editors ? ` (${episode.editors.editors.filter((e) => e.state === "done").length})` : ""}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {tab === "status" ? (
        <>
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
          {requestChanges()}
        </>
      ) : null}

      {tab === "editors" ? (
        <EditorsRoom
          batch={episode.batch}
          editors={episode.editors}
          requested={episode.editorsRequestedAt !== null}
          canChange={canChange}
          transcript={video.transcript ?? null}
          cues={video.transcriptCues ?? null}
        />
      ) : null}

      {tab === "graphics" ? (
        <div className="mt-4">
          <EpisodeGraphics graphics={episode.graphics} />
          {requestChanges("Graphic 3: make it a bar chart. Remove graphic 5. Graphic 2: say “net 7” instead.")}
        </div>
      ) : null}

      {tab === "clips" ? <EpisodeClips footage={episode.footage} files={video.files ?? null} /> : null}

      {tab === "plan" && saved && plan ? (
        <section className="mt-4 max-w-3xl rounded-2xl border border-slate-200 bg-white p-4">
          <PlanView plan={plan} picked={saved.picked} />
        </section>
      ) : null}

      {tab === "scorecard" ? (
        episode.review ? (
          <div className="mt-4">
            <Scorecard review={episode.review} />
          </div>
        ) : (
          <p className="mt-4 max-w-3xl rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
            {episode.url ? "No scorecard yet." : "The scorecard comes after the video is published."}
          </p>
        )
      ) : null}
    </div>
  );
}
