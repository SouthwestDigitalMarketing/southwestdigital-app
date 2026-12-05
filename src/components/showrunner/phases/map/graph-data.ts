import type { GraphData } from "@/lib/showrunner/graph-layout";
import type { ChannelMap } from "@/lib/showrunner/channel-map";

/**
 * The live channel map in graph-layout's shape (the Series page's ChannelGraph reads channel-graph.json; this reads
 * ShowrunnerStudio.channelMap). Videos without a YouTube id get a stable stand-in id; lane is not shown on Map.
 */
export function mapGraphData(map: ChannelMap): GraphData {
  const topics = map.topics.map((topic) => topic.name);
  const known = new Set(topics);
  const ids = map.videos.map((video, index) => video.id ?? `video:${index}`);
  const idSet = new Set(ids);
  return {
    topics,
    videos: map.videos.map((video, index) => ({
      id: ids[index],
      title: video.title,
      lane: "evergreen",
      views: video.views,
      topics: video.topics.filter((topic) => known.has(topic)),
      next: video.next && idSet.has(video.next) ? video.next : null,
    })),
  };
}

/** 0 = no searches found, 1..3 = few, some, many (against the busiest topic). */
export function demandLevel(demand: number, max: number): 0 | 1 | 2 | 3 {
  if (demand <= 0 || max <= 0) return 0;
  const share = demand / max;
  return share < 1 / 3 ? 1 : share < 2 / 3 ? 2 : 3;
}

/** Topic circle size: bigger with more videos. */
export function topicRadius(videos: number): number {
  return 14 + Math.min(22, Math.sqrt(videos) * 5);
}
