import { episodeClips, type FootageFile, type VideoClipFiles } from "@/lib/showrunner/video-status";

function size(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
  if (bytes >= 1024 ** 2) return `${Math.round(bytes / 1024 ** 2)} MB`;
  if (bytes > 0) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return "";
}

const TONE = {
  done: "text-emerald-800",
  live: "text-amber-800",
  waiting: "text-slate-400",
  failed: "text-rose-700",
} as const;

/**
 * Clips on this video (Tom, 2026-12-02): every file already on ripley (its own clips, added clips, extra footage)
 * and every clip still coming from the phone, with size and state.
 */
export function EpisodeClips({ footage, files }: { footage: FootageFile[] | null; files: VideoClipFiles | null }) {
  const clips = episodeClips(footage, files);
  if (clips.length === 0) return null;
  return (
    <section className="mt-4 max-w-3xl rounded-2xl border border-slate-200 bg-white p-4" aria-labelledby="episode-clips">
      <h2 id="episode-clips" className="text-lg font-semibold text-slate-900">
        Clips on this video <span className="text-sm font-normal text-slate-500">({clips.length})</span>
      </h2>
      <ul className="mt-3 divide-y divide-slate-100">
        {clips.map((clip, index) => (
          <li key={`${clip.name}-${index}`} className="flex items-baseline justify-between gap-3 py-2 text-sm">
            <span className="min-w-0 break-all text-slate-900">{clip.name}</span>
            <span className="shrink-0 text-right">
              <span className="text-xs text-slate-500 tabular-nums">{size(clip.bytes)}</span>{" "}
              <span className={`text-xs font-semibold ${TONE[clip.tone]}`}>{clip.label}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
