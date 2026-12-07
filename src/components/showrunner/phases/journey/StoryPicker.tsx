"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { setPlanStory } from "@/app/(app)/showrunner/video/actions";

/**
 * Which storyline this video moves forward (Tom, 2026-12-06: Journeys left the tab bar). Johnny reads the storyline's
 * facts when he rolls ideas and writes the beats. Open shows its facts and episodes; New storyline adds one.
 */
export function StoryPicker({ planId, current, stories }: { planId: string; current: string | null; stories: { id: string; title: string }[] }) {
  const router = useRouter();
  const [value, setValue] = useState(current ?? "");
  const [saving, startSave] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const back = encodeURIComponent(`/showrunner/video/${planId}?phase=ideas`);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <label htmlFor="video-storyline" className="text-sm font-semibold text-slate-700">
        Storyline
      </label>
      <select
        id="video-storyline"
        value={value}
        disabled={saving}
        onChange={(event) => {
          const next = event.target.value;
          setValue(next);
          startSave(async () => {
            const result = await setPlanStory(planId, next || null);
            setError(result.error);
            if (!result.error) router.refresh();
          });
        }}
        className="min-h-10 min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2 text-sm text-slate-900 sm:max-w-sm"
      >
        <option value="">None</option>
        {stories.map((story) => (
          <option key={story.id} value={story.id}>
            {story.title}
          </option>
        ))}
      </select>
      {value ? (
        <Link href={`/showrunner/storylines/${encodeURIComponent(value)}?back=${back}`} className="inline-flex min-h-10 items-center rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50">
          Open
        </Link>
      ) : null}
      <Link href={`/showrunner/storylines/new?back=${back}`} className="inline-flex min-h-10 items-center rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50">
        New storyline
      </Link>
      {error ? <p role="alert" className="w-full text-sm text-rose-700">{error}</p> : null}
    </div>
  );
}
