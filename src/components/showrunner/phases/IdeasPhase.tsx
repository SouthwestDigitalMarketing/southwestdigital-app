import { Suspense } from "react";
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
 * Spark, the idea generator (Tom, 2026-12-05). Give me ideas (the goal card was removed, Tom 2026-12-06): Johnny's 5 ideas
 * from the show's goal, what already exists and, once Map has run, what people search for (each card shows its
 * evidence). ?focus=<topic> (Map's "Spark ideas for this") steers them. Use this saves one as the brain dump and
 * opens Idea. Nothing else is saved (no idea lists).
 */
export async function IdeasPhase({ ctx }: PhaseProps) {
  const { hasDemand, topics } = await mapFacts();
  return (
    <div className="space-y-3">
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
