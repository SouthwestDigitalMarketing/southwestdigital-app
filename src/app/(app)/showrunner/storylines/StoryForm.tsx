"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { flushSync } from "react-dom";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Sparkles } from "lucide-react";
import { STORY_STATES, THREAD_INFO, THREADS, type Thread } from "@/lib/showrunner/editorial";
import { draftStory, draftStoryJourney, saveStory, type SaveStoryState } from "./actions";

const START: SaveStoryState = { error: null, savedId: null };
const STATE_NAME: Record<string, string> = { open: "Open", developing: "Developing", resolved: "Resolved", archived: "Archived" };

/**
 * A storyline's details (Tom, 2026-12-06). Generate storyline (the red button at the bottom) writes the title, question,
 * where it's going and threads from the box (and the moment Tom came from), saves them, drafts the hero's journey and
 * opens that tab; with the box empty it saves the fields as typed first. No Save button: on an existing storyline each field saves itself when Tom leaves it. A new
 * storyline goes straight back to where Tom came from, with ?added= so that screen flashes it.
 */
/** The saved fields as one string, to tell whether leaving a field changed anything. */
function snapshot(title: string, question: string, destination: string, threads: Thread[]): string {
  return JSON.stringify([title.trim(), question.trim(), destination.trim(), [...threads].sort()]);
}

export type StoryValues = { title: string; question: string; destination: string; threads: Thread[]; state: string };

export function StoryForm({ momentId, back, storyId = null, initial }: { momentId: string | null; back: string; storyId?: string | null; initial?: StoryValues }) {
  const [state, action, saving] = useActionState(saveStory, START);
  const form = useRef<HTMLFormElement>(null);
  // What was last saved, so leaving a field only saves a real change.
  const [savedAs, setSavedAs] = useState(() => snapshot(initial?.title ?? "", initial?.question ?? "", initial?.destination ?? "", initial?.threads ?? []));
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
  // Generate storyline saves, then drafts the hero's journey and opens it (Tom, 2026-12-06). A plain save of a new
  // storyline goes back to where Tom came from, with ?added= so that screen flashes it.
  const generated = useRef(false);
  const [journeyNote, setJourneyNote] = useState<string | null>(null);
  useEffect(() => {
    const id = state.savedId;
    if (!id) return;
    if (generated.current) {
      generated.current = false;
      void draftStoryJourney(id).then((result) => {
        if (result.error) setJourneyNote(`Saved. The journey could not be drafted: ${result.error}`);
        router.push(`/showrunner/storylines/${encodeURIComponent(id)}?tab=journey&back=${encodeURIComponent(back)}`);
      });
      return;
    }
    if (!storyId) router.replace(`${back}${back.includes("?") ? "&" : "?"}added=${encodeURIComponent(id)}`);
  }, [state.savedId, storyId, back, router]);
  if (state.savedId && !storyId && !journeyNote) return <p className="mt-4 text-sm text-slate-500">Saved. Drafting the hero’s journey…</p>;

  function save() {
    setSavedAs(snapshot(title, question, destination, threads));
    form.current?.requestSubmit();
  }

  // Leaving a field on an existing storyline saves it, if it changed.
  function saveIfChanged() {
    if (storyId && title.trim() && snapshot(title, question, destination, threads) !== savedAs) save();
  }

  function generate() {
    setNote(null);
    if (!about.trim() && !momentId) {
      if (title.trim()) {
        generated.current = true;
        save();
      } else setNote("Say what the storyline is about first.");
      return;
    }
    startDraft(async () => {
      const result = await draftStory(momentId, about);
      if (!result.ok) {
        setNote(result.error);
        return;
      }
      flushSync(() => {
        setTitle(result.draft.title);
        setQuestion(result.draft.question);
        setDestination(result.draft.destination);
        setThreads(result.draft.threads);
      });
      setSavedAs(snapshot(result.draft.title, result.draft.question, result.draft.destination, result.draft.threads));
      generated.current = true;
      form.current?.requestSubmit();
    });
  }

  return (
    <form ref={form} action={action} onBlur={saveIfChanged} className="mt-4 space-y-4">
      {momentId ? <input type="hidden" name="momentId" value={momentId} /> : null}
      {storyId ? <input type="hidden" name="storyId" value={storyId} /> : null}
      <div className="space-y-2">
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
                onChange={(event) => {
                  const next = event.target.checked ? [...threads, thread] : threads.filter((one) => one !== thread);
                  flushSync(() => setThreads(next));
                  if (storyId && title.trim()) {
                    setSavedAs(snapshot(title, question, destination, next));
                    form.current?.requestSubmit();
                  }
                }}
              />
              {THREAD_INFO[thread].name}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="block space-y-1">
        <span className="text-sm font-semibold text-slate-700">State</span>
        <select name="state" defaultValue={initial?.state ?? "developing"} onChange={() => (storyId && title.trim() ? form.current?.requestSubmit() : undefined)} className="block min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900">
          {STORY_STATES.filter((one) => one !== "archived").map((one) => (
            <option key={one} value={one}>{STATE_NAME[one]}</option>
          ))}
        </select>
      </label>
      {state.error ? <p role="alert" className="text-sm font-semibold text-rose-700">{state.error}</p> : null}
      {note ? <p role="alert" className="text-sm text-amber-800">{note}</p> : null}
      {storyId ? (
        <p aria-live="polite" className="text-sm text-slate-500">{saving ? "Saving…" : state.savedId ? "Saved" : "Changes save when you leave a field."}</p>
      ) : null}
      <button
        type="button"
        onClick={generate}
        disabled={drafting || saving}
        className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#ff0000] px-4 text-base font-semibold text-white hover:bg-red-700 disabled:opacity-60"
      >
        <Sparkles size={18} aria-hidden="true" /> {drafting ? "Generating…" : saving ? "Saving…" : "Generate storyline"}
      </button>
      {journeyNote ? <p role="alert" className="text-sm text-amber-800">{journeyNote}</p> : null}
      <Link href={back} className="flex min-h-11 items-center justify-center text-sm font-semibold text-slate-600 underline underline-offset-2">
        Cancel
      </Link>
    </form>
  );
}
