"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { Check, ChevronLeft, ChevronRight } from "lucide-react";
import { PHASES, groupOf, phaseLabel, type PhaseId } from "@/lib/showrunner/phases";

const FADE = "linear-gradient(90deg, transparent, #000 16px, #000 calc(100% - 16px), transparent)";

/**
 * The step bar as a slider (Tom, 2026-12-05): only the steps of the group on screen (Plan, Make or Ship, see
 * PhaseGroups), numbered within the group, in one row that scrolls sideways if it must, opened centered on the step
 * on screen, faded edges. ‹ › go to the previous and next step, crossing into the next or previous group at its
 * ends. On wide screens the pills share the full width. Done = check, on screen = dark, the rest = outline.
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
        className="relative flex min-w-0 flex-1 gap-1 overflow-x-auto px-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        style={{ WebkitMaskImage: FADE, maskImage: FADE }}
      >
        {steps.map((id, at) => {
          const isActive = id === active;
          const isDone = done.includes(id);
          return (
            <Link
              key={id}
              href={href(id)}
              data-current={isActive ? "" : undefined}
              aria-current={isActive ? "step" : undefined}
              className={`flex h-10 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-full px-3 text-xs font-semibold sm:flex-1 ${
                isActive
                  ? "bg-slate-900 text-white"
                  : isDone
                    ? "border border-slate-300 bg-slate-50 text-slate-700"
                    : "border border-slate-200 text-slate-500"
              }`}
            >
              {isDone && !isActive ? <Check size={13} aria-label="done" className="text-emerald-600" /> : null}
              {at + 1} {phaseLabel(id)}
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
