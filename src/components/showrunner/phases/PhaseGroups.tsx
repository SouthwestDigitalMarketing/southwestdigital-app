import Link from "next/link";
import { Check } from "lucide-react";
import { PHASE_GROUPS, groupDone, groupOf, groupTarget, type PhaseId } from "@/lib/showrunner/phases";

/**
 * The three big group tabs over the step slider (Tom, 2026-12-05): 1 Plan, 2 Make, 3 Ship. The group on screen has
 * a dark outline, not a fill (red is kept for the one button that moves the video on); a group with every step done has a check. Tapping a group goes to the video's current step if it is in that
 * group, else the group's first step not done, else its first step.
 */
export function PhaseGroups({ planId, active, current, done }: { planId: string; active: PhaseId; current: PhaseId; done: PhaseId[] }) {
  const onScreen = groupOf(active).id;
  return (
    <nav aria-label="Parts" className="grid grid-cols-3 gap-2">
      {PHASE_GROUPS.map((group, at) => {
        const isActive = group.id === onScreen;
        const isDone = groupDone(group, done);
        const to = groupTarget(group, current, done);
        return (
          <Link
            key={group.id}
            href={`/showrunner/video/${encodeURIComponent(planId)}?phase=${to}`}
            aria-current={isActive ? "page" : undefined}
            className={`flex h-12 min-w-0 items-center justify-center gap-1.5 rounded-xl px-2 text-sm font-bold ${
              isActive
                ? "border-2 border-slate-900 bg-white text-slate-900"
                : isDone
                  ? "border border-slate-300 bg-slate-50 text-slate-800 hover:bg-slate-100"
                  : "border border-slate-200 text-slate-600 hover:bg-slate-50"
            }`}
          >
            {isDone ? <Check size={16} aria-label="done" className="text-emerald-600" /> : null}
            <span className="truncate">
              {at + 1} {group.label}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}
