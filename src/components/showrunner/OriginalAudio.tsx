"use client";

import { useState } from "react";
import { saveOriginalAudio } from "@/app/(app)/showrunner/editor/actions";

/**
 * Original audio switch on the episode page, next to Full auto (Tom, 2026-12-02): the camera sound as recorded, with
 * no voice clean-up. Off by default. Ripley applies it from the next build or rebuild; flipping it on a video already
 * on YouTube does not rebuild it (Request changes or Add clips does).
 */
export function OriginalAudio({
  batch,
  on,
  saving,
  published,
}: {
  batch: string;
  on: boolean;
  saving: boolean;
  published: boolean;
}) {
  // Moves at the tap; follows the saved value once the page reloads with it.
  const [shown, setShown] = useState(on);
  const [saved, setSaved] = useState(on);
  if (saved !== on) {
    setSaved(on);
    setShown(on);
  }
  return (
    <form action={saveOriginalAudio} className="mt-4 max-w-xl">
      <input type="hidden" name="batch" value={batch} />
      <button
        type="submit"
        role="switch"
        aria-checked={shown}
        // The tapped button's own value is what the form sends, so the switch saves its new position.
        name="originalAudio"
        value={shown ? "0" : "1"}
        onClick={() => setShown(!shown)}
        className="flex w-full items-center gap-4 text-left"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-slate-900">Original audio</span>
          <span className="block text-sm text-slate-600">Your camera sound as recorded — no voice cleanup.</span>
          {published ? <span className="block text-xs text-slate-500">Applies on the next rebuild.</span> : null}
        </span>
        <span className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${shown ? "bg-teal-600" : "bg-slate-300"}`} aria-hidden="true">
          <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${shown ? "left-[22px]" : "left-0.5"}`} />
        </span>
      </button>
      {/* Before publish the instructions form above says it already. */}
      {saving && published ? <p className="mt-2 text-sm text-slate-600">Sending to ripley…</p> : null}
    </form>
  );
}
