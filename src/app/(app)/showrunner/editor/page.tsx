import { startVideoOnStory } from "../video/actions";
import { PendingButton } from "@/components/showrunner/phases/PendingButton";
import { Plus } from "lucide-react";
import { requireAppBrand } from "@/lib/brands/staff";
import { showChannelBrand, showLinksBrand } from "@/lib/showrunner/channel-brand";
import { loadEpisodes } from "@/lib/showrunner/load";
import { planIdFromInstructions } from "@/lib/showrunner/plan";
import { listPlans } from "@/lib/showrunner/plan-load";
import { existingPlanIds, plansInPlanning } from "@/lib/showrunner/phase-load";
import { isWaitingForYou } from "@/lib/showrunner/production";
import { isInProgressSend, listedVideos, videoListStatus, videoListTitle } from "@/lib/showrunner/video-list";
import { createBrandDataContext, withBrandDataTransaction } from "@/lib/tenancy/context";
import { DiscardVideo } from "./DiscardVideo";
import { VideoCard, cardDate } from "./VideoCard";
import { parseSolution, solutionLine } from "@/lib/showrunner/episode";
import { SortButton } from "./SortButton";
import { parseSort, sortRows } from "./sorts";
import { youtubeId } from "@/lib/showrunner/channel-map";
import { loadPerformanceSignals, loadVideoViews, type PerformanceSignals } from "@/lib/showrunner/video-views";
import { performanceScores, type Performance } from "@/lib/showrunner/performance";
import { Editorial } from "./Editorial";
import { listOpenMoments, listStories } from "@/lib/showrunner/moment-load";

export const dynamic = "force-dynamic";

/**
 * Editor tab (Tom, 2026-11-25): choose the episode to change, newest first. Live phone sends sit at the top. Cards fill
 * the width and a New video button sits over them, as on Overview (Tom, 2026-12-05). A video still in Planning (not
 * sent to filming) has a trash icon to discard it (DiscardVideo).
 *
 * Editorial layer (Tom, 2026-12-06): What just happened? is the one red button (a real event first, then the video).
 * The heading, the 100-talk counter and New video from scratch were removed the same day. Johnny's takes waiting on
 * Tom, moments kept for later and the storylines sit above the videos.
 */
type Row = { key: string; href: string; thumbnail: string | null; title: string; line: string; score: number | null | undefined; highlight: boolean };
const cardOf = ({ key, href, thumbnail, title, line, score, highlight }: Row) => ({ key, href, thumbnail, title, line, score: score ?? undefined, highlight });

