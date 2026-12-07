import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { requireAppBrand } from "@/lib/brands/staff";
import { showChannelBrand } from "@/lib/showrunner/channel-brand";
import { isRowId } from "@/lib/showrunner/editorial";
import { getMoment, listStories } from "@/lib/showrunner/moment-load";
import { createBrandDataContext, withBrandDataTransaction, type BrandDataContext } from "@/lib/tenancy/context";
import { MomentTake } from "../MomentTake";

export const dynamic = "force-dynamic";

/** An empty video for a moment captured before moments had videos; reuses one if another tap got there first. */
async function giveVideo(context: BrandDataContext, momentId: string): Promise<string> {
  return withBrandDataTransaction(context, async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "ShowrunnerMoment" WHERE "id" = ${momentId} FOR UPDATE`;
    const row = await tx.showrunnerMoment.findFirstOrThrow({ where: { id: momentId, brandId: context.brandId }, select: { planId: true } });
    if (row.planId) return row.planId;
    const plan = await tx.showrunnerPlan.create({
      data: { brandId: context.brandId, concept: "", versions: [], createdById: context.actorUserId },
      select: { id: true },
    });
    await tx.showrunnerMoment.update({ where: { id: momentId }, data: { planId: plan.id } });
    return plan.id;
  });
}

/**
 * A moment opened from the Videos list. Waiting or kept for later, it opens inside a video's Spark step (Tom,
 * 2026-12-06: stay in the stepper): its own video, or, for one captured before moments had videos, a new empty video
 * it is linked to now. Only a made or dropped moment shows here, read-only. The cards link here with prefetch off, so
 * the video is made only on a real tap.
 */
export default async function MomentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isRowId(id)) notFound();
  const { brand: active, dataContext } = await requireAppBrand();
  const brand = await showChannelBrand(active);
  const context = createBrandDataContext({ brandId: brand.id, actorUserId: dataContext.actorUserId });
  const [moment, stories] = await Promise.all([getMoment(context, id), listStories(context)]);
  if (!moment) notFound();
  if (moment.decision === null || moment.decision === "later") {
    const planId = moment.planId ?? (await giveVideo(context, moment.id));
    redirect(`/showrunner/video/${encodeURIComponent(planId)}?phase=ideas`);
  }
  return (
    <div className="px-4 py-5 sm:p-8">
      <Link href="/showrunner/editor" className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-slate-600">
        <ChevronLeft size={16} aria-hidden="true" /> Videos
      </Link>
      <h1 className="mb-3 mt-1 text-xl font-semibold text-slate-900">Johnny’s take</h1>
      <MomentTake moment={moment} stories={stories} />
    </div>
  );
}
