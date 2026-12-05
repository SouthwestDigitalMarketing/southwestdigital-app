import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireStaffBrandOrThrow } from "@/lib/brands/staff";
import { showChannelBrand } from "@/lib/showrunner/channel-brand";
import { checkRateLimit } from "@/lib/simpleRateLimit";
import { createBrandDataContext, withBrandDataTransaction, type BrandDataContext } from "@/lib/tenancy/context";
import { loadPlan, type SavedPlan } from "@/lib/showrunner/plan-load";
import { loadPlanStatus } from "@/lib/showrunner/phase-load";
import type { EpisodeRow } from "@/lib/showrunner/load";
import { directPlan, parseVersions, type PlanVersion } from "@/lib/showrunner/plan";
import { parseScript, writeScript } from "@/lib/showrunner/script";
import { scriptJsonWithNewVersion } from "@/lib/showrunner/script-analyze";
import { markJohnnyUsed, mergePhaseState, parsePhaseState, phasePatchSchema, PHASE_IDS, type PhaseId, type PhaseState } from "@/lib/showrunner/phases";
import {
  doneMessage,
  guardFor,
  hrefFor,
  johnnySecret,
  MESSAGE_MAX,
  readJohnnyToken,
  signJohnnyToken,
  understand,
  type JohnnyToken,
} from "@/lib/showrunner/johnny";

export const dynamic = "force-dynamic";
// A plan or script rewrite can take most of a minute (OpenAI, then Gemini when OpenAI fails).
export const maxDuration = 120;

/**
 * Johnny on the video page (Tom, 2026-12-05). Called from the browser by the signed-in staff user (session, not
 * ripley's token). Contract (JohnnyModal.tsx):
 *   { step: "understand", planId, phase, message } -> { items: string[], reply?: string, token?: string }
 *   { step: "apply", planId, phase, token }        -> { done: boolean, message: string, href?: string }
 * Errors: non-2xx with { error }.
 */

const PLAN_ID = /^[a-z0-9]{20,40}$/;
const phase = z.enum(PHASE_IDS as [PhaseId, ...PhaseId[]]);
const planId = z.string().regex(PLAN_ID);

const bodySchema = z.discriminatedUnion("step", [
  z.object({
    step: z.literal("understand"),
    planId,
    phase,
    // The modal's "Not quite" turn repeats the earlier list, so trim long messages instead of refusing them.
    message: z.string().transform((text) => text.trim().slice(0, MESSAGE_MAX)).pipe(z.string().min(1)),
  }),
  z.object({ step: z.literal("apply"), planId, phase, token: z.string().min(10).max(40_000) }),
]);

