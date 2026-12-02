"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * A video picked on the phone a moment ago: ripley lists it within about ten seconds of the first file starting
 * (Tom, 2026-12-02: the app opens this page right after the pick). Looks again every few seconds.
 */
export function OnItsWay() {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => router.refresh(), 4_000);
    return () => clearInterval(timer);
  }, [router]);
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <p className="text-lg font-semibold text-slate-900">New video</p>
      <p className="mt-1 text-sm text-slate-600">On its way to ripley.</p>
    </div>
  );
}
