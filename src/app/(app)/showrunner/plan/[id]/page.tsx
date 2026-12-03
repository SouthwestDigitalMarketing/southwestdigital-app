import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, Clapperboard } from "lucide-react";
import { requireAppBrand } from "@/lib/brands/staff";
import { showChannelBrand } from "@/lib/showrunner/channel-brand";
import { loadPlan } from "@/lib/showrunner/plan-load";
import { createBrandDataContext } from "@/lib/tenancy/context";
import { PlanView } from "@/components/showrunner/PlanView";
import { RefineForm } from "@/components/showrunner/PlanForms";
import { deletePlan, startFilming } from "../actions";

export const dynamic = "force-dynamic";

/** One plan: read it, change it by chat, then Start filming carries it into New video. */
export default async function PlanPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { brand: active, dataContext } = await requireAppBrand();
  const brand = await showChannelBrand(active);
  const saved = await loadPlan(createBrandDataContext({ brandId: brand.id, actorUserId: dataContext.actorUserId }), id);
  const current = saved?.versions.at(-1);
  if (!saved || !current) notFound();
  const asks = saved.versions.filter((version) => version.ask);
  return (
    <div className="mx-auto max-w-2xl px-4 py-5 sm:p-8">
      <Link href="/showrunner/plan" className="inline-flex items-center gap-1 text-sm font-semibold text-slate-600">
        <ChevronLeft size={16} aria-hidden="true" /> All plans
      </Link>
      <section className="mt-3 rounded-2xl border border-slate-200 bg-white p-4">
        <h1 className="text-lg font-semibold text-slate-900">Your plan</h1>
        <p className="mt-1 text-sm text-slate-600">&ldquo;{saved.concept}&rdquo;</p>
        {current.plan.changed ? <p className="mt-2 rounded-xl bg-emerald-50 p-2 text-sm text-emerald-900">Johnny: {current.plan.changed}</p> : null}
        <div className="mt-3">
          <PlanView plan={current.plan} picked={saved.picked} planId={saved.id} />
        </div>
      </section>
      <form action={startFilming.bind(null, saved.id)} className="mt-4">
        <button type="submit" className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#ff0000] px-4 py-3 text-base font-semibold text-white hover:bg-red-700">
          <Clapperboard size={18} aria-hidden="true" /> Start filming
        </button>
        <p className="mt-1 text-center text-xs text-slate-500">
          {saved.startedAt ? "Already started once. " : ""}Opens New video with this plan as the instructions.
        </p>
      </form>
      <div className="mt-4">
        <RefineForm id={saved.id} />
      </div>
      {asks.length ? (
        <section className="mt-4 rounded-2xl border border-slate-200 bg-white p-4">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">What you asked</h2>
          <ol className="mt-2 space-y-2 text-sm">
            {asks.map((version) => (
              <li key={version.at}>
                <p className="text-slate-900">&ldquo;{version.ask}&rdquo;</p>
                {version.plan.changed ? <p className="text-slate-600">Johnny: {version.plan.changed}</p> : null}
              </li>
            ))}
          </ol>
        </section>
      ) : null}
      <details className="mt-6 text-center text-sm text-slate-500">
        <summary className="cursor-pointer font-semibold underline">Delete this plan</summary>
        <form action={deletePlan.bind(null, saved.id)} className="mt-2">
          <button type="submit" className="rounded-full border border-rose-300 px-4 py-2 font-semibold text-rose-700">Yes, delete it</button>
        </form>
      </details>
    </div>
  );
}
