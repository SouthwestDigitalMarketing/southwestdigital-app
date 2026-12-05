import Link from "next/link";
import { redirect } from "next/navigation";
import { requireAppBrand } from "@/lib/brands/staff";
import { showChannelBrand } from "@/lib/showrunner/channel-brand";
import { ideaConcept } from "@/lib/showrunner/ideas";
import { loadIdea } from "@/lib/showrunner/ideas-load";
import { planInstructions, planMarker } from "@/lib/showrunner/plan";
import { listPlans, loadPlan } from "@/lib/showrunner/plan-load";
import { createBrandDataContext } from "@/lib/tenancy/context";
import { ConceptForm, RefineForm } from "@/components/showrunner/PlanForms";
import { FoldText } from "@/components/showrunner/FoldText";
import { PlanView } from "@/components/showrunner/PlanView";
import { ScriptPanel } from "@/components/showrunner/ScriptPanel";
import { scriptInstructions } from "@/lib/showrunner/script";
import { deletePlan, startFilming } from "../plan/actions";
import { NewVideoSteps } from "./steps";

export const dynamic = "force-dynamic";

function one(value: string | string[] | undefined): string | null {
  return typeof value === "string" ? value : null;
}

/**
 * New video as steps (Tom, 2026-12-03: "when you press New video it already has a section for plan ... a stepper"):
 * 1 Plan (the director, or skip), 2 Settings (instructions, Full auto, Wi-Fi only), 3 Files.
 */
export default async function NewVideoPage({
  searchParams,
}: {
  searchParams: Promise<{ plan?: string | string[]; idea?: string | string[]; step?: string | string[] }>;
}) {
  const { brand, dataContext } = await requireAppBrand();
  const params = await searchParams;
  const planId = one(params.plan);
  const ideaId = one(params.idea);
  // A plan is a video on the phases page now (Tom, 2026-12-05). The Settings and Files steps (step=settings, where
  // Start filming lands) still live here.
  if (planId && one(params.step) !== "settings") redirect(`/showrunner/video/${encodeURIComponent(planId)}`);
  const channel = await showChannelBrand(brand);
  const context = createBrandDataContext({ brandId: channel.id, actorUserId: dataContext.actorUserId });
  const [saved, idea, plans] = await Promise.all([
    planId ? loadPlan(context, planId) : null,
    ideaId ? loadIdea(context, ideaId) : null,
    planId ? [] : listPlans(context),
  ]);
  const current = saved?.versions.at(-1);
  // The script rides along under the plan, so ripley knows what Tom meant to say in each clip.
  // A video filmed without a plan still carries its marker, so ripley's row links back to its phases page.
  const instructions = saved
    ? [
        current ? planInstructions(saved.id, current.plan, saved.picked) : planMarker(saved.id),
        saved.script ? scriptInstructions(saved.script) : "",
      ].filter(Boolean).join("\n").slice(0, 50000)
    : "";
  const title = current?.plan.options[Math.min(saved?.picked ?? 0, current.plan.options.length - 1)]?.title ?? null;
  const step = one(params.step) === "settings" ? "settings" : "plan";

  const planStep = saved && current ? (
    <div className="space-y-4">
      <section className="rounded-2xl border border-slate-200 bg-white p-4">
        <FoldText label="Your idea" text={saved.concept} />
        {current.plan.changed ? <p className="mt-2 rounded-xl bg-emerald-50 p-2 text-sm text-emerald-900">Johnny: {current.plan.changed}</p> : null}
        <div className="mt-3">
          <PlanView plan={current.plan} picked={saved.picked} planId={saved.id} />
        </div>
      </section>
      <ScriptPanel planId={saved.id} script={saved.script} />
      <form action={startFilming.bind(null, saved.id)}>
        <button type="submit" className="w-full rounded-xl bg-[#ff0000] px-4 py-3 text-base font-semibold text-white hover:bg-red-700">
          Use this plan · Next
        </button>
      </form>
      <RefineForm id={saved.id} />
      <div className="flex items-center justify-between text-sm">
        <Link href="/showrunner/new" className="font-semibold text-slate-600 underline">Start a different plan</Link>
        <details className="text-right">
          <summary className="cursor-pointer font-semibold text-slate-500 underline">Delete this plan</summary>
          <form action={deletePlan.bind(null, saved.id)} className="mt-2">
            <button type="submit" className="rounded-full border border-rose-300 px-4 py-2 font-semibold text-rose-700">Yes, delete it</button>
          </form>
        </details>
      </div>
    </div>
  ) : (
    <div className="space-y-4">
      {idea ? (
        <p className="rounded-xl bg-sky-50 p-3 text-sm text-sky-950">
          From your idea list. <Link href="/showrunner/ideas" className="font-semibold underline">Back to ideas</Link>
        </p>
      ) : null}
      <ConceptForm key={idea?.id ?? "blank"} ideaId={idea?.id} initialConcept={idea ? ideaConcept(idea) : undefined} />
      {plans.some((plan) => plan.versions.length > 0) ? (
        <section>
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Or pick a saved plan</h2>
          <ul className="mt-2 space-y-2">
            {plans.filter((plan) => plan.versions.length > 0).slice(0, 8).map((plan) => {
              const latest = plan.versions.at(-1)?.plan;
              const option = latest?.options[Math.min(plan.picked, latest.options.length - 1)];
              return (
                <li key={plan.id}>
                  <Link href={`/showrunner/video/${plan.id}`} className="block rounded-2xl border border-slate-200 bg-white p-3 hover:border-slate-500">
                    <span className="block font-semibold text-slate-900">{option?.title ?? plan.concept.slice(0, 80)}</span>
                    <span className="mt-0.5 block truncate text-sm text-slate-600">{plan.concept}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </div>
  );

  return (
    <div className="mx-auto max-w-2xl px-4 py-5 sm:p-8">
      <h1 className="text-2xl font-semibold text-slate-900">New video</h1>
      <NewVideoSteps
        key={`${saved?.id ?? "none"}-${step}`}
        initialStep={step}
        planned={Boolean(saved)}
        planTitle={title}
        planStep={planStep}
        initialInstructions={instructions}
        brandName={brand.name}
      />
    </div>
  );
}
