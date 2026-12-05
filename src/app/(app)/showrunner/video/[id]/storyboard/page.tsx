import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { requireAppBrand } from "@/lib/brands/staff";
import { showChannelBrand } from "@/lib/showrunner/channel-brand";
import { loadVideoPhaseContext } from "@/lib/showrunner/phase-context";
import { createBrandDataContext } from "@/lib/tenancy/context";
import { PhaseShell } from "@/components/showrunner/phases/PhaseShell";
import { ApprovalFrame, ApprovalsProvider, ApproveButton, ApprovedCount, RedoButton } from "@/components/showrunner/phases/film/Approvals";
import { storyboardFrames } from "@/components/showrunner/phases/film/items";
import { ZoomPreview } from "@/components/showrunner/phases/film/Previews";

export const dynamic = "force-dynamic";

/**
 * The QuickBooks zoom storyboard, a page inside Screens (Tom, 2026-12-05): each QuickBooks moment as a frame that
 * zooms to a red callout box with a label, like the bookkeepingconroe help pages. Tom approves each frame; nothing is
 * animated until he does. Real captured screens replace the layout preview once ripley captures them.
 */
export default async function StoryboardPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { brand: active, dataContext } = await requireAppBrand();
  const brand = await showChannelBrand(active);
  const context = createBrandDataContext({ brandId: brand.id, actorUserId: dataContext.actorUserId });
  const ctx = await loadVideoPhaseContext(context, id, "screens");
  if (!ctx) notFound();
  const frames = storyboardFrames(ctx.plan, ctx.script);
  const screens = `/showrunner/video/${encodeURIComponent(ctx.planId)}?phase=screens`;

  return (
    <PhaseShell ctx={ctx}>
      <section className="flex flex-col gap-3">
        <Link href={screens} className="-ml-1 inline-flex h-10 w-fit items-center gap-0.5 pr-1 text-sm font-semibold text-slate-600 hover:text-slate-900">
          <ChevronLeft size={18} aria-hidden="true" /> Screens
        </Link>
        <h2 className="text-lg font-semibold text-slate-900">QuickBooks storyboard</h2>
        <p className="text-sm text-slate-600">
          Every video shows QuickBooks: real screens, zoomed in like our help pages. ripley captures them on the Screens step from the
          sample company. Approve each frame. Nothing is animated until you do.
        </p>
        {frames.length ? (
          <ApprovalsProvider planId={ctx.planId} kind="storyboard" phases={ctx.phases}>
            <p className="text-base font-semibold text-slate-900">
              <ApprovedCount keys={frames.map((frame) => frame.key)} />
            </p>
            <p className="mt-1 text-xs text-slate-500">
              The pictures are layout previews. ripley has not captured these screens yet; the real ones show here when it does.
            </p>
            <ol className="mt-3 flex flex-col gap-3">
              {frames.map((frame) => (
                <li key={frame.key}>
                  <ApprovalFrame id={frame.key} className="overflow-hidden">
                    <ZoomPreview label={frame.label} zoom={frame.zoom} />
                    <div className="p-3">
                      <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">{frame.beat}</p>
                      <p className="mt-0.5 font-semibold text-slate-900">
                        {frame.n}. {frame.label}
                      </p>
                      <p className="mt-0.5 text-sm text-slate-700">Screen: {frame.shot}</p>
                      <p className="mt-0.5 text-sm text-slate-700">{frame.move}</p>
                      <p className="mt-0.5 text-sm text-slate-600">Says: “{frame.says}”</p>
                      <div className="mt-3 flex flex-wrap items-start justify-end gap-2">
                        <RedoButton id={frame.key} label="Change" hint="Tap J and tell Johnny what to change in this frame." />
                        <ApproveButton id={frame.key} />
                      </div>
                    </div>
                  </ApprovalFrame>
                </li>
              ))}
            </ol>
          </ApprovalsProvider>
        ) : (
          <p className="rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-700">
            No QuickBooks moments in the plan yet. Tell Johnny which beat should show QuickBooks.
          </p>
        )}
        <Link href={screens} className="mt-2 flex h-12 items-center justify-center rounded-xl bg-slate-900 text-base font-semibold text-white hover:bg-slate-800">
          Done · back to Screens
        </Link>
      </section>
    </PhaseShell>
  );
}