function fail(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

function isRedirect(error: unknown): boolean {
  const digest = error && typeof error === "object" && "digest" in error ? String((error as { digest: unknown }).digest) : "";
  return digest.startsWith("NEXT_REDIRECT") || (error instanceof Error && error.message === "NEXT_REDIRECT");
}

/** Staff of the active brand; Showrunner data lives with the channel brand, like plan/actions.ts. */
async function staffContext(): Promise<BrandDataContext | null> {
  try {
    const { brand: active, dataContext } = await requireStaffBrandOrThrow();
    const brand = await showChannelBrand(active);
    return createBrandDataContext({ brandId: brand.id, actorUserId: dataContext.actorUserId });
  } catch (error) {
    if (isRedirect(error) || (error instanceof Error && error.message === "Unauthorized")) return null;
    throw error;
  }
}

type Loaded = { plan: SavedPlan; status: EpisodeRow | null };

async function load(context: BrandDataContext, id: string): Promise<Loaded | null> {
  const plan = await loadPlan(context, id);
  if (!plan) return null;
  // Only a plan that went to filming can have a video on ripley (phase-context.ts).
  const status = plan.startedAt ? await loadPlanStatus(context, plan.id) : null;
  return { plan, status };
}

function facts(loaded: Loaded) {
  return {
    planUpdatedAt: loaded.plan.updatedAt,
    changeRequestedAt: loaded.status?.changeRequestedAt ?? null,
    editorsRequestedAt: loaded.status?.editorsRequestedAt ?? null,
  };
}

const STALE = "Something changed on this video since. Tell Johnny again.";

class Stale extends Error {}

export async function POST(request: Request): Promise<NextResponse> {
  // JSON only and never from another site: a cross-site form cannot send application/json without CORS.
  if (!(request.headers.get("content-type") ?? "").toLowerCase().includes("application/json")) {
    return fail("Send JSON.", 415);
  }
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return fail("Not allowed.", 403);

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail("That did not make sense. Reload and try again.", 400);
  const body = parsed.data;

  const context = await staffContext();
  if (!context) return fail("Sign in again, then try.", 401);
  const secret = johnnySecret();
  if (!secret) return fail("Johnny is not set up here (no server secret). Nothing was saved.", 503);

  const loaded = await load(context, body.planId);
  if (!loaded) return fail("That video is gone.", 404);

  if (body.step === "understand") {
    const latest = loaded.plan.versions.at(-1);
    const plan = latest?.plan ?? null;
    let understood;
    try {
      understood = await understand(body.message, {
        phase: body.phase,
        concept: loaded.plan.concept,
        plan,
        picked: plan ? Math.min(Math.max(loaded.plan.picked, 0), plan.options.length - 1) : 0,
        script: loaded.plan.script,
        video: loaded.status
          ? {
              batch: loaded.status.batch,
              stage: loaded.status.stage ?? null,
              url: loaded.status.url ?? null,
              visibility: loaded.status.visibility ?? null,
              title: loaded.status.title ?? null,
            }
          : null,
        publish: loaded.plan.phases.publish,
      });
    } catch (error) {
      return fail(error instanceof Error ? error.message : "Johnny could not answer. Try again.", 502);
    }
    if (understood.action.kind === "none") return NextResponse.json({ items: [], reply: understood.reply });
    const token = signJohnnyToken(
      {
        planId: body.planId,
        phase: body.phase,
        userId: context.actorUserId,
        guard: guardFor(understood.action.kind, facts(loaded)),
        action: understood.action,
      },
      Date.now(),
      secret,
    );
    return NextResponse.json({ items: understood.items, reply: understood.reply, token });
  }

  const check = readJohnnyToken(body.token, { planId: body.planId, phase: body.phase, userId: context.actorUserId }, Date.now(), secret);
  if (!check.ok) return fail(check.error, 400);
  const token = check.token;
  if (guardFor(token.action.kind, facts(loaded)) !== token.guard) return fail(STALE, 409);

  try {
    const result = await apply(context, loaded, token);
    if (result.done) {
      revalidatePath(`/showrunner/video/${body.planId}`);
      if (loaded.status && (token.action.kind === "change-request" || token.action.kind === "editors")) {
        revalidatePath(`/showrunner/editor/${loaded.status.batch}`);
        revalidatePath("/showrunner");
      }
    }
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof Stale) return fail(STALE, 409);
    return fail(error instanceof Error ? error.message : "That did not go through. Try again.", 502);
  }
}

type Applied = { done: boolean; message: string; href?: string };

/**
 * The plan row, locked, with this token not used yet (phases.johnnyUsed) and, for plan changes, still the one Tom
 * saw. Returns the phases with the token marked used: every apply writes them back in the same transaction, so a
 * double tap, a retry or a replay acts once.
 */
async function lockPlan(tx: Prisma.TransactionClient, context: BrandDataContext, id: string, token: JohnnyToken, checkGuard: boolean) {
  await tx.$queryRaw`SELECT "id" FROM "ShowrunnerPlan" WHERE "id" = ${id} FOR UPDATE`;
  const row = await tx.showrunnerPlan.findFirst({
    where: { id, brandId: context.brandId },
    select: { versions: true, phases: true, script: true, updatedAt: true },
  });
  if (!row) throw new Stale();
  if (checkGuard && `plan:${row.updatedAt.getTime()}` !== token.guard) throw new Stale();
  const phases = parsePhaseState(row.phases);
  if (phases.johnnyUsed.includes(token.jti)) throw new Stale();
  return { ...row, phases: markJohnnyUsed(phases, token.jti) satisfies PhaseState };
}

