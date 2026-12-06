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

/**
 * Save a new storyline. With a moment (form field momentId), the storyline is put on that moment too, so the Storyline
 * picker shows it chosen when Tom goes back. Form fields: title, question, threads (repeated), state, momentId.
 */
export async function saveStory(_state: SaveStoryState, data: FormData): Promise<SaveStoryState> {
  const title = String(data.get("title") ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
  const question = String(data.get("question") ?? "").replace(/\s+/g, " ").trim().slice(0, 240) || null;
  const threads = [...new Set(data.getAll("threads").map(String).filter((thread) => (THREADS as readonly string[]).includes(thread)))];
  const state = String(data.get("state") ?? "open");
  const momentId = String(data.get("momentId") ?? "");
  if (title.length < 2) return { error: "Give the storyline a title.", savedId: null };
  if (!(STORY_STATES as readonly string[]).includes(state)) return { error: "Pick a state.", savedId: null };
  try {
    const context = await storyContext();
    const id = await withBrandDataTransaction(context, async (tx) => {
      const story = await tx.showrunnerStory.create({ data: { brandId: context.brandId, title, question, threads, state }, select: { id: true } });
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
