"use client";

import { useState, useTransition } from "react";
import { Pencil } from "lucide-react";
import { renameStory } from "./actions";

/** The storyline's title, editable in place (Tom, 2026-12-06): click it, type, Enter saves, Escape cancels. */
export function StoryTitle({ storyId, title }: { storyId: string; title: string }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(title);
  const [shown, setShown] = useState(title);
  const [error, setError] = useState<string | null>(null);
  const [saving, startSave] = useTransition();

  function save() {
    const next = value.trim();
    if (!next || next === shown) {
      setEditing(false);
      setValue(shown);
      return;
    }
    startSave(async () => {
      const result = await renameStory(storyId, next);
      if (result.error) {
        setError(result.error);
        return;
      }
      setShown(next);
      setError(null);
      setEditing(false);
    });
  }

  if (!editing) {
    return (
      <h1 className="text-xl font-semibold text-slate-900">
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="group inline-flex items-center gap-2 rounded-lg text-left hover:text-slate-700"
          aria-label={`${shown}. Rename`}
        >
          {shown}
          <Pencil size={16} aria-hidden="true" className="shrink-0 text-slate-400 group-hover:text-slate-700" />
        </button>
      </h1>
    );
  }
  return (
    <div>
      <label htmlFor={`title-${storyId}`} className="sr-only">Storyline title</label>
      <input
        id={`title-${storyId}`}
        autoFocus
        value={value}
        maxLength={120}
        disabled={saving}
        onChange={(event) => setValue(event.target.value)}
        onBlur={save}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            save();
          }
          if (event.key === "Escape") {
            setValue(shown);
            setEditing(false);
          }
        }}
        className="block min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-xl font-semibold text-slate-900"
      />
      {error ? <p role="alert" className="mt-1 text-sm text-rose-700">{error}</p> : null}
    </div>
  );
}
