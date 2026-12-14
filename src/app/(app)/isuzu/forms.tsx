"use client";

import { useActionState } from "react";
import { saveItem, saveMileage, saveTask, type SaveState } from "./actions";

const input = "mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900";
const label = "block text-sm font-medium text-slate-700";

function Feedback({ state, pending }: { state: SaveState; pending: boolean }) {
  if (pending) return <span className="text-sm text-slate-500">Saving…</span>;
  if (state.error) return <span role="alert" className="text-sm text-red-700">{state.error}</span>;
  if (state.saved) return <span className="text-sm text-emerald-700">Saved.</span>;
  return null;
}

export function MileageForm({ mileage }: { mileage: number | null }) {
  const [state, action, pending] = useActionState(saveMileage, {});
  return (
    <form action={action} className="flex flex-wrap items-end gap-3">
      <label className={label}>
        Odometer today
        <input name="mileage" inputMode="numeric" defaultValue={mileage ?? ""} placeholder="158000" className={`${input} w-36`} />
      </label>
      <button type="submit" disabled={pending} className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-60">Update miles</button>
      <Feedback state={state} pending={pending} />
    </form>
  );
}

export type ItemFormItem = {
  kind: "maintenance" | "repair" | "upgrade";
  slug: string;
  status: string;
  summary: string;
  notes: string;
  intervalMonths: number | null;
  intervalMiles: number | null;
  lastDoneAt: string | null;
  lastDoneMiles: number | null;
};

export function ItemForm({ item, statuses, today, mileage }: { item: ItemFormItem; statuses: readonly string[]; today: string; mileage: number | null }) {
  const [state, action, pending] = useActionState(saveItem, {});
  const maintenance = item.kind === "maintenance";
  return (
    <form action={action} className="mt-6 max-w-2xl space-y-5">
      <input type="hidden" name="kind" value={item.kind} />
      <input type="hidden" name="slug" value={item.slug} />
      {maintenance ? (
        <>
          <fieldset className="grid gap-4 sm:grid-cols-2">
            <legend className="mb-2 text-sm font-semibold text-slate-900">Repeat every</legend>
            <label className={label}>Miles<input name="intervalMiles" inputMode="numeric" defaultValue={item.intervalMiles ?? ""} placeholder="5000" className={input} /></label>
            <label className={label}>Months<input name="intervalMonths" inputMode="numeric" defaultValue={item.intervalMonths ?? ""} placeholder="6" className={input} /></label>
          </fieldset>
          <fieldset className="grid gap-4 sm:grid-cols-2">
            <legend className="mb-2 text-sm font-semibold text-slate-900">Last done</legend>
            <label className={label}>Date<input type="date" name="lastDoneAt" defaultValue={item.lastDoneAt ?? ""} max={today} className={input} /></label>
            <label className={label}>Odometer<input name="lastDoneMiles" inputMode="numeric" defaultValue={item.lastDoneMiles ?? ""} placeholder={mileage ? String(mileage) : ""} className={input} /></label>
          </fieldset>
        </>
      ) : (
        <>
          <label className={label}>
            Status
            <select name="status" defaultValue={item.status || statuses[0]} className={input}>
              {statuses.map((s) => <option key={s}>{s}</option>)}
            </select>
          </label>
          <label className={label}>Summary<textarea name="summary" rows={3} defaultValue={item.summary} className={input} /></label>
        </>
      )}
      <label className={label}>Notes<textarea name="notes" rows={8} defaultValue={item.notes} className={input} /></label>
      <div className="flex items-center gap-3">
        <button type="submit" disabled={pending} className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-60">Save</button>
        <Feedback state={state} pending={pending} />
      </div>
    </form>
  );
}

/** A plan line's answer (questions) or notes (everything else). */
export function TaskAnswerForm({ item, task, answer, question }: { item: string; task: string; answer: string; question: boolean }) {
  const [state, action, pending] = useActionState(saveTask, {});
  return (
    <form action={action} className="mt-3 space-y-2">
      <input type="hidden" name="item" value={item} />
      <input type="hidden" name="task" value={task} />
      <label className={label}>
        {question ? "What they said" : "Notes"}
        <textarea name="answer" rows={question ? 2 : 3} defaultValue={answer} placeholder={question ? "Type the answer here" : ""} className={input} />
      </label>
      <div className="flex items-center gap-3">
        <button type="submit" disabled={pending} className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-60">Save</button>
        <Feedback state={state} pending={pending} />
      </div>
    </form>
  );
}

/** Tick or untick a plan line. */
export function TaskDoneButton({ item, task, done }: { item: string; task: string; done: boolean }) {
  const [state, action, pending] = useActionState(saveTask, {});
  return (
    <form action={action} className="flex items-center gap-3">
      <input type="hidden" name="item" value={item} />
      <input type="hidden" name="task" value={task} />
      <input type="hidden" name="done" value={done ? "false" : "true"} />
      <button type="submit" disabled={pending} className={`rounded-md px-3 py-1.5 text-sm font-medium disabled:opacity-60 ${done ? "border border-slate-300 bg-white text-slate-700" : "bg-emerald-700 text-white"}`}>
        {done ? "Mark not done" : "Mark done"}
      </button>
      <Feedback state={state} pending={pending} />
    </form>
  );
}
