"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronRight, RefreshCw } from "lucide-react";
import type { MapData, MapRefreshResult } from "@/lib/showrunner/map-data";
import { Waiting } from "../script/Waiting";
import { Gaps } from "./Gaps";
import { LiveMapGraph } from "./LiveMapGraph";
import { SearchTerms } from "./SearchTerms";

const dateLabel = (iso: string | null | undefined) => {
  if (!iso) return null;
  const at = new Date(iso);
  return Number.isNaN(at.getTime()) ? null : at.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
};

function looksLikeMapData(value: unknown): value is MapData {
  if (!value || typeof value !== "object") return false;
  const data = value as Partial<MapData>;
  return Boolean(data.map && Array.isArray(data.map.topics) && Array.isArray(data.map.videos) && Array.isArray(data.gaps));
}

async function refreshAll(): Promise<{ data: MapRefreshResult } | { error: string }> {
  try {
    const response = await fetch("/api/showrunner/map", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh: "all" }),
    });
    const body = (await response.json().catch(() => null)) as unknown;
    if (!response.ok || !looksLikeMapData(body)) {
      const error = body && typeof body === "object" && "error" in body && typeof body.error === "string" ? body.error : null;
      return { error: error ?? "The searches could not be refreshed. Try again." };
    }
    return { data: body };
  } catch {
    return { error: "No connection. Try again." };
  }
}

/**
 * The Map step's screen (Tom, 2026-12-05): pick the next video's topic. The live channel map edge to edge, the gaps
 * (top one red, each with a Spark link), what people search for (folded), and Refresh searches (POST /api/showrunner/map {refresh:"all"}, 1–2 minutes).
 */
export function MapView({ initial, planId }: { initial: MapData; planId: string }) {
  const [data, setData] = useState(initial);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [partial, setPartial] = useState(false);
  const terms = data.demand?.terms ?? [];
  const hasDemand = terms.length > 0;
  const searched = dateLabel(data.demand?.at);
  const mapped = dateLabel(data.map.at);

  async function refresh() {
    setRunning(true);
    setError(null);
    setPartial(false);
    const result = await refreshAll();
    setRunning(false);
    if ("error" in result) {
      setError(result.error);
      return;
    }
    setData(result.data);
    if (result.data.demandFailed) {
      setError(
        result.data.demand
          ? "The map was updated, but Google and YouTube did not answer. We kept the last searches. Try again later."
          : "The map was updated, but Google and YouTube did not answer. No searches yet. Try again later.",
      );
    } else if (result.data.demandIncomplete) {
      setPartial(true);
    }
  }

  const refreshBlock = (
    <div className="space-y-2">
      <button
        type="button"
        onClick={refresh}
        disabled={running}
        className={`flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-5 py-3 text-base font-semibold disabled:opacity-50 sm:w-auto ${
          hasDemand ? "border border-slate-300 bg-white text-slate-800" : "bg-[#ff0000] text-white hover:bg-red-700"
        }`}
      >
        <RefreshCw size={18} aria-hidden="true" className={running ? "animate-spin" : undefined} />
        {running ? "Refreshing…" : "Refresh searches"}
      </button>
      {running ? <Waiting label="Asking Google and YouTube what people type, and adding new videos to the map." hint="Takes 1 to 2 minutes." /> : null}
      {error && !running ? (
        <p role="alert" className="text-sm text-rose-700">
          {error}
        </p>
      ) : null}
      {partial && !running && !error ? (
        <p className="text-sm text-amber-700">The search check stopped early. Some phrases may be missing.</p>
      ) : null}
      {/* Only once something has been refreshed (Tom, 2026-12-06: no "never refreshed" note). */}
      {searched || mapped ? (
        <p className="text-xs text-slate-500">
          {searched ? `Searches last refreshed ${searched}.` : ""}
          {mapped ? ` Map last refreshed ${mapped}.` : ""}
          {data.stale ? " Older than a week: time to refresh." : ""}
        </p>
      ) : null}
    </div>
  );

  // What the screen is for (Tom, 2026-12-05): pick the next video's topic. The map shows where we are thin; the top
  // gap is the suggested topic (the one red button), the rest are other options. No explainer cards, no map border.
  return (
    <div className="space-y-4">
      <div className="-mx-4 sm:mx-0">
        <LiveMapGraph map={data.map} hasDemand={hasDemand} />
      </div>

      {hasDemand ? (
        <>
          <section>
            <h2 className="text-lg font-semibold text-slate-900">Make the next video about a gap</h2>
            <p className="mt-0.5 text-sm text-slate-600">People search for these more than we have videos on them. Filling one brings in new viewers.</p>
            <div className="mt-3">
              <Gaps gaps={data.gaps} planId={planId} />
            </div>
          </section>
          <details className="group">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 text-sm font-semibold text-slate-700">
              <ChevronRight size={16} aria-hidden="true" className="transition group-open:rotate-90" /> What people search for
            </summary>
            <div className="mt-2">
              <SearchTerms terms={terms} topics={data.map.topics} />
            </div>
          </details>
          {refreshBlock}
        </>
      ) : (
        <section className="text-center">
          <p className="text-base font-semibold text-slate-900">No search data yet</p>
          <p className="mt-1 text-sm text-slate-600">Refresh searches to find the topics people want that we have not covered.</p>
          <div className="mx-auto mt-3 max-w-md">{refreshBlock}</div>
        </section>
      )}

      <Link
        href={`/showrunner/video/${encodeURIComponent(planId)}?phase=ideas`}
        className="flex min-h-11 items-center justify-center gap-1 text-sm font-semibold text-slate-600 underline underline-offset-4"
      >
        Skip: Spark ideas on any topic <ChevronRight size={16} aria-hidden="true" />
      </Link>
    </div>
  );
}
