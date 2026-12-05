"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { Check, ChevronLeft, ChevronRight } from "lucide-react";
import { PHASES, type PhaseId } from "@/lib/showrunner/phases";

const FADE = "linear-gradient(90deg, transparent, #000 16px, #000 calc(100% - 16px), transparent)";

/**
 * The phase bar as a slider (Tom, 2026-12-05: 13 steps is too many for one row, wrapping was too tall): one
 * sideways-scrolling row of full-name pills, opened centered on the phase on screen, faded edges, ‹ › at the ends
 * go to the previous and next phase. Done = check, on screen = red, the rest = outline.
 */
export function PhaseSlider({ planId, active, done }: { planId: string; active: PhaseId; done: PhaseId[] }) {
  const row = useRef<HTMLDivElement>(null);
  const index = PHASES.findIndex((phase) => phase.id === active);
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
        className="relative flex min-w-0 flex-1 gap-1.5 overflow-x-auto px-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        style={{ WebkitMaskImage: FADE, maskImage: FADE }}
      >
        {PHASES.map((phase, at) => {
          const isActive = phase.id === active;
          const isDone = done.includes(phase.id);
          return (
            <Link
              key={phase.id}
              href={href(phase.id)}
              data-current={isActive ? "" : undefined}
              aria-current={isActive ? "step" : undefined}
              className={`flex h-10 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-3.5 text-xs font-semibold ${
                isActive
                  ? "bg-[#ff0000] text-white"
                  : isDone
                    ? "border border-slate-300 bg-slate-50 text-slate-700"
                    : "border border-slate-200 text-slate-500"
              }`}
            >
              {isDone && !isActive ? <Check size={13} aria-label="done" className="text-emerald-600" /> : null}
              {at + 1} {phase.label}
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
