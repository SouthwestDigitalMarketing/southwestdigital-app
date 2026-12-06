import Link from "next/link";
import { notFound } from "next/navigation";
import { Check, ChevronLeft, CircleHelp, X } from "lucide-react";
import { PendingButton } from "@/components/showrunner/phases/PendingButton";
import { ThreadPills } from "@/components/showrunner/editorial/ThreadPills";
import { requireAppBrand } from "@/lib/brands/staff";
import { showChannelBrand } from "@/lib/showrunner/channel-brand";
import { GATE_INFO, isRowId, OUTCOME_INFO, type Assessment, type Decision } from "@/lib/showrunner/editorial";
import { getMoment, listStories, type Story } from "@/lib/showrunner/moment-load";
import { createBrandDataContext } from "@/lib/tenancy/context";
import { decideMoment } from "../actions";
import { AskAgainForm } from "../AskAgainForm";

export const dynamic = "force-dynamic";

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

/**
 * Johnny's take on one moment (Tom, 2026-12-06): threads, angle, the six gates, his recommendation, and Tom's three
 * buttons. One red button: the one Johnny recommends.
 */
export default async function MomentPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ plan?: string | string[] }> }) {
  const { id } = await params;
  const { plan } = await searchParams;
  const forPlan = typeof plan === "string" && isRowId(plan) ? plan : null;
  if (!isRowId(id)) notFound();
  const { brand: active, dataContext } = await requireAppBrand();
  const brand = await showChannelBrand(active);
  const context = createBrandDataContext({ brandId: brand.id, actorUserId: dataContext.actorUserId });
  const [moment, stories] = await Promise.all([getMoment(context, id), listStories(context)]);
  if (!moment) notFound();
  const take = moment.assessment;
  const red = primary(take);
  const decided = moment.decision;
  return (
    <div className="px-4 py-5 sm:p-8">
      <Link href="/showrunner/editor" className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-slate-600">
        <ChevronLeft size={16} aria-hidden="true" /> Videos
      </Link>
      <h1 className="mt-1 text-xl font-semibold text-slate-900">Johnny’s take</h1>

      <details className="mt-3 rounded-xl border border-slate-200 bg-white p-3">
        <summary className="cursor-pointer text-sm font-semibold text-slate-700">What you told him (private)</summary>
        <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">{moment.text}</p>
      </details>

      {take ? (
        <section className="mt-4 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded-full px-3 py-1 text-sm font-semibold ${OUTCOME_STYLE[take.outcome]}`}>{OUTCOME_INFO[take.outcome].name}</span>
            <ThreadPills threads={take.threads} />
          </div>
          <p className="text-base leading-relaxed text-slate-900">{take.reason}</p>
          {take.overridden ? <p className="text-sm font-semibold text-amber-900">{take.overridden}</p> : null}
          {take.question ? (
            <p className="flex gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-950">
              <CircleHelp size={18} aria-hidden="true" className="mt-0.5 shrink-0" /> {take.question}
            </p>
          ) : null}
          {take.title || take.angle ? (
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              {take.title ? <p className="text-base font-semibold text-slate-900">{take.title}</p> : null}
              {take.angle ? <p className="mt-1 text-sm leading-relaxed text-slate-700">{take.angle}</p> : null}
              {take.hook ? <p className="mt-2 text-sm italic text-slate-600">“{take.hook}”</p> : null}
              {take.audienceValue ? <p className="mt-2 text-xs text-slate-500">For an investor: {take.audienceValue}</p> : null}
            </div>
          ) : null}
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
            {take.gates.map((row) => (
              <li key={row.gate} className="flex gap-2 p-3 text-sm">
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
        </section>
      ) : (
        <p className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-950">Johnny couldn’t answer just now. Your words are saved. Ask him again below.</p>
      )}

      {moment.planId ? (
        <Link
          href={`/showrunner/video/${encodeURIComponent(moment.planId)}`}
          className="mt-5 flex min-h-12 items-center justify-center rounded-xl border border-slate-300 bg-white text-base font-semibold text-slate-900"
        >
          Open the video
        </Link>
      ) : (
        <Decide id={moment.id} forPlan={forPlan} red={red} take={take} stories={stories} storyId={moment.storyId} decided={decided} />
      )}

      {moment.planId ? null : <AskAgainForm id={moment.id} />}
    </div>
  );
}

function Decide({ id, forPlan, red, take, stories, storyId, decided }: {
  id: string;
  forPlan: string | null;
  red: Decision | null;
  take: Assessment | null;
  stories: Story[];
  storyId: string | null;
  decided: string | null;
}) {
  const suggested = storyId ?? take?.storyId ?? (take?.newStory.title ? "new" : "");
  const button = (decision: Decision, label: string) => (
    <PendingButton
      formAction={decideMoment.bind(null, id, decision, forPlan)}
      className={`flex min-h-12 w-full items-center justify-center rounded-xl px-4 text-base font-semibold ${
        red === decision ? "bg-[#ff0000] text-white hover:bg-red-700" : "border border-slate-300 bg-white text-slate-900"
      }`}
    >
      {label}
    </PendingButton>
  );
  return (
    <form className="mt-5 space-y-2">
      {decided === "later" ? <p className="text-sm font-semibold text-amber-900">Kept for later. Tell Johnny what’s new below when something changes.</p> : null}
      <label className="block text-sm font-semibold text-slate-700" htmlFor="story">Storyline</label>
      <select id="story" name="story" defaultValue={suggested} className="block min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900">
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
