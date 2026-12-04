"use client";

import { useState, useTransition } from "react";
import { Check, Copy } from "lucide-react";
import { requestChanges, requestEditors } from "@/app/(app)/showrunner/editor/actions";
import type { EditorReview, TranscriptCue, VideoEditors } from "@/lib/showrunner/video-status";

const KIND_LABELS: Record<string, string> = {
  problem: "Problem",
  cut: "Cut",
  move: "Move",
  tighten: "Tighten",
  add: "Add",
  packaging: "Title / thumbnail",
  keep: "Keep",
};

function clock(seconds: number): string {
  const s = Math.floor(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** The transcript as plain text with times, for pasting into any AI (Tom, 2026-12-04). */
export function transcriptText(transcript: string | null, cues: TranscriptCue[] | null): string {
  if (cues?.length) return cues.map((cue) => `[${clock(cue.start)}] ${cue.text}`).join("\n");
  return transcript ?? "";
}

export function CopyTranscript({ transcript, cues }: { transcript: string | null; cues: TranscriptCue[] | null }) {
  const [copied, setCopied] = useState(false);
  const text = transcriptText(transcript, cues);
  if (!text) return null;
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          window.setTimeout(() => setCopied(false), 2000);
        } catch {
          setCopied(false);
        }
      }}
      className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700"
    >
      {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
      {copied ? "Copied" : "Copy transcript"}
    </button>
  );
}

/**
 * The editors' room (Tom, 2026-12-04): Claude, ChatGPT and (once it has a key) Grok each review the cut on their
 * own. Tom ticks the notes he agrees with and Apply sends them as one change request.
 */
export function EditorsRoom({
  batch,
  editors,
  requested,
  canChange,
  transcript,
  cues,
}: {
  batch: string;
  editors: VideoEditors | null;
  requested: boolean;
  canChange: boolean;
  transcript: string | null;
  cues: TranscriptCue[] | null;
}) {
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const done = editors?.editors.filter((editor) => editor.state === "done") ?? [];

  function toggle(key: string) {
    const next = new Set(picked);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setPicked(next);
  }

  function apply() {
    const lines = done.flatMap((editor) =>
      editor.notes.flatMap((note, index) =>
        picked.has(`${editor.name}-${index}`) ? [`- ${note.at ? `At ${note.at}: ` : ""}${note.text} (${editor.name})`] : [],
      ),
    );
    const data = new FormData();
    data.set("batch", batch);
    data.set("changes", `From the editors' notes:\n${lines.join("\n")}`);
    setError(null);
    start(async () => {
      try {
        await requestChanges(data);
        setSent(true);
        setPicked(new Set());
      } catch (failure) {
        setError(failure instanceof Error ? failure.message : "Could not send.");
      }
    });
  }

  return (
    <div className="mt-4 max-w-5xl space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <form action={requestEditors.bind(null, batch)}>
          <button type="submit" disabled={requested} className="rounded-full bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white disabled:bg-slate-300">
            {editors ? "Run editors again" : "Run editors"}
          </button>
        </form>
        <CopyTranscript transcript={transcript} cues={cues} />
      </div>
      {requested ? <p className="text-sm text-slate-600">The editors are reviewing the cut on ripley. Takes about a minute.</p> : null}
      {!editors ? (
        <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
          No editors&rsquo; notes yet. They run after the video is built, or tap Run editors.
        </p>
      ) : (
        <>
          <div className="grid gap-3 lg:grid-cols-3">
            {editors.editors.map((editor) => (
              <EditorCard key={editor.name} editor={editor} picked={picked} onToggle={toggle} />
            ))}
          </div>
          {canChange ? (
            <div className="sticky bottom-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-lg">
              <button
                type="button"
                onClick={apply}
                disabled={pending || picked.size === 0}
                className="w-full rounded-xl bg-[#ff0000] px-4 py-3 text-base font-semibold text-white disabled:opacity-50"
              >
                {pending ? "Sending…" : picked.size ? `Apply ${picked.size} note${picked.size === 1 ? "" : "s"}` : "Tick the notes you agree with"}
              </button>
              {sent ? <p className="mt-2 text-sm text-emerald-700">Sent to ripley as a change request. Follow it on the Status tab.</p> : null}
              {error ? <p role="alert" className="mt-2 text-sm text-rose-700">{error}</p> : null}
            </div>
          ) : (
            <p className="text-sm text-slate-600">Notes can be applied once the video is on YouTube.</p>
          )}
        </>
      )}
    </div>
  );
}

function EditorCard({ editor, picked, onToggle }: { editor: EditorReview; picked: Set<string>; onToggle: (key: string) => void }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-lg font-semibold text-slate-900">{editor.name}</h3>
        {editor.score !== null ? <span className="text-lg font-bold tabular-nums text-slate-900">{editor.score}/100</span> : null}
      </div>
      <p className="text-xs text-slate-500">{editor.model}</p>
      {editor.state === "off" ? <p className="mt-3 text-sm text-slate-600">{editor.message}</p> : null}
      {editor.state === "error" ? <p className="mt-3 text-sm text-rose-700">This editor could not finish: {editor.message}</p> : null}
      {editor.summary ? <p className="mt-3 text-sm font-medium text-slate-800">{editor.summary}</p> : null}
      {editor.notes.length ? (
        <ol className="mt-3 space-y-2">
          {editor.notes.map((note, index) => {
            const key = `${editor.name}-${index}`;
            return (
              <li key={key}>
                <label className="flex cursor-pointer gap-3 rounded-xl bg-slate-50 p-3">
                  <input type="checkbox" checked={picked.has(key)} onChange={() => onToggle(key)} className="theme-checkbox mt-1 h-5 w-5 shrink-0" />
                  <span className="min-w-0 text-sm text-slate-800">
                    <span className="mr-1.5 text-xs font-bold uppercase tracking-wide text-[#d6141b]">
                      {KIND_LABELS[note.kind] ?? note.kind}
                      {note.at ? ` · ${note.at}` : ""}
                    </span>
                    {note.text}
                  </span>
                </label>
              </li>
            );
          })}
        </ol>
      ) : null}
    </section>
  );
}
