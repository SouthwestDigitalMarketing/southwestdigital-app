import { requestFinish, requestHold } from "@/app/(app)/showrunner/editor/actions";
import { AddClipsLink } from "@/components/showrunner/AddClipsLink";

/** More coming holds the video before the render; Go ahead lets it carry on (Tom, 2026-11-30). */
function HoldButton({ batch, held }: { batch: string; held: boolean }) {
  return (
    <form action={requestHold} className="w-full sm:w-auto">
      <input type="hidden" name="batch" value={batch} />
      <input type="hidden" name="held" value={held ? "0" : "1"} />
      <button
        type="submit"
        className={
          held
            ? "w-full rounded-full bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white sm:w-auto"
            : "w-full rounded-full border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-900 sm:w-auto"
        }
      >
        {held ? "Go ahead" : "More coming"}
      </button>
    </form>
  );
}

/** Add clips at any stage, including published. Finish only while a video is still waiting at the old gate. */
export function WaitingActions({
  batch,
  finishing,
  waiting = false,
  published = false,
  held = false,
}: {
  batch: string;
  finishing: boolean;
  waiting?: boolean;
  published?: boolean;
  held?: boolean;
}) {
  if (finishing) {
    return (
      <p className="mt-4 text-sm text-slate-700">
        {published ? "Starting the recut. Takes about a minute." : "Starting the build. Takes about a minute."}
      </p>
    );
  }
  const addClips = (
    <AddClipsLink
      batch={batch}
      className="flex w-full justify-center rounded-full border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-900 sm:inline-flex sm:w-auto"
    >
      Add clips
    </AddClipsLink>
  );
  if (!waiting) {
    return (
      <div className="mt-4">
        <p className="text-sm text-slate-700">
          {published
            ? "Need more b-roll? Add clips and Showrunner will recut this video and upload it as a new private video. The old one is deleted only if it is still private."
            : "Need more b-roll? Add clips and this video will recut from here."}
        </p>
        <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          {addClips}
          {published ? null : <HoldButton batch={batch} held={held} />}
        </div>
      </div>
    );
  }
  return (
    <form action={requestFinish} className="mt-4">
      <input type="hidden" name="batch" value={batch} />
      <p className="text-sm font-semibold text-amber-950">Waiting on you</p>
      <p className="mt-1 text-sm text-amber-900">Send b-roll, or tap Finish to build this video now.</p>
      <label className="mt-3 block text-sm text-amber-900">
        Note for Johnny (optional)
        <textarea
          name="note"
          rows={2}
          maxLength={50000}
          placeholder="Open on the coffee shot"
          className="mt-1 w-full rounded-xl border border-amber-200 bg-white p-2 text-sm text-slate-900"
        />
      </label>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        {addClips}
        <button type="submit" className="w-full rounded-full bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white sm:w-auto">
          Finish
        </button>
      </div>
    </form>
  );
}
