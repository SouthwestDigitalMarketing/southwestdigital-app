"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ChatPanel } from "./ChatPanel";

/**
 * The chat pops up over the Run Sheet when a row is tapped (Tom, 2026-12-13: no change of screen).
 * It lives in the address as /run-sheet?item=<id>, so a refresh keeps it open and closing removes it.
 */
export function ChatModal({ itemId, closeHref }: { itemId: string; closeHref: string }) {
  const router = useRouter();
  const [title, setTitle] = useState<string | null>(null);
  const close = useCallback(() => router.replace(closeHref, { scroll: false }), [router, closeHref]);
  const onTitle = useCallback((t: string | null) => setTitle(t), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close]);

  return (
    <div className="fixed inset-0 z-50 flex items-stretch justify-center bg-slate-900/40 sm:items-center sm:p-6" onClick={close}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title ?? "Chat with Claude"}
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-2xl flex-col bg-white p-4 shadow-xl sm:h-[80vh] sm:rounded-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
          <h2 className="min-w-0 text-base font-semibold text-slate-900">{title ?? "…"}</h2>
          <div className="flex shrink-0 items-center gap-3 text-sm">
            {/* A full page load, so the details page opens instead of this pop-up again. */}
            <a href={`/run-sheet/${itemId}`} className="text-slate-500 underline hover:text-slate-800">
              Details
            </a>
            <button type="button" onClick={close} aria-label="Close" className="rounded-lg px-2 py-1 text-lg leading-none text-slate-500 hover:bg-slate-100">
              ×
            </button>
          </div>
        </div>
        <ChatPanel itemId={itemId} onTitle={onTitle} />
      </div>
    </div>
  );
}
