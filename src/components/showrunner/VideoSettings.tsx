"use client";

import { useState } from "react";
import { saveVideoSettings } from "@/app/(app)/showrunner/editor/actions";
import type { VideoStep } from "@/lib/showrunner/video-status";

/** Johnny has placed the b-roll, so new instructions wait for the next build. */
function planned(steps: VideoStep[] | null | undefined): boolean {
  return Boolean(steps?.some((step) => step.label.toLowerCase().includes("b-roll") && step.state === "done"));
}

/**
 * Instructions for this video and Full auto, on the episode page for any video not yet published (Tom, 2026-12-02).
 * Full auto off on a running build stops it after the cut to wait for more clips or Finish.
 */
export function VideoSettings({
  batch,
  instructions,
  fullAuto,
  saving,
  steps,
}: {
  batch: string;
  instructions: string;
  fullAuto: boolean;
  saving: boolean;
  steps?: VideoStep[] | null;
}) {
  const [text, setText] = useState(instructions);
  const [auto, setAuto] = useState(fullAuto);
  const changed = text.trim() !== instructions.trim();
  return (
    <form action={saveVideoSettings} className="mt-5 max-w-xl space-y-4">
      <input type="hidden" name="batch" value={batch} />
      <label className="block">
        <span className="block text-sm font-semibold text-slate-900">Instructions for this video</span>
        <textarea
          name="instructions"
          value={text}
          onChange={(event) => setText(event.target.value.slice(0, 50000))}
          rows={3}
          placeholder="Anything to focus on, extra footage on ripley, a YouTube video to include."
          className="mt-2 w-full rounded-2xl border border-slate-200 bg-white p-3 text-base text-slate-900"
        />
      </label>
      {planned(steps) ? <p className="text-sm text-slate-600">Applies from the next build or Add clips.</p> : null}
      <button
        type="submit"
        role="switch"
        aria-checked={auto}
        // The tapped button's own value is what the form sends, so the switch saves its new position.
        name="fullAuto"
        value={auto ? "0" : "1"}
        onClick={() => setAuto(!auto)}
        className="flex w-full items-center gap-4 text-left"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-slate-900">Full auto</span>
          <span className="block text-sm text-slate-600">
            {auto ? "Builds and publishes on its own once everything arrives." : "Stops after the cut and waits for more clips or Finish."}
          </span>
        </span>
        <span className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${auto ? "bg-teal-600" : "bg-slate-300"}`} aria-hidden="true">
          <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${auto ? "left-[22px]" : "left-0.5"}`} />
        </span>
      </button>
      <div className="flex items-center gap-3">
        <button
          type="submit"
          name="fullAuto"
          value={auto ? "1" : "0"}
          disabled={!changed}
          className="rounded-full bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white disabled:bg-slate-300"
        >
          Save instructions
        </button>
        {saving ? <span className="text-sm text-slate-600">Sending to ripley…</span> : null}
      </div>
    </form>
  );
}
