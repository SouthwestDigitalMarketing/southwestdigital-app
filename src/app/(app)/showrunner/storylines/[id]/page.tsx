import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAppBrand } from "@/lib/brands/staff";
import { showChannelBrand } from "@/lib/showrunner/channel-brand";
import { isRowId, safeBack, THREADS, type Thread } from "@/lib/showrunner/editorial";
import { createBrandDataContext, withBrandDataTransaction } from "@/lib/tenancy/context";
import { StoryForm } from "../StoryForm";
import { StoryTitle } from "../StoryTitle";
import { JourneyWheel } from "../JourneyWheel";
import { parseJourney } from "@/lib/showrunner/journey";
import { parseVersions } from "@/lib/showrunner/plan";
import { parsePhaseState } from "@/lib/showrunner/phases";
import { loadPlanStatus } from "@/lib/showrunner/phase-load";
import { scoresFor } from "@/lib/showrunner/scores";
import { cardDate } from "../../editor/VideoCard";

export const dynamic = "force-dynamic";

/** Edit a storyline (Tom, 2026-12-06): title, question, where it's going, threads, state. ?back= returns to the take. */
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
        journey: true,
        plans: { select: { id: true, concept: true, versions: true, picked: true, createdAt: true, startedAt: true, phases: true } },
      },
    }),
  );
  if (!story) notFound();
  const query = await searchParams;
  const backTo = safeBack(query.back) ?? "/showrunner/journeys";
  const tab = query.tab === "journey" ? "journey" : "details";
  const journey = parseJourney(story.journey);
  // The videos in slots, for the wheel's Open video links.
  // The videos in slots: their real title (none until planned: the slot's title shows), status, provisional score (the
  // plan's estimate), and actual score (the scorecard's real total once the finished video is reviewed).
  const videos: Record<string, { title: string | null; line: string; score: number | null; actual: number | null; filming: boolean }> = {};
  for (const plan of story.plans) {
    const latest = parseVersions(plan.versions).at(-1)?.plan;
    const title = latest?.options[Math.min(plan.picked, latest.options.length - 1)]?.title ?? null;
    const phases = parsePhaseState(plan.phases);
    const status = plan.startedAt ? await loadPlanStatus(context, plan.id).catch(() => null) : null;
    const total = scoresFor({ status, phases }).total;
    videos[plan.id] = {
      title,
      line: `${cardDate(plan.createdAt)} · ${status?.url ? "Published" : plan.startedAt ? "Filming" : latest ? "Planned" : "Draft"}`,
      score: typeof phases.estimate.total === "number" ? Math.round(phases.estimate.total) : null,
      actual: total.real ? total.value : null,
      filming: Boolean(plan.startedAt || status),
    };
  }
  const tabHref = (one: string) => `/showrunner/storylines/${encodeURIComponent(id)}?tab=${one}${query.back ? `&back=${encodeURIComponent(backTo)}` : ""}`;
  return (
    <div className="px-4 py-5 sm:p-8">
      <StoryTitle storyId={id} title={story.title} />
      {/* Two tabs (Tom, 2026-12-06): the storyline's details, and its hero's journey of video slots. */}
      <nav aria-label="Storyline" className="mt-3 grid grid-cols-2 gap-1 border-b border-slate-300 px-1">
        {(["details", "journey"] as const).map((one) => (
          <Link
            key={one}
            href={tabHref(one)}
            aria-current={tab === one ? "page" : undefined}
            className={`-mb-px flex h-11 items-center justify-center rounded-t-xl border text-sm font-semibold ${
              tab === one ? "border-slate-300 border-b-white bg-white text-slate-900" : "border-slate-200 bg-slate-100 text-slate-500 hover:text-slate-800"
            }`}
          >
            {one === "details" ? "Idea" : "Hero’s journey"}
          </Link>
        ))}
      </nav>
      <div className="rounded-b-2xl border border-t-0 border-slate-300 bg-white p-3 sm:p-4">
      {tab === "journey" ? (
        <JourneyWheel storyId={id} journey={journey} videos={videos} question={story.question ?? ""} />
      ) : (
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
      )}
      </div>
    </div>
  );
}
