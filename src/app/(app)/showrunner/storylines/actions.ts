"use server";

import { revalidatePath } from "next/cache";
import { requireStaffBrandOrThrow } from "@/lib/brands/staff";
import { showChannelBrand } from "@/lib/showrunner/channel-brand";
import { checkRateLimit } from "@/lib/simpleRateLimit";
import { createBrandDataContext, withBrandDataTransaction } from "@/lib/tenancy/context";
import { isRowId, parseAssessment, STORY_STATES, suggestStory, THREADS, type StoryDraft } from "@/lib/showrunner/editorial";

/** Storylines live with the channel's videos, like moments (moment/actions.ts). */
async function storyContext() {
  const { brand: active, dataContext } = await requireStaffBrandOrThrow();
  const brand = await showChannelBrand(active);
  return createBrandDataContext({ brandId: brand.id, actorUserId: dataContext.actorUserId });
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong. Try again.";
}

/**
 * Fill in with Johnny (Tom, 2026-12-06): a storyline drafted from the moment Tom came from (momentId) and/or what he
 * typed in the box (about). Nothing is saved.
 */
export async function draftStory(momentId: string | null, about: string): Promise<{ ok: true; draft: StoryDraft } | { ok: false; error: string }> {
  try {
    const context = await storyContext();
    if (!checkRateLimit(`showrunner-story:${context.actorUserId}`, 40, 60 * 60_000).allowed) {
      return { ok: false, error: "Too many this hour. Try again later." };
    }
    const [moment, existing, videos] = await withBrandDataTransaction(context, (tx) =>
      Promise.all([
        momentId && isRowId(momentId)
          ? tx.showrunnerMoment.findFirst({ where: { id: momentId, brandId: context.brandId }, select: { text: true, assessment: true } })
          : null,
        tx.showrunnerStory.findMany({ where: { brandId: context.brandId }, select: { title: true }, take: 60 }),
        tx.showrunnerVideoStatus.findMany({ where: { brandId: context.brandId }, select: { title: true }, orderBy: { updatedAt: "desc" }, take: 40 }),
      ]),
    );
    // Johnny's own take on this video, so the storyline fits it (Tom, 2026-12-06: the first drafts ignored it).
    const take = parseAssessment(moment?.assessment);
    const happened = moment?.text ?? "";
    if (!happened && about.trim().length < 5) return { ok: false, error: "Say a few words about the storyline first." };
    const draft = await suggestStory({
      happened,
      take: take ? { title: take.title, angle: take.angle, reason: take.reason, threads: take.threads, audienceValue: take.audienceValue } : null,
      note: about.trim(),
      existing: existing.map((story) => story.title),
      videos: videos.flatMap((video) => video.title ?? []),
    });
    return { ok: true, draft };
  } catch (error) {
    return { ok: false, error: message(error) };
  }
}

export type SaveStoryState = { error: string | null; savedId: string | null };

/** Put a moment on a storyline (or none) as soon as Tom picks it, so Johnny's next take works inside it. */
export async function setMomentStory(momentId: string, storyId: string | null) {
  if (!isRowId(momentId) || (storyId !== null && !isRowId(storyId))) return;
  const context = await storyContext();
  await withBrandDataTransaction(context, async (tx) => {
    if (storyId && !(await tx.showrunnerStory.findFirst({ where: { id: storyId, brandId: context.brandId }, select: { id: true } }))) return;
    await tx.showrunnerMoment.updateMany({ where: { id: momentId, brandId: context.brandId }, data: { storyId } });
    // The video the moment is in follows (its Spark step shows the storyline on top).
    const moment = await tx.showrunnerMoment.findFirst({ where: { id: momentId, brandId: context.brandId }, select: { planId: true } });
    if (moment?.planId) await tx.showrunnerPlan.updateMany({ where: { id: moment.planId, brandId: context.brandId }, data: { storyId } });
  });
  revalidatePath("/showrunner/editor");
}

