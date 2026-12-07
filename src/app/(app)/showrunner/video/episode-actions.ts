"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireStaffBrandOrThrow } from "@/lib/brands/staff";
import { showChannelBrand } from "@/lib/showrunner/channel-brand";
import { checkRateLimit } from "@/lib/simpleRateLimit";
import { createBrandDataContext, withBrandDataTransaction, type BrandDataContext } from "@/lib/tenancy/context";
import { OUTCOMES, parseSolution, readResult, type Outcome, type Solution } from "@/lib/showrunner/episode";
import { parseVersions } from "@/lib/showrunner/plan";

/** Part 2 of a two-part episode (Tom, 2026-12-06): the plan, the shots, the notes, and "did it work?". */
async function episodeContext() {
  const { brand: active, dataContext } = await requireStaffBrandOrThrow();
  const brand = await showChannelBrand(active);
  return createBrandDataContext({ brandId: brand.id, actorUserId: dataContext.actorUserId });
}

const PLAN_ID = /^[a-z0-9]{20,40}$/;

function message(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong. Try again.";
}

/** Read, change and save a Part 2's solution under a row lock. Returns the new solution, or null when it is gone. */
async function change(context: BrandDataContext, planId: string, edit: (solution: Solution) => Solution): Promise<Solution | null> {
  return withBrandDataTransaction(context, async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "ShowrunnerPlan" WHERE "id" = ${planId} FOR UPDATE`;
    const row = await tx.showrunnerPlan.findFirst({ where: { id: planId, brandId: context.brandId }, select: { solution: true } });
    const solution = parseSolution(row?.solution);
    if (!solution) return null;
    const next = edit(solution);
    await tx.showrunnerPlan.update({ where: { id: planId }, data: { solution: next } });
    return next;
  });
}

/** Tick or untick one of the shots to film while doing the plan. */
export async function toggleShot(planId: string, index: number) {
  if (!PLAN_ID.test(planId) || !Number.isInteger(index) || index < 0) return;
  const context = await episodeContext();
  await change(context, planId, (solution) => ({
    ...solution,
    shots: solution.shots.map((shot, at) => (at === index ? { ...shot, doneAt: shot.doneAt ? null : new Date().toISOString() } : shot)),
  }));
  revalidatePath(`/showrunner/video/${planId}`);
  revalidatePath("/showrunner/editor");
}

/** The plan's due date (YYYY-MM-DD), Tom's to set. */
export async function setDue(planId: string, data: FormData) {
  const due = String(data.get("due") ?? "");
  if (!PLAN_ID.test(planId) || !/^\d{4}-\d{2}-\d{2}$/.test(due)) return;
  const context = await episodeContext();
  await change(context, planId, (solution) => ({ ...solution, due }));
  revalidatePath(`/showrunner/video/${planId}`);
  revalidatePath("/showrunner/editor");
}

export type EpisodeFormState = { error: string | null };

/** A note while doing the plan ("rent roll was the slow part"). Form fields: planId, note. */
export async function addNote(_state: EpisodeFormState, data: FormData): Promise<EpisodeFormState> {
  const planId = String(data.get("planId") ?? "");
  const note = String(data.get("note") ?? "").trim().slice(0, 1000);
  if (!PLAN_ID.test(planId)) return { error: "That video was not found." };
  if (note.length < 2) return { error: "Say a few words first." };
  try {
    const context = await episodeContext();
    const saved = await change(context, planId, (solution) => ({
      ...solution,
      notes: [...solution.notes, { at: new Date().toISOString(), text: note }].slice(-50),
    }));
    if (!saved) return { error: "That plan is gone." };
  } catch (error) {
    return { error: message(error) };
  }
  revalidatePath(`/showrunner/video/${planId}`);
  return { error: null };
}

/**
 * Did it work? Tom picks Yes, Partly or No and says what happened; Johnny reads it into the payoff, the new problem
 * and the line Part 2 ends on (never inventing a result). Part 2's brain dump is written from it, so Idea can plan it.
 * Form fields: planId, outcome, text.
 */
export async function reportResult(_state: EpisodeFormState, data: FormData): Promise<EpisodeFormState> {
  const planId = String(data.get("planId") ?? "");
  const outcome = String(data.get("outcome") ?? "") as Outcome;
  const said = String(data.get("text") ?? "").trim().slice(0, 4000);
  if (!PLAN_ID.test(planId)) return { error: "That video was not found." };
  if (!(OUTCOMES as readonly string[]).includes(outcome)) return { error: "Pick Yes, Partly or No." };
  if (said.length < 5) return { error: "Say what happened, in your own words." };
  try {
    const context = await episodeContext();
    if (!checkRateLimit(`showrunner-episode:${context.actorUserId}`, 30, 60 * 60_000).allowed) {
      return { error: "Too many this hour. Try again later." };
    }
    const row = await withBrandDataTransaction(context, (tx) =>
      tx.showrunnerPlan.findFirst({
        where: { id: planId, brandId: context.brandId },
        select: { solution: true, partOne: { select: { concept: true, versions: true, picked: true } } },
      }),
    );
    const solution = parseSolution(row?.solution);
    if (!row || !solution) return { error: "That plan is gone." };
    const latest = row.partOne ? parseVersions(row.partOne.versions).at(-1)?.plan : undefined;
    const partOneTitle =
      latest?.options[Math.min(row.partOne?.picked ?? 0, latest.options.length - 1)]?.title ??
      /^Working title: (.+)$/m.exec(row.partOne?.concept ?? "")?.[1] ??
      solution.problem;
    const result = await readResult({ solution, partOneTitle, outcome, text: said });
    const concept = [
      `Part 2 of: ${partOneTitle}`,
      `The plan: ${solution.title}`,
      `Did it work? ${outcome === "yes" ? "Yes" : outcome === "partly" ? "Partly" : "No"}`,
      `What happened (Tom's words):\n${said}`,
      `The payoff: ${result.payoff}`,
      `Part 2 ends on: ${result.endLine}`,
      `The new problem (next episode): ${result.newProblem}`,
    ].join("\n");
    await withBrandDataTransaction(context, async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "ShowrunnerPlan" WHERE "id" = ${planId} FOR UPDATE`;
      const fresh = await tx.showrunnerPlan.findFirst({ where: { id: planId, brandId: context.brandId }, select: { solution: true, startedAt: true } });
      const current = parseSolution(fresh?.solution);
      if (!current) return;
      await tx.showrunnerPlan.update({
        where: { id: planId },
        data: { solution: { ...current, result }, ...(fresh?.startedAt ? {} : { concept }) },
      });
    });
  } catch (error) {
    return { error: message(error) };
  }
  revalidatePath(`/showrunner/video/${planId}`);
  revalidatePath("/showrunner/editor");
  return { error: null };
}

/** The new problem starts the next episode: a new video, its capture box filled with the new problem. */
export async function startNextEpisode(planId: string) {
  if (!PLAN_ID.test(planId)) return;
  const context = await episodeContext();
  const row = await withBrandDataTransaction(context, (tx) =>
    tx.showrunnerPlan.findFirst({ where: { id: planId, brandId: context.brandId }, select: { solution: true } }),
  );
  const problem = parseSolution(row?.solution)?.result?.newProblem;
  if (!problem) return;
  const next = await withBrandDataTransaction(context, (tx) =>
    tx.showrunnerPlan.create({ data: { brandId: context.brandId, concept: "", versions: [], createdById: context.actorUserId }, select: { id: true } }),
  );
  revalidatePath("/showrunner/editor");
  redirect(`/showrunner/video/${encodeURIComponent(next.id)}?phase=ideas&capture=1&seed=${encodeURIComponent(problem.slice(0, 300))}`);
}
