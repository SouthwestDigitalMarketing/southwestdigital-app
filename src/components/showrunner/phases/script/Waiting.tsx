"use client";

import { useEffect, useState } from "react";

/** Counts the seconds while Johnny or the editors work, so the wait is honest. */
export function Waiting({ label, hint = "Usually under a minute." }: { label: string; hint?: string }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setSeconds((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return (
    <p role="status" className="mt-3 rounded-xl bg-sky-50 p-3 text-sm text-sky-950">
      {label} {hint} <span className="tabular-nums">{seconds}s</span>
    </p>
  );
}
