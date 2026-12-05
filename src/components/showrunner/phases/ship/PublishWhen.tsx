"use client";

import { useState, useTransition } from "react";
import { savePhaseState } from "@/app/(app)/showrunner/video/actions";
import type { PhasePublish } from "@/lib/showrunner/phases";

type Choice = "private" | "unlisted" | "public";

const CHOICES: { value: Choice; label: string }[] = [
  { value: "private", label: "Private" },
  { value: "unlisted", label: "Unlisted" },
  { value: "public", label: "Public" },
];

/** An ISO time as the value a datetime-local input shows (the phone's own time zone). */
function toLocalInput(iso: string | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** A datetime-local value as ISO (UTC), or null when empty or not a time. */
function fromLocalInput(value: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/**
 * Publish › When (Tom, 2026-12-05): the visibility Tom wants and, for Public, when it goes public. Works before the
 * upload; saved in SWapp (ShowrunnerPlan.phases.publish.visibility / publishAt) for ripley to read later.
 */
export function PublishWhen({ planId, saved }: { planId: string; saved: PhasePublish }) {
  const initial = { visibility: (saved.visibility ?? "private") as Choice, at: toLocalInput(saved.publishAt) };
  const [form, setForm] = useState(initial);
  const [last, setLast] = useState(initial);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const changed = form.visibility !== last.visibility || form.at !== last.at;

  function save() {
    setNote(null);
    const publishAt = form.visibility === "public" ? fromLocalInput(form.at) : null;
    if (form.visibility === "public" && form.at && !publishAt) {
      setNote({ ok: false, text: "That date and time did not make sense. Pick it again." });
      return;
    }
    if (publishAt && new Date(publishAt).getTime() < Date.now()) {
      setNote({ ok: false, text: "That time has passed. Pick a time in the future, or clear it to go public right away." });
      return;
    }
    start(async () => {
      try {
        const result = await savePhaseState(planId, { publish: { visibility: form.visibility, publishAt } });
        if (!result.ok) {
          setNote({ ok: false, text: result.error });
          return;
        }
        const next = { visibility: (result.phases.publish.visibility ?? "private") as Choice, at: toLocalInput(result.phases.publish.publishAt) };
        setForm(next);
        setLast(next);
        setNote({ ok: true, text: "Saved." });
      } catch {
        setNote({ ok: false, text: "Could not save. Check the connection and try again." });
      }
    });
  }

  return (
    <div className="space-y-3">
      <div role="radiogroup" aria-label="Visibility" className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
        {CHOICES.map((choice) => {
          const on = form.visibility === choice.value;
          return (
            <button
              key={choice.value}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => {
                setForm((current) => ({ ...current, visibility: choice.value }));
                setNote(null);
              }}
              className={`min-h-10 rounded-lg text-sm font-semibold ${on ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"}`}
            >
              {choice.label}
            </button>
          );
        })}
      </div>
      {form.visibility === "public" ? (
        <div>
          <label htmlFor="publish-at" className="block text-sm font-semibold text-slate-700">
            Go public on
          </label>
          <input
            id="publish-at"
            type="datetime-local"
            value={form.at}
            onChange={(event) => {
              setForm((current) => ({ ...current, at: event.target.value }));
              setNote(null);
            }}
            className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base text-slate-900"
          />
          <p className="mt-1 text-xs text-slate-500">Leave empty to go public as soon as it is ready.</p>
        </div>
      ) : null}
      <button
        type="button"
        onClick={save}
        disabled={pending || !changed}
        className="min-h-11 w-full rounded-full bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
      >
        {pending ? "Saving…" : changed ? "Save" : "Saved"}
      </button>
      {note ? (
        <p role={note.ok ? "status" : "alert"} className={`text-sm ${note.ok ? "text-emerald-700" : "text-rose-700"}`}>
          {note.text}
        </p>
      ) : null}
    </div>
  );
}
