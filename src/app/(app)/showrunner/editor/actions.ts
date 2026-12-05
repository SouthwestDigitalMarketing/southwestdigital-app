"use server";

import { revalidatePath } from "next/cache";
import { requireStaffBrandOrThrow } from "@/lib/brands/staff";
import { showChannelBrand } from "@/lib/showrunner/channel-brand";
import { createBrandDataContext, withBrandDataTransaction } from "@/lib/tenancy/context";

import { writeLocalFinish, writeLocalTeaser, writeLocalThumbnail, writeLocalTitleScreen, writeLocalVisibility } from "@/lib/showrunner/finish";

/** The video phases page (/showrunner/video/[planId]) shows the same ripley row as the old episode page. */
const VIDEO_PAGE = "/showrunner/video/[id]";

/** Run review (Tom, 2026-11-25): ripley picks the request up within a minute and sends back a new scorecard. */
export async function requestReview(batch: string) {
  if (!/^[A-Za-z0-9-]{1,60}$/.test(batch)) throw new Error("Not a video.");
  const { brand: active, dataContext } = await requireStaffBrandOrThrow();
  const brand = await showChannelBrand(active);
  await withBrandDataTransaction(createBrandDataContext({ brandId: brand.id, actorUserId: dataContext.actorUserId }), (tx) =>
    tx.showrunnerVideoStatus.updateMany({ where: { brandId: brand.id, batch }, data: { reviewRequestedAt: new Date() } }),
  );
  revalidatePath(`/showrunner/editor/${batch}`);
  revalidatePath(VIDEO_PAGE, "page");
}

/** Run editors (Tom, 2026-12-04): ripley's AI editors review the cut again. */
export async function requestEditors(batch: string) {
  if (!/^[A-Za-z0-9-]{1,60}$/.test(batch)) throw new Error("Not a video.");
  const { brand: active, dataContext } = await requireStaffBrandOrThrow();
  const brand = await showChannelBrand(active);
  await withBrandDataTransaction(createBrandDataContext({ brandId: brand.id, actorUserId: dataContext.actorUserId }), (tx) =>
    tx.showrunnerVideoStatus.updateMany({ where: { brandId: brand.id, batch }, data: { editorsRequestedAt: new Date() } }),
  );
  revalidatePath(`/showrunner/editor/${batch}`);
  revalidatePath(VIDEO_PAGE, "page");
}

/** Talk to the editors (Tom, 2026-12-04): each replies and revises its notes on ripley. */
export async function askEditors(batch: string, message: string) {
  if (!/^[A-Za-z0-9-]{1,60}$/.test(batch)) throw new Error("Not a video.");
  const text = String(message ?? "").trim().slice(0, 20000);
  if (!text) throw new Error("Say something to the editors.");
  const { brand: active, dataContext } = await requireStaffBrandOrThrow();
  const brand = await showChannelBrand(active);
  await withBrandDataTransaction(createBrandDataContext({ brandId: brand.id, actorUserId: dataContext.actorUserId }), (tx) =>
    tx.showrunnerVideoStatus.updateMany({ where: { brandId: brand.id, batch }, data: { editorsAsk: text, editorsRequestedAt: new Date() } }),
  );
  revalidatePath(`/showrunner/editor/${batch}`);
  revalidatePath(VIDEO_PAGE, "page");
}

/** Finish (Tom, 2026-11-27): tell ripley to build the waiting video. Optional note goes to Johnny. */
export async function requestFinish(data: FormData) {
  const batch = String(data.get("batch") ?? "");
  const note = String(data.get("note") ?? "").trim().slice(0, 50000);
  if (!/^[A-Za-z0-9-]{1,60}$/.test(batch)) throw new Error("Not a video.");
  const { brand: active, dataContext } = await requireStaffBrandOrThrow();
  const brand = await showChannelBrand(active);
  await withBrandDataTransaction(createBrandDataContext({ brandId: brand.id, actorUserId: dataContext.actorUserId }), (tx) =>
    tx.showrunnerVideoStatus.updateMany({
      where: { brandId: brand.id, batch },
      data: { finishRequestedAt: new Date(), finishNote: note || null },
    }),
  );
  await writeLocalFinish(batch, note);
  revalidatePath(`/showrunner/editor/${batch}`);
  revalidatePath(VIDEO_PAGE, "page");
  revalidatePath(`/showrunner/production/${batch}`);
}

