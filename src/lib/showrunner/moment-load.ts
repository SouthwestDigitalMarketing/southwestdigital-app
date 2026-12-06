import "server-only";

import { createBrandDataContext, withBrandDataTransaction, type BrandDataContext } from "@/lib/tenancy/context";
import { showLinksBrand } from "./channel-brand";
import { parseAssessment, type Assessment, type StoryBrief } from "./editorial";
import { summarizeTalks, type TalkCounts } from "./talks";

/** A moment as the pages see it (dates as ISO strings so it crosses to the client). */
export type Moment = {
  id: string;
  text: string;
  assessment: Assessment | null;
  decision: string | null;
  storyId: string | null;
  planId: string | null;
  createdAt: string;
};

export type Story = StoryBrief & { moments: number };

const MOMENT_SELECT = { id: true, text: true, assessment: true, decision: true, storyId: true, planId: true, createdAt: true } as const;

function toMoment(row: { id: string; text: string; assessment: unknown; decision: string | null; storyId: string | null; planId: string | null; createdAt: Date }): Moment {
  return { ...row, assessment: parseAssessment(row.assessment), createdAt: row.createdAt.toISOString() };
}

/** Talks come from Speaking, which lives on the firm's home brand (Bookkeeping Conroe) for either Lochside brand. */
export async function loadTalkCounts(active: { id: string; slug: string }, actorUserId: string): Promise<TalkCounts | null> {
  try {
    const home = await showLinksBrand(active);
    const context = createBrandDataContext({ brandId: home.id, actorUserId });
    return await withBrandDataTransaction(context, async (tx) => {
      const [rows, spoke] = await Promise.all([
        tx.speakingOpportunity.findMany({ where: { brandId: home.id }, select: { status: true, eventDate: true } }),
        tx.speakingActivity.count({ where: { brandId: home.id, kind: "spoke" } }),
      ]);
      return summarizeTalks(rows, spoke);
    });
  } catch {
    return null; // the Videos page still works without the counter
  }
}

export async function listStories(context: BrandDataContext): Promise<Story[]> {
  const rows = await withBrandDataTransaction(context, (tx) =>
    tx.showrunnerStory.findMany({
      where: { brandId: context.brandId, state: { not: "archived" } },
      orderBy: { updatedAt: "desc" },
      take: 60,
      select: { id: true, title: true, question: true, threads: true, state: true, destination: true, _count: { select: { moments: true } } },
    }),
  );
  return rows.map(({ _count, ...story }) => ({ ...story, moments: _count.moments }));
}

/** Waiting on Tom (no decision yet) and kept for later, newest first. Made and dropped moments live on their videos. */
export async function listOpenMoments(context: BrandDataContext): Promise<{ waiting: Moment[]; later: Moment[] }> {
  const rows = await withBrandDataTransaction(context, (tx) =>
    tx.showrunnerMoment.findMany({
      where: { brandId: context.brandId, OR: [{ decision: null }, { decision: "later" }] },
      orderBy: { createdAt: "desc" },
      take: 100,
      select: MOMENT_SELECT,
    }),
  );
  const moments = rows.map(toMoment);
  return { waiting: moments.filter((moment) => moment.decision === null), later: moments.filter((moment) => moment.decision === "later") };
}

export async function getMoment(context: BrandDataContext, id: string): Promise<Moment | null> {
  const row = await withBrandDataTransaction(context, (tx) =>
    tx.showrunnerMoment.findFirst({ where: { id, brandId: context.brandId }, select: MOMENT_SELECT }),
  );
  return row ? toMoment(row) : null;
}

/** The newest moment in a video that is not made or dropped (waiting, or kept for later): its Spark step shows it. */
export async function waitingMomentFor(context: BrandDataContext, planId: string): Promise<Moment | null> {
  const row = await withBrandDataTransaction(context, (tx) =>
    tx.showrunnerMoment.findFirst({
      where: { brandId: context.brandId, planId, OR: [{ decision: null }, { decision: "later" }] },
      orderBy: { createdAt: "desc" },
      select: MOMENT_SELECT,
    }),
  );
  return row ? toMoment(row) : null;
}
