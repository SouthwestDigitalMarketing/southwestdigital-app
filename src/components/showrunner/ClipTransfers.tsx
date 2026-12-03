import { clipShare, clipStatusLabel, displayClips, type VideoClipFiles } from "@/lib/showrunner/video-status";

/** Every clip in a phone send, with how much has arrived on ripley. */
export function ClipTransfers({ files }: { files: VideoClipFiles | null | undefined }) {
  const clips = displayClips(files ?? null);
  if (clips.length === 0 || !files) return null;
  return (
    <ol className="mt-3 space-y-2">
      {clips.map((clip, index) => {
        const share = clipShare(clip);
        const pct = Math.floor(100 * share);
        const live = clip.state === "sending" || clip.state === "paused";
        return (
          <li key={clip.name ?? `clip-${index + 1}`}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 truncate font-medium text-slate-900">
                {clip.name ?? `Clip ${index + 1} of ${files.expected}`}
              </span>
              <span
                className={`shrink-0 text-xs font-semibold ${
                  clip.state === "failed"
                    ? "text-rose-700"
                    : clip.state === "waiting"
                      ? "text-slate-400"
                      : live
                        ? "text-amber-800"
                        : "text-emerald-800"
                }`}
              >
                {clipStatusLabel(clip)}
              </span>
            </div>
            <div className="progress-track mt-1 h-1.5 rounded-full bg-slate-200">
              <div
                className={`h-1.5 rounded-full ${clip.state === "failed" ? "bg-rose-600" : "progress-fill bg-slate-900"}`}
                style={{ width: `${pct}%` }}
              />
            </div>
          </li>
        );
      })}
    </ol>
  );
}
