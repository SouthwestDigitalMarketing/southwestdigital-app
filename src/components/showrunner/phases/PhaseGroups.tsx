import Link from "next/link";
import { Check } from "lucide-react";
import { PHASE_GROUPS, groupDone, groupOf, groupTarget, type PhaseId } from "@/lib/showrunner/phases";

/**
 * The three group tabs over the step slider (Tom, 2026-12-05): 1 Plan, 2 Make, 3 Ship. Plain underline tabs like the
 * section tabs above them (Tom, 2026-12-06: the gray track with a white tab still read as buttons, too many on
 * screen): the group on screen is dark text with a dark underline; a group with every step done has a check. Tapping a group goes to the video's current step if it is in that
 * group, else the group's first step not done, else its first step.
 */
export function PhaseGroups({ planId, active, current, done }: { planId: string; active: PhaseId; current: PhaseId; done: PhaseId[] }) {
  const onScreen = groupOf(active).id;
  return (
    <nav aria-label="Parts" className="grid grid-cols-3 border-b border-slate-200">
      {PHASE_GROUPS.map((group, at) => {
        const isActive = group.id === onScreen;
        const isDone = groupDone(group, done);
        const to = groupTarget(group, current, done);
        return (
          <Link
            key={group.id}
            href={`/showrunner/video/${encodeURIComponent(planId)}?phase=${to}`}
            aria-current={isActive ? "page" : undefined}
            className={`-mb-px flex h-11 min-w-0 items-center justify-center gap-1.5 border-b-2 px-2 text-sm font-semibold transition ${
              isActive ? "border-slate-900 text-slate-900" : "border-transparent text-slate-500 hover:text-slate-800"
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
