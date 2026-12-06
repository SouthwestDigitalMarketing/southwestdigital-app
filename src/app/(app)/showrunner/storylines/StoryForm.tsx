"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { flushSync } from "react-dom";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Sparkles } from "lucide-react";
import type { Thread } from "@/lib/showrunner/editorial";
import { draftStory, draftStoryJourney, saveStory, type SaveStoryState } from "./actions";

const START: SaveStoryState = { error: null, savedId: null };

export type StoryValues = { title: string; question: string; destination: string; background: string; threads: Thread[]; state: string };

/**
 * A storyline's details (Tom, 2026-12-06): only what it is about, in Tom's words (saved with the storyline; the facts
 * Johnny drafts from), and Generate storyline. Generate writes the title, question, where it's going and threads
 * (kept as hidden fields; the title heads the page), saves, drafts the hero's journey and opens that tab. On an existing
 * storyline the box also saves itself when Tom leaves it.
 */
export function StoryForm({ momentId, back, storyId = null, initial }: { momentId: string | null; back: string; storyId?: string | null; initial?: StoryValues }) {
  const [state, action, saving] = useActionState(saveStory, START);
  const form = useRef<HTMLFormElement>(null);
  const router = useRouter();
  const [title, setTitle] = useState(initial?.title ?? "");
  const [question, setQuestion] = useState(initial?.question ?? "");
  const [destination, setDestination] = useState(initial?.destination ?? "");
  const [threads, setThreads] = useState<Thread[]>(initial?.threads ?? []);
  const [background, setBackground] = useState(initial?.background ?? "");
  const [savedBackground, setSavedBackground] = useState(initial?.background ?? "");
  const [note, setNote] = useState<string | null>(null);
  const [drafting, startDraft] = useTransition();

  // Generate storyline saves, then drafts the hero's journey and opens it. A plain save of a new storyline goes back to
  // where Tom came from, with ?added= so that screen flashes it.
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

  // Leaving the box on an existing storyline saves it, if it changed.
  function saveIfChanged() {
    if (storyId && title.trim() && background.trim() !== savedBackground.trim()) {
      setSavedBackground(background);
      form.current?.requestSubmit();
    }
  }

  function generate() {
    setNote(null);
    if (!background.trim() && !momentId) {
      setNote("Say what the storyline is about first.");
      return;
    }
    startDraft(async () => {
      const result = await draftStory(momentId, background);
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
      setSavedBackground(background);
      generated.current = true;
      form.current?.requestSubmit();
    });
  }

  return (
    <form ref={form} action={action} onBlur={saveIfChanged} className="mt-4 space-y-4">
      {momentId ? <input type="hidden" name="momentId" value={momentId} /> : null}
      {storyId ? <input type="hidden" name="storyId" value={storyId} /> : null}
      {/* Written by Generate storyline; not shown (Tom, 2026-12-06). */}
      <input type="hidden" name="title" value={title} />
      <input type="hidden" name="question" value={question} />
      <input type="hidden" name="destination" value={destination} />
      <input type="hidden" name="state" value={initial?.state ?? "developing"} />
      {threads.map((thread) => (
        <input key={thread} type="hidden" name="threads" value={thread} />
      ))}
      <div className="space-y-2">
        <label htmlFor="story-about" className="block text-sm font-semibold text-slate-700">
          {momentId ? "Anything to add? (optional)" : "What is the storyline about?"}
        </label>
        {/* Bigger, and drag the corner to resize (Tom, 2026-12-06: whole paragraphs go here). */}
        <textarea
          id="story-about"
          name="background"
          rows={10}
          maxLength={8000}
          value={background}
          onChange={(event) => setBackground(event.target.value)}
          placeholder="What happened, what's at stake, and what has to happen next. Just the facts."
          className="block min-h-48 w-full resize-y rounded-xl border border-slate-300 bg-white p-3 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400"
        />
      </div>
      {state.error ? <p role="alert" className="text-sm font-semibold text-rose-700">{state.error}</p> : null}
      {note ? <p role="alert" className="text-sm text-amber-800">{note}</p> : null}
      {storyId && (saving || state.savedId) ? (
        <p aria-live="polite" className="text-sm text-slate-500">{saving ? "Saving…" : "Saved"}</p>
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
