"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { planNow } from "@/lib/showrunner/plan-now";
import { draftJourney, parseJourney, rateSlots, rerollSlot, STAGES, suggestCohesion, suggestSlotFixes, type Journey, type SlotFixes, type SlotRead } from "@/lib/showrunner/journey";
import { parseVersions } from "@/lib/showrunner/plan";
import { requireStaffBrandOrThrow } from "@/lib/brands/staff";
import { showChannelBrand } from "@/lib/showrunner/channel-brand";
import { checkRateLimit } from "@/lib/simpleRateLimit";
import { createBrandDataContext, withBrandDataTransaction, type BrandDataContext } from "@/lib/tenancy/context";
import { isRowId, parseAssessment, STORY_STATES, suggestStory, THREADS, type StoryDraft, type Thread } from "@/lib/showrunner/editorial";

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

export type JourneyState = { error: string | null };

/** Draft the hero's journey with Johnny: an idea per slot, existing videos on the storyline placed into slots. */
export async function draftStoryJourney(storyId: string): Promise<JourneyState> {
  if (!isRowId(storyId)) return { error: "That storyline was not found." };
  try {
    const context = await storyContext();
    if (!checkRateLimit(`showrunner-story:${context.actorUserId}`, 40, 60 * 60_000).allowed) {
      return { error: "Too many this hour. Try again later." };
    }
    const row = await withBrandDataTransaction(context, (tx) =>
      tx.showrunnerStory.findFirst({
        where: { id: storyId, brandId: context.brandId },
        select: { title: true, question: true, destination: true, background: true, journey: true, plans: { select: { id: true, concept: true, versions: true, picked: true } } },
      }),
    );
    if (!row) return { error: "That storyline is gone." };
    const videos = row.plans.map((plan) => {
      const latest = parseVersions(plan.versions).at(-1)?.plan;
      const title = latest?.options[Math.min(plan.picked, latest.options.length - 1)]?.title ?? /^Working title: (.+)$/m.exec(plan.concept)?.[1] ?? plan.concept.slice(0, 80);
      return { id: plan.id, title: title || "New video" };
    });
    const journey = await draftJourney({
      title: row.title,
      question: row.question ?? "",
      destination: row.destination ?? "",
      background: row.background ?? "",
      videos,
      current: parseJourney(row.journey),
    });
    await withBrandDataTransaction(context, (tx) => tx.showrunnerStory.updateMany({ where: { id: storyId, brandId: context.brandId }, data: { journey } }));
  } catch (error) {
    return { error: message(error) };
  }
  revalidatePath(`/showrunner/storylines/${storyId}`);
  return { error: null };
}

