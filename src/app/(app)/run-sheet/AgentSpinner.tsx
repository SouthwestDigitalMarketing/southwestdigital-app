"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { AGENT_LABEL, type AgentKind, type AgentOnRow } from "@/lib/run-sheet/build";

/**
 * A terminal-style spinner whose look says which agent is working (Tom,
 * 2026-12-10: "in the style I see in the terminals for Claude / Grok /
 * Codex"). Each family echoes its CLI's own spinner. Reduced motion shows the
 * first frame, still.
 */
const SPINNERS: Record<AgentKind, { frames: string[]; ms: number; color: string }> = {
  // Claude Code's star that grows and shrinks.
  claude: { frames: ["·", "✢", "✳", "✶", "✻", "✽", "✻", "✶", "✳", "✢"], ms: 120, color: "#d97757" },
  // Codex CLI's braille dots.
  codex: { frames: ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"], ms: 80, color: "#0f766e" },
  // Grok's turning half moon.
  grok: { frames: ["◐", "◓", "◑", "◒"], ms: 140, color: "#111827" },
  muse: { frames: ["▖", "▘", "▝", "▗"], ms: 130, color: "#7c3aed" },
  other: { frames: ["|", "/", "–", "\\"], ms: 110, color: "#475569" },
};

const REDUCED = "(prefers-reduced-motion: reduce)";

function subscribe(onChange: () => void) {
  const query = window.matchMedia(REDUCED);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function useReducedMotion() {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(REDUCED).matches,
    () => false,
  );
}

export function AgentSpinner({ agent }: { agent: AgentOnRow }) {
  const spinner = SPINNERS[agent.kind];
  const reduced = useReducedMotion();
  const [frame, setFrame] = useState(0);
  const moving = agent.status === "working" && !reduced;

  useEffect(() => {
    if (!moving) return;
    const timer = window.setInterval(() => setFrame((f) => (f + 1) % spinner.frames.length), spinner.ms);
    return () => window.clearInterval(timer);
  }, [moving, spinner]);

  const what =
    agent.status === "working" ? "working" : agent.status === "blocked" ? "waiting for you" : "idle";
  const glyph = agent.status === "blocked" ? "?" : spinner.frames[moving ? frame : spinner.frames.length > 4 ? 2 : 0];
  // U+FE0E keeps symbols like ✳ as text; some fonts draw them as colour emoji otherwise.
  const text = `${glyph}\uFE0E`;

  return (
    <span
      role="img"
      aria-label={`${AGENT_LABEL[agent.kind]} (${agent.name}) ${what}`}
      title={`${AGENT_LABEL[agent.kind]} · ${agent.name} · ${what}`}
      className="inline-flex w-4 shrink-0 justify-center font-mono text-sm leading-none"
      style={{
        color: agent.status === "idle" ? "#94a3b8" : agent.status === "blocked" ? "#b45309" : spinner.color,
      }}
    >
      {text}
    </span>
  );
}
