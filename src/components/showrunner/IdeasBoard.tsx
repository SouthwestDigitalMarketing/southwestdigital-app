"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Archive, ChevronDown, Clapperboard, RotateCcw, Star, Trash2 } from "lucide-react";
import { addIdea, changeIdea, deleteIdea, type IdeaChange } from "@/app/(app)/showrunner/ideas/actions";
import { IDEA_NOTE_MAX, IDEA_TEXT_MAX, sortIdeas, type Idea } from "@/lib/showrunner/ideas";

type Toast = { message: string; undo?: () => void };

/**
 * Ideas list (Tom, 2026-12-03). The list lives here and every tap shows at once (optimistic); the server answers
 * after. A failed save puts the row back and says so.
 */
export function IdeasBoard({ initial }: { initial: Idea[] }) {
  const [ideas, setIdeas] = useState<Idea[]>(initial);
  const [draft, setDraft] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 7000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const replace = (id: string, next: Idea | null) =>
    setIdeas((list) => (next ? list.map((row) => (row.id === id ? next : row)) : list.filter((row) => row.id !== id)));

  async function add(event: React.FormEvent) {
    event.preventDefault();
    const text = draft.trim();
    if (!text) return;
    const temp: Idea = { id: `new-${Date.now()}`, text, note: null, starred: false, archivedAt: null, planId: null, createdAt: new Date().toISOString() };
    setIdeas((list) => [temp, ...list]);
    setDraft("");
    setError(null);
    input.current?.focus();
    const saved = await addIdea(text);
    if (saved.ok) replace(temp.id, saved.idea);
    else {
      replace(temp.id, null);
      setDraft(text);
      setError(saved.error);
    }
  }

  /** Apply a change now, save it, put the old row back if the save fails. */
  async function change(idea: Idea, patch: IdeaChange, toastOnDone?: Toast) {
    const before = idea;
    const optimistic: Idea = {
      ...idea,
      ...(patch.text !== undefined ? { text: patch.text.trim() } : {}),
      ...(patch.note !== undefined ? { note: patch.note?.trim() || null } : {}),
      ...(patch.starred !== undefined ? { starred: patch.starred } : {}),
      ...(patch.archived !== undefined ? { archivedAt: patch.archived ? new Date().toISOString() : null } : {}),
    };
    replace(idea.id, optimistic);
    setError(null);
    if (toastOnDone) setToast(toastOnDone);
    const saved = await changeIdea(idea.id, patch);
    if (saved.ok) replace(idea.id, saved.idea);
    else {
      replace(idea.id, before);
      setToast(null);
      setError(saved.error);
    }
  }

  function archive(idea: Idea) {
    setOpen(null);
    void change(idea, { archived: true }, { message: "Idea archived.", undo: () => void change({ ...idea, archivedAt: new Date().toISOString() }, { archived: false }) });
  }

  async function remove(idea: Idea) {
    replace(idea.id, null);
    const done = await deleteIdea(idea.id);
    if (!done.ok) {
      setIdeas((list) => [...list, idea]);
      setError(done.error ?? "Could not delete it.");
    } else setToast({ message: "Deleted for good." });
  }

  const active = sortIdeas(ideas.filter((row) => !row.archivedAt));
  const archived = sortIdeas(ideas.filter((row) => row.archivedAt));

  return (
    <div className="mt-4">
      <form onSubmit={add} className="flex gap-2">
        <label className="sr-only" htmlFor="new-idea">New idea</label>
        <input
          id="new-idea"
          ref={input}
          value={draft}
          onChange={(event) => setDraft(event.target.value.slice(0, IDEA_TEXT_MAX))}
          placeholder="New idea (tap the mic to talk)"
          enterKeyHint="done"
          autoComplete="off"
          className="min-w-0 flex-1 rounded-full border border-slate-200 bg-white px-4 py-3 text-base text-slate-900"
        />
        <button type="submit" disabled={!draft.trim()} className="shrink-0 rounded-full bg-slate-900 px-5 py-3 text-base font-semibold text-white disabled:bg-slate-400">
          Add
        </button>
      </form>
      {error ? <p role="alert" className="mt-2 text-sm text-rose-700">{error}</p> : null}

      {active.length ? (
        <ul className="mt-4 divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-white">
          {active.map((idea) => (
            <IdeaRow
              key={idea.id}
              idea={idea}
              open={open === idea.id}
              onToggle={() => setOpen(open === idea.id ? null : idea.id)}
              onStar={() => void change(idea, { starred: !idea.starred })}
              onSave={(text, note) => {
                setOpen(null);
                void change(idea, { text, note });
              }}
              onArchive={() => archive(idea)}
            />
          ))}
        </ul>
      ) : (
        <p className="mt-4 rounded-2xl border border-dashed border-slate-300 p-4 text-sm text-slate-600">No ideas yet. Type one above.</p>
      )}

      {archived.length ? (
        <div className="mt-6">
          <button type="button" onClick={() => setShowArchived((value) => !value)} className="text-sm font-semibold text-slate-600 underline">
            {showArchived ? "Hide archived" : `Show archived (${archived.length})`}
          </button>
          {showArchived ? (
            <ul className="mt-2 divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-white">
              {archived.map((idea) => (
                <ArchivedRow key={idea.id} idea={idea} onRestore={() => void change(idea, { archived: false })} onDelete={() => void remove(idea)} />
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      {toast ? (
        <div role="status" className="fixed inset-x-4 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-50 mx-auto flex max-w-md items-center justify-between gap-3 rounded-full bg-slate-900 px-5 py-3 text-sm text-white shadow-lg">
          <span>{toast.message}</span>
          {toast.undo ? (
            <button
              type="button"
              onClick={() => {
                toast.undo?.();
                setToast(null);
              }}
              className="font-semibold text-amber-300 underline"
            >
              Undo
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function IdeaRow({
  idea,
  open,
  onToggle,
  onStar,
  onSave,
  onArchive,
}: {
  idea: Idea;
  open: boolean;
  onToggle: () => void;
  onStar: () => void;
  onSave: (text: string, note: string) => void;
  onArchive: () => void;
}) {
  const saving = idea.id.startsWith("new-");
  return (
    <li>
      <div className="flex items-start gap-1 p-2">
        <button
          type="button"
          onClick={onStar}
          disabled={saving}
          aria-pressed={idea.starred}
          aria-label={idea.starred ? "Unstar" : "Star"}
          className="shrink-0 rounded-full p-2.5"
        >
          <Star size={22} className={idea.starred ? "fill-amber-400 text-amber-500" : "text-slate-400"} aria-hidden="true" />
        </button>
        <button type="button" onClick={onToggle} disabled={saving} aria-expanded={open} className="flex min-w-0 flex-1 items-start gap-2 py-2.5 text-left">
          <span className="min-w-0 flex-1">
            <span className="block break-words text-base text-slate-900">{idea.text}</span>
            {idea.note && !open ? <span className="mt-0.5 block truncate text-sm text-slate-500">{idea.note}</span> : null}
          </span>
          <ChevronDown size={18} className={`mt-1 shrink-0 text-slate-400 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
        </button>
        {idea.planId ? (
          <Link href={`/showrunner/new?plan=${idea.planId}`} className="mt-2.5 shrink-0 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800">
            Planned
          </Link>
        ) : null}
      </div>
      {open ? <IdeaEditor idea={idea} onSave={onSave} onArchive={onArchive} /> : null}
    </li>
  );
}

function IdeaEditor({ idea, onSave, onArchive }: { idea: Idea; onSave: (text: string, note: string) => void; onArchive: () => void }) {
  const [text, setText] = useState(idea.text);
  const [note, setNote] = useState(idea.note ?? "");
  const changed = text.trim() !== idea.text || (note.trim() || null) !== idea.note;
  return (
    <div className="space-y-3 border-t border-slate-100 bg-slate-50 p-3">
      <label className="block">
        <span className="block text-sm font-semibold text-slate-700">Idea</span>
        <textarea
          value={text}
          onChange={(event) => setText(event.target.value.slice(0, IDEA_TEXT_MAX))}
          rows={2}
          className="mt-1 w-full rounded-xl border border-slate-200 bg-white p-3 text-base text-slate-900"
        />
      </label>
      <label className="block">
        <span className="block text-sm font-semibold text-slate-700">Notes</span>
        <textarea
          value={note}
          onChange={(event) => setNote(event.target.value.slice(0, IDEA_NOTE_MAX))}
          rows={4}
          placeholder="Anything else to remember about it"
          className="mt-1 w-full rounded-xl border border-slate-200 bg-white p-3 text-base text-slate-900"
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={!changed || !text.trim()}
          onClick={() => onSave(text, note)}
          className="rounded-full bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white disabled:bg-slate-400"
        >
          Save
        </button>
        <Link
          href={`/showrunner/new?idea=${encodeURIComponent(idea.id)}`}
          className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-900"
        >
          <Clapperboard size={16} aria-hidden="true" /> {idea.planId ? "Plan it again" : "Plan it"}
        </Link>
        <button
          type="button"
          onClick={onArchive}
          className="ml-auto inline-flex items-center gap-1.5 rounded-full px-3 py-2.5 text-sm font-semibold text-slate-600"
        >
          <Archive size={16} aria-hidden="true" /> Archive
        </button>
      </div>
    </div>
  );
}

function ArchivedRow({ idea, onRestore, onDelete }: { idea: Idea; onRestore: () => void; onDelete: () => void }) {
  const [confirming, setConfirming] = useState(false);
  useEffect(() => {
    if (!confirming) return;
    const timer = window.setTimeout(() => setConfirming(false), 4000);
    return () => window.clearTimeout(timer);
  }, [confirming]);
  return (
    <li className="flex items-center gap-2 p-3">
      <span className="min-w-0 flex-1 break-words text-sm text-slate-600">{idea.text}</span>
      <button type="button" onClick={onRestore} className="inline-flex shrink-0 items-center gap-1 rounded-full border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-900">
        <RotateCcw size={14} aria-hidden="true" /> Restore
      </button>
      <button
        type="button"
        onClick={() => (confirming ? onDelete() : setConfirming(true))}
        aria-label={confirming ? "Tap again to delete for good" : "Delete for good"}
        className={`inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-2 text-xs font-semibold ${confirming ? "bg-rose-600 text-white" : "text-rose-700"}`}
      >
        <Trash2 size={14} aria-hidden="true" /> {confirming ? "Sure?" : ""}
      </button>
    </li>
  );
}
