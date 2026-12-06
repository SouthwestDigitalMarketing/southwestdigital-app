import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { requireAppBrand } from "@/lib/brands/staff";
import { showChannelBrand } from "@/lib/showrunner/channel-brand";
import { isRowId } from "@/lib/showrunner/editorial";
import { getMoment, listStories } from "@/lib/showrunner/moment-load";
import { createBrandDataContext } from "@/lib/tenancy/context";
import { MomentTake } from "../MomentTake";

export const dynamic = "force-dynamic";

/**
 * Johnny's take on one moment, for moments opened from the Videos page lists (Waiting on you, Kept for later). A moment
 * still waiting inside its video opens that video's Spark step instead (Tom, 2026-12-06: stay in the stepper).
 */
export default async function MomentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isRowId(id)) notFound();
  const { brand: active, dataContext } = await requireAppBrand();
  const brand = await showChannelBrand(active);
  const context = createBrandDataContext({ brandId: brand.id, actorUserId: dataContext.actorUserId });
  const [moment, stories] = await Promise.all([getMoment(context, id), listStories(context)]);
  if (!moment) notFound();
  if (moment.planId && moment.decision === null) redirect(`/showrunner/video/${encodeURIComponent(moment.planId)}?phase=ideas`);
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
