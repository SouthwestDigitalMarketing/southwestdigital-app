import Link from "next/link";
import { Mic } from "lucide-react";
import type { PhaseProps } from "./types";

/**
 * Spark (Tom, 2026-12-06): one button, What just happened?. Tom tells Johnny about a real event; Make it on Johnny's
 * take fills this video's brain dump (?plan=). Give me ideas and I have my own idea were removed the same day; the
 * idea generator (lib/showrunner/idea-generator.ts, /api/showrunner/ideas) is kept for now with no screen. Typing an
 * idea directly is the Idea step.
 */
export function IdeasPhase({ ctx }: PhaseProps) {
  return (
    <Link
      href={`/showrunner/moment/new?plan=${encodeURIComponent(ctx.planId)}`}
      className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#ff0000] px-4 py-3 text-base font-semibold text-white hover:bg-red-700"
    >
      <Mic size={18} aria-hidden="true" /> What just happened?
    </Link>
  );
}
