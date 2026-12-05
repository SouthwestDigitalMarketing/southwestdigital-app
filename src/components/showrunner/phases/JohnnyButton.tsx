"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import type { PhaseId } from "@/lib/showrunner/phases";
import { JohnnyModal } from "./JohnnyModal";

const noSubscribe = () => () => {};

/**
 * Johnny's floating button on every phase (Tom, 2026-12-05): a round avatar bottom-right, a red dot when there is
 * news. It opens Johnny as a sheet over this screen; closing returns to the same spot.
 */
export function JohnnyButton({ planId, phase, news = false }: { planId: string; phase: PhaseId; news?: boolean }) {
  const [open, setOpen] = useState(false);
  // The portal needs document.body: render nothing on the server, the button once in the browser.
  const mounted = useSyncExternalStore(noSubscribe, () => true, () => false);
  const button = useRef<HTMLButtonElement>(null);

  if (!mounted) return null;
  return createPortal(
    <>
      <button
        ref={button}
        type="button"
        onClick={() => setOpen(true)}
        aria-label={news ? "Talk to Johnny (news)" : "Talk to Johnny"}
        aria-haspopup="dialog"
        aria-expanded={open}
        className="fixed right-4 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-slate-900 text-xl font-extrabold text-white shadow-lg ring-2 ring-white hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ff0000]"
        style={{ bottom: "calc(env(safe-area-inset-bottom, 0px) + 1.25rem)" }}
      >
        J
        {news ? <span aria-hidden="true" className="absolute right-0.5 top-0.5 h-3.5 w-3.5 rounded-full bg-[#ff0000] ring-2 ring-white" /> : null}
      </button>
      {open ? (
        <JohnnyModal
          planId={planId}
          phase={phase}
          onClose={() => {
            setOpen(false);
            button.current?.focus();
          }}
        />
      ) : null}
    </>,
    document.body,
  );
}
