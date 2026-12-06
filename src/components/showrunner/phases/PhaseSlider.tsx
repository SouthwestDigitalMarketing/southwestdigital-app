"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import {
  Box,
  ChartColumn,
  ChevronLeft,
  ChevronRight,
  Eye,
  FileText,
  Hammer,
  Image as ImageIcon,
  Lightbulb,
  ListOrdered,
  Magnet,
  Map as MapIcon,
  MonitorPlay,
  Sparkles,
  Upload,
  Video,
  type LucideIcon,
} from "lucide-react";
import { PHASES, groupOf, phaseLabel, type PhaseId } from "@/lib/showrunner/phases";

// One icon per step (Tom, 2026-12-05: icons instead of "1 Map" to save space).
const ICONS: Record<PhaseId, LucideIcon> = {
  map: MapIcon,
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

const FADE = "linear-gradient(90deg, transparent, #000 16px, #000 calc(100% - 16px), transparent)";

/**
 * The step bar as a slider (Tom, 2026-12-05): only the steps of the group on screen (Plan, Make or Ship, see
 * PhaseGroups), as icons (the step on screen also shows its name), in one row that scrolls sideways if it must, opened centered on the step
 * on screen, faded edges. ‹ › go to the previous and next step, crossing into the next or previous group at its
 * ends. Steps are circles spread across the row; the one on screen
 * is a dark pill with its name. Done = green, the rest = gray outline. On a desktop-wide screen (lg) every step shows
 * its name too and the pills share the row's full width (Tom, 2026-12-06: there is room).
 */
export function PhaseSlider({ planId, active, done }: { planId: string; active: PhaseId; done: PhaseId[] }) {
  const row = useRef<HTMLDivElement>(null);
  const index = PHASES.findIndex((phase) => phase.id === active);
  const steps = groupOf(active).steps as readonly PhaseId[];
  const previous = index > 0 ? PHASES[index - 1] : null;
  const next = index < PHASES.length - 1 ? PHASES[index + 1] : null;
  const href = (id: PhaseId) => `/showrunner/video/${encodeURIComponent(planId)}?phase=${id}`;

  useEffect(() => {
    const el = row.current;
    const current = el?.querySelector<HTMLElement>("[data-current]");
    if (!el || !current) return;
    // Measured against the row itself (not offsetLeft, which counts from an outer positioned ancestor).
    el.scrollLeft += current.getBoundingClientRect().left - el.getBoundingClientRect().left - (el.clientWidth - current.offsetWidth) / 2;
  }, [active]);

  const arrow = "flex h-10 w-10 shrink-0 items-center justify-center rounded-full border";
  return (
    <nav aria-label="Phases" className="flex items-center gap-1.5">
      {previous ? (
        <Link href={href(previous.id)} aria-label={`Previous: ${previous.label}`} className={`${arrow} border-slate-300 text-slate-700 hover:bg-slate-50`}>
          <ChevronLeft size={18} aria-hidden="true" />
        </Link>
      ) : (
        <span aria-hidden="true" className={`${arrow} border-slate-200 text-slate-300`}>
          <ChevronLeft size={18} />
        </span>
      )}
      <div
        ref={row}
        className="relative flex min-w-0 flex-1 justify-between gap-1 overflow-x-auto lg:gap-2 px-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        style={{ WebkitMaskImage: FADE, maskImage: FADE }}
      >
        {steps.map((id) => {
          const isActive = id === active;
          const isDone = done.includes(id);
          const Icon = ICONS[id];
          const name = phaseLabel(id);
          return (
            <Link
              key={id}
              href={href(id)}
              data-current={isActive ? "" : undefined}
              aria-current={isActive ? "step" : undefined}
              aria-label={isDone && !isActive ? `${name}, done` : name}
              title={name}
              className={`flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-full text-xs font-semibold ${
                isActive
                  ? "shrink-0 bg-slate-900 px-3 text-white lg:flex-1"
                  : isDone
                    ? "w-10 shrink-0 border border-emerald-200 bg-emerald-50 text-emerald-700 lg:w-auto lg:flex-1 lg:px-3"
                    : "w-10 shrink-0 border border-slate-200 text-slate-400 lg:w-auto lg:flex-1 lg:px-3 lg:text-slate-500"
              }`}
            >
              <Icon size={18} aria-hidden="true" />
              {isActive ? name : <span className="hidden lg:inline">{name}</span>}
            </Link>
          );
        })}
      </div>
      {next ? (
        <Link href={href(next.id)} aria-label={`Next: ${next.label}`} className={`${arrow} border-slate-300 text-slate-700 hover:bg-slate-50`}>
          <ChevronRight size={18} aria-hidden="true" />
        </Link>
      ) : (
        <span aria-hidden="true" className={`${arrow} border-slate-200 text-slate-300`}>
          <ChevronRight size={18} />
        </span>
      )}
    </nav>
  );
}
