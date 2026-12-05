import "server-only";

import { onePerEpisode } from "@/lib/showrunner/load";
import { parseVersions } from "@/lib/showrunner/plan";
import { parseWeek } from "@/lib/showrunner/weekly";
import { storylineSchema } from "@/lib/showrunner/storylines";
import { CATALOG_MAX, type CatalogItem, type IdeasEvidence, type IdeasInput } from "@/lib/showrunner/idea-generator";
import { loadMapData, type MapData } from "@/lib/showrunner/map-data";
import { withBrandDataTransaction, type BrandDataContext } from "@/lib/tenancy/context";

const short = (value: string | null | undefined, max = 200) => (value ?? "").replace(/\s+/g, " ").trim().slice(0, max);

type StatusRow = {
  batch: string;
  project: string | null;
  title: string | null;
  state: string;
  url: string | null;
  visibility: string | null;
  transcript: string | null;
};

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

/**
 * What the idea generator knows has been built: ripley's videos (published or not, with the start of the
 * transcript), the other planned videos on SWapp, and the $10K Month series (storyboard episodes, storylines, this
 * week's wrap-up). Titles and one-line summaries only.
 */
export async function loadIdeasInput(context: BrandDataContext, planId: string): Promise<Omit<IdeasInput, "shown">> {
  const { statuses, plans, studio } = await withBrandDataTransaction(context, async (tx) => ({
    // Only the start of each transcript leaves the database (full transcripts are large; 200 characters are used).
    statuses: await tx.$queryRaw<StatusRow[]>`
      SELECT "batch", "project", "title", "state", "url", "visibility", left("transcript", 400) AS "transcript"
      FROM "ShowrunnerVideoStatus"
      WHERE "brandId" = ${context.brandId}
      ORDER BY "batch" DESC
      LIMIT 80`,
    plans: await tx.showrunnerPlan.findMany({
      where: { brandId: context.brandId, id: { not: planId } },
      orderBy: { updatedAt: "desc" },
      take: 40,
      select: { concept: true, versions: true, picked: true, startedAt: true },
    }),
    studio: await tx.showrunnerStudio.findUnique({
      where: { brandId: context.brandId },
      select: { episodes: true, storylines: true, weekly: true },
    }),
  }));

  const catalog: CatalogItem[] = [];
  const seen = new Set<string>();
  const add = (item: CatalogItem) => {
    const key = item.title.toLowerCase().trim();
    if (!key || seen.has(key)) return;
    seen.add(key);
    catalog.push(item);
  };

  // Planned videos first: they carry the playlist, and a filmed plan's ripley row then adds nothing new.
  const planned: CatalogItem[] = [];
  for (const row of plans) {
    const plan = parseVersions(row.versions).at(-1)?.plan ?? null;
    const option = plan ? plan.options[Math.min(Math.max(row.picked, 0), plan.options.length - 1)] : null;
    const title = short(option?.title ?? "", 150);
    if (!title || !plan) continue;
    planned.push({ title, kind: "plan", state: row.startedAt ? "filming" : "planned", playlist: plan.playlist, summary: short(row.concept) || undefined });
  }

  for (const row of onePerEpisode(statuses)) {
    const title = short(row.title ?? row.project ?? "", 150);
    if (!title) continue;
    const fromPlan = planned.find((item) => item.title.toLowerCase() === title.toLowerCase());
    const state = row.url ? (row.visibility === "public" ? "published" : "on YouTube, not public yet") : "in the works";
    add({ title, kind: "video", state, playlist: fromPlan?.playlist, summary: short(row.transcript) || fromPlan?.summary });
  }
  for (const item of planned) add(item);

  const episodes = Array.isArray(studio?.episodes) ? studio.episodes : [];
  for (const value of episodes.slice(-20)) {
    const episode = record(value);
    const title = typeof episode.title === "string" ? short(episode.title, 150) : "";
    if (!title) continue;
    const status = typeof episode.status === "string" ? episode.status : "draft";
    const question = typeof episode.question === "string" ? short(episode.question) : "";
    add({ title, kind: "episode", state: status, playlist: "The $10K Month", summary: question || undefined });
  }

  const storylines = (Array.isArray(studio?.storylines) ? studio.storylines : [])
    .map((value) => storylineSchema.safeParse(value))
    .flatMap((parsed) => (parsed.success ? [parsed.data.headline] : []))
    .slice(0, 8);
  const week = parseWeek(studio?.weekly ?? null);

  return {
    catalog: catalog.slice(0, CATALOG_MAX),
    week: week ? { title: week.title, question: week.question, hookNext: week.hookNext } : null,
    storylines,
  };
}

/**
 * Spark's evidence from the Map step's saved data (Tom, 2026-12-05): topics with coverage, gaps, every saved search
 * term and the map's videos; evidence is null before Map has refreshed the searches once (Spark then works without
 * it). topics = the map's topic names (the starter map's before any refresh), for checking focus.
 */
export async function loadIdeasEvidence(context: BrandDataContext): Promise<{ evidence: IdeasEvidence | null; topics: string[] }> {
  const data = await loadMapData(context);
  return { evidence: evidenceFrom(data), topics: data.map.topics.map((topic) => topic.name) };
}

export function evidenceFrom(data: MapData): IdeasEvidence | null {
  if (!data.demand?.terms.length) return null;
  return {
    topics: data.map.topics.map((topic) => ({ name: topic.name, videos: topic.videos, views: topic.views, demand: topic.demand })),
    gaps: data.gaps.map((gap) => ({ topic: gap.topic, demand: gap.demand, videos: gap.videos, gap: gap.gap, terms: gap.terms.map((term) => term.term) })),
    terms: data.demand.terms.map((term) => ({ term: term.term, google: term.google, youtube: term.youtube, ...(term.topic ? { topic: term.topic } : {}) })),
    videos: data.map.videos.filter((video) => video.published).map((video) => ({ title: video.title, topics: video.topics })),
  };
}