/** One slot's change, then Johnny's optional updates to the rest so the journey stays cohesive (Tom, 2026-12-06). */
async function changeSlot(
  storyId: string,
  index: number,
  idea: (story: { title: string; question: string; destination: string; background: string; journey: Journey }) => Promise<SlotRead | string>,
  /** Tom's own words for the episode, kept with it (null leaves them as they are). */
  input: string | null = null,
): Promise<JourneyState> {
  if (!isRowId(storyId) || !Number.isInteger(index) || index < 0 || index >= STAGES.length) return { error: "That slot was not found." };
  try {
    const context = await storyContext();
    if (!checkRateLimit(`showrunner-story:${context.actorUserId}`, 60, 60 * 60_000).allowed) return { error: "Too many this hour. Try again later." };
    const row = await withBrandDataTransaction(context, (tx) =>
      tx.showrunnerStory.findFirst({ where: { id: storyId, brandId: context.brandId }, select: { title: true, question: true, destination: true, background: true, journey: true } }),
    );
    if (!row) return { error: "That storyline is gone." };
    const story = { title: row.title, question: row.question ?? "", destination: row.destination ?? "", background: row.background ?? "", journey: parseJourney(row.journey) };
    const got = await idea(story);
    // A re-roll brings its own threads and score; Tom's own words get rated (a failed rating leaves "–").
    const read: SlotRead =
      typeof got === "string"
        ? { idea: got, ...((await rateSlots({ ...story, journey: { ...story.journey, slots: story.journey.slots.map((slot, at) => (at === index ? { ...slot, idea: got } : slot)) }, indices: [index] }).catch(() => new Map())).get(index) ?? { title: story.journey.slots[index]?.title ?? "", fit: story.journey.slots[index]?.fit ?? "", threads: [], score: null }) }
        : got;
    const journey: Journey = {
      ...story.journey,
      slots: story.journey.slots.map((slot, at) => (at === index ? { ...slot, input: input ?? slot.input, title: read.title || slot.title, fit: read.fit || slot.fit, idea: read.idea, threads: read.threads, score: read.score, suggestion: null } : slot)),
    };
    // The cohesion pass is optional: if Johnny cannot answer, the change still stands.
    const suggestions = await suggestCohesion({ ...story, journey, changed: index }).catch(() => null);
    if (suggestions) journey.slots = journey.slots.map((slot, at) => ({ ...slot, suggestion: suggestions[at] ?? slot.suggestion }));
    await withBrandDataTransaction(context, async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "ShowrunnerStory" WHERE "id" = ${storyId} FOR UPDATE`;
      await tx.showrunnerStory.updateMany({ where: { id: storyId, brandId: context.brandId }, data: { journey } });
    });
  } catch (error) {
    return { error: message(error) };
  }
  revalidatePath(`/showrunner/storylines/${storyId}`);
  return { error: null };
}

/** Tom's own words for one slot's video idea, then the cohesion pass. Form fields: idea. */
export async function saveSlotIdea(storyId: string, index: number, _state: JourneyState, data: FormData): Promise<JourneyState> {
  const typed = String(data.get("idea") ?? "").replace(/\s+/g, " ").trim().slice(0, 400);
  return changeSlot(storyId, index, async () => typed);
}

/**
 * Re-roll one slot (Tom, 2026-12-06): Johnny writes a fresh idea, NOT saved. Tom then accepts it (acceptSlotIdea),
 * re-rolls again, or cancels.
 */
export async function rerollStorySlot(storyId: string, index: number, note = "", angle = ""): Promise<{ error: string | null; read: SlotRead | null }> {
  note = String(note ?? "").trim().slice(0, 2000);
  angle = String(angle ?? "").trim().slice(0, 600);
  if (!isRowId(storyId) || !Number.isInteger(index) || index < 0 || index >= STAGES.length) return { error: "That slot was not found.", read: null };
  try {
    const context = await storyContext();
    if (!checkRateLimit(`showrunner-story:${context.actorUserId}`, 60, 60 * 60_000).allowed) return { error: "Too many this hour. Try again later.", read: null };
    const row = await withBrandDataTransaction(context, (tx) =>
      tx.showrunnerStory.findFirst({ where: { id: storyId, brandId: context.brandId }, select: { title: true, question: true, destination: true, background: true, journey: true } }),
    );
    if (!row) return { error: "That storyline is gone.", read: null };
    const read = await rerollSlot({ title: row.title, question: row.question ?? "", destination: row.destination ?? "", background: row.background ?? "", journey: parseJourney(row.journey), index, note, angle });
    return { error: null, read };
  } catch (error) {
    return { error: message(error), read: null };
  }
}

/** Improve: what holds the episode's goal score back and three fixes (Tom, 2026-12-06). Read only. */
export async function improveStorySlot(storyId: string, index: number): Promise<{ error: string | null; fixes: SlotFixes | null }> {
  if (!isRowId(storyId) || !Number.isInteger(index) || index < 0 || index >= STAGES.length) return { error: "That slot was not found.", fixes: null };
  try {
    const context = await storyContext();
    if (!checkRateLimit(`showrunner-story:${context.actorUserId}`, 60, 60 * 60_000).allowed) return { error: "Too many this hour. Try again later.", fixes: null };
    const row = await withBrandDataTransaction(context, (tx) =>
      tx.showrunnerStory.findFirst({ where: { id: storyId, brandId: context.brandId }, select: { title: true, question: true, destination: true, background: true, journey: true } }),
    );
    if (!row) return { error: "That storyline is gone.", fixes: null };
    const fixes = await suggestSlotFixes({ title: row.title, question: row.question ?? "", destination: row.destination ?? "", background: row.background ?? "", journey: parseJourney(row.journey), index });
    return { error: null, fixes };
  } catch (error) {
    return { error: message(error), fixes: null };
  }
}

/** Accept a re-rolled idea: it replaces the slot (with Tom's own words, when he gave them), then the cohesion pass. */
export async function acceptSlotIdea(storyId: string, index: number, read: SlotRead, input = ""): Promise<JourneyState> {
  const words = String(input ?? "").replace(/\r\n/g, "\n").trim().slice(0, 2000);
  const clean: SlotRead = {
    title: String(read?.title ?? "").replace(/\s+/g, " ").trim().slice(0, 100),
    fit: String(read?.fit ?? "").replace(/\s+/g, " ").trim().slice(0, 300),
    idea: String(read?.idea ?? "").replace(/\s+/g, " ").trim().slice(0, 400),
    threads: Array.isArray(read?.threads) ? read.threads.filter((one): one is Thread => (THREADS as readonly string[]).includes(one)) : [],
    score: typeof read?.score === "number" ? Math.max(0, Math.min(100, Math.round(read.score))) : null,
  };
  if (!clean.idea) return { error: "Nothing to accept." };
  return changeSlot(storyId, index, async () => clean, words || null);
}

/** Apply Johnny's suggested update to one slot (index) or to every slot that has one (null), or dismiss them all. */
export async function settleSuggestions(storyId: string, index: number | null, apply: boolean): Promise<JourneyState> {
  if (!isRowId(storyId)) return { error: "That storyline was not found." };
  try {
    const context = await storyContext();
    const row = await withBrandDataTransaction(context, (tx) =>
      tx.showrunnerStory.findFirst({ where: { id: storyId, brandId: context.brandId }, select: { title: true, question: true, destination: true, background: true, journey: true } }),
    );
    if (!row) throw new Error("That storyline is gone.");
    const journey = parseJourney(row.journey);
    const applied: number[] = [];
    journey.slots = journey.slots.map((slot, at) => {
      if (index !== null && at !== index) return slot;
      if (apply && slot.suggestion) {
        applied.push(at);
        return { ...slot, idea: slot.suggestion, suggestion: null, score: null };
      }
      return { ...slot, suggestion: null };
    });
    // Applied updates get new threads and scores (optional: "–" if Johnny cannot answer).
    const story = { title: row.title, question: row.question ?? "", destination: row.destination ?? "", background: row.background ?? "" };
    const rated = await rateSlots({ ...story, journey, indices: applied }).catch(() => new Map<number, { title: string; fit: string; threads: Thread[]; score: number | null }>());
    journey.slots = journey.slots.map((slot, at) => {
      const got = rated.get(at);
      return got ? { ...slot, ...got, title: got.title || slot.title, fit: got.fit || slot.fit } : slot;
    });
    await withBrandDataTransaction(context, async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "ShowrunnerStory" WHERE "id" = ${storyId} FOR UPDATE`;
      await tx.showrunnerStory.updateMany({ where: { id: storyId, brandId: context.brandId }, data: { journey } });
    });
  } catch (error) {
    return { error: message(error) };
  }
  revalidatePath(`/showrunner/storylines/${storyId}`);
  return { error: null };
}

