import Link from "next/link";
import { Suspense } from "react";
import { ScriptPanel } from "@/components/showrunner/ScriptPanel";
import { reviewReasons } from "@/lib/showrunner/improve";
import { scriptVersions } from "@/lib/showrunner/script-analyze";
import { reviewItemsFor, scoresFor } from "@/lib/showrunner/scores";
import type { PhaseProps } from "./types";
import { ScriptView } from "./script/ScriptView";
import { loadStoredScript, scriptContext } from "./script/server";

/**
 * Phase 3: Script (Tom, 2026-12-05). Before a script exists: Write the script (Johnny, makeScript). After: the living
 * script with versions, tracked changes, strength and energy, the required Pitch and Watch next, and Improve script
 * (Open and Body: why they are where they are, from ripley's review when there is one, then the editors' cards).
 * ctx.script drops the version history and the analysis, so the stored script is read here.
 */
export async function ScriptPhase({ ctx }: PhaseProps) {
  if (!ctx.plan) {
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-600">
        <h2 className="text-base font-semibold text-slate-900">No script yet</h2>
        <p className="mt-1">Plan the video first, then Johnny writes the script from the title you pick.</p>
        <Link
          href={`/showrunner/video/${encodeURIComponent(ctx.planId)}?phase=idea`}
          className="mt-3 flex min-h-11 items-center justify-center rounded-xl bg-[#ff0000] px-4 text-base font-semibold text-white"
        >
          Go to Idea
        </Link>
      </section>
    );
  }
  const stored = ctx.script ? await loadStoredScript(await scriptContext(), ctx.planId) : null;
  if (!stored) return <ScriptPanel planId={ctx.planId} script={null} />;
  const scores = scoresFor(ctx);
  const review = ctx.status?.review ?? null;
  const reasons = review ? [...reviewReasons(reviewItemsFor(review, "open"), 2), ...reviewReasons(reviewItemsFor(review, "body"), 2)] : [];
  return (
    <Suspense>
      <ScriptView
        planId={ctx.planId}
        title={ctx.title}
        versions={scriptVersions(stored)}
        analysis={stored.analysis}
        improve={{ open: scores.open, body: scores.body, reasons }}
      />
    </Suspense>
  );
}
