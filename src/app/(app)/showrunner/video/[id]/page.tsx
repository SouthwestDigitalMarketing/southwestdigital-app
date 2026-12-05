import { notFound } from "next/navigation";
import { requireAppBrand } from "@/lib/brands/staff";
import { showChannelBrand } from "@/lib/showrunner/channel-brand";
import { loadVideoPhaseContext } from "@/lib/showrunner/phase-context";
import { createBrandDataContext } from "@/lib/tenancy/context";
import { PhaseShell } from "@/components/showrunner/phases/PhaseShell";
import { PHASE_COMPONENTS } from "@/components/showrunner/phases/registry";

export const dynamic = "force-dynamic";

/**
 * One video, phase by phase (Tom, 2026-12-05, approved prototype): Ideas · Idea · Hook · Script · Beats · B-roll ·
 * Screens · Graphics · Animations · Build · Review · Publish · Results. The id is the ShowrunnerPlan id; ?phase= picks the
 * screen (default: the first phase not done).
 */
export default async function VideoPhasePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ phase?: string | string[] }>;
}) {
  const { id } = await params;
  const { phase } = await searchParams;
  const { brand: active, dataContext } = await requireAppBrand();
  const brand = await showChannelBrand(active);
  const context = createBrandDataContext({ brandId: brand.id, actorUserId: dataContext.actorUserId });
  const ctx = await loadVideoPhaseContext(context, id, typeof phase === "string" ? phase : null);
  if (!ctx) notFound();
  const Phase = PHASE_COMPONENTS[ctx.phase];
  return (
    <PhaseShell ctx={ctx}>
      <Phase ctx={ctx} />
    </PhaseShell>
  );
}
