"use client";

import { useState, useTransition } from "react";
import { savePhaseState } from "@/app/(app)/showrunner/video/actions";
import type { PhasePublish } from "@/lib/showrunner/phases";
import { parseTags, publishForm, publishPatch, YOUTUBE_CATEGORIES, YOUTUBE_LANGUAGES, type PublishForm } from "./ship";

const field = "mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base text-slate-900";
const label = "block text-sm font-semibold text-slate-700";

/**
 * Publish › Details: description, tags, category and language, saved in SWapp (ShowrunnerPlan.phases.publish) for
 * ripley's upload. The title is the Hook pick and is changed there.
 */
export function PublishDetails({ planId, saved }: { planId: string; saved: PhasePublish }) {
  const [form, setForm] = useState<PublishForm>(() => publishForm(saved));
  const [last, setLast] = useState<PublishForm>(() => publishForm(saved));
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const changed = JSON.stringify(form) !== JSON.stringify(last);
  const tags = parseTags(form.tags);

  function set<K extends keyof PublishForm>(key: K, value: PublishForm[K]) {
    setForm((current) => ({ ...current, [key]: value }));
    setNote(null);
  }

  function save() {
    setNote(null);
    start(async () => {
      try {
        const result = await savePhaseState(planId, publishPatch(form));
        if (!result.ok) {
          setNote({ ok: false, text: result.error });
          return;
        }
        const next = publishForm(result.phases.publish);
        setForm(next);
        setLast(next);
        setNote({ ok: true, text: "Saved." });
      } catch {
        setNote({ ok: false, text: "Could not save. Check the connection and try again." });
      }
    });
  }

  return (
    <div className="space-y-4">
      <div>
        <label htmlFor="publish-description" className={label}>
          Description
        </label>
        <textarea
          id="publish-description"
          value={form.description}
          onChange={(event) => set("description", event.target.value.slice(0, 5000))}
          rows={7}
          placeholder="What the video is about, the chapters, and the link to the site."
          className={field}
        />
      </div>
      <div>
        <label htmlFor="publish-tags" className={label}>
          Tags
        </label>
        <input
          id="publish-tags"
          value={form.tags}
          onChange={(event) => set("tags", event.target.value)}
          placeholder="real estate bookkeeping, quickbooks"
          className={field}
        />
        <p className="mt-1 text-xs text-slate-500">Separate with commas. {tags.length ? `${tags.length} tag${tags.length === 1 ? "" : "s"}.` : ""}</p>
        {tags.length ? (
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {tags.map((tag) => (
              <li key={tag} className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
                {tag}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="publish-category" className={label}>
            Category
          </label>
          <select id="publish-category" value={form.category} onChange={(event) => set("category", event.target.value)} className={field}>
            <option value="">Not set</option>
            {form.category && !(YOUTUBE_CATEGORIES as readonly string[]).includes(form.category) ? (
              <option value={form.category}>{form.category}</option>
            ) : null}
            {YOUTUBE_CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {category}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="publish-language" className={label}>
            Language
          </label>
          <select id="publish-language" value={form.language} onChange={(event) => set("language", event.target.value)} className={field}>
            <option value="">Not set</option>
            {form.language && !YOUTUBE_LANGUAGES.some((language) => language.value === form.language) ? (
              <option value={form.language}>{form.language}</option>
            ) : null}
            {YOUTUBE_LANGUAGES.map((language) => (
              <option key={language.value} value={language.value}>
                {language.label}
              </option>
            ))}
          </select>
        </div>
      </div>
      <button
        type="button"
        onClick={save}
        disabled={pending || !changed}
        className="min-h-11 w-full rounded-full bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
      >
        {pending ? "Saving…" : changed ? "Save details" : "Saved"}
      </button>
      {note ? (
        <p role={note.ok ? "status" : "alert"} className={`text-sm ${note.ok ? "text-emerald-700" : "text-rose-700"}`}>
          {note.text}
        </p>
      ) : null}
    </div>
  );
}
