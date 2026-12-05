import { Play } from "lucide-react";
import { EditorAvatar } from "@/components/showrunner/EditorsRoom";
import { changeStatusLabel, youtubeVisibilityLabel, type EditorReview } from "@/lib/showrunner/video-status";
import { AskJohnny, AutoRefresh } from "./ship/ShipClient";
import { Card, Empty, GoLink, SoftLink, Thumb, clock, phaseHref } from "./ship/ui";
import type { PhaseProps } from "./types";

const KIND_LABELS: Record<string, string> = {
  problem: "Problem",
  cut: "Cut",
  move: "Move",
  tighten: "Tighten",
  add: "Add",
  packaging: "Title / thumbnail",
  keep: "Keep",
};

const ROLES: Record<string, string> = { Claude: "Story editor", ChatGPT: "Cutting editor", Gemini: "Fresh eyes" };

/**
 * Phase: Review (Tom, 2026-12-05). The cut, then the editors' notes, read-only. Changes go through Johnny (his sheet
 * replaces Request changes and Talk to the editors here). Looks good moves on to Publish.
 */
export function ReviewPhase({ ctx }: PhaseProps) {
  const status = ctx.status;
  const video = ctx.video;
  if (!status || !video || !video.url) {
    return (
      <Empty
        title="Nothing to review yet"
        action={<SoftLink href={phaseHref(ctx.planId, "build")}>See the build</SoftLink>}
      >
        <p>The cut shows up here when ripley finishes the build and the editors have watched it.</p>
      </Empty>
    );
  }

  const length = video.details?.lengthSeconds;
  const visibility = youtubeVisibilityLabel(video.visibility ?? null, true);
  const change = changeStatusLabel(status.changes, Boolean(status.changeRequestedAt));
  const changeWorking = Boolean(status.changeRequestedAt) || ["queued", "planning", "rebuilding", "uploading"].includes(status.changes?.state ?? "");
  const editorsWorking = Boolean(status.editorsRequestedAt);
  const editors = (status.editors?.editors ?? []).filter((editor) => editor.state !== "off");
  const notes = editors.reduce((sum, editor) => sum + (editor.state === "done" ? editor.notes.length : 0), 0);
  // What Johnny's sheet opens with: the editors' notes, so Tom only says which to fix (the route keeps 4,000 characters).
  const fixThese = notes
    ? ["Fix these editors' notes:", ...editors.flatMap((editor) => (editor.state === "done" ? editor.notes.map((note) => `- ${editor.name}${note.at ? ` at ${note.at}` : ""}: ${note.text}`) : []))]
        .join("\n")
        .slice(0, 3800)
    : undefined;

  return (
    <div className="space-y-4">
      <AutoRefresh on={changeWorking || editorsWorking} every={8_000} />
      <Card>
        <a href={video.url} target="_blank" rel="noopener" className="block" aria-label="Watch the cut on YouTube">
          <Thumb src={video.thumbnail} empty="No thumbnail yet">
            <span className="absolute inset-0 flex items-center justify-center">
              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-black/60 text-white">
                <Play size={26} aria-hidden="true" />
              </span>
            </span>
            {length ? (
              <span className="absolute bottom-2 right-2 rounded bg-black/75 px-1.5 py-0.5 text-xs font-semibold tabular-nums text-white">
                {clock(length)}
              </span>
            ) : null}
          </Thumb>
        </a>
        <p className="mt-2 text-sm text-slate-600">
          {visibility}
          {status.review ? " · The scores at the top are real now: read from the finished cut." : " · Scores turn real once ripley reviews the cut."}
        </p>
        {change ? (
          <p className={`mt-2 rounded-xl p-3 text-sm ${status.changes?.state === "error" ? "bg-rose-50 text-rose-800" : "bg-slate-50 text-slate-700"}`}>
            <span className="font-semibold">Your last change: </span>
            {change}
          </p>
        ) : null}
      </Card>

      <Card>
        <h2 className="text-base font-semibold text-slate-900">Editors&rsquo; notes</h2>
        {editorsWorking ? <p className="mt-1 text-sm text-slate-600">The editors are on it. About 2 minutes; this page updates by itself.</p> : null}
        {editors.length === 0 ? (
          <p className="mt-1 text-sm text-slate-600">No editors&rsquo; notes yet. They run after the video is built.</p>
        ) : (
          <ul className="mt-3 space-y-4">
            {editors.map((editor) => (
              <EditorNotes key={editor.name} editor={editor} />
            ))}
          </ul>
        )}
      </Card>

      <div className="space-y-2">
        <AskJohnny planId={ctx.planId} phase={ctx.phase} label={notes ? "Ask Johnny to fix these" : "Ask Johnny for a change"} startText={fixThese} />
        <GoLink href={phaseHref(ctx.planId, "publish")}>Looks good · Publish</GoLink>
      </div>
    </div>
  );
}

function EditorNotes({ editor }: { editor: EditorReview }) {
  return (
    <li>
      <div className="flex items-center gap-3">
        <EditorAvatar name={editor.name} size={36} />
        <div className="min-w-0 flex-1">
          <p className="font-semibold leading-tight text-slate-900">{editor.name}</p>
          <p className="truncate text-xs text-slate-500">{ROLES[editor.name] ?? editor.model}</p>
        </div>
        {editor.score !== null ? <span className="font-bold tabular-nums text-slate-900">{editor.score}/100</span> : null}
      </div>
      {editor.state === "error" ? <p className="mt-2 text-sm text-rose-700">This editor could not finish: {editor.message}</p> : null}
      {editor.summary ? <p className="mt-2 text-sm font-medium text-slate-800">{editor.summary}</p> : null}
      {editor.notes.length ? (
        <ol className="mt-2 space-y-1.5">
          {editor.notes.map((note, index) => (
            <li key={index} className="rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-800">
              <span className="mr-1.5 text-xs font-bold uppercase tracking-wide text-[#d6141b]">
                {KIND_LABELS[note.kind] ?? note.kind}
                {note.at ? ` · ${note.at}` : ""}
              </span>
              {note.text}
            </li>
          ))}
        </ol>
      ) : null}
    </li>
  );
}
