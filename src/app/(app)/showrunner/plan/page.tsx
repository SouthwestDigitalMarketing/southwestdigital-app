import Link from "next/link";
import { requireAppBrand } from "@/lib/brands/staff";
import { showChannelBrand } from "@/lib/showrunner/channel-brand";
import { ideaConcept } from "@/lib/showrunner/ideas";
import { loadIdea } from "@/lib/showrunner/ideas-load";
import { listPlans } from "@/lib/showrunner/plan-load";
import { createBrandDataContext } from "@/lib/tenancy/context";
import { ConceptForm } from "@/components/showrunner/PlanForms";

export const dynamic = "force-dynamic";

/**
 * Plan a video (Tom, 2026-12-03): a director before anything is filmed. Tom gives a rough concept; Johnny returns
 * titles, thumbnail words, the first line, beats, b-roll and the ending, aimed at the video scorecard.
 */
export default async function PlanAVideoPage({ searchParams }: { searchParams: Promise<{ idea?: string | string[] }> }) {
  const { brand: active, dataContext } = await requireAppBrand();
  const brand = await showChannelBrand(active);
  const context = createBrandDataContext({ brandId: brand.id, actorUserId: dataContext.actorUserId });
  // Plan it on an idea (Tom, 2026-12-03) opens here with the idea as the concept; the plan is linked back to it.
  const { idea: ideaParam } = await searchParams;
  const [plans, idea] = await Promise.all([listPlans(context), typeof ideaParam === "string" ? loadIdea(context, ideaParam) : null]);
  return (
    <div className="mx-auto max-w-2xl px-4 py-5 sm:p-8">
      <h1 className="text-2xl font-semibold text-slate-900">Plan a video</h1>
      <p className="mt-1 text-sm text-slate-600">Johnny turns your idea into a plan that scores well: what to say first, the key points, b-roll and the ending.</p>
      <div className="mt-4">
        {idea ? (
          <p className="mb-3 rounded-xl bg-sky-50 p-3 text-sm text-sky-950">
            From your idea list. <Link href="/showrunner/ideas" className="font-semibold underline">Back to ideas</Link>
          </p>
        ) : null}
        <ConceptForm key={idea?.id ?? "blank"} ideaId={idea?.id} initialConcept={idea ? ideaConcept(idea) : undefined} />
      </div>
      {plans.length ? (
        <section className="mt-6">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Saved plans</h2>
          <ul className="mt-2 space-y-2">
            {plans.map((plan) => {
              const current = plan.versions.at(-1)?.plan;
              const option = current?.options[Math.min(plan.picked, current.options.length - 1)];
              return (
                <li key={plan.id}>
                  <Link href={`/showrunner/plan/${plan.id}`} className="block rounded-2xl border border-slate-200 bg-white p-4 hover:border-slate-500">
                    <span className="block font-semibold text-slate-900">{option?.title ?? plan.concept.slice(0, 80)}</span>
                    <span className="mt-1 block truncate text-sm text-slate-600">{plan.concept}</span>
                    <span className="mt-1 block text-xs text-slate-500">
                      {plan.startedAt ? "Filming started · " : ""}
                      {plan.updatedAt.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/Chicago" })}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
