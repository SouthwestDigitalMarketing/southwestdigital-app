"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

/**
 * Claude Code's working star (· ✢ ✶ ✻ ✽, orange), on the page of an item an agent is working on; list
 * rows move their owner icon instead (RunRow.tsx) (Tom, 2026-12-13, after trying a gradient sweep and blinking text colours). Each star
 * starts at a random frame so rows do not tick together. Still, on the middle frame, under reduced
 * motion. No ✳: some systems draw it as a green emoji whatever the variation selector says.
 */
const FRAMES = ["·", "✢", "✶", "✻", "✽", "✻", "✶", "✢"];
const FRAME_MS = 120;
const REDUCED = "(prefers-reduced-motion: reduce)";

function subscribe(onChange: () => void) {
  const query = window.matchMedia(REDUCED);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

export function ClaudeStar({ label }: { label: string }) {
  const reduced = useSyncExternalStore(subscribe, () => window.matchMedia(REDUCED).matches, () => false);
  const [frame, setFrame] = useState(0);
  useEffect(() => {
    if (reduced) return;
    const offset = Math.floor(Math.random() * FRAMES.length);
    let tick = 0;
    const timer = window.setInterval(() => setFrame((offset + ++tick) % FRAMES.length), FRAME_MS);
    return () => window.clearInterval(timer);
  }, [reduced]);
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className="inline-flex w-4 shrink-0 justify-center font-mono text-sm leading-none text-[#d97757]"
    >
      {/* U+FE0E asks for the text form of each symbol, not an emoji. */}
      {`${FRAMES[reduced ? 3 : frame]}\uFE0E`}
    </span>
  );
}