/**
 * Make this video: a new video on the storyline for one slot. The slot links to it, and its Spark step opens with the
 * slot's idea in the capture box.
 */
export async function startSlotVideo(storyId: string, index: number) {
  if (!isRowId(storyId) || !Number.isInteger(index) || index < 0 || index >= STAGES.length) return;
  const context = await storyContext();
  const result = await withBrandDataTransaction(context, async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "ShowrunnerStory" WHERE "id" = ${storyId} FOR UPDATE`;
    const row = await tx.showrunnerStory.findFirst({ where: { id: storyId, brandId: context.brandId }, select: { journey: true } });
    if (!row) return null;
    const journey = parseJourney(row.journey);
    const slot = journey.slots[index];
    if (slot.planId) {
      const still = await tx.showrunnerPlan.findFirst({ where: { id: slot.planId, brandId: context.brandId }, select: { id: true } });
      if (still) return { planId: still.id, idea: slot.idea, fresh: false };
    }
    const plan = await tx.showrunnerPlan.create({
      data: { brandId: context.brandId, concept: "", versions: [], storyId, createdById: context.actorUserId },
      select: { id: true },
    });
    journey.slots[index] = { ...slot, planId: plan.id, suggestion: null };
    await tx.showrunnerStory.update({ where: { id: storyId }, data: { journey } });
    return { planId: plan.id, idea: slot.idea, fresh: true };
  });
  if (!result) return;
  revalidatePath(`/showrunner/storylines/${storyId}`);
  revalidatePath("/showrunner/editor");
  // Plan it straight away from the episode (Tom, 2026-12-06: no Concept step): Hook opens; if planning fails, the
  // Hero's journey tab shows Plan this video.
  const planned = await planSlot(context, result.planId);
  redirect(`/showrunner/video/${encodeURIComponent(result.planId)}?phase=${planned ? "hook" : "ideas"}`);
}

/** Plan this video (the video page's Hero's journey tab): plan a storyline video from its episode, then open Hook. */
export async function planSlotVideo(planId: string) {
  if (!isRowId(planId)) return;
  const context = await storyContext();
  const planned = await planSlot(context, planId);
  redirect(`/showrunner/video/${encodeURIComponent(planId)}?phase=${planned ? "hook" : "ideas"}`);
}

/** Write the video's brain dump from its episode (stage, idea, Tom's words) when it has none, then plan it. */
async function planSlot(context: BrandDataContext, planId: string): Promise<boolean> {
  const found = await withBrandDataTransaction(context, async (tx) => {
    const plan = await tx.showrunnerPlan.findFirst({ where: { id: planId, brandId: context.brandId }, select: { concept: true, storyId: true } });
    if (!plan?.storyId) return null;
    const story = await tx.showrunnerStory.findFirst({ where: { id: plan.storyId, brandId: context.brandId }, select: { title: true, journey: true } });
    if (!story) return null;
    const journey = parseJourney(story.journey);
    const at = journey.slots.findIndex((slot) => slot.planId === planId);
    if (at < 0) return plan.concept.trim() ? true : null;
    const slot = journey.slots[at];
    if (!plan.concept.trim()) {
      const concept = [`${story.title}, episode ${at + 1} (${STAGES[at].name}): ${slot.title}`, slot.idea, slot.input ? `In Tom's words: ${slot.input}` : ""]
        .filter(Boolean)
        .join("\n\n")
        .slice(0, 4000);
      await tx.showrunnerPlan.update({ where: { id: planId }, data: { concept } });
    }
    return true;
  });
  return found ? planNow(context, planId) : false;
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
