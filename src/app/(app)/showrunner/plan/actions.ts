"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireStaffBrandOrThrow } from "@/lib/brands/staff";
import { showChannelBrand } from "@/lib/showrunner/channel-brand";
import { checkRateLimit } from "@/lib/simpleRateLimit";
import { createBrandDataContext, withBrandDataTransaction } from "@/lib/tenancy/context";
import { isIdeaId } from "@/lib/showrunner/ideas";
import { directPlan, parseVersions, withEditedOption, type PlanVersion } from "@/lib/showrunner/plan";
import { parseScript, withEditedPart, writeScript } from "@/lib/showrunner/script";

export type PlanFormState = { error: string | null };

/** Plans live with the channel's videos (The Real Estate Bookkeeper for Lochside), like the episode page. */
async function planContext() {
  const { brand: active, dataContext } = await requireStaffBrandOrThrow();
  const brand = await showChannelBrand(active);
  return createBrandDataContext({ brandId: brand.id, actorUserId: dataContext.actorUserId });
}

function limit(userId: string) {
  if (!checkRateLimit(`showrunner-plan:${userId}`, 40, 60 * 60_000).allowed) {
    throw new Error("Too many plans this hour. Try again later.");
  }
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong. Try again.";
}

/** Plan it: Johnny turns Tom's concept into a plan, saved as the first version. */
export async function createPlan(_state: PlanFormState, data: FormData): Promise<PlanFormState> {
  const concept = String(data.get("concept") ?? "").trim().slice(0, 50000);
  const ideaId = String(data.get("ideaId") ?? "");
  if (concept.length < 5) return { error: "Say a little about the video first." };
  const context = await planContext();
  let id: string;
  try {
    limit(context.actorUserId);
    const result = await directPlan({ concept });
    const version: PlanVersion = { at: new Date().toISOString(), ask: null, ...result };
    const row = await withBrandDataTransaction(context, async (tx) => {
      const plan = await tx.showrunnerPlan.create({
        data: { brandId: context.brandId, concept, versions: [version], createdById: context.actorUserId },
        select: { id: true },
      });
      // Planned from an idea: the idea row shows Planned and links here.
      if (isIdeaId(ideaId)) {
        await tx.showrunnerIdea.updateMany({ where: { id: ideaId, brandId: context.brandId }, data: { planId: plan.id } });
      }
      return plan;
    });
    id = row.id;
  } catch (error) {
    return { error: message(error) };
  }
  revalidatePath("/showrunner/plan");
  if (isIdeaId(ideaId)) revalidatePath("/showrunner/ideas");
  redirect(`/showrunner/new?plan=${encodeURIComponent(id)}`);
}

/** Refine by chat: Tom's ask rewrites the whole plan; every version is kept. */
export async function refinePlan(_state: PlanFormState, data: FormData): Promise<PlanFormState> {
  const id = String(data.get("id") ?? "");
  const ask = String(data.get("ask") ?? "").trim().slice(0, 50000);
  if (!ask) return { error: "Say what to change." };
  const context = await planContext();
  try {
    limit(context.actorUserId);
    const row = await withBrandDataTransaction(context, (tx) =>
      tx.showrunnerPlan.findFirst({ where: { id, brandId: context.brandId }, select: { concept: true, versions: true } }),
    );
    if (!row) return { error: "That plan is gone." };
    const versions = parseVersions(row.versions);
    const current = versions.at(-1);
    if (!current) return { error: "That plan has no version to change." };
    const asks = versions.flatMap((version) => (version.ask ? [version.ask] : []));
    const result = await directPlan({ concept: row.concept, current: current.plan, asks, ask });
    const version: PlanVersion = { at: new Date().toISOString(), ask, ...result };
    await withBrandDataTransaction(context, async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "ShowrunnerPlan" WHERE "id" = ${id} FOR UPDATE`;
      const fresh = await tx.showrunnerPlan.findFirstOrThrow({ where: { id, brandId: context.brandId }, select: { versions: true } });
      await tx.showrunnerPlan.update({
        where: { id },
        data: { versions: [...parseVersions(fresh.versions), version].slice(-30), picked: 0 },
      });
    });
  } catch (error) {
    return { error: message(error) };
  }
  revalidatePath("/showrunner/new");
  return { error: null };
}

/** Tom rewrites one option's title, thumbnail words and first line himself; saved as a new version and picked. */
export async function editOption(_state: PlanFormState, data: FormData): Promise<PlanFormState> {
  const id = String(data.get("id") ?? "");
  const index = Number(data.get("index"));
  const edit = {
    title: String(data.get("title") ?? ""),
    thumbnail: String(data.get("thumbnail") ?? ""),
    firstLine: String(data.get("firstLine") ?? ""),
  };
  const context = await planContext();
  try {
    const result = await withBrandDataTransaction(context, async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "ShowrunnerPlan" WHERE "id" = ${id} FOR UPDATE`;
      const row = await tx.showrunnerPlan.findFirst({ where: { id, brandId: context.brandId }, select: { versions: true } });
      if (!row) return { error: "That plan is gone." };
      const versions = parseVersions(row.versions);
      const current = versions.at(-1);
      if (!current) return { error: "That plan has no version to change." };
      const edited = withEditedOption(current.plan, index, edit);
      if ("error" in edited) return edited;
      const version: PlanVersion = { at: new Date().toISOString(), ask: null, plan: edited.plan, model: "tom", ms: 0 };
      await tx.showrunnerPlan.update({ where: { id }, data: { versions: [...versions, version].slice(-30), picked: index } });
      return { error: null };
    });
    if (result.error) return result;
  } catch (error) {
    return { error: message(error) };
  }
  revalidatePath("/showrunner/new");
  return { error: null };
}

