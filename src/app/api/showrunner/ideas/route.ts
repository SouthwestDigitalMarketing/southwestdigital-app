import { NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/simpleRateLimit";
import { generateIdeas, type GeneratedIdea } from "@/lib/showrunner/idea-generator";
import { PLAN_ID, scriptContext } from "@/components/showrunner/phases/script/server";
import { withBrandDataTransaction } from "@/lib/tenancy/context";
import { loadIdeasInput } from "./catalog";

export const dynamic = "force-dynamic";
// The model call takes up to ~55 s (llm.ts timeout).
export const maxDuration = 120;

/**
 * Ideas phase (Tom, 2026-12-05): Johnny's 5 video ideas for this video, from the show's goal and what already exists.
 * POST { planId, shown?: string[] } -> { ideas }. shown = idea titles already on screen ("5 more" must not repeat
 * them). Nothing is saved.
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { planId?: unknown; shown?: unknown } | null;
  const planId = typeof body?.planId === "string" ? body.planId : "";
  if (!PLAN_ID.test(planId)) return NextResponse.json({ error: "Not a video." }, { status: 400 });
  const shown = (Array.isArray(body?.shown) ? body.shown : [])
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
  let ideas: GeneratedIdea[];
  try {
    ideas = await generateIdeas({ ...(await loadIdeasInput(context, planId)), shown });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Johnny could not think of ideas. Try again." }, { status: 502 });
  }
  return NextResponse.json({ ideas });
}
