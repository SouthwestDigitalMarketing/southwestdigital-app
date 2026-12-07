"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Pencil } from "lucide-react";
import { setMomentStory } from "../storylines/actions";

const NEW = "__new__";

/**
 * The Storyline list on Johnny's take (Tom, 2026-12-06). Picking an existing storyline puts the moment on it at once,
 * so Johnny's next take works inside it. Edit opens that storyline, or Johnny's "New: ..." suggestion ready to tweak
 * before adding; + New storyline… opens a blank one. All come back here.
 */
export function StoryPicker({ id, momentId, defaultValue, suggestion, stories, back }: {
  id: string;
  momentId: string;
  defaultValue: string;
  suggestion: { title: string; question: string } | null;
  stories: { id: string; title: string }[];
  back: string;
}) {
  const router = useRouter();
  const [value, setValue] = useState(defaultValue);
  const fresh = `/showrunner/storylines/new?moment=${encodeURIComponent(momentId)}&back=${encodeURIComponent(back)}`;
  const editHref =
    value === "new" && suggestion
      ? `${fresh}&title=${encodeURIComponent(suggestion.title)}&question=${encodeURIComponent(suggestion.question)}`
      : value && value !== "new"
        ? `/showrunner/storylines/${encodeURIComponent(value)}?back=${encodeURIComponent(back)}`
        : null;
  return (
    <div className="flex items-center gap-2">
      <select
        id={id}
        name="story"
        value={value}
        onChange={(event) => {
          const next = event.target.value;
          if (next === NEW) {
            router.push(fresh);
            return;
          }
          setValue(next);
          if (next !== "new") void setMomentStory(momentId, next || null);
        }}
        className="block min-h-11 min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
      >
        <option value="">None</option>
        {suggestion ? <option value="new">New: {suggestion.title}</option> : null}
        {stories.map((story) => (
          <option key={story.id} value={story.id}>{story.title}</option>
        ))}
        <option value={NEW}>+ New storyline…</option>
      </select>
      {editHref ? (
        <Link href={editHref} className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50">
          <Pencil size={14} aria-hidden="true" /> Edit
        </Link>
      ) : null}
    </div>
  );
}
