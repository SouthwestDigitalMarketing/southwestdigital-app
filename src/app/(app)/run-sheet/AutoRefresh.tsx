"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Re-reads the sheet every few seconds while the tab is visible, so the working shimmer starts and stops. */
export function AutoRefresh({ seconds }: { seconds: number }) {
  const router = useRouter();
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, seconds * 1000);
    return () => window.clearInterval(timer);
  }, [router, seconds]);
  return null;
}
