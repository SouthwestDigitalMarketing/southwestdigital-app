import Link from "next/link";
import { Check } from "lucide-react";
import { PHASE_GROUPS, groupDone, groupOf, groupTarget, type PhaseId } from "@/lib/showrunner/phases";

/**
 * The group tabs over the step slider (Tom, 2026-12-05): Hero’s journey (unnumbered), 1 Plan, 2 Make, 3 Ship, 4 YouTube (2026-12-06). Folder tabs (Tom, 2026-12-06:
 * a gray track read as buttons, an underline read as underlines): the group on screen is a white tab joined to the
 * white panel below it (PhaseShell), the others sit behind in gray with a border so they show on the gray page; a group with every step done has a check. Tapping a group goes to the video's current step if it is in that
 * group, else the group's first step not done, else its first step.
 */
export function PhaseGroups({ planId, active, current, done }: { planId: string; active: PhaseId; current: PhaseId; done: PhaseId[] }) {
  const onScreen = groupOf(active).id;
  return (
    <nav aria-label="Parts" className="grid grid-cols-5 gap-1 border-b border-slate-300 px-1">
      {PHASE_GROUPS.map((group, at) => {
        const isActive = group.id === onScreen;
        const isDone = groupDone(group, done);
        const to = groupTarget(group, current, done);
        return (
          <Link
            key={group.id}
            href={`/showrunner/video/${encodeURIComponent(planId)}?phase=${to}`}
            aria-current={isActive ? "page" : undefined}
            className={`-mb-px flex h-11 min-w-0 items-center justify-center gap-1.5 rounded-t-xl border px-2 text-sm font-semibold transition ${
              isActive
                ? "border-slate-300 border-b-white bg-white text-slate-900"
                : "border-slate-200 bg-slate-100 text-slate-500 hover:bg-slate-200/70 hover:text-slate-800"
            }`}
          >
            {isDone ? <Check size={16} aria-label="done" className="text-emerald-600" /> : null}
            <span className="truncate">
              {at ? `${at} ` : ""}
              {group.label}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}
