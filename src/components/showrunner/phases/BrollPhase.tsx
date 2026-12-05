import type { PhaseProps } from "./types";
import { brollItems } from "./film/items";
import { ClipsOnRipley } from "./film/ClipsOnRipley";
import { NextPhase } from "./film/NextPhase";
import { UploadList } from "./film/UploadList";

/**
 * Phase 5: B-roll (Tom, 2026-12-05). Only what Tom films on his phone or camera: the plan's shot list, each with
 * Upload, Got it and Retake. Screen recordings are not here; ripley captures those (Screens).
 */
export function BrollPhase({ ctx }: PhaseProps) {
  const items = brollItems(ctx.plan);
  return (
    <section className="flex flex-col gap-3">
      <p className="text-sm text-slate-600">Film these on your phone or camera. Screens are captured for you in Screens.</p>
      {items.length ? (
        <UploadList
          planId={ctx.planId}
          kind="broll"
          items={items}
          phases={ctx.phases}
          batch={ctx.batch}
          startedAt={ctx.startedAt}
          clips={(ctx.status?.footage ?? []).map((file) => file.name)}
          unit="shots"
        />
      ) : (
        <p className="rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-700">
          No b-roll shots yet. They come with the plan on the Idea step.
        </p>
      )}
      <ClipsOnRipley video={ctx.video} footage={ctx.status?.footage ?? null} />
      <NextPhase planId={ctx.planId} to="screens" />
    </section>
  );
}
