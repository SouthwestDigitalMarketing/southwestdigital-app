import { notFound } from "next/navigation";
import { requireAppBrand } from "@/lib/brands/staff";
import { showChannelBrand } from "@/lib/showrunner/channel-brand";
import { loadPlan } from "@/lib/showrunner/plan-load";
import { createBrandDataContext } from "@/lib/tenancy/context";
import { BeatCards } from "@/components/showrunner/BeatCards";

export const dynamic = "force-dynamic";

/** Film beat by beat (Tom, 2026-12-03): one part of the script at a time, big enough to read at arm's length. */
export default async function ScriptPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { brand: active, dataContext } = await requireAppBrand();
  const brand = await showChannelBrand(active);
  const saved = await loadPlan(createBrandDataContext({ brandId: brand.id, actorUserId: dataContext.actorUserId }), id);
  if (!saved?.script) notFound();
  return <BeatCards planId={saved.id} parts={saved.script.parts} />;
}
