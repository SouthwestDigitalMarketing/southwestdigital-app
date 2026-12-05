import Link from "next/link";
import type { PhaseProps } from "./types";
import { beatItems } from "./film/items";
import { ClipsOnRipley } from "./film/ClipsOnRipley";
import { NextPhase } from "./film/NextPhase";
import { UploadList } from "./film/UploadList";
import { PendingButton } from "./PendingButton";
import { AddClipsLink } from "@/components/showrunner/AddClipsLink";
import { startFilming } from "@/app/(app)/showrunner/plan/actions";

/**
 * Phase 4: Beats (Tom, 2026-12-05). The script cut into cards to memorize, one clip each: Upload hands off to the
 * phone's clip flow, Got it ticks a beat once ripley has the clip, Retake starts it over. Tom ticks them himself
 * until ripley tags clips to beats.
 */
export function BeatsPhase({ ctx }: PhaseProps) {
  const items = beatItems(ctx.script, ctx.plan);
  const base = `/showrunner/video/${encodeURIComponent(ctx.planId)}`;
  if (!items.length) {
    const upload = "flex min-h-11 w-full items-center justify-center rounded-xl bg-[#ff0000] px-4 text-sm font-semibold text-white hover:bg-red-700";
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-700">
        <h2 className="text-base font-semibold text-slate-900">Beats</h2>
        <p className="mt-1">
          {ctx.plan
            ? "No beats yet. Write the script and it cuts the plan into beats to film."
            : "No plan, so no beats to tick. Film it your way and send the clips."}
        </p>
        {/* Filming without a plan: one Upload clips action instead of the per-beat list. */}
        <div className="mt-3">
          {ctx.batch ? (
            <AddClipsLink batch={ctx.batch} className={upload}>
              Upload clips
            </AddClipsLink>
          ) : ctx.startedAt ? (
            <Link href={`/showrunner/new?plan=${encodeURIComponent(ctx.planId)}&step=settings`} className={upload}>
              Upload clips
            </Link>
          ) : (
            <form action={startFilming.bind(null, ctx.planId)}>
              <PendingButton className={upload} pendingText="Opening…">
                Upload clips
              </PendingButton>
            </form>
          )}
        </div>
        <Link href={`${base}?phase=${ctx.plan ? "script" : "idea"}`} className="mt-2 inline-flex h-10 items-center font-semibold text-slate-600 underline">
          {ctx.plan ? "Go to Script" : "Plan it first instead"}
        </Link>
      </section>
    );
  }
  const clips = (ctx.status?.footage ?? []).map((file) => file.name);
  return (
    <section className="flex flex-col gap-3">
      {!ctx.script ? (
        <p className="rounded-2xl bg-amber-50 p-3 text-sm text-amber-950">
          These come from the plan. Write the script on <Link href={`${base}?phase=script`} className="font-semibold underline">Script</Link> for the exact words.
        </p>
      ) : null}
      <UploadList
        planId={ctx.planId}
        kind="beats"
        items={items}
        phases={ctx.phases}
        batch={ctx.batch}
        startedAt={ctx.startedAt}
        clips={clips}
        unit="filmed"
      />
      <ClipsOnRipley video={ctx.video} footage={ctx.status?.footage ?? null} />
      <p className="text-xs text-slate-500">
        One clip per beat. Tap Got it once ripley has the clip. Ticking beats by itself comes when ripley can tag clips to beats.
      </p>
      <NextPhase planId={ctx.planId} to="broll" />
    </section>
  );
}