async function apply(context: BrandDataContext, loaded: Loaded, token: JohnnyToken): Promise<Applied> {
  const { kind, ask } = token.action;
  const id = loaded.plan.id;
  const href = hrefFor(kind, id);

  switch (kind) {
    case "replan": {
      if (!checkRateLimit(`showrunner-plan:${context.actorUserId}`, 40, 60 * 60_000).allowed) {
        return { done: false, message: "Too many plans this hour. Try again later." };
      }
      const versions = loaded.plan.versions;
      const current = versions.at(-1);
      const asks = versions.flatMap((version) => (version.ask ? [version.ask] : []));
      const concept = loaded.plan.concept.trim();
      const result = current
        ? await directPlan({ concept, current: current.plan, asks, ask })
        : await directPlan({ concept: concept ? `${concept}\n\n${ask}` : ask });
      const version: PlanVersion = { at: new Date().toISOString(), ask: current ? ask : null, ...result };
      await withBrandDataTransaction(context, async (tx) => {
        const row = await lockPlan(tx, context, id, token, true);
        await tx.showrunnerPlan.update({
          where: { id },
          data: {
            versions: [...parseVersions(row.versions), version].slice(-30),
            picked: 0,
            phases: row.phases,
            ...(concept ? {} : { concept: ask }),
          },
        });
      });
      return { done: true, message: doneMessage(kind), href };
    }

    case "rescript": {
      const plan = loaded.plan.versions.at(-1)?.plan;
      if (!plan) return { done: false, message: "Plan the video first, then I can write the script." };
      if (!checkRateLimit(`showrunner-plan:${context.actorUserId}`, 40, 60 * 60_000).allowed) {
        return { done: false, message: "Too many plans this hour. Try again later." };
      }
      const script = await writeScript({
        concept: loaded.plan.concept,
        plan,
        picked: loaded.plan.picked,
        current: parseScript(loaded.plan.script),
        ask,
      });
      await withBrandDataTransaction(context, async (tx) => {
        const row = await lockPlan(tx, context, id, token, true);
        await tx.showrunnerPlan.update({ where: { id }, data: { script: scriptJsonWithNewVersion(row.script, script), phases: row.phases } });
      });
      return { done: true, message: doneMessage(kind), href };
    }

    case "change-request":
    case "editors": {
      const status = loaded.status;
      if (!status) {
        return { done: false, message: "This video has not been filmed and sent yet, so there is no cut to change. I can change the plan or script instead." };
      }
      const field = kind === "change-request" ? "changeRequestedAt" : "editorsRequestedAt";
      await withBrandDataTransaction(context, async (tx) => {
        // The guard below repeats once ripley clears the timestamp back to null, so the used-token list is what
        // stops a second "Do it" with the same token from asking ripley for a second cut.
        const plan = await lockPlan(tx, context, id, token, false);
        await tx.showrunnerPlan.update({ where: { id }, data: { phases: plan.phases } });
        const row = await tx.showrunnerVideoStatus.findFirst({
          where: { brandId: context.brandId, batch: status.batch },
          select: { changeRequestedAt: true, editorsRequestedAt: true },
        });
        if (!row) throw new Stale();
        const seen = row[field];
        const expected = `${kind === "change-request" ? "change" : "editors"}:${seen ? seen.getTime() : "-"}`;
        if (expected !== token.guard) throw new Stale();
        // Same fields the old episode page's Request changes and Talk to the editors write (editor/actions.ts).
        const data =
          kind === "change-request"
            ? { changeRequest: ask, changeRequestedAt: new Date() }
            : { editorsAsk: ask, editorsRequestedAt: new Date() };
        const where =
          kind === "change-request"
            ? { brandId: context.brandId, batch: status.batch, changeRequestedAt: seen }
            : { brandId: context.brandId, batch: status.batch, editorsRequestedAt: seen };
        const saved = await tx.showrunnerVideoStatus.updateMany({ where, data });
        if (saved.count === 0) throw new Stale();
      });
      return { done: true, message: doneMessage(kind), href };
    }

    case "publish-details": {
      const patch = phasePatchSchema.safeParse({ publish: token.action.publish ?? {} });
      if (!patch.success) return { done: false, message: "Those YouTube details did not fit. Say them another way." };
      await withBrandDataTransaction(context, async (tx) => {
        const row = await lockPlan(tx, context, id, token, true);
        const phases = parsePhaseState(mergePhaseState(row.phases, patch.data));
        await tx.showrunnerPlan.update({ where: { id }, data: { phases } });
      });
      return { done: true, message: doneMessage(kind), href };
    }

    default:
      return { done: true, message: doneMessage("none") };
  }
}
