import { Check, Circle } from "lucide-react";
import { OUTCOME_LABEL, type Solution } from "@/lib/showrunner/episode";
import { setDue, startNextEpisode, toggleShot } from "@/app/(app)/showrunner/video/episode-actions";
import { PendingButton } from "../PendingButton";
import { NoteForm, ResultForm } from "./PartTwoForms";

const label = "text-xs font-semibold uppercase tracking-wide";

/**
 * Part 2's Spark step (Tom, 2026-12-06, prototype "Part 2 · doing the plan" and "did it work?"): the plan Johnny wrote,
 * the shots to film while doing it, notes as Tom goes, the due date, then Did it work? Once Tom has answered: the
 * payoff, the line Part 2 ends on, the new problem, and Start the next episode. Johnny writes the plan, never the result.
 */
export function PartTwo({ planId, solution }: { planId: string; solution: Solution }) {
  const done = solution.shots.filter((shot) => shot.doneAt).length;
  const result = solution.result;
  return (
    <div className="space-y-4">
      <div>
        <p className={`${label} text-rose-700`}>The problem (Part 1)</p>
        <p className="mt-1 text-sm text-slate-700">{solution.problem}</p>
        {solution.metaphor ? <p className="mt-1 text-sm text-slate-600"><b>The metaphor:</b> {solution.metaphor}</p> : null}
      </div>
      <div className="border-t border-slate-200 pt-3">
        <p className={`${label} text-blue-800`}>The plan</p>
        <p className="mt-1 text-base font-semibold text-slate-900">{solution.title}</p>
        <ol className="mt-1 list-decimal space-y-0.5 pl-5 text-sm text-slate-700">
          {solution.steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
        {solution.success ? <p className="mt-2 text-sm text-slate-700"><b>We’ll know it worked if:</b> {solution.success}</p> : null}
        <form action={setDue.bind(null, planId)} className="mt-2 flex flex-wrap items-center gap-2 text-sm text-slate-700">
          <label htmlFor={`due-${planId}`} className="font-semibold">Due</label>
          <input id={`due-${planId}`} type="date" name="due" defaultValue={solution.due ?? ""} className="min-h-10 rounded-lg border border-slate-300 bg-white px-2" />
          <PendingButton className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700">Save</PendingButton>
        </form>
      </div>

      <div className="border-t border-slate-200 pt-3">
        <p className={`${label} text-slate-500`}>Film while you do it · {done} of {solution.shots.length}</p>
        <ul className="mt-2 space-y-1.5">
          {solution.shots.map((shot, at) => (
            <li key={`${at}-${shot.label}`}>
              <form action={toggleShot.bind(null, planId, at)}>
                <button
                  type="submit"
                  aria-pressed={Boolean(shot.doneAt)}
                  className={`flex min-h-11 w-full items-center gap-2 rounded-xl border px-3 text-left text-sm ${
                    shot.doneAt ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-slate-200 bg-white text-slate-800"
                  }`}
                >
                  {shot.doneAt ? <Check size={16} aria-hidden="true" className="shrink-0 text-emerald-700" /> : <Circle size={16} aria-hidden="true" className="shrink-0 text-slate-400" />}
                  <span className="flex-1">{shot.label}</span>
                  {shot.doneAt ? null : <span className="text-xs font-semibold text-rose-700">Film</span>}
                </button>
              </form>
            </li>
          ))}
        </ul>
        <p className="mt-1 text-xs text-slate-500">Tap a shot when it’s filmed. Send the clips the usual way from your phone.</p>
      </div>

      <div className="border-t border-slate-200 pt-3">
        <p className={`${label} text-slate-500`}>Notes as you go</p>
        {solution.notes.length ? (
          <ul className="mt-1 space-y-1 text-sm text-slate-700">
            {solution.notes.map((note) => (
              <li key={note.at}>
                <span className="text-xs text-slate-500">
                  {new Date(note.at).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/Chicago" })}:
                </span>{" "}
                {note.text}
              </li>
            ))}
          </ul>
        ) : null}
        <NoteForm planId={planId} />
      </div>

      {result ? (
        <div className="space-y-3 border-t border-slate-200 pt-3">
          <p className="text-base font-semibold text-slate-900">Did it work? {OUTCOME_LABEL[result.outcome]}</p>
          <div>
            <p className={`${label} text-slate-500`}>What happened (your words)</p>
            <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{result.text}</p>
          </div>
          <div>
            <p className={`${label} text-emerald-800`}>The payoff</p>
            <p className="mt-1 text-sm font-semibold text-slate-900">{result.payoff}</p>
          </div>
          <div>
            <p className={`${label} text-rose-700`}>The new problem (next episode)</p>
            <p className="mt-1 text-sm font-semibold text-slate-900">{result.newProblem}</p>
            <p className="mt-1 text-sm italic text-slate-600">Part 2 ends on: “{result.endLine}”</p>
          </div>
          <p className="text-sm text-slate-700">
            <b>Ending check:</b> answers Part 1 {result.checks.answers ? "✓" : "– not yet"} · leaves one open question {result.checks.leavesOpen ? "✓" : "– not yet"}
          </p>
          <p className="text-sm text-slate-600">Part 2’s idea is written from this. Go to <b>Idea</b> to plan it.</p>
          <form action={startNextEpisode.bind(null, planId)}>
            <PendingButton className="flex min-h-11 w-full items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800">
              Start the next episode from the new problem
            </PendingButton>
          </form>
          <details>
            <summary className="cursor-pointer text-sm font-semibold text-slate-600">Change the answer</summary>
            <div className="mt-2">
              <ResultForm planId={planId} />
            </div>
          </details>
        </div>
      ) : (
        <div className="border-t border-slate-200 pt-3">
          <ResultForm planId={planId} />
        </div>
      )}
    </div>
  );
}
