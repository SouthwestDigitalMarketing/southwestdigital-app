import { z } from "zod";
import graphJson from "./channel-graph.json";
import { askJson } from "./llm";
import type { SearchDemand, SearchTerm } from "./search-demand";

/**
 * The live channel map for the Map step (Tom, 2026-12-05): the channel's topics and every video SWapp knows is on
 * YouTube, with its topics and views. Starts from channel-graph.json (the hand-made map: 8 topics, 25 videos), adds
 * every newer video, and tags the new ones with one model call per refresh. Saved on ShowrunnerStudio.channelMap.
 * Views are real numbers or null; never guessed.
 */

export const mapTopicSchema = z.object({
  name: z.string().min(1).max(80),
  /** Videos on YouTube (published or not) carrying this topic. */
  videos: z.number().int().min(0),
  /** Their summed views; null when none of them has a known number. */
  views: z.number().int().min(0).nullable(),
  /** Summed hits of the search-demand terms under this topic (0 without demand data). */
  demand: z.number().int().min(0),
});
export type MapTopic = z.infer<typeof mapTopicSchema>;

export const mapVideoSchema = z.object({
  /** YouTube video id when known. */
  id: z.string().min(1).max(40).optional(),
  title: z.string().min(1).max(300),
  url: z.string().max(500).optional(),
  views: z.number().int().min(0).nullable(),
  topics: z.array(z.string().min(1).max(80)),
  /** The video id the end screen points to (from the hand-made map). */
  next: z.string().max(40).optional(),
  /** Public on YouTube. False = uploaded but private, unlisted or scheduled. */
  published: z.boolean(),
});
export type MapVideo = z.infer<typeof mapVideoSchema>;

export const channelMapSchema = z.object({
  /** When it was built; null for the starter map (the hand-made map, never refreshed). */
  at: z.string().nullable(),
  topics: z.array(mapTopicSchema),
  videos: z.array(mapVideoSchema),
});
export type ChannelMap = z.infer<typeof channelMapSchema>;

