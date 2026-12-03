"use server";

import { requireStaffBrandOrThrow } from "@/lib/brands/staff";
import { showChannelBrand } from "@/lib/showrunner/channel-brand";
import { cleanIdeaNote, cleanIdeaText, isIdeaId, type Idea } from "@/lib/showrunner/ideas";
import { ideaSelect, shapeIdea } from "@/lib/showrunner/ideas-load";
import { checkRateLimit } from "@/lib/simpleRateLimit";
import { createBrandDataContext, withBrandDataTransaction } from "@/lib/tenancy/context";

/** Ideas live with the channel's videos and plans (The Real Estate Bookkeeper for Lochside). */
async function ideaContext() {
  const { brand: active, dataContext } = await requireStaffBrandOrThrow();
  const brand = await showChannelBrand(active);
  return createBrandDataContext({ brandId: brand.id, actorUserId: dataContext.actorUserId });
}

/** Server action errors are hidden in production, so the message comes back as data. */
export type IdeaResult = { ok: true; idea: Idea } | { ok: false; error: string };

async function result(work: () => Promise<Idea>): Promise<IdeaResult> {
  try {
    return { ok: true, idea: await work() };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Something went wrong. Try again." };
  }
}

/**
 * The page keeps its own list (optimistic taps), so these return data instead of revalidating:
 * a revalidate would re-render the list under a tap that is still in flight.
 */
export async function addIdea(text: string): Promise<IdeaResult> {
  return result(() => saveNewIdea(text));
}

async function saveNewIdea(text: string): Promise<Idea> {
  const clean = cleanIdeaText(text);
  if (!clean) throw new Error("Type an idea first.");
  const context = await ideaContext();
  if (!checkRateLimit(`showrunner-idea:${context.actorUserId}`, 300, 60 * 60_000).allowed) {
    throw new Error("Too many ideas this hour. Try again later.");
  }
  const row = await withBrandDataTransaction(context, (tx) =>
    tx.showrunnerIdea.create({ data: { brandId: context.brandId, text: clean, createdById: context.actorUserId }, select: ideaSelect }),
  );
  return shapeIdea(row);
}

export type IdeaChange = { text?: string; note?: string | null; starred?: boolean; archived?: boolean };

/** Star, unstar, edit, archive or restore one idea. */
export async function changeIdea(id: string, change: IdeaChange): Promise<IdeaResult> {
  return result(() => saveChange(id, change));
}

async function saveChange(id: string, change: IdeaChange): Promise<Idea> {
  if (!isIdeaId(id)) throw new Error("That idea is gone.");
  const data: { text?: string; note?: string | null; starred?: boolean; archivedAt?: Date | null } = {};
  if (change.text !== undefined) {
    const text = cleanIdeaText(change.text);
    if (!text) throw new Error("An idea needs some words.");
    data.text = text;
  }
  if (change.note !== undefined) data.note = cleanIdeaNote(change.note);
  if (typeof change.starred === "boolean") data.starred = change.starred;
  if (typeof change.archived === "boolean") data.archivedAt = change.archived ? new Date() : null;
  const context = await ideaContext();
  const row = await withBrandDataTransaction(context, async (tx) => {
    const done = await tx.showrunnerIdea.updateMany({ where: { id, brandId: context.brandId }, data });
    if (done.count === 0) return null;
    return tx.showrunnerIdea.findFirst({ where: { id, brandId: context.brandId }, select: ideaSelect });
  });
  if (!row) throw new Error("That idea is gone.");
  return shapeIdea(row);
}

/** Delete forever: only from the archived list, so one tap never loses an idea. */
export async function deleteIdea(id: string): Promise<{ ok: boolean; error?: string }> {
  if (!isIdeaId(id)) return { ok: false, error: "That idea is gone." };
  try {
    const context = await ideaContext();
    await withBrandDataTransaction(context, (tx) =>
      tx.showrunnerIdea.deleteMany({ where: { id, brandId: context.brandId, archivedAt: { not: null } } }),
    );
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Something went wrong. Try again." };
  }
}
