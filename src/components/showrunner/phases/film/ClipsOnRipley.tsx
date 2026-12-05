import type { VideoCard } from "@/components/showrunner/VideosInProgress";
import type { FootageFile, VideoClip } from "@/lib/showrunner/video-status";

function size(bytes: number): string {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`;
  if (bytes >= 1e6) return `${Math.round(bytes / 1e6)} MB`;
  return `${Math.max(1, Math.round(bytes / 1e3))} KB`;
}

const CLIP_STATE: Record<VideoClip["state"], string> = {
  sending: "sending",
  paused: "paused",
  received: "on ripley",
  reused: "on ripley",
  failed: "failed",
  waiting: "waiting to send",
};

/** The clips ripley has for this video (status.footage) and any the phone is still sending, as ripley reports them. */
export function ClipsOnRipley({ video, footage }: { video: VideoCard | null; footage: FootageFile[] | null }) {
  const sending = (video?.files?.clips ?? []).filter((clip) => clip.state !== "received" && clip.state !== "reused");
  const files = footage ?? [];
  if (!files.length && !sending.length) return null;
  return (
    <details className="rounded-2xl border border-slate-200 bg-white p-3 text-sm">
      <summary className="flex min-h-10 cursor-pointer items-center font-semibold text-slate-800">
        Clips on ripley: {files.length}
        {sending.length ? ` · ${sending.length} still coming` : ""}
      </summary>
      <ul className="mt-2 flex flex-col gap-1">
        {files.map((file) => (
          <li key={file.name} className="flex justify-between gap-3">
            <span className="min-w-0 truncate text-slate-700">{file.name}</span>
            <span className="shrink-0 tabular-nums text-slate-500">{size(file.bytes)}</span>
          </li>
        ))}
        {sending.map((clip, at) => (
          <li key={`sending-${at}`} className="flex justify-between gap-3">
            <span className="min-w-0 truncate text-slate-700">{clip.name ?? `Clip ${at + 1}`}</span>
            <span className={`shrink-0 ${clip.state === "failed" ? "text-rose-700" : "text-amber-700"}`}>{CLIP_STATE[clip.state]}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}
