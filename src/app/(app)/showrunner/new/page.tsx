import Link from "next/link";
import { ChevronRight, Lightbulb } from "lucide-react";
import { requireAppBrand } from "@/lib/brands/staff";
import { showChannelBrand } from "@/lib/showrunner/channel-brand";
import { planInstructions } from "@/lib/showrunner/plan";
import { loadPlan } from "@/lib/showrunner/plan-load";
import { createBrandDataContext } from "@/lib/tenancy/context";
import { SourcePicker } from "./source-picker";

export default async function NewVideoPage({ searchParams }: { searchParams: Promise<{ plan?: string | string[] }> }) {
  const { brand, dataContext } = await requireAppBrand();
  // Start filming on a plan (Tom, 2026-12-03) opens here with the plan as this video's instructions.
  const { plan: planParam } = await searchParams;
  const planId = typeof planParam === "string" ? planParam : null;
  const channel = planId ? await showChannelBrand(brand) : null;
  const saved = planId && channel
    ? await loadPlan(createBrandDataContext({ brandId: channel.id, actorUserId: dataContext.actorUserId }), planId)
    : null;
  const current = saved?.versions.at(-1)?.plan;
  const instructions = saved && current ? planInstructions(saved.id, current, saved.picked) : "";
  const title = current?.options[Math.min(saved?.picked ?? 0, current.options.length - 1)]?.title;

  return (
    <div className="p-4 sm:p-8">
      <h1 className="text-2xl font-semibold text-slate-900">New video</h1>
      {/* Plan a video first (Tom, 2026-12-03): the director sits at the top of New video, before the files. */}
      {saved && title ? (
        <p className="mt-2 rounded-xl bg-sky-50 p-3 text-sm text-sky-950">
          Plan: <Link href={`/showrunner/plan/${saved.id}`} className="font-semibold underline">{title}</Link>. It is filled in below as the instructions; Johnny follows it when he edits.
        </p>
      ) : (
        <Link
          href="/showrunner/plan"
          className="mt-3 flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 hover:border-slate-500"
        >
          <Lightbulb size={22} className="shrink-0 text-amber-500" aria-hidden="true" />
          <span className="min-w-0 flex-1">
            <span className="block font-semibold text-slate-900">Plan a video first</span>
            <span className="block text-sm text-slate-600">Get a title, opening line and key points before you film.</span>
          </span>
          <ChevronRight size={18} className="shrink-0 text-slate-400" aria-hidden="true" />
        </Link>
      )}
      <p className="mt-2 text-slate-600">First, where are the video files for {brand.name} right now?</p>
      <SourcePicker key={saved?.id ?? "blank"} initialInstructions={instructions} />
    </div>
  );
}
