import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import type { PhaseId } from "@/lib/showrunner/phases";
import type { VideoRender, VideoStep } from "@/lib/showrunner/video-status";

/** Shared look for Build, Review, Publish and Results (existing Showrunner style: white cards, slate text, red go). */

export function phaseHref(planId: string, phase: PhaseId): string {
  return `/showrunner/video/${encodeURIComponent(planId)}?phase=${phase}`;
}

/** A section of a Ship step. No border or fill (Tom, 2026-12-06: no cards inside the step panel, which is the card). */
export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={className}>{children}</section>;
}

export function Empty({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <Card>
      <h2 className="text-base font-semibold text-slate-900">{title}</h2>
      <div className="mt-1 text-sm text-slate-600">{children}</div>
      {action ? <div className="mt-4">{action}</div> : null}
    </Card>
  );
}

/** The red "go on" button (Looks good › Publish, …). */
export function GoLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="flex min-h-11 w-full items-center justify-center gap-1 rounded-full bg-[#ff0000] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#e00000]"
    >
      {children}
      <ChevronRight size={18} aria-hidden="true" />
    </Link>
  );
}

export function SoftLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="flex min-h-11 w-full items-center justify-center gap-1 rounded-full border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-900 hover:bg-slate-50"
    >
      {children}
    </Link>
  );
}

/** ripley's thumbnail (an inline data: JPEG), or a dashed placeholder. */
export function Thumb({ src, empty, children }: { src: string | null | undefined; empty: string; children?: ReactNode }) {
  return src ? (
    <div className="relative">
      {/* eslint-disable-next-line @next/next/no-img-element -- inline data: JPEG from ripley */}
      <img src={src} alt="Thumbnail" className="aspect-video w-full rounded-xl object-cover" />
      {children}
    </div>
  ) : (
    <div className="flex aspect-video w-full items-center justify-center rounded-xl border border-dashed border-slate-300 px-4 text-center text-sm text-slate-500">
      {empty}
    </div>
  );
}

export function Meter({ percent, tone = "bg-slate-900" }: { percent: number; tone?: string }) {
  const pct = Math.min(100, Math.max(0, Math.floor(percent)));
  return (
    <div className="h-2.5 rounded-full bg-slate-200" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
      <div className={`h-2.5 rounded-full ${tone}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

const MARK: Record<VideoStep["state"], string> = { done: "✓", now: "●", todo: "○", stopped: "✕" };
const TONE: Record<VideoStep["state"], string> = {
  done: "text-slate-500",
  now: "font-semibold text-slate-900",
  todo: "text-slate-400",
  stopped: "font-semibold text-rose-700",
};

/** ripley's build steps as it reports them, with the current step's render numbers. */
export function BuildSteps({ steps, render }: { steps: VideoStep[]; render: VideoRender | null }) {
  return (
    <ol className="space-y-1.5 text-sm">
      {steps.map((step, index) => (
        <li key={`${index}-${step.label}`} className={TONE[step.state]}>
          <span className="mr-2 inline-block w-4 text-center" aria-hidden="true">
            {MARK[step.state]}
          </span>
          <span className="sr-only">{step.state === "now" ? "Now: " : step.state === "done" ? "Done: " : step.state === "stopped" ? "Stopped: " : "Next: "}</span>
          {step.label}
          {step.state === "stopped" && step.message ? <p className="ml-6 text-sm">{step.message}</p> : null}
          {step.state === "now" && render?.piece && render.pieces ? (
            <p className="ml-6 font-normal text-slate-600">
              {render.pieceLabel ?? "Piece"} {render.piece} of {render.pieces}
              {render.pieceName ? ` · ${render.pieceName}` : ""}
            </p>
          ) : null}
        </li>
      ))}
    </ol>
  );
}

/** "6:52" from seconds. */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