export function parseChannelMap(value: unknown): ChannelMap | null {
  const parsed = channelMapSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** A video SWapp knows is on YouTube, from the YouTube connection or ripley's status rows. */
export type KnownVideo = { id?: string; title: string; url?: string; views: number | null; published: boolean };

type GraphFile = { topics: string[]; videos: { id: string; title: string; views: number | null; topics: string[]; next: string | null }[] };
const GRAPH = graphJson as GraphFile;

const MAX_VIDEOS = 400;
const MAX_TOPICS = 16;

export const normTitle = (value: string) => value.toLowerCase().replace(/[^a-z0-9$]+/g, " ").trim();

/** The 11-character id in a YouTube link (watch?v=, youtu.be/, shorts/, embed/), or undefined. */
export function youtubeId(url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  const match = url.match(/(?:[?&]v=|youtu\.be\/|\/shorts\/|\/embed\/|\/live\/)([A-Za-z0-9_-]{11})(?![A-Za-z0-9_-])/);
  return match?.[1];
}

const watchUrl = (id: string) => `https://www.youtube.com/watch?v=${id}`;

/** Topic counts and views from the videos; demand from the search terms. */
export function withTotals(map: Pick<ChannelMap, "at" | "videos"> & { topics: { name: string }[] }, demand: SearchDemand | null): ChannelMap {
  const topics = map.topics.map(({ name }): MapTopic => {
    const mine = map.videos.filter((video) => video.topics.includes(name));
    const known = mine.filter((video) => video.views !== null);
    return {
      name,
      videos: mine.length,
      views: known.length ? known.reduce((sum, video) => sum + (video.views ?? 0), 0) : null,
      demand: (demand?.terms ?? []).filter((term) => term.topic === name).reduce((sum, term) => sum + term.hits, 0),
    };
  });
  return { at: map.at, topics, videos: map.videos };
}

/** The hand-made map as a channel map: every video published, views as the map recorded them. */
export function starterMap(demand: SearchDemand | null = null): ChannelMap {
  const videos: MapVideo[] = GRAPH.videos.map((video) => ({
    id: video.id,
    title: video.title,
    url: watchUrl(video.id),
    views: typeof video.views === "number" ? video.views : null,
    topics: video.topics.filter((topic) => GRAPH.topics.includes(topic)),
    ...(video.next ? { next: video.next } : {}),
    published: true,
  }));
  return withTotals({ at: null, topics: GRAPH.topics.map((name) => ({ name })), videos }, demand);
}

/** What the tagger returns for the untagged videos: topics per title (by index), and at most one new topic. */
export type TagResult = { topics: string[][]; newTopic?: string };
export type Tagger = (videos: { title: string }[], topics: string[]) => Promise<TagResult>;

/**
 * Merges the starter map, the previous saved map and the known videos: a known video matches by YouTube id, then by
 * title; it sets views (when it has a number; starter videos start with none) and published. Videos still without topics are tagged by [tag]
 * (one call for all of them); a failed call leaves them untagged until the next refresh.
 */
export async function buildChannelMap(input: {
  known: KnownVideo[];
  previous?: ChannelMap | null;
  demand?: SearchDemand | null;
  tag?: Tagger;
  now?: Date;
}): Promise<{ map: ChannelMap; tagged: number; untagged: number }> {
  const starter = starterMap();
  const topics = [...starter.topics.map((topic) => topic.name)];
  for (const topic of input.previous?.topics ?? []) if (!topics.includes(topic.name) && topics.length < MAX_TOPICS) topics.push(topic.name);

  // The hand-made map's view counts are an old snapshot: a refreshed map shows only views YouTube just gave us.
  const videos: MapVideo[] = starter.videos.map((video) => ({ ...video, views: null, topics: [...video.topics] }));
  const byId = new Map<string, MapVideo>();
  const byTitle = new Map<string, MapVideo>();
  const index = (video: MapVideo) => {
    if (video.id) byId.set(video.id, video);
    byTitle.set(normTitle(video.title), video);
  };
  videos.forEach(index);

  // Topics an earlier refresh gave to newer videos.
  const earlier = new Map<string, string[]>();
  for (const video of input.previous?.videos ?? []) {
    const topicsKept = video.topics.filter((topic) => topics.includes(topic));
    if (!topicsKept.length) continue;
    if (video.id) earlier.set(`id:${video.id}`, topicsKept);
    earlier.set(`title:${normTitle(video.title)}`, topicsKept);
  }

  for (const known of input.known) {
    const title = known.title.replace(/\s+/g, " ").trim().slice(0, 300);
    if (!title) continue;
    const id = known.id ?? youtubeId(known.url);
    const match = (id ? byId.get(id) : undefined) ?? byTitle.get(normTitle(title));
    if (match) {
      if (known.views !== null) match.views = known.views;
      if (!match.id && id) match.id = id;
      match.published = known.published;
      index(match);
      continue;
    }
    if (videos.length >= MAX_VIDEOS) continue;
    const video: MapVideo = {
      ...(id ? { id } : {}),
      title,
      ...(known.url || id ? { url: (known.url ?? watchUrl(id!)).slice(0, 500) } : {}),
      views: known.views,
      topics: (id ? earlier.get(`id:${id}`) : undefined) ?? earlier.get(`title:${normTitle(title)}`) ?? [],
      published: known.published,
    };
    videos.push(video);
    index(video);
  }

  const untagged = videos.filter((video) => video.topics.length === 0);
  let tagged = 0;
  if (untagged.length && input.tag) {
    try {
      const result = await input.tag(untagged.map((video) => ({ title: video.title })), topics);
      const fresh = result.newTopic?.replace(/\s+/g, " ").trim().slice(0, 40);
      const allowed = new Set(topics);
      const added = fresh && !allowed.has(fresh) && topics.length < MAX_TOPICS ? fresh : undefined;
      if (added) allowed.add(added);
      let used = false;
      untagged.forEach((video, i) => {
        const picked = [...new Set(result.topics[i] ?? [])].filter((topic) => allowed.has(topic)).slice(0, 3);
        if (!picked.length) return;
        video.topics = picked;
        tagged += 1;
        if (added && picked.includes(added)) used = true;
      });
      if (added && used) topics.push(added);
    } catch {
      // Untagged until the next refresh.
    }
  }

  const map = withTotals({ at: (input.now ?? new Date()).toISOString(), topics: topics.map((name) => ({ name })), videos }, input.demand ?? null);
  return { map, tagged, untagged: untagged.length - tagged };
}

export type TopicGap = {
  topic: string;
  /** Summed search hits under this topic. */
  demand: number;
  /** Videos on it. */
  videos: number;
  /** Share of all search hits minus share of all videos (-1..1); higher = people search for it more than we cover it. */
  gap: number;
  /** Its 5 strongest search terms. */
  terms: SearchTerm[];
};

/** Topics sorted by demand minus coverage (each as a share of the whole), with their top 5 search terms. */
export function gapsFor(map: ChannelMap, demand: SearchDemand | null): TopicGap[] {
  const terms = demand?.terms ?? [];
  const totalDemand = terms.filter((term) => term.topic).reduce((sum, term) => sum + term.hits, 0);
  const totalVideos = map.topics.reduce((sum, topic) => sum + topic.videos, 0);
  return map.topics
    .map((topic) => {
      const mine = terms.filter((term) => term.topic === topic.name).sort((a, b) => b.hits - a.hits);
      const hits = mine.reduce((sum, term) => sum + term.hits, 0);
      const gap = (totalDemand ? hits / totalDemand : 0) - (totalVideos ? topic.videos / totalVideos : 0);
      return { topic: topic.name, demand: hits, videos: topic.videos, gap: Math.round(gap * 1000) / 1000, terms: mine.slice(0, 5) };
    })
    .sort((a, b) => b.gap - a.gap || b.demand - a.demand || a.topic.localeCompare(b.topic));
}

// ---- The model call ------------------------------------------------------------------------------------------

const TAG_GUIDANCE = `You sort YouTube videos into the channel's topics. The channel is about bookkeeping for landlords and real estate investors, and about building a bookkeeping firm.

You get "topics" (the channel's topic list) and "videos" (titles, numbered from 0). For each video give 1 to 3 topics from the list, best first. Use the exact topic names.

If one or more videos truly fit no topic, you may propose ONE new topic name in "newTopic" (2-3 words, same style as the list) and use it for those videos. Otherwise "newTopic" is "".

Return only the requested JSON.`;

const tagJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["videos", "newTopic"],
  properties: {
    videos: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["index", "topics"],
        properties: { index: { type: "integer" }, topics: { type: "array", items: { type: "string" } } },
      },
    },
    newTopic: { type: "string" },
  },
} as const;

