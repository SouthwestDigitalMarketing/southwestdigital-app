import { requireAppBrand } from "@/lib/brands/staff";
import { showChannelBrand } from "@/lib/showrunner/channel-brand";
import { listIdeas } from "@/lib/showrunner/ideas-load";
import { createBrandDataContext } from "@/lib/tenancy/context";
import { IdeasBoard } from "@/components/showrunner/IdeasBoard";

export const dynamic = "force-dynamic";

/** Ideas (Tom, 2026-12-03): keep every video idea so it is not forgotten; star the ones to do first. */
export default async function IdeasPage() {
  const { brand: active, dataContext } = await requireAppBrand();
  const brand = await showChannelBrand(active);
  const ideas = await listIdeas(createBrandDataContext({ brandId: brand.id, actorUserId: dataContext.actorUserId }));
  return (
    <div className="mx-auto max-w-2xl px-4 py-5 sm:p-8">
      <h1 className="text-2xl font-semibold text-slate-900">Ideas</h1>
      <p className="mt-1 text-sm text-slate-600">Keep every video idea here. Star the ones you like best; they stay on top.</p>
      <IdeasBoard initial={ideas} />
    </div>
  );
}
