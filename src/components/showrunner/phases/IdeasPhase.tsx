import { CaptureForm } from "@/app/(app)/showrunner/moment/CaptureForm";
import type { PhaseProps } from "./types";

/**
 * Spark (Tom, 2026-12-06): What just happened?, right here. The button opens the capture box in place and starts the
 * mic; Tell Johnny saves it and opens Johnny's take, whose Make it fills this video's brain dump. Give me ideas and I
 * have my own idea were removed the same day; the idea generator (lib/showrunner/idea-generator.ts,
 * /api/showrunner/ideas) is kept for now with no screen. Typing an idea directly is the Idea step.
 */
export function IdeasPhase({ ctx }: PhaseProps) {
  return <CaptureForm forPlan={ctx.planId} collapsed />;
}
