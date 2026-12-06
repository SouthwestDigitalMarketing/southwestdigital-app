"use client";

import { useRouter } from "next/navigation";

const NEW = "__new__";

/**
 * The Storyline list on Johnny's take. Its last option, + New storyline…, opens the storyline screen for this draft
 * (Tom, 2026-12-06) and comes back here after saving.
 */
export function StoryPicker({ id, defaultValue, suggestion, stories, newHref }: {
  id: string;
  defaultValue: string;
  suggestion: string | null;
  stories: { id: string; title: string }[];
  newHref: string;
}) {
  const router = useRouter();
  return (
    <select
      id={id}
      name="story"
      defaultValue={defaultValue}
      onChange={(event) => {
        if (event.target.value === NEW) router.push(newHref);
      }}
      className="block min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
    >
      <option value="">None</option>
      {suggestion ? <option value="new">New: {suggestion}</option> : null}
      {stories.map((story) => (
        <option key={story.id} value={story.id}>{story.title}</option>
      ))}
      <option value={NEW}>+ New storyline…</option>
    </select>
  );
}
