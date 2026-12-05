"use client";

import { useMemo, useState } from "react";
import { GRAPH_HEIGHT, GRAPH_WIDTH, layoutGraph, neighborIds, type GraphNode } from "@/lib/showrunner/graph-layout";
import type { ChannelMap } from "@/lib/showrunner/channel-map";
import { demandLevel, mapGraphData, topicRadius } from "./graph-data";

/** Searches per topic, light to dark (level 0 = none found or no data yet). */
const DEMAND_COLOR = ["#94a3b8", "#ddd6fe", "#a78bfa", "#6d28d9"] as const;
const VIDEO_COLOR = "#64748b";

const views = (value: number | null) => (value === null ? "views not known" : `${value.toLocaleString("en-US")} views`);

/**
 * The live channel map (Map step): the Series page's graph layout (graph-layout.ts), with topics sized by how many
 * videos cover them and colored by how much people search for them. Tap a dot for details. No border, and the key
 * only on wide screens: on a phone the map gets all the room (Tom, 2026-12-05).
 */
export function LiveMapGraph({ map, hasDemand }: { map: ChannelMap; hasDemand: boolean }) {
  const data = useMemo(() => mapGraphData(map), [map]);
  const { nodes, links } = useMemo(() => layoutGraph(data), [data]);
  const topicBy = useMemo(() => new Map(map.topics.map((topic) => [topic.name, topic])), [map]);
  const videoBy = useMemo(() => new Map(data.videos.map((video, index) => [video.id, map.videos[index]])), [data, map]);
  const maxDemand = Math.max(0, ...map.topics.map((topic) => topic.demand));
  const [selected, setSelected] = useState<string | null>(null);
  const byId = useMemo(() => new Map(nodes.map((node) => [node.id, node])), [nodes]);
  const near = selected ? neighborIds(selected, links) : null;
  const current = selected ? byId.get(selected) : null;
  const currentVideo = current?.type === "video" ? videoBy.get(current.id) : undefined;
  const currentTopic = current?.type === "topic" ? topicBy.get(current.name) : undefined;

  const radius = (node: GraphNode) =>
    node.type === "topic" ? topicRadius(topicBy.get(node.name)?.videos ?? 0) : 6 + Math.min(8, Math.sqrt((node.video.views ?? 0) + 1));

  return (
    <section aria-label="Channel map">
      <div className="hidden flex-wrap items-center gap-x-4 gap-y-1 px-1 pb-2 text-xs text-slate-600 sm:flex">
        <span>Bigger circle = more videos</span>
        {hasDemand ? (
          <span className="inline-flex items-center gap-1">
            Fewer
            {DEMAND_COLOR.slice(1).map((color) => (
              <i key={color} className="inline-block h-3 w-3 rounded-full" style={{ background: color }} />
            ))}
            more searches
          </span>
        ) : (
          <span className="inline-flex items-center gap-1">
            <i className="inline-block h-3 w-3 rounded-full" style={{ background: DEMAND_COLOR[0] }} />
            No search data yet
          </span>
        )}
        <span className="inline-flex items-center gap-1">
          <i className="inline-block h-2 w-2 rounded-full" style={{ background: VIDEO_COLOR }} />
          Video
        </span>
      </div>
      <svg
        viewBox={`0 0 ${GRAPH_WIDTH} ${GRAPH_HEIGHT}`}
        role="group"
        aria-label="Map of the channel's topics and videos. Tap a dot for details."
        className="h-auto w-full touch-manipulation"
        onClick={() => setSelected(null)}
      >
        <g aria-hidden="true">
          {links.map((link) => {
            const a = byId.get(link.source)!;
            const b = byId.get(link.target)!;
            const dim = near && !(near.has(link.source) && near.has(link.target));
            return (
              <line
                key={`${link.kind}:${link.source}:${link.target}`}
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                stroke={link.kind === "next" ? "#64748b" : "#cbd5e1"}
                strokeWidth={link.kind === "next" ? 1.6 : 1.1}
                strokeDasharray={link.kind === "next" ? "5 4" : undefined}
                opacity={dim ? 0.08 : 1}
              />
            );
          })}
        </g>
        {nodes.map((node) => {
          const dim = near && !near.has(node.id);
          const isSelected = selected === node.id;
          const r = radius(node);
          const topic = node.type === "topic" ? topicBy.get(node.name) : undefined;
          const video = node.type === "video" ? videoBy.get(node.id) : undefined;
          const fill = node.type === "topic" ? DEMAND_COLOR[demandLevel(topic?.demand ?? 0, maxDemand)] : video?.published === false ? "#ffffff" : VIDEO_COLOR;
          return (
            <g
              key={node.id}
              transform={`translate(${node.x},${node.y})`}
              opacity={dim ? 0.14 : 1}
              role="button"
              tabIndex={0}
              aria-label={node.type === "topic" ? `${node.name} topic` : node.video.title}
              onClick={(event) => {
                event.stopPropagation();
                setSelected(node.id);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  setSelected(node.id);
                }
                if (event.key === "Escape") setSelected(null);
              }}
              className="cursor-pointer outline-none"
            >
              <circle r={Math.max(r, 20)} fill="transparent" />
              <circle
                r={r}
                fill={fill}
                stroke={isSelected ? "#0f172a" : node.type === "video" && video?.published === false ? VIDEO_COLOR : "#ffffff"}
                strokeWidth={isSelected ? 3.5 : 1.5}
              />
              {node.type === "topic" ? (
                <text textAnchor="middle" dy={r + 20} fontSize={20} fontWeight={600} fill="#334155">
                  {node.name}
                </text>
              ) : isSelected ? (
                <text dx={13} dy=".35em" fontSize={15} fill="#334155">
                  {node.video.title.length > 34 ? `${node.video.title.slice(0, 32)}…` : node.video.title}
                </text>
              ) : null}
            </g>
          );
        })}
      </svg>
      <div className="min-h-14 px-4 pt-2 sm:px-1" aria-live="polite">
        {currentVideo ? (
          <VideoDetail
            title={currentVideo.title}
            line={`${currentVideo.published ? "Public" : "Not public yet"} · ${views(currentVideo.views)}${
              map.at === null && currentVideo.views !== null ? " (from the hand-made map, not live)" : ""
            }`}
            url={currentVideo.url}
          />
        ) : currentTopic ? (
          <p className="text-sm text-slate-700">
            <span className="font-semibold text-slate-900">{currentTopic.name}</span>
            {` · ${currentTopic.videos} videos`}
            {currentTopic.views !== null ? ` · ${views(currentTopic.views)}${map.at === null ? " (from the hand-made map)" : ""}` : ""}
            {hasDemand ? ` · ${currentTopic.demand} search hits` : ""}
          </p>
        ) : (
          <p className="text-sm text-slate-500">Tap a dot to see the topic or video.</p>
        )}
      </div>
    </section>
  );
}

function VideoDetail({ title, line, url }: { title: string; line: string; url?: string }) {
  return (
    <div>
      <p className="font-semibold text-slate-900">{title}</p>
      <p className="mt-0.5 text-sm text-slate-600">{line}</p>
      {url ? (
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          className="mt-2 inline-flex min-h-10 items-center rounded-full border border-slate-300 px-3 text-sm font-semibold text-slate-900"
        >
          Watch on YouTube
        </a>
      ) : null}
    </div>
  );
}
