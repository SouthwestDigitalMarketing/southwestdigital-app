import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/simpleRateLimit";
import {
  CONCEPT_MAX,
  HOOK_FIELDS,
  ideaKey,
  IMPROVE_PHASES,
  knownHookReasons,
  mergeReasons,
  readHook,
  readIdea,
  type HookField,
  type ImprovePhase,
  type ImproveResult,
} from "@/lib/showrunner/improve";
import { loadPlanStatus } from "@/lib/showrunner/phase-load";
import { loadPlan } from "@/lib/showrunner/plan-load";
import { parsePhaseState } from "@/lib/showrunner/phases";
import { withBrandDataTransaction } from "@/lib/tenancy/context";
import { revalidatePath } from "next/cache";
import { scoresFor } from "@/lib/showrunner/scores";
import { PLAN_ID, scriptContext } from "@/components/showrunner/phases/script/server";

export const dynamic = "force-dynamic";
// The model call takes up to ~55 s (llm.ts timeout).
export const maxDuration = 120;

/**
 * Improve idea / Improve hook (Tom, 2026-12-05). POST { planId, phase: "idea" | "hook", fresh?, concept? } ->
 * ImproveResult: the score the sheet starts from, 2-4 reasons (ripley's review first, then the saved estimate's
 * note, then Johnny's read) and 2-3 fix cards. Idea may send the brain dump as typed (it is not saved until Plan
 * it). Nothing is saved here; Apply saves. The same ask within 30 minutes returns the last answer unless fresh.
 */

type Cached = { result: ImproveResult; until: number };
const cache = new Map<string, Cached>();
const CACHE_MS = 30 * 60_000;

function remember(key: string, result: ImproveResult) {
  if (cache.size >= 100) cache.delete(cache.keys().next().value as string);
  cache.set(key, { result, until: Date.now() + CACHE_MS });
}

function cacheKey(parts: unknown[]): string {
  return createHash("sha256").update(JSON.stringify(parts)).digest("hex");
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { planId?: unknown; phase?: unknown; fresh?: unknown; concept?: unknown } | null;
  const planId = typeof body?.planId === "string" ? body.planId : "";
  const phase = body?.phase as ImprovePhase;
  if (!PLAN_ID.test(planId)) return NextResponse.json({ error: "Not a video." }, { status: 400 });
  if (!IMPROVE_PHASES.includes(phase)) return NextResponse.json({ error: "Nothing to improve there." }, { status: 400 });
  let context;
  try {
    context = await scriptContext();
  } catch {
    return NextResponse.json({ error: "Staff access required." }, { status: 403 });
  }
  const plan = await loadPlan(context, planId);
  if (!plan) return NextResponse.json({ error: "That video is gone." }, { status: 404 });
  const status = plan.startedAt ? await loadPlanStatus(context, planId) : null;
  const fresh = body?.fresh === true;
  const at = new Date().toISOString();

  if (phase === "idea") {
    const typed = typeof body?.concept === "string" ? body.concept.trim().slice(0, CONCEPT_MAX) : "";
    const concept = typed.length >= 5 ? typed : plan.concept.trim();
    if (concept.length < 5) return NextResponse.json({ error: "Say a little about the video first." }, { status: 409 });
    const key = cacheKey([context.brandId, planId, "idea", concept]);
    const hit = cache.get(key);
    if (!fresh && hit && hit.until > Date.now()) return NextResponse.json(hit.result);
    if (!checkRateLimit(`showrunner-improve:${context.actorUserId}`, 30, 60 * 60_000).allowed) {
      return NextResponse.json({ error: "Too many reads this hour. Try again later." }, { status: 429 });
    }
    try {
      const read = await readIdea({ concept, known: [] });
      const result: ImproveResult = {
        phase,
        score: read.score,
        real: false,
        reasons: mergeReasons([], read.reasons),
        cards: read.cards,
        estimate: read.score,
        ...(read.parts ? { parts: read.parts } : {}),
        model: read.model,
        at,
      };
      remember(key, result);
      // The idea score is kept with the video, tied to the words it scored (Tom, 2026-12-06: the score row shows it).
      try {
        await withBrandDataTransaction(context, async (tx) => {
          await tx.$queryRaw`SELECT "id" FROM "ShowrunnerPlan" WHERE "id" = ${planId} FOR UPDATE`;
          const row = await tx.showrunnerPlan.findFirst({ where: { id: planId, brandId: context.brandId }, select: { phases: true } });
          if (!row) return;
          const phases = parsePhaseState(row.phases);
          // The words scored are the idea now (Tom, 2026-12-06: taken fixes looked unapplied): save them as the brain
          // dump unless the video is already filmed.
          const keep = typed.length >= 5 && !plan.startedAt ? { concept } : {};
          phases.estimate = {
            ...phases.estimate,
            idea: read.score,
            ...(read.parts ? { ideaParts: read.parts } : {}),
            ideaFor: ideaKey(concept),
            notes: { ...phases.estimate.notes, idea: (read.reasons[0] ?? "").slice(0, 300) || undefined },
          };
          await tx.showrunnerPlan.update({ where: { id: planId }, data: { phases, ...keep } });
        });
        revalidatePath(`/showrunner/video/${planId}`);
      } catch (error) {
        console.warn("[showrunner/improve] idea score not saved:", error instanceof Error ? error.message : error);
      }
      return NextResponse.json(result);
    } catch (error) {
      return NextResponse.json({ error: error instanceof Error ? error.message : "Johnny could not read it. Try again." }, { status: 502 });
    }
  }

  const current = plan.versions.at(-1)?.plan;
  if (!current) return NextResponse.json({ error: "Plan the video first." }, { status: 409 });
  const option = current.options[Math.min(Math.max(plan.picked, 0), current.options.length - 1)];
  // Once filmed, the first line is in the footage: only the title and thumbnail words can still change.
  const allowed: readonly HookField[] = status ? HOOK_FIELDS.filter((field) => field !== "firstLine") : HOOK_FIELDS;
  const known = knownHookReasons(status?.review ?? null, plan.phases.estimate);
  const bar = scoresFor({ status, phases: plan.phases }).hook;
  const key = cacheKey([context.brandId, planId, "hook", option, allowed, known, bar]);
  const hit = cache.get(key);
  if (!fresh && hit && hit.until > Date.now()) return NextResponse.json(hit.result);
  if (!checkRateLimit(`showrunner-improve:${context.actorUserId}`, 30, 60 * 60_000).allowed) {
    return NextResponse.json({ error: "Too many reads this hour. Try again later." }, { status: 429 });
  }
  try {
    const read = await readHook({ concept: plan.concept, option, viewer: current.viewer, allowed, known: known.map((r) => r.text) });
    const result: ImproveResult = {
      phase,
      score: bar.value ?? read.score,
      real: bar.real,
      reasons: mergeReasons(known, read.reasons),
      cards: read.cards,
      estimate: read.score,
      model: read.model,
      at,
    };
    remember(key, result);
    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Johnny could not read it. Try again." }, { status: 502 });
  }
}
