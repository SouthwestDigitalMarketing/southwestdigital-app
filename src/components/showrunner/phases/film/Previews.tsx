import type { VisualKind } from "@/lib/showrunner/plan";

/**
 * Drawings of a planned visual before ripley has made it (Graphics and Animations; Tom 2026-12-05). They show the
 * kind of panel only: no numbers or data are made up. The headline is Tom's plan text.
 */
export function VisualPreview({ kind, headline }: { kind: VisualKind | null; headline: string }) {
  return (
    <div className="relative flex aspect-video flex-col justify-between overflow-hidden rounded-t-2xl bg-[#0b1f3a] p-3 text-white">
      <p className="line-clamp-2 text-sm font-bold leading-tight">{headline}</p>
      {kind === "chart" ? (
        <div aria-hidden="true" className="flex h-1/2 items-end gap-1.5">
          {[35, 55, 45, 75, 90].map((height, at) => (
            <span key={at} className={`flex-1 rounded-t ${at === 4 ? "bg-[#ff0000]" : "bg-white/70"}`} style={{ height: `${height}%` }} />
          ))}
        </div>
      ) : kind === "diagram" ? (
        <div aria-hidden="true" className="flex items-center gap-1">
          {[0, 1, 2].map((at) => (
            <span key={at} className="contents">
              <span className={`h-8 flex-1 rounded-md border-2 ${at === 2 ? "border-[#ff0000]" : "border-white/70"}`} />
              {at < 2 ? <span className="text-white/70">→</span> : null}
            </span>
          ))}
        </div>
      ) : kind === "number" ? (
        <p aria-hidden="true" className="text-4xl font-extrabold text-[#ff0000]">#</p>
      ) : (
        <span aria-hidden="true" />
      )}
      <span className="absolute bottom-2 right-2 rounded bg-white/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide">Planned</span>
    </div>
  );
}

/**
 * The QuickBooks zoom storyboard preview: a plain stand-in page (grey rows, no data) that zooms to a red callout box
 * with the frame's label, like the bookkeepingconroe help pages. Real screens replace it once ripley captures them.
 */
export function ZoomPreview({ label, zoom }: { label: string; zoom: { scale: number; x: number; y: number } }) {
  const box = { left: Math.max(4, zoom.x - 18), top: Math.max(6, zoom.y - 8), width: 36, height: 16 };
  return (
    <div className="relative aspect-video overflow-hidden rounded-t-2xl bg-slate-100">
      <div
        aria-hidden="true"
        className="absolute inset-0 transition-transform duration-700"
        style={{ transform: `scale(${zoom.scale})`, transformOrigin: `${zoom.x}% ${zoom.y}%` }}
      >
        <div className="flex h-[12%] items-center gap-2 bg-[#2ca01c] px-3">
          <span className="h-2 w-10 rounded bg-white/80" />
          <span className="h-2 w-6 rounded bg-white/50" />
        </div>
        <div className="flex flex-col gap-[6%] p-[4%]">
          {[0, 1, 2, 3, 4].map((row) => (
            <div key={row} className="flex items-center gap-[3%]">
              <span className="h-2 w-[20%] rounded bg-slate-300" />
              <span className="h-2 w-[35%] rounded bg-slate-200" />
              <span className="ml-auto h-4 w-[14%] rounded bg-[#2ca01c]/70" />
            </div>
          ))}
        </div>
        <div
          className="absolute rounded-md border-[3px] border-[#ff0000]"
          style={{ left: `${box.left}%`, top: `${box.top}%`, width: `${box.width}%`, height: `${box.height}%` }}
        >
          <span className="absolute -top-5 left-0 whitespace-nowrap rounded bg-[#ff0000] px-1.5 text-[9px] font-bold text-white">{label}</span>
        </div>
      </div>
      <span className="absolute bottom-2 right-2 rounded bg-slate-900/70 px-1.5 py-0.5 text-[10px] font-semibold text-white">
        {zoom.scale > 1 ? `Zoom ${zoom.scale}×` : "Full screen"} · layout preview
      </span>
    </div>
  );
}
