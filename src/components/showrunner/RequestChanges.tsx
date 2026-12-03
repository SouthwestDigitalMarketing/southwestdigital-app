import { requestChanges } from "@/app/(app)/showrunner/editor/actions";
import { changeStatusLabel, type VideoChanges } from "@/lib/showrunner/video-status";

/**
 * Request changes (Tom, 2026-12-02): after watching the upload, type or dictate (phone keyboard mic) what to change
 * and tap Send. Johnny works out what to redo on ripley and the video goes up again as a new private video; the old
 * one is deleted only if it is still private. Shows the latest request and where it is.
 */
export function RequestChanges({
  batch,
  pendingText,
  pending,
  changes,
  placeholder,
}: {
  batch: string;
  pendingText: string | null;
  pending: boolean;
  changes: VideoChanges | null;
  placeholder?: string;
}) {
  const label = changeStatusLabel(changes, pending);
  const shown = pending ? pendingText : changes?.text;
  const busy = pending || (changes !== null && !["done", "error"].includes(changes.state));
  const tone =
    !pending && changes?.state === "error"
      ? "bg-rose-50 text-rose-900"
      : !pending && changes?.state === "done"
        ? "bg-emerald-50 text-emerald-900"
        : "bg-amber-50 text-amber-950";
  return (
    <section className="mt-4 max-w-3xl rounded-2xl border border-slate-200 bg-white p-4" aria-labelledby="request-changes">
      <h2 id="request-changes" className="text-lg font-semibold text-slate-900">
        Request changes
      </h2>
      {label && shown ? (
        <div className={`mt-3 rounded-xl p-3 text-sm ${tone}`} role="status">
          <p className="font-semibold">{label}</p>
          <p className="mt-1 whitespace-pre-line">&ldquo;{shown}&rdquo;</p>
          {!pending && changes?.summary ? <p className="mt-2">Johnny: {changes.summary}</p> : null}
          {!pending && changes?.cannot?.length ? (
            <div className="mt-2">
              <p className="font-semibold">Could not do:</p>
              <ul className="list-disc pl-5">
                {changes.cannot.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {!pending && changes?.state === "done" && changes.newUrl ? (
            <p className="mt-2">
              <a href={changes.newUrl} target="_blank" rel="noreferrer" className="font-semibold underline">
                Watch the new video
              </a>
            </p>
          ) : null}
          {!pending && changes?.oldVideo ? <p className="mt-2">{changes.oldVideo}</p> : null}
        </div>
      ) : null}
      <form action={requestChanges} className="mt-3 space-y-3">
        <input type="hidden" name="batch" value={batch} />
        <label className="block">
          <span className="block text-sm text-slate-600">
            {busy
              ? "Still working on the last request. Anything you send now joins it."
              : "Say what to change: title, a cut, b-roll, the cold open, graphics, the closing clip, original audio. Ripley rebuilds it and uploads a new private video."}
          </span>
          <textarea
            name="changes"
            required
            maxLength={50000}
            rows={4}
            placeholder={placeholder ?? "Cut the part about my car. Use the house shot instead of the coffee shop."}
            className="mt-2 w-full rounded-2xl border border-slate-200 bg-white p-3 text-base text-slate-900"
          />
        </label>
        <button
          type="submit"
          className="w-full rounded-full bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white sm:w-auto"
        >
          Send
        </button>
      </form>
    </section>
  );
}
