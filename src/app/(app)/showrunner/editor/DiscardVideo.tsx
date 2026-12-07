"use client";

import { useState, useTransition } from "react";
import { Trash2 } from "lucide-react";
import { discardMoment } from "../moment/actions";
import { deleteStory } from "../storylines/actions";
import { discardVideo } from "../video/actions";

/**
 * Discard a video still in Planning (Tom, 2026-12-05), or a What just happened? still waiting or kept for later
 * (momentId, Tom 2026-12-06), or delete a storyline from Journeys (storyId). Two taps: the trash icon, then Discard
 * (Delete). No browser dialog.
 */
export function DiscardVideo({ planId, momentId, storyId }: { planId?: string; momentId?: string; storyId?: string }) {
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  if (!asking) {
    return (
      <button
        type="button"
        onClick={() => setAsking(true)}
        aria-label={storyId ? "Delete this storyline" : "Discard this video"}
        title="Discard"
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700"
      >
        <Trash2 size={18} aria-hidden="true" />
      </button>
    );
  }
  return (
    <span className="flex shrink-0 items-center gap-1.5">
      {error ? <span className="text-xs text-rose-700">{error}</span> : null}
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          setAsking(false);
          setError(null);
        }}
        className="min-h-10 rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
      >
        Keep
      </button>
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const result = storyId
              ? await deleteStory(storyId)
              : momentId
                ? await discardMoment(momentId)
                : planId
                  ? await discardVideo(planId)
                  : { ok: false, error: "Nothing to discard." };
            if (!result.ok) setError(result.error ?? "Could not discard it.");
          })
        }
        className="min-h-10 rounded-xl border border-rose-300 bg-rose-50 px-3 text-sm font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
      >
        {pending ? (storyId ? "Deleting…" : "Discarding…") : storyId ? "Delete" : "Discard"}
      </button>
    </span>
  );
}
