"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, Eye, PenLine, Scissors, Send } from "lucide-react";
import { askEditors, requestChanges, requestEditors } from "@/app/(app)/showrunner/editor/actions";
import { transcriptText, type EditorChat, type EditorReview, type TranscriptCue, type VideoEditors } from "@/lib/showrunner/video-status";

const KIND_LABELS: Record<string, string> = {
  problem: "Problem",
  cut: "Cut",
  move: "Move",
  tighten: "Tighten",
  add: "Add",
  packaging: "Title / thumbnail",
  keep: "Keep",
};

/** Each editor's face (Tom, 2026-12-04): a colour and a tool of the trade, so the cards and the thread read at a glance. */
const AVATARS: Record<string, { bg: string; Icon: typeof PenLine; tag: string }> = {
  Claude: { bg: "#d97757", Icon: PenLine, tag: "Story editor" },
  ChatGPT: { bg: "#10a37f", Icon: Scissors, tag: "Cutting editor" },
  Gemini: { bg: "#4285f4", Icon: Eye, tag: "Fresh eyes" },
};

export function EditorAvatar({ name, size = 40 }: { name: string; size?: number }) {
  const look = AVATARS[name];
  if (!look) {
    return (
      <span
        className="flex shrink-0 items-center justify-center rounded-full bg-slate-900 font-bold text-white"
        style={{ width: size, height: size, fontSize: size * 0.4 }}
        aria-hidden="true"
      >
        {name.slice(0, 1).toUpperCase()}
      </span>
    );
  }
  const { bg, Icon } = look;
  return (
    <span className="flex shrink-0 items-center justify-center rounded-full text-white shadow-sm" style={{ width: size, height: size, background: bg }} aria-hidden="true">
      <Icon size={size * 0.5} strokeWidth={2.2} />
    </span>
  );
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
 * The editors' room (Tom, 2026-12-04): Claude, ChatGPT and Gemini (once it has a key) each review the cut on their own. Tom talks to them in the
 * thread (each replies and revises its notes), ticks the notes he agrees with, and Apply sends them as one change
 * request.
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
  const router = useRouter();
  // While ripley's editors work (about 2 minutes), pick up their answer without a manual reload.
  useEffect(() => {
    if (!requested) return;
    const timer = window.setInterval(() => router.refresh(), 8_000);
    return () => window.clearInterval(timer);
  }, [requested, router]);
  // An editor with no key (Grok, dropped 2026-12-04) is not shown.
  const shown = editors?.editors.filter((editor) => editor.state !== "off") ?? [];

  function toggle(key: string) {
    const next = new Set(picked);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setPicked(next);
  }

  /** Select all / Clear for one editor's notes (Tom, 2026-12-04). */
  function setMany(keys: string[], on: boolean) {
    const next = new Set(picked);
    for (const key of keys) {
      if (on) next.add(key);
      else next.delete(key);
    }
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
      {requested ? <p className="text-sm text-slate-600">The editors are on it. Takes about 2 minutes; this page updates by itself.</p> : null}
      {!editors ? (
        <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
          No editors&rsquo; notes yet. They run after the video is built, or tap Run editors.
        </p>
      ) : (
        <>
          <EditorsThread batch={batch} chat={editors.chat} waiting={requested} />
          <div className={`grid gap-3 ${shown.length > 2 ? "lg:grid-cols-3" : "lg:grid-cols-2"}`}>
            {shown.map((editor) => (
              <EditorCard key={editor.name} editor={editor} picked={picked} onToggle={toggle} onSetMany={setMany} />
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

function EditorCard({
  editor,
  picked,
  onToggle,
  onSetMany,
}: {
  editor: EditorReview;
  picked: Set<string>;
  onToggle: (key: string) => void;
  onSetMany: (keys: string[], on: boolean) => void;
}) {
  const keys = editor.notes.map((_, index) => `${editor.name}-${index}`);
  const all = keys.length > 0 && keys.every((key) => picked.has(key));
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4">
      <div className="flex items-center gap-3">
        <EditorAvatar name={editor.name} size={44} />
        <div className="min-w-0 flex-1">
          <h3 className="text-lg font-semibold leading-tight text-slate-900">{editor.name}</h3>
          <p className="text-xs text-slate-500">
            {AVATARS[editor.name]?.tag ? `${AVATARS[editor.name].tag} · ` : ""}
            {editor.model}
          </p>
        </div>
        {editor.score !== null ? <span className="text-lg font-bold tabular-nums text-slate-900">{editor.score}/100</span> : null}
      </div>
      {editor.state === "off" ? <p className="mt-3 text-sm text-slate-600">{editor.message}</p> : null}
      {editor.state === "error" ? <p className="mt-3 text-sm text-rose-700">This editor could not finish: {editor.message}</p> : null}
      {editor.summary ? <p className="mt-3 text-sm font-medium text-slate-800">{editor.summary}</p> : null}
      {editor.notes.length ? (
        <button
          type="button"
          onClick={() => onSetMany(keys, !all)}
          className="mt-3 inline-flex items-center gap-2 rounded-full border border-slate-300 px-3.5 py-1.5 text-sm font-semibold text-slate-700"
        >
          <input type="checkbox" checked={all} readOnly tabIndex={-1} aria-hidden="true" className="theme-checkbox pointer-events-none h-4 w-4" />
          {all ? "Clear all" : `Select all ${keys.length}`}
        </button>
      ) : null}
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

/** Talk to the editors (Tom, 2026-12-04): the thread, newest last, and a box to tell them what matters. */
function EditorsThread({ batch, chat, waiting }: { batch: string; chat: EditorChat[]; waiting: boolean }) {
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const busy = pending || waiting;

  function send() {
    const text = draft.trim();
    if (!text) return;
    setError(null);
    start(async () => {
      try {
        await askEditors(batch, text);
        setDraft("");
      } catch (failure) {
        setError(failure instanceof Error ? failure.message : "Could not send.");
      }
    });
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4">
      <h3 className="text-lg font-semibold text-slate-900">Talk to the editors</h3>
      <p className="mt-0.5 text-sm text-slate-600">Tell them the big issue. Each one answers and rewrites its notes.</p>
      {chat.length ? (
        <ol className="mt-3 max-h-[28rem] space-y-3 overflow-y-auto pr-1">
          {chat.map((line, index) => {
            const tom = line.from === "Tom";
            return (
              <li key={`${index}-${line.at}`} className={`flex gap-2.5 ${tom ? "flex-row-reverse" : ""}`}>
                {tom ? (
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-900 text-sm font-bold text-white" aria-hidden="true">
                    T
                  </span>
                ) : (
                  <EditorAvatar name={line.from} size={32} />
                )}
                <div className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm ${tom ? "bg-slate-900 text-white" : "bg-slate-50 text-slate-800"}`}>
                  <p className={`text-xs font-semibold ${tom ? "text-slate-300" : "text-slate-500"}`}>{tom ? "You" : line.from}</p>
                  <p className="mt-0.5 whitespace-pre-line">{line.text}</p>
                </div>
              </li>
            );
          })}
        </ol>
      ) : null}
      {waiting ? <p className="mt-3 text-sm text-slate-600">The editors are thinking. About 2 minutes.</p> : null}
      <div className="mt-3 flex items-end gap-2">
        <textarea
          value={draft}
          onChange={(event) => setDraft(event.target.value.slice(0, 20000))}
          rows={2}
          placeholder="The big issue with this video is…"
          className="min-w-0 flex-1 rounded-2xl border border-slate-200 bg-white p-3 text-base text-slate-900"
        />
        <button
          type="button"
          onClick={send}
          disabled={busy || !draft.trim()}
          aria-label="Send to the editors"
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#ff0000] text-white disabled:opacity-40"
        >
          <Send size={20} aria-hidden="true" />
        </button>
      </div>
      {error ? <p role="alert" className="mt-2 text-sm text-rose-700">{error}</p> : null}
    </section>
  );
}
