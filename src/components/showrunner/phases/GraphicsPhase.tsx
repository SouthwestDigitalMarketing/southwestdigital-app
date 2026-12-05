import type { PhaseProps } from "./types";
import { ApprovalFrame, ApprovalsProvider, ApproveButton, ApprovedCount } from "./film/Approvals";
import { graphicTiles } from "./film/items";
import { NextPhase } from "./film/NextPhase";
import { VisualPreview } from "./film/Previews";

/**
 * Phase 7: Graphics (Tom, 2026-12-05). Preview tiles of the show graphics: ripley's built ones once it has made
 * them, else the charts, diagrams and big numbers the plan calls for. Tom approves each before it is produced.
 */
export function GraphicsPhase({ ctx }: PhaseProps) {
  const { built, tiles } = graphicTiles(ctx.status?.graphics ?? null, ctx.plan);
  return (
    <section className="flex flex-col gap-3">
      {tiles.length ? (
        <ApprovalsProvider planId={ctx.planId} kind="graphics" phases={ctx.phases}>
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <p className="text-base font-semibold text-slate-900">
              <ApprovedCount keys={tiles.map((tile) => tile.key)} />
            </p>
            <p className="text-sm text-slate-500">Nothing is made until you approve</p>
          </div>
          {!built ? (
            <p className="mt-2 text-xs text-slate-500">Planned graphics. ripley draws them when it builds; the stills show here then.</p>
          ) : (
            <p className="mt-2 text-xs text-slate-500">ripley has built these. Approve the ones you like.</p>
          )}
          <ol className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-3 2xl:grid-cols-4">
            {tiles.map((tile) => (
              <li key={tile.key}>
                <ApprovalFrame id={tile.key} className="flex h-full flex-col overflow-hidden">
                  {tile.picture ? (
                    <div className="relative aspect-video bg-slate-100">
                      {/* eslint-disable-next-line @next/next/no-img-element -- a small data URL still from ripley */}
                      <img src={tile.picture} alt={`Graphic ${tile.n}`} className="h-full w-full object-cover" />
                    </div>
                  ) : (
                    <VisualPreview kind={tile.visual} headline={tile.headline} />
                  )}
                  <div className="flex flex-1 flex-col gap-1 p-2.5">
                    <p className="text-xs font-semibold text-slate-900">
                      {tile.n} · {tile.kind}
                    </p>
                    {tile.picture && tile.headline ? <p className="line-clamp-2 text-xs text-slate-700">{tile.headline}</p> : null}
                    <p className="text-[11px] text-slate-500">{tile.where}</p>
                    <div className="mt-auto pt-1 [&>button]:w-full">
                      <ApproveButton id={tile.key} />
                    </div>
                  </div>
                </ApprovalFrame>
              </li>
            ))}
          </ol>
        </ApprovalsProvider>
      ) : (
        <p className="rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-700">
          No graphics planned. Tell Johnny if a beat needs a chart, a diagram or a big number.
        </p>
      )}
      <p className="text-sm text-slate-600">Want one changed? Tap J and tell Johnny: “graphic 2 needs…”</p>
      <NextPhase planId={ctx.planId} to="animations" />
    </section>
  );
}
