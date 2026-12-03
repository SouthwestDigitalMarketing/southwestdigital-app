"use client";

import { useActionState, useState } from "react";
import { editOption, type PlanFormState } from "@/app/(app)/showrunner/plan/actions";

const start: PlanFormState = { error: null };

/**
 * Edit a title option in Tom's own words (Tom, 2026-12-03): title, thumbnail words and first line line up from the
 * start. Saving makes a new plan version and picks this option.
 */
export function EditPlanOption({
  planId,
  index,
  option,
}: {
  planId: string;
  index: number;
  option: { title: string; thumbnail: string; firstLine: string };
}) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(async (previous: PlanFormState, data: FormData) => {
    const result = await editOption(previous, data);
    if (!result.error) setOpen(false);
    return result;
  }, start);

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="rounded-full border border-slate-300 px-3 py-1 text-xs font-semibold text-slate-700">
        Edit
      </button>
    );
  }
  const field = "mt-1 w-full rounded-xl border border-slate-200 bg-white p-2.5 text-base text-slate-900";
  return (
    <form action={action} className="mt-1 w-full space-y-3">
      <input type="hidden" name="id" value={planId} />
      <input type="hidden" name="index" value={index} />
      <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500">
        Title
        <input name="title" required maxLength={90} defaultValue={option.title} className={field} />
      </label>
      <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500">
        Thumbnail words
        <input name="thumbnail" required maxLength={60} defaultValue={option.thumbnail} className={`${field} font-bold uppercase`} />
      </label>
      <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500">
        First line
        <textarea name="firstLine" required maxLength={300} rows={3} defaultValue={option.firstLine} className={field} />
      </label>
      <div className="flex gap-2">
        <button type="submit" disabled={pending} className="flex-1 rounded-full bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white disabled:bg-slate-400">
          {pending ? "Saving…" : "Save"}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="rounded-full border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700">
          Cancel
        </button>
      </div>
      {state.error && !pending ? <p role="alert" className="text-sm text-rose-700">{state.error}</p> : null}
    </form>
  );
}
