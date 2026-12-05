"use client";

import { useCallback, useState, useTransition } from "react";
import { savePhaseState } from "@/app/(app)/showrunner/video/actions";
import type { PhaseState, PhaseStatePatch } from "@/lib/showrunner/phases";

/**
 * Saves Tom's choices on a film phase (savePhaseState) and keeps the newest PhaseState the server returned, so a
 * list shows the change at once and the error in plain words when it fails.
 */
export function usePhaseSave(planId: string, initial: PhaseState) {
  const [phases, setPhases] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const save = useCallback(
    (patch: PhaseStatePatch, optimistic?: (state: PhaseState) => PhaseState): Promise<boolean> =>
      new Promise((resolve) => {
        setError(null);
        const before = phases;
        if (optimistic) setPhases(optimistic(before));
        startTransition(async () => {
          try {
            const result = await savePhaseState(planId, patch);
            if (result.ok) {
              setPhases(result.phases);
              resolve(true);
            } else {
              setPhases(before);
              setError(result.error);
              resolve(false);
            }
          } catch {
            setPhases(before);
            setError("That did not save. Check the connection and try again.");
            resolve(false);
          }
        });
      }),
    [planId, phases],
  );

  return { phases, save, error, pending };
}
