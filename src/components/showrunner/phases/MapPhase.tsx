import { loadMapData, mapContext, type MapData } from "@/lib/showrunner/map-data";
import type { PhaseProps } from "./types";
import { MapView } from "./map/MapView";

/**
 * Map, the first step of Plan (Tom, 2026-12-05): where this video fits. The live channel map (topics sized by videos,
 * colored by searches), what people search for, the gaps with a Spark link each, and Refresh searches. Reads the saved
 * map data (map-data.ts); the Refresh button runs the refresh through /api/showrunner/map. Counts as done whenever
 * Spark is.
 */
export async function MapPhase({ ctx }: PhaseProps) {
  let data: MapData | null = null;
  try {
    const { context } = await mapContext();
    data = await loadMapData(context);
  } catch (error) {
    console.warn("[showrunner/map] load failed:", error instanceof Error ? error.message : error);
  }
  if (!data) {
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-700">
        The channel map could not load. Reload the page to try again.
      </section>
    );
  }
  return <MapView initial={data} planId={ctx.planId} />;
}
