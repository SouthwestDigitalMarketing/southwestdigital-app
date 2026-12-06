import Link from "next/link";
import { Check, CircleHelp, X } from "lucide-react";
import { PendingButton } from "@/components/showrunner/phases/PendingButton";
import { GATE_INFO, improveGateNote, sparkScore, type Assessment, type Decision } from "@/lib/showrunner/editorial";
import { SCORE_TEXT_CLASS, scoreTone } from "@/lib/showrunner/scores";
import { GateImprove } from "./GateImprove";
import type { Moment, Story } from "@/lib/showrunner/moment-load";
import { decideMoment } from "./actions";
import { AskAgainForm } from "./AskAgainForm";
import { StoryPicker } from "./StoryPicker";

/** "5 of 6 checks pass · Truth: not sure" */
function checksLine(take: Assessment): string {
  const passed = take.gates.filter((row) => row.result === "pass").length;
  const rest = take.gates
    .filter((row) => row.result !== "pass")
    .map((row) => `${GATE_INFO[row.gate].name}: ${row.result === "fail" ? "fails" : "not sure"}`);
  return [`${passed} of ${take.gates.length} checks pass`, ...rest].join(" · ");
}

/**
 * Johnny's take on one moment (Tom, 2026-12-06): what happened, his reason, an answer box under his question, the
 * working title and angle, the six checks, and Make it. No call or thread tags, no Keep for later or Drop buttons (Tom
 * the same day; a draft is trashed from the Videos list).
 * Shown inside a video's Spark step and on the moment page; the same parts in both.
 */
export function MomentTake({ moment, stories }: { moment: Moment; stories: Story[] }) {
  const take = moment.assessment;
  const made = moment.decision === "make" && moment.planId;
  return (
    <div className="space-y-3">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">What happened</p>
        <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">{moment.text}</p>
      </div>

      {take ? (
        <>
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
            <div className="border-t border-slate-200 pt-3">
              {take.title ? <p className="text-base font-semibold text-slate-900">{take.title}</p> : null}
              {take.angle ? <p className="mt-1 text-sm leading-relaxed text-slate-700">{take.angle}</p> : null}
              {take.hook ? <p className="mt-2 text-sm italic text-slate-600">“{take.hook}”</p> : null}
              {take.audienceValue ? <p className="mt-2 text-xs text-slate-500">For an investor: {take.audienceValue}</p> : null}
            </div>
          ) : null}
          {take.plan ? (
            take.plan.onePart && !take.plan.steps.length ? (
              <p className="border-t border-slate-200 pt-3 text-sm text-slate-600">Johnny thinks one video is enough for this one.</p>
            ) : (
              <div className="space-y-3 border-t border-slate-200 pt-3">
                {/* Problem -> steps -> solution as a small diagram (Tom, 2026-12-06): a column on phones, a row on desktop. */}
                <div className="flex flex-col items-stretch gap-2 lg:flex-row lg:items-center">
                  <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 lg:w-64 lg:shrink-0">
                    <p className="text-xs font-semibold uppercase tracking-wide text-rose-700">Problem · Part 1</p>
                    <p className="mt-1 text-sm font-semibold text-slate-900">{take.plan.problem}</p>
                  </div>
                  <ol className="flex flex-col items-center gap-1 lg:flex-1 lg:flex-row lg:gap-0">
                    {take.plan.steps.map((step, at) => (
                      <li key={step} className="flex flex-col items-center lg:flex-1 lg:flex-row">
                        <span aria-hidden="true" className="h-3 w-px bg-slate-300 lg:h-px lg:w-4 lg:flex-1" />
                        <span className="flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs text-slate-700">
                          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-900 text-[11px] font-bold text-white">{at + 1}</span>
                          {step}
                        </span>
                        {at === take.plan!.steps.length - 1 ? <span aria-hidden="true" className="h-3 w-px bg-slate-300 lg:h-px lg:w-4 lg:flex-1" /> : null}
                      </li>
                    ))}
                  </ol>
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 lg:w-64 lg:shrink-0">
                    <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">Solution · Part 2</p>
                    <p className="mt-1 text-sm font-semibold text-slate-900">{take.plan.title}</p>
                    {take.plan.success ? <p className="mt-1 text-xs text-slate-600">Worked if {take.plan.success.replace(/^we'?ll know it worked if:?\s*/i, "")}</p> : null}
                  </div>
                </div>
                {take.plan.shots.length ? <p className="text-sm text-slate-700"><b>Film while you do it:</b> {take.plan.shots.join(" · ")}</p> : null}
                <p className="text-sm text-slate-700"><b>Part 1 ends on:</b> <i>“{take.plan.endLine}”</i></p>
                <p className="text-xs text-slate-500">Johnny writes the plan, never the result. If it fails, that’s Part 2.</p>
              </div>
            )
          ) : null}
          <div className="border-t border-slate-200 pt-3">
            <p className="flex flex-wrap items-baseline gap-x-3">
              <span className={`text-2xl font-extrabold tabular-nums ${SCORE_TEXT_CLASS[scoreTone(sparkScore(take))]}`}>Spark {sparkScore(take)}</span>
              <span className="text-sm font-semibold text-slate-700">{checksLine(take)}</span>
            </p>
            <ul className="mt-1 divide-y divide-slate-100">
              {take.gates.map((row) => (
                <li key={row.gate} className="flex items-start gap-2 py-2 text-sm">
                  {row.result === "pass" ? (
                    <Check size={18} aria-label="Pass" className="shrink-0 text-emerald-700" />
                  ) : row.result === "fail" ? (
                    <X size={18} aria-label="Fail" className="shrink-0 text-rose-700" />
                  ) : (
                    <CircleHelp size={18} aria-label="Not sure" className="shrink-0 text-amber-700" />
                  )}
                  <span className="flex-1">
                    <span className="font-semibold text-slate-900">{GATE_INFO[row.gate].name}</span>
                    <span className="text-slate-600"> · {row.reason || GATE_INFO[row.gate].question}</span>
                  </span>
                  {row.result !== "pass" && !made ? <GateImprove id={moment.id} note={improveGateNote(row)} /> : null}
                </li>
              ))}
            </ul>
          </div>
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
            <div className="border-t border-slate-200 pt-3">
              <AskAgainForm id={moment.id} />
            </div>
          )}
        </>
      )}
    </div>
  );
}