/** Write the script beat by beat (Tom, 2026-12-03), or rewrite it with Tom's ask. */
export async function makeScript(_state: PlanFormState, data: FormData): Promise<PlanFormState> {
  const id = String(data.get("id") ?? "");
  const ask = String(data.get("ask") ?? "").trim().slice(0, 50000);
  const context = await planContext();
  try {
    limit(context.actorUserId);
    const row = await withBrandDataTransaction(context, (tx) =>
      tx.showrunnerPlan.findFirst({ where: { id, brandId: context.brandId }, select: { concept: true, versions: true, picked: true, script: true } }),
    );
    if (!row) return { error: "That plan is gone." };
    const current = parseVersions(row.versions).at(-1);
    if (!current) return { error: "That plan has no version yet." };
    const script = await writeScript({ concept: row.concept, plan: current.plan, picked: row.picked, current: ask ? parseScript(row.script) : null, ask });
    await withBrandDataTransaction(context, (tx) => tx.showrunnerPlan.updateMany({ where: { id, brandId: context.brandId }, data: { script } }));
  } catch (error) {
    return { error: message(error) };
  }
  revalidatePath("/showrunner/new");
  revalidatePath(`/showrunner/script/${id}`);
  return { error: null };
}

/** Tom's own words for one part of the script. */
export async function editScriptPart(_state: PlanFormState, data: FormData): Promise<PlanFormState> {
  const id = String(data.get("id") ?? "");
  const index = Number(data.get("index"));
  const say = String(data.get("say") ?? "");
  const context = await planContext();
  try {
    const result = await withBrandDataTransaction(context, async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "ShowrunnerPlan" WHERE "id" = ${id} FOR UPDATE`;
      const row = await tx.showrunnerPlan.findFirst({ where: { id, brandId: context.brandId }, select: { script: true } });
      const script = parseScript(row?.script);
      if (!script) return { error: "Write the script first." };
      const edited = withEditedPart(script, index, say);
      if ("error" in edited) return edited;
      await tx.showrunnerPlan.update({ where: { id }, data: { script: edited.script } });
      return { error: null };
    });
    if (result.error) return result;
  } catch (error) {
    return { error: message(error) };
  }
  revalidatePath("/showrunner/new");
  revalidatePath(`/showrunner/script/${id}`);
  return { error: null };
}

/** Use this one: which title option Start filming carries. */
export async function pickOption(id: string, index: number) {
  const context = await planContext();
  await withBrandDataTransaction(context, (tx) =>
    tx.showrunnerPlan.updateMany({ where: { id, brandId: context.brandId }, data: { picked: Math.max(0, Math.min(2, Math.trunc(index))) } }),
  );
  revalidatePath("/showrunner/new");
}

/** Start filming: mark the plan used and open New video with it as the instructions. */
export async function startFilming(id: string) {
  const context = await planContext();
  const done = await withBrandDataTransaction(context, (tx) =>
    tx.showrunnerPlan.updateMany({ where: { id, brandId: context.brandId }, data: { startedAt: new Date() } }),
  );
  if (done.count === 0) throw new Error("That plan is gone.");
  revalidatePath("/showrunner/plan");
  redirect(`/showrunner/new?plan=${encodeURIComponent(id)}&step=settings`);
}

/** Remove a plan from the list. */
export async function deletePlan(id: string) {
  const context = await planContext();
  await withBrandDataTransaction(context, (tx) => tx.showrunnerPlan.deleteMany({ where: { id, brandId: context.brandId } }));
  revalidatePath("/showrunner/new");
  redirect("/showrunner/new");
}
