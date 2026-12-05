"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ExternalLink, ShieldAlert, X } from "lucide-react";
import type { PhaseState } from "@/lib/showrunner/phases";
import { robotDoneKey } from "./items";
import { usePhaseSave } from "./save";

/**
 * ripley needs you: QuickBooks asked for a robot check before ripley can open the sample company (Tom, 2026-12-05).
 * A sheet over the Screens phase with the three steps; "I did it" is stored so ripley can carry on.
 */
export function RobotCheckModal({
  url,
  onDone,
  onClose,
  saving,
  error,
}: {
  url: string | null;
  onDone: () => void;
  onClose: () => void;
  saving: boolean;
  error: string | null;
}) {
  const sheet = useRef<HTMLDivElement>(null);

  useEffect(() => {
    sheet.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = before;
    };
  }, [onClose]);

  return createPortal(
    <div data-no-swipe className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6">
      <div aria-hidden="true" onClick={onClose} className="absolute inset-0 bg-slate-900/50" />
      <div
        ref={sheet}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="robot-title"
        className="relative w-full rounded-t-2xl bg-white p-4 shadow-2xl outline-none sm:max-w-md sm:rounded-2xl"
        style={{ paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 1rem)" }}
      >
        <div className="flex items-center gap-2">
          <ShieldAlert size={20} className="text-amber-600" aria-hidden="true" />
          <h2 id="robot-title" className="flex-1 text-base font-semibold text-slate-900">ripley needs you</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="-mr-2 flex h-10 w-10 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100">
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        <p className="mt-2 text-sm text-slate-700">QuickBooks wants a robot check before ripley can open the sample company.</p>
        <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-sm text-slate-800">
          <li>
            Tap <b>Open the screen</b>. ripley&apos;s Chrome opens on your phone.
          </li>
          <li>
            Tap <b>I&apos;m not a robot</b>.
          </li>
          <li>Come back and tap <b>I did it</b>. ripley takes it from there.</li>
        </ol>
        {error ? <p role="alert" className="mt-3 rounded-xl bg-rose-50 p-3 text-sm text-rose-800">{error}</p> : null}
        <div className="mt-4 flex flex-col gap-2">
          {url ? (
            <a
              href={url}
              target="_blank"
              rel="noreferrer"
              className="flex h-12 items-center justify-center gap-1.5 rounded-xl border border-slate-300 text-base font-semibold text-slate-800 hover:bg-slate-50"
            >
              <ExternalLink size={17} aria-hidden="true" /> Open the screen
            </a>
          ) : (
            <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-600">
              Open ripley&apos;s screen the way you usually do (VNC to ripley). ripley has not sent a link for it yet.
            </p>
          )}
          <button
            type="button"
            disabled={saving}
            onClick={onDone}
            className="flex h-12 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 text-base font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
          >
            <Check size={18} aria-hidden="true" /> I did it
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** The amber "robot check needed" banner on Screens; shown only while ripley flags a check Tom has not done. */
export function RobotCheckBanner({ planId, phases: initial, check }: { planId: string; phases: PhaseState; check: { id: string; url: string | null } }) {
  const { phases, save, error, pending } = usePhaseSave(planId, initial);
  const [open, setOpen] = useState(false);
  const key = robotDoneKey(check.id);
  const done = phases.approvals.screens[key] === true;

  if (done) {
    return (
      <p className="rounded-2xl bg-emerald-50 p-3 text-sm text-emerald-900">
        You did the robot check. ripley carries on capturing when it sees it.
      </p>
    );
  }
  return (
    <>
      <div className="flex items-center gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-3">
        <ShieldAlert size={20} className="shrink-0 text-amber-600" aria-hidden="true" />
        <p className="min-w-0 flex-1 text-sm text-amber-950">
          <b>Robot check needed.</b> QuickBooks stopped ripley.
        </p>
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-haspopup="dialog"
          className="h-10 shrink-0 rounded-xl bg-amber-600 px-4 text-sm font-semibold text-white hover:bg-amber-700"
        >
          Fix it
        </button>
      </div>
      {open ? (
        <RobotCheckModal
          url={check.url}
          saving={pending}
          error={error}
          onClose={() => setOpen(false)}
          onDone={async () => {
            const ok = await save({ approvals: { screens: { [key]: true } } });
            if (ok) setOpen(false);
          }}
        />
      ) : null}
    </>
  );
}
