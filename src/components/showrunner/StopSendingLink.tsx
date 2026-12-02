"use client";

import { useSyncExternalStore } from "react";
import { stopSendingAppHref } from "@/lib/showrunner/production";

/**
 * Stop sending a video still on its way from the phone (Tom, 2026-12-02: Cancel moved here from the app's own
 * screen). The SWapp app stops the send, tells ripley, and comes back. Only on Android, where the app is.
 */
function noSubscribe() {
  return () => {};
}

export function StopSendingLink({ batch }: { batch: string }) {
  const android = useSyncExternalStore(noSubscribe, () => /Android/i.test(navigator.userAgent), () => false);
  if (!android) return null;
  return (
    <a
      href={stopSendingAppHref(batch)}
      onClick={(event) => {
        if (!window.confirm("Stop sending this video? What arrived so far is thrown away.")) event.preventDefault();
      }}
      className="mt-3 inline-flex text-sm font-semibold text-rose-700 underline"
    >
      Stop sending
    </a>
  );
}
