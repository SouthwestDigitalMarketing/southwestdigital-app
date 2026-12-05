import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { phaseLabel, type PhaseId } from "@/lib/showrunner/phases";

/** The "Next: B-roll ›" button at the foot of a film phase. */
export function NextPhase({ planId, to, label }: { planId: string; to: PhaseId; label?: string }) {
  return (
    <Link
      href={`/showrunner/video/${encodeURIComponent(planId)}?phase=${to}`}
      className="mt-4 flex h-12 items-center justify-center gap-1 rounded-xl bg-slate-900 text-base font-semibold text-white hover:bg-slate-800"
    >
      {label ?? `Next: ${phaseLabel(to)}`} <ChevronRight size={18} aria-hidden="true" />
    </Link>
  );
}
