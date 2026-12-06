"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Sparkles } from "lucide-react";
import { PendingButton } from "@/components/showrunner/phases/PendingButton";
import { STORY_STATES, THREAD_INFO, THREADS, type Thread } from "@/lib/showrunner/editorial";
import { draftStory, saveStory, type SaveStoryState } from "./actions";

const START: SaveStoryState = { error: null, savedId: null };
const STATE_NAME: Record<string, string> = { open: "Open", developing: "Developing", resolved: "Resolved", archived: "Archived" };

/**
 * A new storyline (Tom, 2026-12-06): Fill in with Johnny drafts the title, question and threads (from the moment Tom
 * came from, plus anything he types); Tom edits and saves; then one button goes back to where he was.
 */
export type StoryValues = { title: string; question: string; destination: string; threads: Thread[]; state: string };

export function StoryForm({ momentId, back, storyId = null, initial }: { momentId: string | null; back: string; storyId?: string | null; initial?: StoryValues }) {
  const [state, action] = useActionState(saveStory, START);
  const router = useRouter();
  const [title, setTitle] = useState(initial?.title ?? "");
  const [question, setQuestion] = useState(initial?.question ?? "");
  const [destination, setDestination] = useState(initial?.destination ?? "");
  const [threads, setThreads] = useState<Thread[]>(initial?.threads ?? []);
  const [about, setAbout] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [drafting, startDraft] = useTransition();

  // Saved: straight back to where Tom came from, with ?added= so that screen can flash the storyline (Tom, 2026-12-06:
  // no separate "added" screen).
  useEffect(() => {
    if (!state.savedId) return;
    router.replace(`${back}${back.includes("?") ? "&" : "?"}added=${encodeURIComponent(state.savedId)}`);
  }, [state.savedId, back, router]);
  if (state.savedId) return <p className="mt-4 text-sm text-slate-500">Saved. Going back…</p>;

  function fill() {
    setNote(null);
    startDraft(async () => {
      const result = await draftStory(momentId, about);
      if (!result.ok) {
        setNote(result.error);
        return;
      }
      setTitle(result.draft.title);
      setQuestion(result.draft.question);
      setDestination(result.draft.destination);
      setThreads(result.draft.threads);
    });
  }

  return (
    <form action={action} className="mt-4 space-y-4">
      {momentId ? <input type="hidden" name="momentId" value={momentId} /> : null}
      {storyId ? <input type="hidden" name="storyId" value={storyId} /> : null}
      <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3">
        <label htmlFor="story-about" className="block text-sm font-semibold text-slate-700">
          {momentId ? "Anything to add? (optional)" : "What is the storyline about?"}
        </label>
        {/* Bigger, and drag the corner to resize (Tom, 2026-12-06: whole paragraphs go here). */}
        <textarea
          id="story-about"
          rows={8}
          value={about}
          onChange={(event) => setAbout(event.target.value)}
          placeholder="Getting books ready the day an investor's deal needs them."
          className="block min-h-40 w-full resize-y rounded-xl border border-slate-300 bg-white p-3 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400"
        />
        <button
          type="button"
          onClick={fill}
          disabled={drafting}
          className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60"
        >
          <Sparkles size={16} aria-hidden="true" /> {drafting ? "Johnny is drafting…" : "Fill in with Johnny"}
        </button>
        {note ? <p role="alert" className="text-sm text-amber-800">{note}</p> : null}
      </div>

      <label className="block space-y-1">
        <span className="text-sm font-semibold text-slate-700">Title</span>
        <input
          name="title"
          required
          maxLength={120}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          className="block min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-base text-slate-900"
        />
      </label>
      <label className="block space-y-1">
        <span className="text-sm font-semibold text-slate-700">The question it answers over time</span>
        <input
          name="question"
          maxLength={240}
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          className="block min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-base text-slate-900"
        />
      </label>
      <label className="block space-y-1">
        <span className="text-sm font-semibold text-slate-700">Where it’s going</span>
        <input
          name="destination"
          maxLength={300}
          value={destination}
          onChange={(event) => setDestination(event.target.value)}
          placeholder="The lesson or talk this builds toward"
          className="block min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-base text-slate-900 placeholder:text-slate-400"
        />
      </label>
      <fieldset className="space-y-1">
        <legend className="text-sm font-semibold text-slate-700">Threads</legend>
        <div className="flex flex-wrap gap-2">
          {THREADS.map((thread) => (
            <label key={thread} className="flex min-h-11 items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-800">
              <input
                type="checkbox"
                name="threads"
                value={thread}
                checked={threads.includes(thread)}
                onChange={(event) => setThreads((all) => (event.target.checked ? [...all, thread] : all.filter((one) => one !== thread)))}
              />
              {THREAD_INFO[thread].name}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="block space-y-1">
        <span className="text-sm font-semibold text-slate-700">State</span>
        <select name="state" defaultValue={initial?.state ?? "developing"} className="block min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900">
          {STORY_STATES.filter((one) => one !== "archived").map((one) => (
            <option key={one} value={one}>{STATE_NAME[one]}</option>
          ))}
        </select>
      </label>
      {state.error ? <p role="alert" className="text-sm font-semibold text-rose-700">{state.error}</p> : null}
      <PendingButton
        pendingText="Saving…"
        className="flex min-h-12 w-full items-center justify-center rounded-xl bg-[#ff0000] px-4 text-base font-semibold text-white hover:bg-red-700"
      >
        {storyId ? "Save storyline" : "Add storyline"}
      </PendingButton>
      <Link href={back} className="flex min-h-11 items-center justify-center text-sm font-semibold text-slate-600 underline underline-offset-2">
        Cancel
      </Link>
    </form>
  );
}