/** Use this thumbnail text (Tom, 2026-11-27): remake the picture; the encode keeps running. */
export async function requestThumbnailText(data: FormData) {
  const batch = String(data.get("batch") ?? "");
  const custom = String(data.get("custom") ?? "").trim();
  const picked = String(data.get("text") ?? "").trim();
  const text = (custom || picked).slice(0, 60);
  if (!/^[A-Za-z0-9-]{1,60}$/.test(batch)) throw new Error("Not a video.");
  if (!text) throw new Error("Pick thumbnail words, or type your own.");
  const { brand: active, dataContext } = await requireStaffBrandOrThrow();
  const brand = await showChannelBrand(active);
  await withBrandDataTransaction(createBrandDataContext({ brandId: brand.id, actorUserId: dataContext.actorUserId }), (tx) =>
    tx.showrunnerVideoStatus.updateMany({
      where: { brandId: brand.id, batch },
      data: { thumbnailRequestedAt: new Date(), thumbnailRequestText: text, thumbnailBusy: true, thumbnailText: text },
    }),
  );
  await writeLocalThumbnail(batch, text);
  revalidatePath(`/showrunner/editor/${batch}`);
  revalidatePath(VIDEO_PAGE, "page");
  revalidatePath(`/showrunner/production/${batch}`);
  revalidatePath("/showrunner");
}

/** Teaser before the title (Tom, 2026-11-27): off, or this stretch of the transcript. */
export async function requestTeaser(data: FormData) {
  const batch = String(data.get("batch") ?? "");
  const wantedRaw = String(data.get("wanted") ?? "");
  const off = wantedRaw === "false";
  const start = Number(data.get("start"));
  const end = Number(data.get("end"));
  const hasSpan = Number.isFinite(start) && Number.isFinite(end) && end > start;
  if (!/^[A-Za-z0-9-]{1,60}$/.test(batch)) throw new Error("Not a video.");
  if (!off && !hasSpan && wantedRaw !== "true") {
    throw new Error("Highlight a stretch of the transcript.");
  }
  const request = off
    ? ({ wanted: false } as const)
    : hasSpan
      ? ({ wanted: true, start, end } as const)
      : ({ wanted: true } as const);
  const { brand: active, dataContext } = await requireStaffBrandOrThrow();
  const brand = await showChannelBrand(active);
  await withBrandDataTransaction(createBrandDataContext({ brandId: brand.id, actorUserId: dataContext.actorUserId }), async (tx) => {
    const row = await tx.showrunnerVideoStatus.findFirst({
      where: { brandId: brand.id, batch },
      select: { teaser: true },
    });
    const previous = row?.teaser && typeof row.teaser === "object" ? (row.teaser as Record<string, unknown>) : {};
    await tx.showrunnerVideoStatus.updateMany({
      where: { brandId: brand.id, batch },
      data: {
        teaserRequestedAt: new Date(),
        teaserRequest: request,
        teaserBusy: true,
        teaser: off
          ? { ...previous, wanted: false }
          : hasSpan
            ? { ...previous, wanted: true, start, end }
            : { ...previous, wanted: true },
      },
    });
  });
  await writeLocalTeaser(batch, request);
  revalidatePath(`/showrunner/editor/${batch}`);
  revalidatePath(VIDEO_PAGE, "page");
  revalidatePath(`/showrunner/production/${batch}`);
  revalidatePath("/showrunner");
}

/** Change YouTube privacy (Tom, 2026-11-27): private until he okays public. */
export async function requestVisibility(data: FormData) {
  const batch = String(data.get("batch") ?? "");
  const visibility = String(data.get("visibility") ?? "");
  if (!/^[A-Za-z0-9-]{1,60}$/.test(batch)) throw new Error("Not a video.");
  if (visibility !== "private" && visibility !== "unlisted" && visibility !== "public") {
    throw new Error("Choose private, unlisted, or public.");
  }
  const { brand: active, dataContext } = await requireStaffBrandOrThrow();
  const brand = await showChannelBrand(active);
  await withBrandDataTransaction(createBrandDataContext({ brandId: brand.id, actorUserId: dataContext.actorUserId }), (tx) =>
    tx.showrunnerVideoStatus.updateMany({
      where: { brandId: brand.id, batch },
      data: {
        visibilityRequestedAt: new Date(),
        visibilityRequest: visibility,
        visibilityBusy: true,
        visibility,
      },
    }),
  );
  await writeLocalVisibility(batch, visibility);
  revalidatePath(`/showrunner/editor/${batch}`);
  revalidatePath(VIDEO_PAGE, "page");
  revalidatePath(`/showrunner/production/${batch}`);
  revalidatePath("/showrunner");
}

/** Approve the open-card still (Tom, 2026-11-28). Ripley recuts the show; stays private. */
export async function approveTitleScreen(data: FormData) {
  const batch = String(data.get("batch") ?? "");
  if (!/^[A-Za-z0-9-]{1,60}$/.test(batch)) throw new Error("Not a video.");
  const { brand: active, dataContext } = await requireStaffBrandOrThrow();
  const brand = await showChannelBrand(active);
  await withBrandDataTransaction(createBrandDataContext({ brandId: brand.id, actorUserId: dataContext.actorUserId }), (tx) =>
    tx.showrunnerVideoStatus.updateMany({
      where: { brandId: brand.id, batch },
      data: {
        titleScreenApprovedAt: new Date(),
        titleScreenRecutRequestedAt: new Date(),
        titleScreenBusy: true,
      },
    }),
  );
  await writeLocalTitleScreen(batch);
  revalidatePath(`/showrunner/editor/${batch}`);
  revalidatePath(VIDEO_PAGE, "page");
  revalidatePath(`/showrunner/production/${batch}`);
  revalidatePath("/showrunner");
}

