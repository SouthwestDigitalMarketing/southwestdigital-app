"use client";

import { useState, useTransition } from "react";
import { addTaskAction } from "./actions";

/** Add a task straight to the Run Sheet (Tom, 2026-12-13: tasks live in SWapp, not pipe). */
export function AddTask({ brands, defaultBrand }: { brands: Array<{ slug: string; name: string }>; defaultBrand: string }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [dueOn, setDueOn] = useState("");
  const [brand, setBrand] = useState(defaultBrand);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, start] = useTransition();

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium lg:order-2 text-slate-700 hover:bg-slate-50"
      >
        Add task
      </button>
    );
  }
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    start(async () => {
      try {
        const { number } = await addTaskAction({ title, brandSlug: brand, dueOn });
        setTitle("");
        setDueOn("");
        setMessage(`Added task #${number}.`);
      } catch (e) {
        setMessage(e instanceof Error ? e.message : "That did not work.");
      }
    });
  };
  return (
    <form onSubmit={submit} className="order-last flex w-full flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-3 text-sm">
      <input
        autoFocus
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="What needs doing?"
        aria-label="Task"
        className="min-w-0 flex-1 basis-full rounded-lg border border-slate-300 px-3 py-2 sm:basis-auto"
      />
      <input
        type="date"
        value={dueOn}
        onChange={(e) => setDueOn(e.target.value)}
        aria-label="Due date (optional)"
        className="rounded-lg border border-slate-300 px-2 py-2"
      />
      <select value={brand} onChange={(e) => setBrand(e.target.value)} aria-label="For" className="rounded-lg border border-slate-300 bg-white px-2 py-2">
        {brands.map((b) => (
          <option key={b.slug} value={b.slug}>
            {b.name}
          </option>
        ))}
      </select>
      <button type="submit" disabled={pending || !title.trim()} className="rounded-lg bg-slate-900 px-3 py-2 font-medium text-white disabled:opacity-50">
        Add
      </button>
      <button type="button" onClick={() => setOpen(false)} className="px-2 py-2 text-slate-500 hover:text-slate-800">
        Close
      </button>
      {message ? <p className="basis-full text-xs text-slate-600">{message}</p> : null}
    </form>
  );
}
