"use server";

import { revalidatePath } from "next/cache";
import { savePhaseState } from "@/app/(app)/showrunner/video/actions";
import { applyCards, liveScore, withNewVersion } from "@/lib/showrunner/script-analyze";
import { withEditedPart } from "@/lib/showrunner/script";
import { scriptContext, updateStoredScript } from "./server";

/**
 * Script phase writes (Tom, 2026-12-05). Every change makes a new script version and keeps the old one in history,
 * so the version switcher can show tracked changes.
 */

function message(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong. Try again.";
}

function refresh(planId: string) {
  revalidatePath(`/showrunner/video/${planId}`);
  revalidatePath(`/showrunner/script/${planId}`);
  revalidatePath("/showrunner/new");
}

export type EditPartState = { error: string | null; savedAt?: number };

/** Tom's own words for one part; saved as a new version. Form fields: id, index, say. */
export async function editPartVersion(_state: EditPartState, data: FormData): Promise<EditPartState> {
  const planId = String(data.get("id") ?? "");
  const index = Number(data.get("index"));
  const say = String(data.get("say") ?? "");
  try {
    const context = await scriptContext();
    const result = await updateStoredScript(context, planId, (stored) => {
      if (!stored) return { error: "Write the script first." };
      const edited = withEditedPart(stored.current, index, say);
      if ("error" in edited) return edited;
      if (edited.script.parts[index].say === stored.current.parts[index].say) return { stored };
      const name = stored.current.parts[index].name;
      return { stored: withNewVersion(stored, { ...edited.script, at: new Date().toISOString(), model: "tom", ask: `You edited ${name}.` }) };
    });
    if ("error" in result) return { error: result.error };
  } catch (error) {
    return { error: message(error) };
  }
  refresh(planId);
  return { error: null, savedAt: Date.now() };
}

export type ApplyResult = { ok: true; applied: number; skipped: number } | { ok: false; error: string };

/**
 * Apply in Analyze script: the taken cards (from the saved analysis, never from the browser) become a new script
 * version, and the live score is saved as the estimate (phases.estimate) for the score bar.
 */
export async function applyAnalysis(planId: string, forAt: string, taken: string[]): Promise<ApplyResult> {
  if (typeof forAt !== "string" || !Array.isArray(taken) || taken.length > 20 || taken.some((id) => typeof id !== "string")) {
    return { ok: false, error: "That did not make sense. Reload and try again." };
  }
  const chosen = new Set(taken);
  // Filled inside the transaction callback.
  const got: { applied: number; skipped: number; estimate?: ReturnType<typeof liveScore>; notes?: { hook: string; open: string; body: string } } = {
    applied: 0,
    skipped: 0,
  };
  try {
    const context = await scriptContext();
    const result = await updateStoredScript(context, planId, (stored) => {
      if (!stored) return { error: "Write the script first." };
      const analysis = stored.analysis;
      if (!analysis || analysis.forAt !== stored.current.at || stored.current.at !== forAt) {
        return { error: "The script changed since the editors read it. Analyze it again." };
      }
      got.estimate = liveScore(analysis.estimate, analysis.cards, new Set<string>());
      got.notes = analysis.notes;
      const picked = analysis.cards.filter((card) => chosen.has(card.id));
      if (picked.length === 0) return { stored };
      const out = applyCards(stored.current, analysis.cards, chosen);
      // Only what was really applied counts toward the score.
      got.estimate = liveScore(analysis.estimate, analysis.cards, new Set(out.applied));
      got.applied = out.applied.length;
      got.skipped = out.skipped.length;
      return got.applied ? { stored: withNewVersion(stored, out.script) } : { stored };
    });
    if ("error" in result) return { ok: false, error: result.error };
  } catch (error) {
    return { ok: false, error: message(error) };
  }
  if (got.estimate) {
    const n = got.notes;
    const saved = await savePhaseState(planId, {
      estimate: {
        ...got.estimate,
        at: new Date().toISOString(),
        ...(n ? { notes: { hook: n.hook || undefined, open: n.open || undefined, body: n.body || undefined } } : {}),
      },
    });
    if (!saved.ok) return { ok: false, error: `The script was saved, but the score was not: ${saved.error}` };
  }
  refresh(planId);
  return { ok: true, applied: got.applied, skipped: got.skipped };
}