export default async function EditorPage({ searchParams }: { searchParams: Promise<{ sort?: string | string[] }> }) {
  const sort = parseSort((await searchParams).sort);
  const { brand: active, dataContext } = await requireAppBrand();
  const brand = await showChannelBrand(active);
  const context = createBrandDataContext({ brandId: brand.id, actorUserId: dataContext.actorUserId });
  const [all, plans, moments, stories] = await Promise.all([
    loadEpisodes(context),
    listPlans(context),
    listOpenMoments(context),
    listStories(context),
  ]);
  const episodes = listedVideos(all);
  // Views and publish dates from YouTube on every load, kept 5 minutes (Tom, 2026-12-06).
  const views = await loadVideoViews(brand, episodes.flatMap((episode) => youtubeId(episode.url) ?? []));
  const planIds = await existingPlanIds(context, episodes.flatMap((episode) => planIdFromInstructions(episode.instructions) ?? []));
  const planning = plansInPlanning(plans);
  // Two-part episodes (Tom, 2026-12-06): Part 2 videos (with their plan) and the Part 1s they belong to.
  const partTwos = await withBrandDataTransaction(context, (tx) =>
    tx.showrunnerPlan.findMany({ where: { brandId: context.brandId, partOneId: { not: null } }, select: { id: true, partOneId: true, solution: true } }),
  );
  const partTwoOf = new Map(partTwos.map((row) => [row.id, parseSolution(row.solution)]));
  const waitsForPartTwo = new Map(partTwos.flatMap((row) => (row.partOneId ? [[row.partOneId, partTwoOf.get(row.id)] as const] : [])));
  // A plan holding a What just happened? (waiting or kept for later) is shown once, as that moment.
  const inMoments = new Set([...moments.waiting, ...moments.later].flatMap((moment) => moment.planId ?? []));
  // A draft's date is the day it was first started: the earlier of the moment and the video it was captured in.
  const planStarted = new Map(planning.map((plan) => [plan.id, plan.createdAt.toISOString()]));
  const firstDay = (moment: (typeof moments.waiting)[number]) => {
    const plan = moment.planId ? planStarted.get(moment.planId) : undefined;
    return plan && plan < moment.createdAt ? plan : moment.createdAt;
  };
  const drafts = [
    ...moments.waiting.map((moment) => ({
      key: `m-${moment.id}`,
      at: firstDay(moment),
      href: `/showrunner/moment/${encodeURIComponent(moment.id)}`,
      title: moment.assessment?.title || moment.text.slice(0, 90),
      line: `${cardDate(firstDay(moment))} · Draft`,
      score: null,
      discard: <DiscardVideo momentId={moment.id} />,
    })),
    ...planning
      .filter((plan) => !inMoments.has(plan.id))
      .map((plan) => {
        const latest = plan.versions.at(-1)?.plan;
        const picked = latest?.options[Math.min(plan.picked, latest.options.length - 1)]?.title;
        const working = /^Working title: (.+)$/m.exec(plan.concept)?.[1];
        const total = plan.phases.estimate.total;
        const solution = partTwoOf.get(plan.id);
        const partOne = waitsForPartTwo.has(plan.id);
        const state = latest ? "Planned, not filmed yet" : plan.concept.trim() ? "Idea, not planned yet" : "Just started";
        return {
          key: `p-${plan.id}`,
          at: plan.createdAt.toISOString(),
          href: `/showrunner/video/${encodeURIComponent(plan.id)}${solution ? "?phase=ideas" : ""}`,
          title: solution && !picked ? `Part 2 · ${solution.title}` : picked ?? working ?? (plan.concept.slice(0, 80) || "New video"),
          line: solution
            ? `${cardDate(plan.createdAt)} · ${solutionLine(solution)}`
            : `${cardDate(plan.createdAt)} · ${partOne ? "Part 1 · " : ""}${state}${partOne ? " · waits for Part 2" : ""}`,
          score: typeof total === "number" ? Math.round(total) : null,
          discard: <DiscardVideo planId={plan.id} />,
        };
      }),
  ].sort((x, y) => y.at.localeCompare(x.at));
  const rows = episodes.map((episode, order) => {
    const sending = isInProgressSend(episode);
    const waiting = !episode.url && isWaitingForYou(
      Array.isArray(episode.steps) ? (episode.steps as { state: string; label: string }[]) : null,
      episode.stage,
    );
    // Filmed from a plan: the video phases page (Tom, 2026-12-05); older videos keep the episode page.
    const found = planIdFromInstructions(episode.instructions);
    const planId = found && planIds.has(found) ? found : null;
    const stats = views.get(youtubeId(episode.url) ?? "");
    // Published: the YouTube publish date and views (Tom, 2026-12-06); else ripley's filmed date and state.
    const line = episode.url && stats?.publishedAt ? `${cardDate(stats.publishedAt)} · Published` : videoListStatus(episode, waiting);
    const title = videoListTitle(episode);
    return {
      key: episode.batch,
      published: Boolean(episode.url),
      url: episode.url,
      href: planId ? `/showrunner/video/${encodeURIComponent(planId)}` : `/showrunner/editor/${encodeURIComponent(episode.batch)}`,
      thumbnail: episode.thumbnail,
      title,
      line: stats?.views != null ? `${line} · ${stats.views.toLocaleString("en-US")} ${stats.views === 1 ? "view" : "views"}` : line,
      score: episode.review ? episode.review.score : undefined,
      highlight: waiting || sending,
      // Sort keys (sorts.ts).
      at: stats?.publishedAt ?? null,
      views: stats?.views ?? null,
      order,
    };
  });
  // Still being made (filmed, not public) sit with the drafts; the published ones get a heading and a sort.
  const working = rows.filter((row) => !row.published).map(cardOf);
  // Best performing (Tom, 2026-12-06): watch time and link clicks load only for that sort (performance.ts).
  const signals = sort === "best" ? await loadPerformanceSignals(brand, await showLinksBrand(active)) : new Map<string, PerformanceSignals>();
  const live = rows.filter((row) => row.published);
  const performance = sort === "best"
    ? performanceScores(live.map((row) => {
        const id = youtubeId(row.url) ?? row.key;
        const signal = signals.get(id);
        return { id: row.key, views: row.views, publishedAt: row.at, attention: signal?.attention ?? null, clicks: signal?.clicks ?? null };
      }))
    : new Map<string, Performance>();
  const published = sortRows(
    live.map((row) => {
      const found = performance.get(row.key);
      return {
        ...row,
        score: row.score ?? null,
        performance: found?.score ?? null,
        note: found ? `Performance ${found.score}${found.reason ? ` · ${found.reason}` : ""}` : undefined,
      };
    }),
    sort,
  ).map((row) => ({ ...cardOf(row), note: row.note }));
  return (
    <div className="px-4 py-5 sm:p-8">
      <h1 className="sr-only">Videos</h1>
      {/* New video opens its Hero's journey brain dump; the storyline is picked there (Tom, 2026-12-06). */}
      <form action={startVideoOnStory.bind(null, "")}>
        <PendingButton
          pendingText="Opening…"
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#ff0000] px-3 py-3 text-base font-semibold text-white hover:bg-red-700"
        >
          <Plus size={18} aria-hidden="true" /> New video
        </PendingButton>
      </form>
      {/* One list (Tom, 2026-12-06): videos in the works first, newest first, laid out like the made ones; then made. */}
      <ul className="mt-3 flex flex-col gap-2">
        {drafts.map((draft) => (
          <VideoCard
            key={draft.key}
            href={draft.href}
            title={draft.title}
            line={draft.line}
            score={draft.score}
            estimate
            prefetch={draft.key.startsWith("m-") ? false : undefined}
            after={draft.discard}
          />
        ))}
        {working.map(({ key, ...card }) => (
          <VideoCard key={key} {...card} />
        ))}
      </ul>
      {published.length ? (
        <section className="mt-6">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Published videos</h2>
            <SortButton current={sort} />
          </div>
          <ul className="mt-2 flex flex-col gap-2">
            {published.map(({ key, ...card }) => (
              <VideoCard key={key} {...card} />
            ))}
          </ul>
        </section>
      ) : null}
      {drafts.length === 0 && rows.length === 0 ? <p className="mt-4 text-sm text-slate-500">No videos yet.</p> : null}
      <Editorial later={moments.later} stories={stories} />
    </div>
  );
}
