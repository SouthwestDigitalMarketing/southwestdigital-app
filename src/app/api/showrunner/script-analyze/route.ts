import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { checkRateLimit } from "@/lib/simpleRateLimit";
import { analyzeScript, type ScriptAnalysis } from "@/lib/showrunner/script-analyze";
import { loadAnalyzeInputs, PLAN_ID, scriptContext, updateStoredScript } from "@/components/showrunner/phases/script/server";

export const dynamic = "force-dynamic";
// The model call takes up to ~55 s (llm.ts timeout).
export const maxDuration = 120;

/**
 * Analyze script (Tom, 2026-12-05): three editor voices (Story editor, Cutting editor, Fresh eyes) read the current
 * script in one model call and return suggestion cards, a strength and energy per part, and a score estimate.
 * POST { planId, fresh? } -> ScriptAnalysis. The result is saved with the script; asking again for the same version
 * returns the saved one unless fresh is true.
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { planId?: unknown; fresh?: unknown } | null;
  const planId = typeof body?.planId === "string" ? body.planId : "";
  if (!PLAN_ID.test(planId)) return NextResponse.json({ error: "Not a video." }, { status: 400 });
  let context;
  try {
    context = await scriptContext();
  } catch {
    return NextResponse.json({ error: "Staff access required." }, { status: 403 });
  }
  const inputs = await loadAnalyzeInputs(context, planId);
  if (!inputs) return NextResponse.json({ error: "That video is gone." }, { status: 404 });
  const stored = inputs.stored;
  if (!stored) return NextResponse.json({ error: "Write the script first." }, { status: 409 });
  if (body?.fresh !== true && stored.analysis && stored.analysis.forAt === stored.current.at && stored.analysis.cards.length > 0) {
    return NextResponse.json(stored.analysis satisfies ScriptAnalysis);
  }
  if (!checkRateLimit(`showrunner-script-analyze:${context.actorUserId}`, 30, 60 * 60_000).allowed) {
    return NextResponse.json({ error: "Too many reads this hour. Try again later." }, { status: 429 });
  }
  let analysis: ScriptAnalysis;
  try {
    analysis = await analyzeScript({ concept: inputs.concept, script: stored.current, option: inputs.option, viewer: inputs.viewer });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "The editors could not read it. Try again." }, { status: 502 });
  }
  // Save it with the version it read; if Tom changed the script meanwhile, still return it but do not save.
  const saved = await updateStoredScript(context, planId, (fresh) =>
    fresh && fresh.current.at === analysis.forAt ? { stored: { ...fresh, analysis } } : { error: "changed" },
  ).catch(() => ({ error: "save failed" }));
  if (!("error" in saved)) revalidatePath(`/showrunner/video/${planId}`);
  return NextResponse.json(analysis);
}
