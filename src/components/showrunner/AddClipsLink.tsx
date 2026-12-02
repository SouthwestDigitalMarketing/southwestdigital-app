"use client";

import type { ReactNode } from "react";
import { addClipsAppHref } from "@/lib/showrunner/production";
import { readSendSettings } from "@/lib/showrunner/send-settings";

/**
 * Add clips on a phone opens the SWapp app's picker (Tom, 2026-12-02): ripley's web send page stops when the
 * browser leaves the screen, which stalled a send at 7 MB. Elsewhere, or with no app, the web send page.
 */
export function AddClipsLink({ batch, className, children }: { batch: string; className: string; children: ReactNode }) {
  const web = `/phone?addTo=${encodeURIComponent(batch)}`;
  return (
    <a
      href={web}
      className={className}
      onClick={(event) => {
        if (!/Android/i.test(navigator.userAgent)) return;
        event.preventDefault();
        window.location.href = addClipsAppHref(batch, window.location.origin + web, readSendSettings().wifiOnly);
      }}
    >
      {children}
    </a>
  );
}
