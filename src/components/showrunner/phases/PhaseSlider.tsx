"use client";

import Link from "next/link";
import { Fragment, useEffect, useRef } from "react";
import {
  Box,
  ChartColumn,
  Eye,
  FileText,
  Hammer,
  Image as ImageIcon,
  Lightbulb,
  ListOrdered,
  Magnet,
  MonitorPlay,
  Sparkles,
  Upload,
  Video,
  type LucideIcon,
} from "lucide-react";
import { groupOf, phaseLabel, type PhaseId } from "@/lib/showrunner/phases";

// One icon per step (Tom, 2026-12-05: icons instead of "1 Map" to save space).
const ICONS: Record<PhaseId, LucideIcon> = {
  ideas: Sparkles,
  idea: Lightbulb,
  hook: Magnet,
  script: FileText,
  beats: ListOrdered,
  broll: Video,
  screens: MonitorPlay,
  graphics: ImageIcon,
  animations: Box,
  build: Hammer,
  review: Eye,
  publish: Upload,
  results: ChartColumn,
};

/**
 * The step bar as a slider (Tom, 2026-12-05): only the steps of the group on screen (Plan, Make or Ship, see
 * PhaseGroups), as icons (the step on screen also shows its name), in one row that scrolls sideways if it must, opened centered on the step
 * on screen. No faded edges and no ‹ › arrows (Tom, 2026-12-06): tap a step, or a group tab. Steps are circles spread across the row; the one on screen
 * is a dark pill with its name. Done = green, the rest = gray outline. On a desktop-wide screen (lg) every step shows
 * its name too; the pills hug their words and a line joins each to the next (Tom, 2026-12-06).
 */
export function PhaseSlider({ planId, active, done }: { planId: string; active: PhaseId; done: PhaseId[] }) {
  const row = useRef<HTMLDivElement>(null);
  const steps = groupOf(active).steps as readonly PhaseId[];
  const href = (id: PhaseId) => `/showrunner/video/${encodeURIComponent(planId)}?phase=${id}`;

  useEffect(() => {
    const el = row.current;
    const current = el?.querySelector<HTMLElement>("[data-current]");
    if (!el || !current) return;
    // Measured against the row itself (not offsetLeft, which counts from an outer positioned ancestor).
    el.scrollLeft += current.getBoundingClientRect().left - el.getBoundingClientRect().left - (el.clientWidth - current.offsetWidth) / 2;
  }, [active]);

  return (
    <nav aria-label="Phases" className="mx-auto flex w-full max-w-3xl items-center">
      <div
        ref={row}
        className="relative flex min-w-0 flex-1 items-center justify-between gap-1 overflow-x-auto lg:gap-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {steps.map((id, at) => {
          const isActive = id === active;
          const isDone = done.includes(id);
          const Icon = ICONS[id];
          const name = phaseLabel(id);
          return (
            <Fragment key={id}>
              {/* Desktop: a line joins one step to the next (Tom, 2026-12-06); phones keep the spaced circles. */}
              {at > 0 ? <span aria-hidden="true" className="hidden h-px min-w-4 flex-1 bg-slate-300 lg:block" /> : null}
              <Link
              href={href(id)}
              data-current={isActive ? "" : undefined}
              aria-current={isActive ? "step" : undefined}
              aria-label={isDone && !isActive ? `${name}, done` : name}
              title={name}
              className={`flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-full text-xs font-semibold ${
                isActive
                  ? "shrink-0 bg-slate-900 px-3 text-white"
                  : isDone
                    ? "w-10 shrink-0 border border-emerald-200 bg-emerald-50 text-emerald-700 lg:w-auto lg:px-3"
                    : "w-10 shrink-0 border border-slate-200 text-slate-400 lg:w-auto lg:px-3 lg:text-slate-500"
              }`}
            >
              <Icon size={18} aria-hidden="true" />
              {isActive ? name : <span className="hidden lg:inline">{name}</span>}
              </Link>
            </Fragment>
          );
        })}
      </div>
    </nav>
  );
}
