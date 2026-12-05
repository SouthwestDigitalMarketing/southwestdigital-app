import Link from "next/link";
import { Suspense } from "react";
import { Check, ChevronRight } from "lucide-react";
import { pickOption } from "@/app/(app)/showrunner/plan/actions";
import { saysThumbnail, titleTooLong } from "@/lib/showrunner/plan";
import { EditPlanOption } from "@/components/showrunner/EditPlanOption";
import type { PhaseProps } from "./types";
import { HookImprove } from "./improve/HookImprove";

/** Thumbnail words as they would sit on the thumbnail: "LINE ONE / LINE TWO" on two lines, the second in red. */
function ThumbnailWords({ words }: { words: string }) {
  const [first, ...rest] = words.split("/").map((line) => line.trim()).filter(Boolean);
  return (
    <p className="mt-2 inline-block rounded-lg bg-[#1b263b] px-3 py-2 text-lg font-extrabold uppercase leading-tight tracking-wide text-white">
      {first}
      {rest.length ? (
        <>
          <br />
          <span className="text-[#ff4d4d]">{rest.join(" ")}</span>
        </>
      ) : null}
    </p>
  );
}

/**
 * Phase 2: Hook (Tom, 2026-12-05). The plan's title options, each with its thumbnail words and first line; the
 * picked one is highlighted and Use this picks another (ShowrunnerPlan.picked, the same pick Start filming carries).
 * Changes to the options go through Johnny, Edit, or Improve hook (fix cards for the picked option).
 */
export function HookPhase({ ctx }: PhaseProps) {
  const base = `/showrunner/video/${encodeURIComponent(ctx.planId)}`;
  const plan = ctx.plan;
  if (!plan) {
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-600">
        <h2 className="text-base font-semibold text-slate-900">No title options yet</h2>
        <p className="mt-1">Johnny writes them when you plan the video.</p>
        <Link href={`${base}?phase=idea`} className="mt-3 flex min-h-11 items-center justify-center rounded-xl bg-[#ff0000] px-4 text-base font-semibold text-white">
          Go to Idea
        </Link>
      </section>
    );
  }
  const chosen = Math.min(Math.max(ctx.picked, 0), plan.options.length - 1);
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-600">Pick one. Tell Johnny to change any of it.</p>
      <Suspense>
        <HookImprove
          planId={ctx.planId}
          title={ctx.title}
          index={chosen}
          option={plan.options[chosen]}
          filmed={ctx.status !== null}
          uploaded={Boolean(ctx.status?.url)}
        />
      </Suspense>
      <ul className="space-y-3">
        {plan.options.map((option, index) => {
          const picked = index === chosen;
          return (
            <li
              key={`${index}-${option.title}`}
              className={`rounded-2xl border bg-white p-4 ${picked ? "border-slate-900 ring-1 ring-slate-900" : "border-slate-200"}`}
            >
              <p className="text-xs font-semibold uppercase tracking-wide">
                {picked ? (
                  <span className="inline-flex items-center gap-1 text-slate-900">
                    <Check size={14} aria-hidden="true" /> Picked
                  </span>
                ) : (
                  <span className="text-slate-500">Option {index + 1}</span>
                )}
              </p>
              <p className="mt-1 text-lg font-semibold leading-snug text-slate-900">{option.title}</p>
              <ThumbnailWords words={option.thumbnail} />
              <p className="mt-2 text-sm text-slate-800">
                <span className="font-semibold">First line:</span> &ldquo;{option.firstLine}&rdquo;
              </p>
              {titleTooLong(option.title) ? <p className="mt-1 text-xs text-amber-700">Title is 50 characters or more.</p> : null}
              {!saysThumbnail(option) ? <p className="mt-1 text-xs text-amber-700">The first line does not say the thumbnail words.</p> : null}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {/* The default pick (option 1) also needs a tap to confirm it, which ticks Hook (phases.hook.picked). */}
                {!picked || ctx.phases.hook.picked === undefined ? (
                  <form action={pickOption.bind(null, ctx.planId, index)}>
                    <button type="submit" className="min-h-10 rounded-full bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-800">
                      Use this
                    </button>
                  </form>
                ) : null}
                <EditPlanOption key={`${option.title}|${option.thumbnail}|${option.firstLine}`} planId={ctx.planId} index={index} option={option} />
              </div>
            </li>
          );
        })}
      </ul>
      {ctx.script ? (
        <p className="text-xs text-slate-500">The script was written already. If you pick another title, ask Johnny to match the cold open to it.</p>
      ) : null}
      <Link
        href={`${base}?phase=script`}
        className="flex min-h-12 items-center justify-center gap-1 rounded-xl bg-slate-900 px-4 text-base font-semibold text-white"
      >
        Next: Script <ChevronRight size={18} aria-hidden="true" />
      </Link>
    </div>
  );
}