/** More coming / Go ahead (Tom, 2026-11-30): ripley holds before the render until more clips, or carries on. */
export async function requestHold(data: FormData) {
  const batch = String(data.get("batch") ?? "");
  const held = String(data.get("held") ?? "") === "1";
  if (!/^[A-Za-z0-9-]{1,60}$/.test(batch)) throw new Error("Not a video.");
  const { brand: active, dataContext } = await requireStaffBrandOrThrow();
  const brand = await showChannelBrand(active);
  await withBrandDataTransaction(createBrandDataContext({ brandId: brand.id, actorUserId: dataContext.actorUserId }), (tx) =>
    tx.showrunnerVideoStatus.updateMany({ where: { brandId: brand.id, batch }, data: { held, holdRequestedAt: new Date() } }),
  );
  revalidatePath(`/showrunner/editor/${batch}`);
  revalidatePath(VIDEO_PAGE, "page");
  revalidatePath(`/showrunner/production/${batch}`);
  revalidatePath("/showrunner");
}

/**
 * Instructions and Full auto from the episode page (Tom, 2026-12-02), at any stage before publish, including
 * while the phone is still sending. Ripley picks them up within a minute (showrunner_review.py --requests).
 */
export async function saveVideoSettings(data: FormData) {
  const batch = String(data.get("batch") ?? "");
  if (!/^[A-Za-z0-9-]{1,60}$/.test(batch)) throw new Error("Not a video.");
  const instructions = String(data.get("instructions") ?? "").trim().slice(0, 50000);
  const fullAuto = String(data.get("fullAuto") ?? "") === "1";
  const { brand: active, dataContext } = await requireStaffBrandOrThrow();
  const brand = await showChannelBrand(active);
  await withBrandDataTransaction(createBrandDataContext({ brandId: brand.id, actorUserId: dataContext.actorUserId }), (tx) =>
    tx.showrunnerVideoStatus.updateMany({
      where: { brandId: brand.id, batch, url: null },
      data: { instructions: instructions || null, fullAuto, settingsRequestedAt: new Date() },
    }),
  );
  revalidatePath(`/showrunner/editor/${batch}`);
  revalidatePath(VIDEO_PAGE, "page");
  revalidatePath("/showrunner");
}

/**
 * Original audio from the episode page (Tom, 2026-12-02): the camera sound as recorded, no voice clean-up. At any
 * stage, published too. Ripley writes it into the video's gate.json (showrunner_review.py --requests); it applies from
 * the next build or rebuild, and an idle video is not rebuilt for it alone.
 */
export async function saveOriginalAudio(data: FormData) {
  const batch = String(data.get("batch") ?? "");
  if (!/^[A-Za-z0-9-]{1,60}$/.test(batch)) throw new Error("Not a video.");
  const originalAudio = String(data.get("originalAudio") ?? "") === "1";
  const { brand: active, dataContext } = await requireStaffBrandOrThrow();
  const brand = await showChannelBrand(active);
  await withBrandDataTransaction(createBrandDataContext({ brandId: brand.id, actorUserId: dataContext.actorUserId }), (tx) =>
    tx.showrunnerVideoStatus.updateMany({
      where: { brandId: brand.id, batch },
      data: { originalAudio, settingsRequestedAt: new Date() },
    }),
  );
  revalidatePath(`/showrunner/editor/${batch}`);
  revalidatePath(VIDEO_PAGE, "page");
  revalidatePath("/showrunner");
}

/**
 * Request changes (Tom, 2026-12-02): after watching the upload, Tom types or dictates what to change. Ripley picks it
 * up within a minute (showrunner_review.py --requests), Johnny works out what to redo, and the autopilot uploads a new
 * private video.
 */
export async function requestChanges(data: FormData) {
  const batch = String(data.get("batch") ?? "");
  if (!/^[A-Za-z0-9-]{1,60}$/.test(batch)) throw new Error("Not a video.");
  const text = String(data.get("changes") ?? "").trim().slice(0, 50000);
  if (!text) throw new Error("Say what to change.");
  const { brand: active, dataContext } = await requireStaffBrandOrThrow();
  const brand = await showChannelBrand(active);
  await withBrandDataTransaction(createBrandDataContext({ brandId: brand.id, actorUserId: dataContext.actorUserId }), (tx) =>
    tx.showrunnerVideoStatus.updateMany({
      where: { brandId: brand.id, batch },
      data: { changeRequest: text, changeRequestedAt: new Date() },
    }),
  );
  revalidatePath(`/showrunner/editor/${batch}`);
  revalidatePath(VIDEO_PAGE, "page");
  revalidatePath("/showrunner");
}