function Decide({ moment, take, stories }: { moment: Moment; take: Assessment | null; stories: Story[] }) {
  const suggested = moment.storyId ?? take?.storyId ?? (take?.newStory.title ? "new" : "");
  const button = (decision: Decision, label: string) => (
    <PendingButton
      formAction={decideMoment.bind(null, moment.id, decision)}
      className="flex min-h-12 w-full items-center justify-center rounded-xl bg-[#ff0000] px-4 text-base font-semibold text-white hover:bg-red-700"
    >
      {label}
    </PendingButton>
  );
  return (
    <form className="space-y-2 pt-2">
      <label className="block text-sm font-semibold text-slate-700" htmlFor={`story-${moment.id}`}>Storyline</label>
      <StoryPicker
        key={`${take?.at ?? "none"}-${moment.storyId ?? ""}`}
        id={`story-${moment.id}`}
        defaultValue={suggested}
        suggestion={take?.newStory.title || null}
        stories={stories.map((story) => ({ id: story.id, title: story.title }))}
        newHref={`/showrunner/storylines/new?moment=${encodeURIComponent(moment.id)}&back=${encodeURIComponent(
          moment.planId ? `/showrunner/video/${moment.planId}?phase=ideas` : `/showrunner/moment/${moment.id}`,
        )}`}
      />
      {take?.plan ? (
        // Two parts or one is Tom's call; Johnny's onePart only sets the default (Tom, 2026-12-06).
        <label className="flex min-h-11 items-center gap-2 text-sm text-slate-800">
          <input type="checkbox" name="twoPart" value="1" defaultChecked={!take.plan.onePart} className="h-4 w-4" />
          Two-part episode: Part 2 is doing the plan
        </label>
      ) : null}
      {button("make", take?.outcome === "reframe" ? "Make it with this angle" : "Make it")}
    </form>
  );
}