/**
 * Save a storyline: a new one, or an edit when storyId is given (Tom, 2026-12-06: "I need a way to edit the
 * storyline"). With a moment (momentId), a new storyline is put on that moment too, so the Storyline picker shows it
 * chosen when Tom goes back. Form fields: storyId, title, question, destination, threads (repeated), state, momentId.
 */
export async function saveStory(_state: SaveStoryState, data: FormData): Promise<SaveStoryState> {
  const title = String(data.get("title") ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
  const question = String(data.get("question") ?? "").replace(/\s+/g, " ").trim().slice(0, 240) || null;
  const threads = [...new Set(data.getAll("threads").map(String).filter((thread) => (THREADS as readonly string[]).includes(thread)))];
  const state = String(data.get("state") ?? "open");
  const destination = String(data.get("destination") ?? "").replace(/\s+/g, " ").trim().slice(0, 300) || null;
  const background = String(data.get("background") ?? "").replace(/\r\n/g, "\n").trim().slice(0, 8000) || null;
  const storyId = String(data.get("storyId") ?? "");
  const momentId = String(data.get("momentId") ?? "");
  if (title.length < 2) return { error: "Give the storyline a title.", savedId: null };
  if (!(STORY_STATES as readonly string[]).includes(state)) return { error: "Pick a state.", savedId: null };
  try {
    const context = await storyContext();
    const id = await withBrandDataTransaction(context, async (tx) => {
      if (isRowId(storyId)) {
        const { count } = await tx.showrunnerStory.updateMany({
          where: { id: storyId, brandId: context.brandId },
          data: { title, question, destination, background, threads, state },
        });
        if (!count) throw new Error("That storyline is gone.");
        return storyId;
      }
      const story = await tx.showrunnerStory.create({ data: { brandId: context.brandId, title, question, destination, background, threads, state }, select: { id: true } });
      if (isRowId(momentId)) {
        await tx.showrunnerMoment.updateMany({ where: { id: momentId, brandId: context.brandId }, data: { storyId: story.id } });
      }
      return story.id;
    });
    revalidatePath("/showrunner/storylines");
    revalidatePath("/showrunner/editor");
    return { error: null, savedId: id };
  } catch (error) {
    return { error: message(error), savedId: null };
  }
}

/**
 * Delete a storyline (a journey) from the Journeys table (Tom, 2026-12-06). Its hero's journey goes with it; videos and
 * moments on it stay and simply lose the storyline (storyId is SetNull).
 */
export async function deleteStory(storyId: string): Promise<{ ok: boolean; error?: string }> {
  if (!isRowId(storyId)) return { ok: false, error: "That storyline was not found." };
  try {
    const context = await storyContext();
    const { count } = await withBrandDataTransaction(context, (tx) =>
      tx.showrunnerStory.deleteMany({ where: { id: storyId, brandId: context.brandId } }),
    );
    if (!count) return { ok: false, error: "That storyline is already gone." };
  } catch (error) {
    return { ok: false, error: message(error) };
  }
  revalidatePath("/showrunner/journeys");
  revalidatePath("/showrunner/storylines");
  revalidatePath("/showrunner/editor");
  return { ok: true };
}

/** Rename a storyline from its page's title (Tom, 2026-12-06). */
export async function renameStory(storyId: string, title: string): Promise<{ error: string | null }> {
  const clean = String(title ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
  if (!isRowId(storyId)) return { error: "That storyline was not found." };
  if (clean.length < 2) return { error: "Give it a title." };
  try {
    const context = await storyContext();
    const { count } = await withBrandDataTransaction(context, (tx) =>
      tx.showrunnerStory.updateMany({ where: { id: storyId, brandId: context.brandId }, data: { title: clean } }),
    );
    if (!count) return { error: "That storyline is gone." };
  } catch (error) {
    return { error: message(error) };
  }
  revalidatePath(`/showrunner/storylines/${storyId}`);
  revalidatePath("/showrunner/journeys");
  return { error: null };
}
