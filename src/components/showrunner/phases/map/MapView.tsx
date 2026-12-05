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

function Section({ title, children, note }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</h3>
      {note ? <p className="mt-1 text-xs text-slate-500">{note}</p> : null}
      <div className="mt-3">{children}</div>
    </section>
  );
}

/**
 * The Map step's screen (Tom, 2026-12-05): where this video fits. The live channel map, what people search for, the
 * gaps (each with a Spark link), and Refresh searches (POST /api/showrunner/map {refresh:"all"}, 1–2 minutes).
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
          hasDemand ? "border border-slate-300 bg-white text-slate-800" : "bg-[#ff0000] text-white"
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
      <p className="text-xs text-slate-500">
        {searched ? `Searches last refreshed ${searched}.` : "Searches never refreshed yet."}
        {mapped ? ` Map last refreshed ${mapped}.` : " The map shows our hand-made starter map until the first refresh."}
        {data.stale && (searched || mapped) ? " Older than a week: time to refresh." : ""}
      </p>
    </div>
  );

  return (
    <div className="space-y-3">
      <section className="rounded-2xl border border-slate-200 bg-white p-4">
        <h2 className="text-lg font-semibold text-slate-900">Where this video fits</h2>
        <p className="mt-1 text-sm text-slate-700">See what the channel already covers and what people search for. Then pick a gap to fill.</p>
        <p className="mt-2 text-xs text-slate-500">
          Searches come from Google and YouTube autocomplete, signed out: the phrases anyone sees when they start typing. They are not
          search counts. &ldquo;Search hits&rdquo; means how many times autocomplete offered a phrase.
        </p>
        {hasDemand ? <div className="mt-3">{refreshBlock}</div> : null}
      </section>

      <Section title="The channel map" note="Each big circle is a topic. Small dots are videos. Open dots are not public yet.">
        <LiveMapGraph map={data.map} hasDemand={hasDemand} />
      </Section>

      {hasDemand ? (
        <>
          <Section title="Gaps" note="Topics people search for more than we have videos on.">
            <Gaps gaps={data.gaps} planId={planId} />
          </Section>
          <Section title="What people search for" note="Top phrases by topic. G = Google, YT = YouTube.">
            <SearchTerms terms={terms} topics={data.map.topics} />
          </Section>
        </>
      ) : (
        <section className="rounded-2xl border border-dashed border-slate-300 bg-white p-4 text-center">
          <p className="text-base font-semibold text-slate-900">No search data yet</p>
          <p className="mt-1 text-sm text-slate-600">Tap Refresh searches to see what people type into Google and YouTube, and where our gaps are.</p>
          <div className="mx-auto mt-3 max-w-md">{refreshBlock}</div>
        </section>
      )}

      <Link
        href={`/showrunner/video/${encodeURIComponent(planId)}?phase=ideas`}
        className="flex min-h-12 w-full items-center justify-center gap-1 rounded-xl bg-slate-900 px-5 py-3 text-base font-semibold text-white"
      >
        Next: Spark ideas <ChevronRight size={18} aria-hidden="true" />
      </Link>
    </div>
  );
}
