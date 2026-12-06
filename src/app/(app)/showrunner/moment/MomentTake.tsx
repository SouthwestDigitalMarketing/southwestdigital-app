import Link from "next/link";
import { Check, CircleHelp, X } from "lucide-react";
import { PendingButton } from "@/components/showrunner/phases/PendingButton";
import { ThreadPills } from "@/components/showrunner/editorial/ThreadPills";
import { GATE_INFO, OUTCOME_INFO, type Assessment, type Decision } from "@/lib/showrunner/editorial";
import type { Moment, Story } from "@/lib/showrunner/moment-load";
import { decideMoment } from "./actions";
import { AskAgainForm } from "./AskAgainForm";

const OUTCOME_STYLE = {
  make: "bg-emerald-50 text-emerald-800",
  reframe: "bg-blue-50 text-blue-800",
  later: "bg-amber-50 text-amber-900",
  drop: "bg-slate-100 text-slate-700",
} as const;

/** Which of Tom's buttons is the red one: Johnny's recommendation (reframe means make it with the new angle). */
function primary(assessment: Assessment | null): Decision | null {
  if (!assessment) return null;
  return assessment.outcome === "reframe" ? "make" : assessment.outcome;
}

/** "5 of 6 checks pass · Truth: not sure" */
function checksLine(take: Assessment): string {
  const passed = take.gates.filter((row) => row.result === "pass").length;
  const rest = take.gates
    .filter((row) => row.result !== "pass")
    .map((row) => `${GATE_INFO[row.gate].name}: ${row.result === "fail" ? "fails" : "not sure"}`);
  return [`${passed} of ${take.gates.length} checks pass`, ...rest].join(" · ");
}

/**
 * Johnny's take on one moment (Tom, 2026-12-06): his call, the threads, his reason, an answer box under his question,
 * the working title and angle, the six checks folded into one line, and Tom's three buttons (one red: Johnny's pick).
 * Shown inside a video's Spark step and on the moment page; the same parts in both.
 */
export function MomentTake({ moment, stories }: { moment: Moment; stories: Story[] }) {
  const take = moment.assessment;
  const made = moment.decision === "make" && moment.planId;
  return (
    <div className="space-y-3">
      <details className="rounded-xl border border-slate-200 bg-white px-3 py-2">
        <summary className="cursor-pointer text-sm font-semibold text-slate-700">What you told him (private)</summary>
        <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">{moment.text}</p>
      </details>

      {take ? (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded-full px-3 py-1 text-sm font-semibold ${OUTCOME_STYLE[take.outcome]}`}>{OUTCOME_INFO[take.outcome].name}</span>
            <ThreadPills threads={take.threads} />
          </div>
          <p className="text-base leading-relaxed text-slate-900">{take.reason}</p>
          {take.overridden ? <p className="text-sm font-semibold text-amber-900">{take.overridden}</p> : null}
          {take.question && !made ? (
            <div className="space-y-2 rounded-xl bg-amber-50 p-3">
              <p className="flex gap-2 text-sm font-semibold text-amber-950">
                <CircleHelp size={18} aria-hidden="true" className="mt-0.5 shrink-0" /> {take.question}
              </p>
              <AskAgainForm id={moment.id} answer />
            </div>
          ) : null}
          {take.title || take.angle ? (
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              {take.title ? <p className="text-base font-semibold text-slate-900">{take.title}</p> : null}
              {take.angle ? <p className="mt-1 text-sm leading-relaxed text-slate-700">{take.angle}</p> : null}
              {take.hook ? <p className="mt-2 text-sm italic text-slate-600">“{take.hook}”</p> : null}
              {take.audienceValue ? <p className="mt-2 text-xs text-slate-500">For an investor: {take.audienceValue}</p> : null}
            </div>
          ) : null}
          <details className="rounded-xl border border-slate-200 bg-white px-3 py-2">
            <summary className="cursor-pointer text-sm font-semibold text-slate-700">{checksLine(take)}</summary>
            <ul className="mt-1 divide-y divide-slate-100">
              {take.gates.map((row) => (
                <li key={row.gate} className="flex gap-2 py-2 text-sm">
                  {row.result === "pass" ? (
                    <Check size={18} aria-label="Pass" className="shrink-0 text-emerald-700" />
                  ) : row.result === "fail" ? (
                    <X size={18} aria-label="Fail" className="shrink-0 text-rose-700" />
                  ) : (
                    <CircleHelp size={18} aria-label="Not sure" className="shrink-0 text-amber-700" />
                  )}
                  <span>
                    <span className="font-semibold text-slate-900">{GATE_INFO[row.gate].name}</span>
                    <span className="text-slate-600"> · {row.reason || GATE_INFO[row.gate].question}</span>
                  </span>
                </li>
              ))}
            </ul>
          </details>
        </>
      ) : (
        <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-950">Johnny couldn’t answer just now. Your words are saved. Ask him again below.</p>
      )}

      {made ? (
        <Link
          href={`/showrunner/video/${encodeURIComponent(moment.planId as string)}?phase=idea`}
          className="flex min-h-12 items-center justify-center rounded-xl border border-slate-300 bg-white text-base font-semibold text-slate-900"
        >
          Open the video
        </Link>
      ) : (
        <>
          <Decide moment={moment} take={take} stories={stories} />
          {take?.question ? null : (
            <details className="pt-1">
              <summary className="cursor-pointer text-sm font-semibold text-slate-600">Tell Johnny more</summary>
              <div className="mt-2">
                <AskAgainForm id={moment.id} />
              </div>
            </details>
          )}
        </>
      )}
    </div>
  );
}

function Decide({ moment, take, stories }: { moment: Moment; take: Assessment | null; stories: Story[] }) {
  const red = primary(take);
  const suggested = moment.storyId ?? take?.storyId ?? (take?.newStory.title ? "new" : "");
  const button = (decision: Decision, label: string) => (
    <PendingButton
      formAction={decideMoment.bind(null, moment.id, decision)}
      className={`flex min-h-12 w-full items-center justify-center rounded-xl px-4 text-base font-semibold ${
        red === decision ? "bg-[#ff0000] text-white hover:bg-red-700" : "border border-slate-300 bg-white text-slate-900"
      }`}
    >
      {label}
    </PendingButton>
  );
  return (
    <form className="space-y-2 pt-2">
      {moment.decision === "later" ? <p className="text-sm font-semibold text-amber-900">Kept for later. Tell Johnny what’s new when something changes.</p> : null}
      <label className="block text-sm font-semibold text-slate-700" htmlFor={`story-${moment.id}`}>Storyline</label>
      <select
        id={`story-${moment.id}`}
        name="story"
        defaultValue={suggested}
        className="block min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
      >
        <option value="">None</option>
        {take?.newStory.title ? <option value="new">New: {take.newStory.title}</option> : null}
        {stories.map((story) => (
          <option key={story.id} value={story.id}>{story.title}</option>
        ))}
      </select>
      {button("make", take?.outcome === "reframe" ? "Make it with this angle" : "Make it")}
      <div className="grid grid-cols-2 gap-2">
        {button("later", "Keep for later")}
        {button("drop", "Drop it")}
      </div>
    </form>
  );
}
