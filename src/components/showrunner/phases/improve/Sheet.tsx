"use client";

import { useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, X } from "lucide-react";
import { SCORE_TEXT_CLASS, scoreTone } from "@/lib/showrunner/scores";

const FOCUSABLE = 'button:not([disabled]), [href], textarea:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * The Improve sheet's frame (Tom, 2026-12-05; same pattern as Johnny): over the page, which stays visible and dimmed
 * behind it. Escape or a tap on the dim closes it, Tab stays inside, the page behind does not scroll.
 */
export function Sheet({
  id,
  kicker,
  heading,
  sub,
  onClose,
  footer,
  wide = false,
  hideTitle = false,
  children,
}: {
  id: string;
  kicker: string;
  heading: string;
  sub?: string;
  onClose: () => void;
  footer?: ReactNode;
  /** A wider sheet on desktop, for side-by-side columns. */
  wide?: boolean;
  /** Kicker and heading for screen readers only; the header is just the close button. */
  hideTitle?: boolean;
  children: ReactNode;
}) {
  const sheet = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const el = sheet.current;
    el?.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    const locked = [document.body, ...Array.from(document.querySelectorAll<HTMLElement>("main.app-shell-main"))];
    const before = locked.map((node) => node.style.overflow);
    locked.forEach((node) => (node.style.overflow = "hidden"));
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close.current();
        return;
      }
      if (event.key !== "Tab" || !el) return;
      const items = Array.from(el.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((node) => node.offsetParent !== null);
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      locked.forEach((node, at) => (node.style.overflow = before[at]));
    };
  }, []);

  const onClient = useSyncExternalStore(noSubscribe, () => true, () => false);
  if (!onClient) return null;
  // Portal to <body> so the sheet sits above the floating Johnny button, whatever the page's stacking contexts.
  return createPortal(
    <div data-no-swipe className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6">
      <div aria-hidden="true" onClick={onClose} className="absolute inset-0 bg-slate-900/50" />
      <div
        ref={sheet}
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        className={`relative flex max-h-[88dvh] w-full flex-col rounded-t-2xl bg-white shadow-2xl ${wide ? "sm:max-w-4xl" : "sm:max-w-lg"} sm:rounded-2xl`}
        style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
      >
        <header className={hideTitle ? "contents" : "flex items-start gap-3 border-b border-slate-200 px-4 py-3"}>
          <div className={hideTitle ? "sr-only" : "min-w-0 flex-1"}>
            <p className="truncate text-xs text-slate-500">{kicker}</p>
            <h2 id={id} className="text-lg font-semibold text-slate-900">
              {heading}
            </h2>
            {sub ? <p className="text-xs text-slate-500">{sub}</p> : null}
          </div>
          <button
            type="button"
            data-autofocus
            onClick={onClose}
            aria-label="Close"
            // No title: the close button floats at the sheet's top right (Tom, 2026-12-06).
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 ${hideTitle ? "absolute right-3 top-3 z-10" : ""}`}
          >
            <X size={20} aria-hidden="true" />
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">{children}</div>
        {footer ? <footer className="border-t border-slate-200 px-4 py-3">{footer}</footer> : null}
      </div>
    </div>,
    document.body,
  );
}

/** A score as the sheet shows it: colored, "~" for an estimate. */
export function Num({ label, value, real = false }: { label: string; value: number; real?: boolean }) {
  return (
    <span className="whitespace-nowrap">
      {label} <b className={SCORE_TEXT_CLASS[scoreTone(value)]}>{real ? value : `~${value}`}</b>
    </span>
  );
}

export type ReasonRow = { text: string; source: "review" | "estimate" | "johnny" };

const SOURCE_LABEL: Record<ReasonRow["source"], string> = {
  review: "From the review of the finished video",
  estimate: "From the last score",
  johnny: "Johnny's read",
};

/** "Why it's at N": 2-4 plain reasons, each saying where it came from. */
export function Reasons({ heading, reasons }: { heading: ReactNode; reasons: ReasonRow[] }) {
  if (reasons.length === 0) return null;
  return (
    <section className="mb-3 rounded-xl bg-slate-50 p-3">
      <h3 className="text-sm font-semibold text-slate-900">{heading}</h3>
      <ul className="mt-1 space-y-1.5">
        {reasons.map((reason, at) => (
          <li key={at} className="text-sm text-slate-700">
            <span className="mr-1 text-rose-500" aria-hidden="true">
              •
            </span>
            {reason.text}
            <span className="block text-[11px] text-slate-400">{SOURCE_LABEL[reason.source]}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** One fix card: before struck out, after in green, Skip and Take. */
export function FixCard({
  where,
  who,
  title,
  before,
  missing,
  after,
  points,
  on,
  onTake,
  onSkip,
}: {
  where: string;
  who: string;
  title: string;
  before: string;
  /** Shown when there is no before ("Missing section: this adds it."). */
  missing: string;
  after: string;
  points: string;
  on: boolean;
  onTake: () => void;
  onSkip: () => void;
}) {
  return (
    <li className={`rounded-xl border p-3 ${on ? "border-emerald-500 bg-emerald-50/40" : "border-slate-200"}`}>
      <p className="flex justify-between gap-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
        <span>{where}</span>
        <span className="text-right normal-case">{who}</span>
      </p>
      <p className="mt-1 font-semibold text-slate-900">{title}</p>
      {before ? (
        <p className="mt-1 text-sm text-slate-500 line-through decoration-rose-400">{before}</p>
      ) : (
        <p className="mt-1 text-xs font-semibold text-amber-700">{missing}</p>
      )}
      <p className="mt-1 whitespace-pre-line rounded-lg bg-emerald-50 p-2 text-sm text-emerald-950">{after}</p>
      <div className="mt-2 flex items-center gap-2">
        <span className="text-xs font-semibold text-emerald-700">{points}</span>
        <span className="flex-1" />
        <button type="button" onClick={onSkip} className="min-h-10 rounded-full border border-slate-300 px-4 text-sm font-semibold text-slate-700">
          Skip
        </button>
        <button
          type="button"
          onClick={onTake}
          aria-pressed={on}
          className={`inline-flex min-h-10 items-center gap-1 rounded-full px-4 text-sm font-semibold text-white ${on ? "bg-emerald-700" : "bg-[#ff0000]"}`}
        >
          {on ? (
            <>
              <Check size={16} aria-hidden="true" /> Taken
            </>
          ) : (
            "Take"
          )}
        </button>
      </div>
    </li>
  );
}

const noSubscribe = () => () => {};
