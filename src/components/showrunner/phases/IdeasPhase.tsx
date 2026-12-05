import { Suspense } from "react";
import { SEASON_GOAL_LINE } from "@/lib/showrunner/show-guidance";
import { loadMapData, mapContext } from "@/lib/showrunner/map-data";
import type { PhaseProps } from "./types";
import { IdeaCards } from "./ideas/IdeaCards";

/** Whether Map has saved searches, and the map's topics (for ?focus=). Spark works without either. */
async function mapFacts(): Promise<{ hasDemand: boolean; topics: string[] }> {
  try {
    const { context } = await mapContext();
    const data = await loadMapData(context);
    return { hasDemand: Boolean(data.demand?.terms.length), topics: data.map.topics.map((topic) => topic.name) };
  } catch {
    return { hasDemand: false, topics: [] };
  }
}

/**
 * Spark, the idea generator (Tom, 2026-12-05). What the show is going after, then Give me ideas: Johnny's 5 ideas
 * from the show's goal, what already exists and, once Map has run, what people search for (each card shows its
 * evidence). ?focus=<topic> (Map's "Spark ideas for this") steers them. Use this saves one as the brain dump and
 * opens Idea. Nothing else is saved (no idea lists).
 */
export async function IdeasPhase({ ctx }: PhaseProps) {
  const { hasDemand, topics } = await mapFacts();
  return (
    <div className="space-y-3">
      <section className="rounded-2xl border border-slate-200 bg-white p-4">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">What the show is going after</h2>
        <p className="mt-1 text-sm text-slate-800">{SEASON_GOAL_LINE}</p>
        <p className="mt-1 text-xs text-slate-500">For landlords first, bookkeepers second. Every video points to another one.</p>
      </section>
      <Suspense>
        <IdeaCards
          planId={ctx.planId}
          hasConcept={ctx.concept.trim() !== ""}
          planned={ctx.plan !== null}
          filmed={ctx.startedAt !== null || ctx.status !== null}
          hasDemand={hasDemand}
          topics={topics}
        />
      </Suspense>
    </div>
  );
}
