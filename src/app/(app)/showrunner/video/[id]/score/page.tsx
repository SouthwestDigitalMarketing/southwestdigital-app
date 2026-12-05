import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { requireAppBrand } from "@/lib/brands/staff";
import { showChannelBrand } from "@/lib/showrunner/channel-brand";
import { loadVideoPhaseContext } from "@/lib/showrunner/phase-context";
import { isPhaseId, phaseLabel } from "@/lib/showrunner/phases";
import {
  SCORE_BAR_CLASS,
  SCORE_LABELS,
  SCORE_PARTS,
  SCORE_TEXT_CLASS,
  reviewItemsFor,
  scoreText,
  scoreTone,
  scoresFor,
  type ScorePart,
} from "@/lib/showrunner/scores";
import { createBrandDataContext } from "@/lib/tenancy/context";

export const dynamic = "force-dynamic";

const WHAT: Record<ScorePart, string> = {
  hook: "Title, thumbnail words and first line.",
  open: "The first 30 seconds.",
  body: "The middle and the end.",
};

/** Score breakdown (Tom, 2026-12-05): the total, then Hook, Open and Body with why. Back returns to the phase. */
export default async function VideoScorePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ from?: string | string[] }>;
}) {
  const { id } = await params;
  const { from } = await searchParams;
  const { brand: active, dataContext } = await requireAppBrand();
  const brand = await showChannelBrand(active);
  const context = createBrandDataContext({ brandId: brand.id, actorUserId: dataContext.actorUserId });
  const ctx = await loadVideoPhaseContext(context, id, null);
  if (!ctx) notFound();
  const back = isPhaseId(from) ? from : ctx.current;
  const base = `/showrunner/video/${encodeURIComponent(ctx.planId)}`;
  const scores = scoresFor(ctx);
  const review = ctx.status?.review ?? null;
  const estimate = ctx.phases.estimate;
  const totalTone = scoreTone(scores.total.value);

  return (
    <div data-no-swipe className="mx-auto w-full max-w-2xl px-4 pb-16 pt-4 sm:px-8">
      <Link href={`${base}?phase=${back}`} className="-ml-1 inline-flex h-10 items-center gap-0.5 pr-1 text-sm font-semibold text-slate-600 hover:text-slate-900">
        <ChevronLeft size={18} aria-hidden="true" /> Back to {phaseLabel(back)}
      </Link>
      <h1 className="mt-1 text-xl font-semibold text-slate-900">Score</h1>
      <p className="truncate text-sm text-slate-500">{ctx.title}</p>

      <section className="mt-4 rounded-2xl border border-slate-200 bg-white p-4">
        <p className={`text-5xl font-bold tabular-nums ${SCORE_TEXT_CLASS[totalTone]}`}>{scoreText(scores.total)}</p>
        <p className="mt-1 text-sm text-slate-600">
          {scores.total.value === null
            ? "Not scored yet."
            : scores.total.real
              ? `of 100 · real, from ripley's review of the finished cut${review ? ` (${new Date(review.reviewedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })})` : ""}`
              : "of 100 · estimate from the script"}
        </p>
        <p className="mt-3 text-xs text-slate-500">
          Green 80+ · yellow 60–79 · red under 60. ~ = estimate from the script. No ~ = real, from the finished cut. – = not scored yet.
        </p>
      </section>

      <ul className="mt-3 flex flex-col gap-3">
        {SCORE_PARTS.map((part) => {
          const score = scores[part];
          const tone = scoreTone(score.value);
          const items = review ? reviewItemsFor(review, part) : [];
          const note = !score.real ? estimate.notes?.[part] : undefined;
          return (
            <li key={part} className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="font-semibold text-slate-900">{SCORE_LABELS[part]}</h2>
                <span className={`text-lg font-bold tabular-nums ${SCORE_TEXT_CLASS[tone]}`}>{scoreText(score)}</span>
              </div>
              <div className="mt-2 h-1.5 rounded-full bg-slate-100">
                <div className={`h-1.5 rounded-full ${SCORE_BAR_CLASS[tone]}`} style={{ width: `${score.value ?? 0}%` }} />
              </div>
              <p className="mt-2 text-sm text-slate-600">{note || WHAT[part]}</p>
              {score.real && items.length ? (
                <ul className="mt-2 flex flex-col gap-1.5 text-sm">
                  {items.map((item) => (
                    <li key={item.id}>
                      <span className="flex items-baseline justify-between gap-3">
                        <span className="font-semibold text-slate-800">{item.title}</span>
                        <span className="shrink-0 tabular-nums text-slate-500">{item.points}/{item.max}</span>
                      </span>
                      {item.reason ? <span className="block text-slate-600">{item.reason}</span> : null}
                    </li>
                  ))}
                </ul>
              ) : null}
            </li>
          );
        })}
      </ul>

      {review?.fixNow.notes.length ? (
        <section className="mt-3 rounded-2xl bg-amber-50 p-4 text-sm text-amber-950">
          <h2 className="font-semibold">Fix now</h2>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {review.fixNow.notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </section>
      ) : null}

      {!scores.total.real && ctx.script ? (
        <Link
          href={`${base}?phase=script&analyze=1`}
          className="mt-4 flex h-12 items-center justify-center rounded-xl bg-[#ff0000] text-base font-semibold text-white hover:bg-red-700"
        >
          Raise it: Analyze script
        </Link>
      ) : null}
    </div>
  );
}
