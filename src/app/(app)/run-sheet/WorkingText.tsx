"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

/**
 * Text an agent is working on (Tom, 2026-12-13): it blinks from colour to colour, each row on its own
 * random timer with random colours, so a list of working rows does not pulse together like
 * Christmas lights. Holds one colour under reduced motion.
 */
const COLOURS = ["#0891b2", "#7c3aed", "#c026d3", "#db2777", "#d97706", "#65a30d", "#0284c7", "#ea580c"];
const FASTEST_MS = 120;
const SLOWEST_MS = 900;

const REDUCED = "(prefers-reduced-motion: reduce)";

function subscribe(onChange: () => void) {
  const query = window.matchMedia(REDUCED);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

export function WorkingText({ children, title, className = "" }: { children: React.ReactNode; title?: string; className?: string }) {
  const reduced = useSyncExternalStore(subscribe, () => window.matchMedia(REDUCED).matches, () => false);
  // The server and first paint use the first colour; the random walk starts in the browser.
  const [colour, setColour] = useState(0);

  useEffect(() => {
    if (reduced) return;
    let timer: number;
    const blink = () => {
      setColour((current) => {
        const next = Math.floor(Math.random() * (COLOURS.length - 1));
        return next >= current ? next + 1 : next; // never the same colour twice in a row
      });
      timer = window.setTimeout(blink, FASTEST_MS + Math.random() * (SLOWEST_MS - FASTEST_MS));
    };
    timer = window.setTimeout(blink, Math.random() * SLOWEST_MS);
    return () => window.clearTimeout(timer);
  }, [reduced]);

  return (
    <span className={className} title={title} style={{ color: COLOURS[colour] }}>
      {children}
    </span>
  );
}
