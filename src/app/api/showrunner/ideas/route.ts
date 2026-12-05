import { NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimit } from "@/lib/simpleRateLimit";
import { focusTopic, generateIdeas, type GeneratedIdea, type IdeasEvidence } from "@/lib/showrunner/idea-generator";
import { PLAN_ID, scriptContext } from "@/components/showrunner/phases/script/server";
import { withBrandDataTransaction } from "@/lib/tenancy/context";
import { loadIdeasEvidence, loadIdeasInput } from "./catalog";

export const dynamic = "force-dynamic";
// The model call takes up to ~55 s (llm.ts timeout).
export const maxDuration = 120;

const bodySchema = z.object({
  planId: z.string().regex(PLAN_ID),
  shown: z.array(z.unknown()).optional(),
  focus: z.string().max(120).nullable().optional(),
});

/**
 * Spark phase (Tom, 2026-12-05): Johnny's 5 video ideas for this video, from the show's goal, what already exists and
 * (once Map has run) the search evidence: gaps, real autocomplete terms and the channel map's coverage.
 * POST { planId, shown?: string[], focus?: string } -> { ideas, hasDemand, focus }. shown = idea titles already on
 * screen ("5 more" must not repeat them); focus = a map topic to steer toward (ignored unless it is a real topic).
 * Nothing is saved.
 */
export async function POST(request: Request) {
  const body = bodySchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Not a video." }, { status: 400 });
  const { planId } = body.data;
  const shown = (body.data.shown ?? [])
    .filter((title): title is string => typeof title === "string")
    .map((title) => title.trim().slice(0, 150))
    .filter(Boolean)
    .slice(0, 50);
  let context;
  try {
    context = await scriptContext();
  } catch {
    return NextResponse.json({ error: "Staff access required." }, { status: 403 });
  }
  const exists = await withBrandDataTransaction(context, (tx) =>
    tx.showrunnerPlan.findFirst({ where: { id: planId, brandId: context.brandId }, select: { id: true } }),
  );
  if (!exists) return NextResponse.json({ error: "That video is gone." }, { status: 404 });
  if (!checkRateLimit(`showrunner-ideas:${context.actorUserId}`, 30, 60 * 60_000).allowed) {
    return NextResponse.json({ error: "Too many asks this hour. Try again later." }, { status: 429 });
  }
  let evidence: IdeasEvidence | null = null;
  let topics: string[] = [];
  try {
    ({ evidence, topics } = await loadIdeasEvidence(context));
  } catch (error) {
    // Spark still works without Map's data.
    console.warn("[showrunner/ideas] map evidence skipped:", error instanceof Error ? error.message : error);
  }
  const focus = focusTopic(body.data.focus?.trim(), topics);
  let ideas: GeneratedIdea[];
  try {
    ideas = await generateIdeas({ ...(await loadIdeasInput(context, planId)), shown, evidence, focus });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Johnny could not think of ideas. Try again." }, { status: 502 });
  }
  return NextResponse.json({ ideas, hasDemand: evidence !== null, focus });
}
