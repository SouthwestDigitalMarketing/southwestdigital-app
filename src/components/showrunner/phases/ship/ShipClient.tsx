"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { MessageCircle } from "lucide-react";
import type { PhaseId } from "@/lib/showrunner/phases";
import { JohnnyModal } from "../JohnnyModal";

/** Reloads the page's server data every few seconds while `on` (ripley writes the status row; nothing pushes). */
export function AutoRefresh({ on, every = 4_000 }: { on: boolean; every?: number }) {
  const router = useRouter();
  useEffect(() => {
    if (!on) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, every);
    return () => window.clearInterval(timer);
  }, [on, every, router]);
  return null;
}

/**
 * Wraps forms whose server action does not revalidate this page (requestVisibility, requestThumbnailText revalidate
 * the old episode page only): after a submit, look again a few times so the new state shows here.
 */
export function RefreshAfterSubmit({ children }: { children: ReactNode }) {
  const router = useRouter();
  return (
    <div
      onSubmitCapture={() => {
        for (const delay of [800, 2_500, 6_000]) window.setTimeout(() => router.refresh(), delay);
      }}
    >
      {children}
    </div>
  );
}

const noSubscribe = () => () => {};

/** "Ask Johnny to fix these" (Review): opens Johnny as a sheet over this screen, the same sheet as his round button. */
export function AskJohnny({ planId, phase, label, startText }: { planId: string; phase: PhaseId; label: string; startText?: string }) {
  const [open, setOpen] = useState(false);
  const mounted = useSyncExternalStore(noSubscribe, () => true, () => false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={open}
        className="flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-900 hover:bg-slate-50"
      >
        <MessageCircle size={18} aria-hidden="true" />
        {label}
      </button>
      {open && mounted ? createPortal(<JohnnyModal planId={planId} phase={phase} startText={startText} onClose={() => setOpen(false)} />, document.body) : null}
    </>
  );
}

export type ShipTab = { id: string; label: string; content: ReactNode };

/** Publish's three tabs (Thumbnail, Details, When). Panels are rendered on the server and only shown or hidden here. */
export function ShipTabs({ tabs, initial }: { tabs: ShipTab[]; initial?: string }) {
  const [active, setActive] = useState(initial && tabs.some((tab) => tab.id === initial) ? initial : tabs[0]?.id);
  const base = useId();
  return (
    <div>
      <div role="tablist" aria-label="Publish" className="grid grid-cols-3 gap-1 rounded-full bg-slate-100 p-1">
        {tabs.map((tab) => {
          const on = tab.id === active;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              id={`${base}-tab-${tab.id}`}
              aria-selected={on}
              aria-controls={`${base}-panel-${tab.id}`}
              onClick={() => setActive(tab.id)}
              className={
                on
                  ? "min-h-10 rounded-full bg-[#ff0000] px-3 text-sm font-semibold text-white"
                  : "min-h-10 rounded-full px-3 text-sm font-semibold text-slate-700 hover:bg-white"
              }
            >
              {tab.label}
            </button>
          );
        })}
      </div>
      {tabs.map((tab) => (
        <div
          key={tab.id}
          role="tabpanel"
          id={`${base}-panel-${tab.id}`}
          aria-labelledby={`${base}-tab-${tab.id}`}
          hidden={tab.id !== active}
          className="mt-4"
        >
          {tab.content}
        </div>
      ))}
    </div>
  );
}
