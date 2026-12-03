import type { VideoGraphic } from "@/lib/showrunner/video-status";

function clock(seconds: number): string {
  const s = Math.floor(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * The Graphics tab (Tom, 2026-12-03): every show graphic, numbered, with a still from the finished video, so Tom can
 * say "graphic 3: make it a bar chart" in Request changes.
 */
export function EpisodeGraphics({ graphics }: { graphics: VideoGraphic[] | null }) {
  if (!graphics?.length) {
    return (
      <p className="max-w-3xl rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
        No graphics yet. They show here once ripley has added the show graphics to the video.
      </p>
    );
  }
  return (
    <ol className="grid max-w-3xl gap-3 sm:grid-cols-2">
      {graphics.map((graphic) => (
        <li key={graphic.n} className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="relative aspect-video bg-slate-100">
            {graphic.picture ? (
              // eslint-disable-next-line @next/next/no-img-element -- a small data URL still from ripley
              <img src={graphic.picture} alt={`Graphic ${graphic.n}`} className="h-full w-full object-cover" />
            ) : null}
            <span className="absolute left-2 top-2 flex h-8 min-w-8 items-center justify-center rounded-full bg-[#ff0000] px-2 text-base font-bold text-white">
              {graphic.n}
            </span>
          </div>
          <div className="p-3">
            <p className="text-sm font-semibold text-slate-900">
              Graphic {graphic.n} · {graphic.kind}
            </p>
            {graphic.headline ? <p className="mt-0.5 text-sm text-slate-700">{graphic.headline}</p> : null}
            <p className="mt-0.5 text-xs text-slate-500">
              {clock(graphic.start)}–{clock(graphic.end)} in the video
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
}
