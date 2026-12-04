"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { RadioTower } from "lucide-react";
import { getBridgeChip, setBridgeFromTopBar, type BridgeChip } from "@/app/(app)/bridgeActions";
import { lastMessageText } from "./bridgeText";

/**
 * The ChatGPT bridge ON/OFF button in the top bar (Tom, 2026-12-04): he flips it while driving, so it is
 * one tap from every page instead of Settings > Bridge (which keeps the details). It also shows when the
 * last ChatGPT message arrived, so "ChatGPT says it sent" can be checked at a glance.
 *
 * Renders nothing until the first read, and nothing for anyone but a platform operator. Reads the switch
 * only while the tab is visible and this copy is on screen (every 15 s; every 3 s for a minute after a tap, while ripley catches up).
 */
const LOOK: Record<BridgeChip["state"], { label: string; tone: "off" | "on" | "wait" | "bad" }> = {
  off: { label: "Bridge off", tone: "off" },
  "turning-on": { label: "Bridge starting", tone: "wait" },
  "turning-off": { label: "Bridge stopping", tone: "wait" },
  active: { label: "Bridge on", tone: "on" },
  idle: { label: "Bridge on", tone: "on" },
  error: { label: "Bridge failing", tone: "bad" },
  "not-answering": { label: "Bridge: ripley down", tone: "bad" },
};

const TONE = {
  off: "border-slate-200 bg-white text-slate-500 hover:bg-slate-100",
  on: "border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700",
  wait: "border-amber-400 bg-amber-50 text-amber-900 hover:bg-amber-100",
  bad: "border-red-600 bg-red-600 text-white hover:bg-red-700",
};


/** `media`: the copy only reads the switch while this matches, so the phone header and the computer
 * sidebar (both always mounted, one hidden by CSS) do not both poll. */
export function BridgeToggle({ iconOnly = false, media }: { iconOnly?: boolean; media?: string }) {
  const [chip, setChip] = useState<BridgeChip | null>(null);
  const [busy, setBusy] = useState(false);
  const fastUntil = useRef(0);

  const refresh = useCallback(async () => {
    if (document.visibilityState !== "visible") return;
    if (media && !window.matchMedia(media).matches) return;
    try {
      setChip(await getBridgeChip());
    } catch {
      // Keep the last value; the next read tries again.
    }
  }, [media]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    const loop = async () => {
      await refresh();
      if (stopped) return;
      timer = setTimeout(loop, Date.now() < fastUntil.current ? 3_000 : 15_000);
    };
    loop();
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  if (!chip) return null;
  const look = LOOK[chip.state];
  const on = chip.enabled;
  const flip = async () => {
    if (busy) return;
    setBusy(true);
    setChip({ ...chip, enabled: !on, state: on ? "turning-off" : "turning-on" });
    fastUntil.current = Date.now() + 60_000;
    try {
      setChip(await setBridgeFromTopBar(!on));
    } catch {
      await refresh();
    } finally {
      setBusy(false);
    }
  };
  const detail = on ? lastMessageText(chip.lastMessageAt) : null;
  const action = on ? "Tap to turn the ChatGPT bridge off" : "Tap to turn the ChatGPT bridge on";

  return (
    <button
      type="button"
      onClick={flip}
      disabled={busy}
      aria-pressed={on}
      aria-label={`${look.label}${detail ? `, last ChatGPT ${detail}` : ""}. ${action}.`}
      title={`${look.label}${detail ? ` (last ChatGPT ${detail})` : ""}. ${action}.`}
      className={`inline-flex h-8 min-w-0 shrink items-center gap-1.5 rounded-full border text-xs font-semibold transition-colors disabled:opacity-70 ${
        iconOnly ? "w-8 shrink-0 justify-center" : "px-3"
      } ${TONE[look.tone]}`}
    >
      <RadioTower size={14} aria-hidden className="shrink-0" />
      {iconOnly ? null : (
        <span className="truncate">
          {look.label}
          {detail ? <span className="font-normal opacity-90"> · {detail}</span> : null}
        </span>
      )}
    </button>
  );
}
