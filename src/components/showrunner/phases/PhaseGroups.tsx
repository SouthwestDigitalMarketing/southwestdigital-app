import Link from "next/link";
import { Check, ClipboardList, Clapperboard, Package, Route, TvMinimalPlay, type LucideIcon } from "lucide-react";
import { PHASE_GROUPS, groupDone, groupOf, groupTarget, type PhaseGroupId, type PhaseId } from "@/lib/showrunner/phases";

// Every tab has an icon; the open tab shows its icon and name, the others only the icon (Tom, 2026-12-07, on the phone).
const ICONS: Record<PhaseGroupId, LucideIcon> = {
  journey: Route,
  plan: ClipboardList,
  make: Clapperboard,
  ship: Package,
  youtube: TvMinimalPlay,
};

/**
 * The group tabs over the step slider (Tom, 2026-12-05): Hero’s journey, Plan, Make, Ship, YouTube (2026-12-06); icons, the
 * open one with its name (2026-12-07). Folder tabs (Tom, 2026-12-06:
 * a gray track read as buttons, an underline read as underlines): the group on screen is a white tab joined to the
 * white panel below it (PhaseShell), the others sit behind in gray with a border so they show on the gray page; a group with every step done has a check. Tapping a group goes to the video's current step if it is in that
 * group, else the group's first step not done, else its first step.
 */
export function PhaseGroups({ planId, active, current, done }: { planId: string; active: PhaseId; current: PhaseId; done: PhaseId[] }) {
  const onScreen = groupOf(active).id;
  return (
    <nav aria-label="Parts" className="flex gap-1 border-b border-slate-300 px-1">
      {PHASE_GROUPS.map((group) => {
        const isActive = group.id === onScreen;
        const isDone = groupDone(group, done);
        const to = groupTarget(group, current, done);
        const Icon = ICONS[group.id];
        return (
          <Link
            key={group.id}
            href={`/showrunner/video/${encodeURIComponent(planId)}?phase=${to}`}
            aria-current={isActive ? "page" : undefined}
            aria-label={isActive ? undefined : `${group.label}${isDone ? ", done" : ""}`}
            title={isActive ? undefined : group.label}
            className={`relative -mb-px flex h-11 min-w-0 items-center justify-center gap-1.5 rounded-t-xl border px-2 text-sm font-semibold transition ${isActive ? "flex-[3]" : "flex-1"} ${
              isActive
                ? "border-slate-300 border-b-white bg-white text-slate-900"
                : "border-slate-200 bg-slate-100 text-slate-500 hover:bg-slate-200/70 hover:text-slate-800"
            }`}
          >
            <Icon size={18} aria-hidden="true" className="shrink-0" />
            {isActive ? <span className="truncate">{group.label}</span> : null}
            {/* Done: a small green check on the tab's corner. */}
            {isDone ? <Check size={12} strokeWidth={3} aria-hidden="true" className="absolute right-1 top-1 text-emerald-600" /> : null}
          </Link>
        );
      })}
    </nav>
  );
}
