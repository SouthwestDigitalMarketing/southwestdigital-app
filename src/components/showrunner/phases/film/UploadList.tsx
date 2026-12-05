"use client";

import { useState, useTransition } from "react";
import { Check, Loader2, RotateCcw, Upload } from "lucide-react";
import { startFilming } from "@/app/(app)/showrunner/plan/actions";
import { addClipsAppHref } from "@/lib/showrunner/production";
import { readSendSettings } from "@/lib/showrunner/send-settings";
import type { PhaseState, UploadTag } from "@/lib/showrunner/phases";
import { uploadCounts, type FilmItem } from "./items";
import { usePhaseSave } from "./save";

type Kind = "beats" | "broll";

/** Where an Upload goes: the phone's Add clips for a video ripley has, else the New video send step. */
function openUpload(planId: string, batch: string | null, startedAt: string | null, start: () => void) {
  if (batch) {
    const web = `/phone?addTo=${encodeURIComponent(batch)}`;
    // Same as AddClipsLink: on Android the SWapp app's picker (the web send page stalls when the browser leaves).
    window.location.href = /Android/i.test(navigator.userAgent)
      ? addClipsAppHref(batch, window.location.origin + web, readSendSettings().wifiOnly)
      : web;
    return;
  }
  if (startedAt) {
    window.location.href = `/showrunner/new?plan=${encodeURIComponent(planId)}&step=settings`;
    return;
  }
  // Not sent yet: Start filming carries the plan and script to ripley with the first clips.
  start();
}

const STATUS: Record<UploadTag["state"], { text: string; tone: string }> = {
  todo: { text: "Not filmed yet", tone: "text-slate-500" },
  sent: { text: "Upload opened. Tap Got it once ripley has the clip.", tone: "text-amber-700" },
  received: { text: "Clip on ripley", tone: "text-emerald-700" },
};

/**
 * The Beats and B-roll checklists (Tom, 2026-12-05): each item has Upload (the phone's clip flow), Got it once ripley
 * has the clip, and Retake to start it over. ripley does not tag clips to beats yet, so Tom ticks them himself.
 */
export function UploadList({
  planId,
  kind,
  items,
  phases: initial,
  batch,
  startedAt,
  clips,
  unit,
}: {
  planId: string;
  kind: Kind;
  items: FilmItem[];
  phases: PhaseState;
  batch: string | null;
  startedAt: string | null;
  /** Clip names ripley has for this video (status.footage), to say which clip is which. */
  clips: string[];
  /** "filmed" for beats, "shots" for b-roll. */
  unit: string;
}) {
  const { phases, save, error, pending } = usePhaseSave(planId, initial);
  const [starting, startTransition] = useTransition();
  const [choosing, setChoosing] = useState<string | null>(null);
  const [clip, setClip] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const tags = phases[kind];
  const counts = uploadCounts(items, tags);
  const busy = pending || starting;

  function patch(key: string, tag: UploadTag | null) {
    return save({ [kind]: { [key]: tag } }, (state) => {
      const next = { ...state[kind] };
      if (tag) next[key] = tag;
      else delete next[key];
      return { ...state, [kind]: next };
    });
  }

  async function upload(key: string) {
    const ok = await patch(key, { state: "sent", at: new Date().toISOString() });
    if (!ok) return;
    openUpload(planId, batch, startedAt, () => startTransition(() => startFilming(planId)));
  }

  async function gotIt(key: string, clipName?: string) {
    const ok = await patch(key, { state: "received", at: new Date().toISOString(), ...(clipName ? { clipName } : {}) });
    if (ok) setChoosing(null);
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-base font-semibold text-slate-900">
            {counts.done} of {counts.total} {unit}
          </p>
          {busy ? <Loader2 size={16} className="animate-spin text-slate-400" aria-label="Saving" /> : null}
        </div>
        <div className="mt-2 h-2 rounded-full bg-slate-100" role="progressbar" aria-valuemin={0} aria-valuemax={counts.total} aria-valuenow={counts.done}>
          <div className="h-2 rounded-full bg-emerald-500 transition-all" style={{ width: `${counts.total ? (counts.done / counts.total) * 100 : 0}%` }} />
        </div>
      </div>

      {error ? <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">{error}</p> : null}

      <ol className="flex flex-col gap-2">
        {items.map((item, at) => {
          const tag = tags[item.key];
          const state = tag?.state ?? "todo";
          const status = STATUS[state];
          const expanded = open === item.key;
          return (
            <li
              key={item.key}
              className={`rounded-2xl border bg-white p-3 ${state === "received" ? "border-emerald-300" : state === "sent" ? "border-amber-300" : "border-slate-200"}`}
            >
              <div className="flex items-start gap-3">
                <span
                  aria-hidden="true"
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white ${state === "received" ? "bg-emerald-600" : state === "sent" ? "bg-amber-500" : "bg-slate-400"}`}
                >
                  {state === "received" ? <Check size={16} /> : at + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-slate-900">{item.title}</p>
                  {item.full ? (
                    <button
                      type="button"
                      onClick={() => setOpen(expanded ? null : item.key)}
                      aria-expanded={expanded}
                      className="mt-0.5 block min-h-10 w-full text-left text-sm text-slate-700"
                    >
                      “{expanded ? item.full : item.line}”
                      <span className="ml-1 text-xs font-semibold text-slate-500 underline">{expanded ? "Less" : "Read it all"}</span>
                    </button>
                  ) : (
                    <p className="mt-0.5 text-sm text-slate-700">{kind === "beats" ? `“${item.line}”` : item.line}</p>
                  )}
                  {item.note ? <p className="mt-1 text-xs text-slate-500">{item.note}</p> : null}
                  <p className={`mt-1 text-xs font-semibold ${status.tone}`}>
                    {status.text}
                    {state === "received" && tag?.clipName ? ` · ${tag.clipName}` : ""}
                  </p>
                </div>
              </div>

              {choosing === item.key ? (
                <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                  <label className="sr-only" htmlFor={`clip-${kind}-${item.key}`}>Which clip?</label>
                  <select
                    id={`clip-${kind}-${item.key}`}
                    value={clip}
                    onChange={(event) => setClip(event.target.value)}
                    className="h-10 min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-2 text-sm"
                  >
                    <option value="">Not sure which clip</option>
                    {clips.map((name) => (
                      <option key={name} value={name}>{name}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => gotIt(item.key, clip || undefined)}
                    className="h-10 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                  >
                    Save
                  </button>
                </div>
              ) : (
                <div className="mt-3 flex flex-wrap justify-end gap-2">
                  {state === "received" ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => patch(item.key, null)}
                      className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                    >
                      <RotateCcw size={15} aria-hidden="true" /> Retake
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          if (clips.length) {
                            setClip("");
                            setChoosing(item.key);
                          } else void gotIt(item.key);
                        }}
                        className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                      >
                        <Check size={15} aria-hidden="true" /> Got it
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => upload(item.key)}
                        className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#ff0000] px-4 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                      >
                        <Upload size={15} aria-hidden="true" /> {state === "sent" ? "Upload again" : "Upload"}
                      </button>
                    </>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
