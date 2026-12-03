import { INTRO_LINE } from "@/lib/showrunner/plan-guidance";
import { saysThumbnail, titleTooLong, VISUAL_LABELS, type Plan } from "@/lib/showrunner/plan";
import { pickOption } from "@/app/(app)/showrunner/plan/actions";
import { EditPlanOption } from "./EditPlanOption";

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mt-4">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</h3>
      <div className="mt-1.5 text-sm text-slate-800">{children}</div>
    </div>
  );
}

/**
 * One plan on one screen (Tom, 2026-12-03): title and thumbnail options, the first line, the fixed intro line, the
 * beats, b-roll, the ending, and why it should score well. With [planId] the options can be picked.
 */
export function PlanView({ plan, picked, planId }: { plan: Plan; picked: number; planId?: string }) {
  const chosen = Math.min(picked, plan.options.length - 1);
  return (
    <div>
      <p className="text-xs text-slate-500">
        For a {plan.viewer === "landlord" ? "landlord or investor" : "bookkeeper"} · {plan.playlist} · {plan.length}
      </p>
      <Block title="Title and thumbnail">
        <ul className="space-y-2">
          {plan.options.map((option, index) => (
            <li
              key={`${index}-${option.title}`}
              className={`rounded-xl border p-3 ${index === chosen ? "border-slate-900 bg-slate-50" : "border-slate-200"}`}
            >
              <p className="text-base font-semibold text-slate-900">{option.title}</p>
              <p className="mt-1 inline-block rounded bg-[#1b263b] px-2 py-0.5 text-xs font-bold uppercase tracking-wide text-white">
                {option.thumbnail}
              </p>
              <p className="mt-2">
                <span className="font-semibold">First line:</span> &ldquo;{option.firstLine}&rdquo;
              </p>
              {titleTooLong(option.title) ? <p className="mt-1 text-xs text-amber-700">Title is 50 characters or more.</p> : null}
              {!saysThumbnail(option) ? <p className="mt-1 text-xs text-amber-700">Say the thumbnail words on camera.</p> : null}
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {planId && index !== chosen ? (
                  <form action={pickOption.bind(null, planId, index)}>
                    <button type="submit" className="rounded-full border border-slate-300 px-3 py-1 text-xs font-semibold text-slate-700">
                      Use this one
                    </button>
                  </form>
                ) : index === chosen && plan.options.length > 1 ? (
                  <p className="text-xs font-semibold text-slate-600">Picked</p>
                ) : null}
                {planId ? <EditPlanOption key={`${option.title}|${option.thumbnail}|${option.firstLine}`} planId={planId} index={index} option={option} /> : null}
              </div>
            </li>
          ))}
        </ul>
      </Block>
      <Block title="Running order">
        <ol className="list-decimal space-y-1 pl-5">
          <li>Cold open: the first line above, with the reveal on screen.</li>
          <li>Title screen.</li>
          <li>&ldquo;{INTRO_LINE}&rdquo;</li>
          <li>The beats below, then the ending.</li>
        </ol>
      </Block>
      <Block title="Beats">
        <ol className="space-y-3">
          {plan.beats.map((beat, index) => (
            <li key={`${index}-${beat.name}`} className="rounded-xl bg-slate-50 p-3">
              <p className="font-semibold text-slate-900">
                {index + 1}. {beat.name}
              </p>
              <p className="mt-1">{beat.say}</p>
              <p className="mt-1 text-slate-600">
                <span className="font-semibold">Show:</span> {beat.show}
              </p>
              {beat.visual && beat.visual.kind !== "talk" ? (
                <div className="mt-2 rounded-lg border border-slate-200 bg-white p-2.5">
                  <p className="text-xs font-bold uppercase tracking-wide text-[#d6141b]">{VISUAL_LABELS[beat.visual.kind]}</p>
                  {beat.visual.what ? <p className="mt-0.5 text-slate-800">{beat.visual.what}</p> : null}
                  {beat.visual.record ? (
                    <p className="mt-1 text-slate-700">
                      <span className="font-semibold">Screen-record:</span> {beat.visual.record}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </li>
          ))}
        </ol>
      </Block>
      <Block title="B-roll to grab">
        <ul className="list-disc space-y-1 pl-5">{plan.broll.map((shot) => <li key={shot}>{shot}</li>)}</ul>
      </Block>
      <Block title="Ending">
        <p>&ldquo;{plan.lastLine}&rdquo;</p>
        <p className="mt-1"><span className="font-semibold">Call to action:</span> {plan.cta}</p>
      </Block>
      {plan.before.length ? (
        <Block title="Before you film">
          <ul className="list-disc space-y-1 pl-5 text-amber-900">{plan.before.map((item) => <li key={item}>{item}</li>)}</ul>
        </Block>
      ) : null}
      <Block title="Why this should score well">
        <ul className="list-disc space-y-1 pl-5 text-slate-600">{plan.why.map((item) => <li key={item}>{item}</li>)}</ul>
      </Block>
    </div>
  );
}