const tagAnswerSchema = z.object({
  videos: z.array(z.object({ index: z.number().int().min(0), topics: z.array(z.string().max(80)).max(5) })).max(MAX_VIDEOS),
  newTopic: z.string().max(80),
});

/** Parses the model's tag answer; throws on a bad shape. */
export function tagResult(raw: string, count: number): TagResult {
  const data = tagAnswerSchema.parse(JSON.parse(raw));
  const topics: string[][] = Array.from({ length: count }, () => []);
  for (const row of data.videos) if (row.index < count) topics[row.index] = row.topics.map((topic) => topic.trim());
  const newTopic = data.newTopic.trim();
  return { topics, ...(newTopic ? { newTopic } : {}) };
}

/** The real tagger: one askJson call for all untagged videos. */
export function modelTagger(fetcher: typeof fetch = fetch): Tagger {
  return async (videos, topics) => {
    const { raw } = await askJson(
      {
        instructions: TAG_GUIDANCE,
        input: JSON.stringify({ topics, videos: videos.slice(0, 150).map((video, index) => ({ index, title: video.title.slice(0, 150) })) }),
        schema: tagJsonSchema,
        name: "video_topics",
        maxTokens: 4000,
      },
      fetcher,
    );
    return tagResult(raw, videos.length);
  };
}
