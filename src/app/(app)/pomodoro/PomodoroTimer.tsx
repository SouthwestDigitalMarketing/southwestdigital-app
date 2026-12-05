"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  ADJUST_SECONDS,
  DIVISIONS,
  Engine,
  PRESET_MINUTES,
  STORAGE_KEY,
  describeSession,
  formatClock,
  parseSnapshot,
  planSession,
  preferredRhythm,
  rhythmFits,
  rhythmsFor,
  segmentFills,
  type Alert,
  type EngineSnapshot,
} from "@/lib/pomodoro/engine";

const emptySubscribe = () => () => {};

function useIsClient() {
  return useSyncExternalStore(emptySubscribe, () => true, () => false);
}

function loadSnapshot(): EngineSnapshot | null {
  try {
    return parseSnapshot(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null"));
  } catch {
    return null;
  }
}

function saveSnapshot(snapshot: EngineSnapshot) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // Private mode can refuse storage; the timer still runs in memory.
  }
}

function beep() {
  const AudioCtx = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;
  const ctx = new AudioCtx();
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.value = 880;
  osc.connect(gain);
  gain.connect(ctx.destination);
  gain.gain.setValueAtTime(0.12, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
  osc.start();
  osc.stop(ctx.currentTime + 0.45);
  osc.onended = () => {
    void ctx.close();
  };
}

function announce(alert: Alert) {
  beep();
  try {
    navigator.vibrate?.([180, 80, 180]);
  } catch {
    // Some browsers throw if vibration is not allowed.
  }
  if (typeof Notification !== "undefined" && Notification.permission === "granted") {
    try {
      new Notification(alert.summary, { body: alert.body, silent: true });
    } catch {
      // Notifications are a bonus; the beep is the real signal.
    }
  }
}

function Button({
  children,
  onClick,
  primary = false,
  type = "button",
}: {
  children: React.ReactNode;
  onClick?: () => void;
  primary?: boolean;
  type?: "button" | "submit";
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      className={`min-h-14 w-full rounded-2xl px-4 text-lg font-semibold tracking-tight transition active:scale-[0.99] ${
        primary
          ? "bg-blue-500 text-white shadow-sm hover:bg-blue-600"
          : "bg-white/10 text-white hover:bg-white/15"
      }`}
    >
      {children}
    </button>
  );
}

type FullscreenNode = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
};
type FullscreenDocument = Document & {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
};

function fullscreenElement() {
  const doc = document as FullscreenDocument;
  return document.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
}

async function requestStageFullscreen(node: HTMLElement) {
  const el = node as FullscreenNode;
  if (el.requestFullscreen) {
    await el.requestFullscreen({ navigationUI: "hide" });
    return;
  }
  await el.webkitRequestFullscreen?.();
}

async function exitStageFullscreen() {
  const doc = document as FullscreenDocument;
  if (fullscreenElement() == null) return;
  if (document.exitFullscreen) {
    await document.exitFullscreen();
    return;
  }
  await doc.webkitExitFullscreen?.();
}

export function PomodoroTimer() {
  const isClient = useIsClient();
  const engineRef = useRef<Engine | null>(null);
  if (isClient && !engineRef.current) {
    const saved = loadSnapshot();
    engineRef.current = new Engine({ snapshot: saved ?? undefined });
    const alert = engineRef.current.poll();
    if (alert) announce(alert);
  }
  const engine = engineRef.current;

  const [, setTick] = useState(0);
  const [totalIndex, setTotalIndex] = useState(() => Math.max(0, PRESET_MINUTES.indexOf(25)));
  const [divisionIndex, setDivisionIndex] = useState(0);
  const running = engine?.running ?? false;
  const setupVisible = engine?.setupVisible ?? true;
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [chromeVisible, setChromeVisible] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);

  const refresh = useCallback(() => setTick((n) => n + 1), []);

  const enterFullscreen = useCallback(async () => {
    const node = stageRef.current;
    if (!node) return;
    try {
      await requestStageFullscreen(node);
    } catch {
      // iOS or a policy can refuse; the clock view still hides the controls.
    }
    setChromeVisible(false);
  }, []);

  const leaveFullscreen = useCallback(async () => {
    try {
      await exitStageFullscreen();
    } catch {
      // Already left, or the browser has no fullscreen API.
    }
    setFullscreen(false);
    setChromeVisible(true);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.add("pomodoro-immersive");
    return () => root.classList.remove("pomodoro-immersive");
  }, []);

  useEffect(() => {
    function sync() {
      setFullscreen(fullscreenElement() != null);
    }
    document.addEventListener("fullscreenchange", sync);
    document.addEventListener("webkitfullscreenchange", sync);
    return () => {
      document.removeEventListener("fullscreenchange", sync);
      document.removeEventListener("webkitfullscreenchange", sync);
    };
  }, []);

  useEffect(() => {
    if (!chromeVisible || setupVisible || !running) return;
    const id = window.setTimeout(() => setChromeVisible(false), 4000);
    return () => window.clearTimeout(id);
  }, [chromeVisible, setupVisible, running]);

  useEffect(() => {
    if (!engine) return;
    const id = window.setInterval(() => {
      const alert = engine.poll();
      if (alert) announce(alert);
      saveSnapshot(engine.snapshot());
      refresh();
    }, 250);
    return () => window.clearInterval(id);
  }, [engine, refresh]);

  useEffect(() => {
    if (!engine) return;
    let cancelled = false;

    async function lockScreen() {
      const nav = navigator as Navigator & {
        wakeLock?: { request: (type: "screen") => Promise<{ release: () => Promise<void> }> };
      };
      if (!running || !nav.wakeLock) return;
      try {
        const sentinel = await nav.wakeLock.request("screen");
        if (cancelled) {
          await sentinel.release();
          return;
        }
        wakeLockRef.current = sentinel;
      } catch {
        // Browser refused (battery saver, permissions). Timer still runs.
      }
    }

    void lockScreen();
    const onVisible = () => {
      if (document.visibilityState === "visible") void lockScreen();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      void wakeLockRef.current?.release();
      wakeLockRef.current = null;
    };
  }, [engine, running]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "SELECT" || target.isContentEditable)) {
        return;
      }
      if (!engine) return;
      const key = event.key.toLowerCase();
      if (setupVisible) {
        if (key === "enter") {
          event.preventDefault();
          startFromSetup();
        } else if (key === "escape") {
          event.preventDefault();
          engine.hideSetup();
          refresh();
        }
        return;
      }
      if (key === "escape") {
        event.preventDefault();
        if (fullscreen) void leaveFullscreen();
        else setChromeVisible((open) => !open);
        return;
      }
      if (key === " " || key === "enter") {
        event.preventDefault();
        engine.toggle();
        refresh();
      } else if (key === "m") {
        event.preventDefault();
        engine.showSetup();
        refresh();
      } else if (key === "n") {
        event.preventDefault();
        engine.skip();
        refresh();
      } else if (key === "r") {
        event.preventDefault();
        engine.reset();
        refresh();
      } else if (key === "+" || key === "=") {
        event.preventDefault();
        engine.adjust(ADJUST_SECONDS);
        refresh();
      } else if (key === "-") {
        event.preventDefault();
        engine.adjust(-ADJUST_SECONDS);
        refresh();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // startFromSetup reads latest chooser indexes via the closure on each bind.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine, setupVisible, refresh, totalIndex, divisionIndex, fullscreen, leaveFullscreen]);

  function pickLength(index: number) {
    setTotalIndex(index);
    const minutes = PRESET_MINUTES[index] ?? 25;
    const current = DIVISIONS[divisionIndex] ?? DIVISIONS[0];
    if (!rhythmFits(minutes, current)) {
      const next = preferredRhythm(minutes);
      setDivisionIndex(DIVISIONS.findIndex((item) => item === next));
    }
  }

  function startFromSetup() {
    const total = PRESET_MINUTES[totalIndex] ?? 25;
    const available = rhythmsFor(total);
    const picked = DIVISIONS[divisionIndex];
    const division = picked && rhythmFits(total, picked) ? picked : available[0] ?? DIVISIONS[0];
    if (typeof Notification !== "undefined" && Notification.permission === "default") {
      void Notification.requestPermission();
    }
    setChromeVisible(false);
    engine?.startSession(total, division.focus, division.brk);
    if (engine) saveSnapshot(engine.snapshot());
    refresh();
    void enterFullscreen();
  }

  if (!engine) {
    return <div className="h-full bg-zinc-950" />;
  }

  const left = Math.max(0, engine.timeLeft());
  const sessionBar = segmentFills(engine.sessionSegments(), engine.sessionElapsed());
  const phase = engine.phase === "focus" ? "Focus" : engine.phase === "long" ? "Long break" : "Break";
  const primary = engine.running ? "Pause" : engine.everStarted ? "Start" : "Start";
  const total = PRESET_MINUTES[totalIndex] ?? 25;
  const selectedDivision = DIVISIONS[divisionIndex] ?? DIVISIONS[0];
  const availableRhythms = rhythmsFor(total);
  const sessionDivision =
    rhythmFits(total, selectedDivision) ? selectedDivision : availableRhythms[0] ?? selectedDivision;
  const sessionSummary = describeSession(total, sessionDivision);

  const showChrome = engine.setupVisible || chromeVisible;

  return (
    <div
      ref={stageRef}
      className="pomodoro-stage relative flex h-full min-h-0 w-full flex-col overflow-hidden bg-zinc-950 text-white [padding:max(12px,env(safe-area-inset-top))_max(16px,env(safe-area-inset-right))_max(16px,env(safe-area-inset-bottom))_max(16px,env(safe-area-inset-left))]"
      onClick={
        engine.setupVisible
          ? undefined
          : () => setChromeVisible((open) => !open)
      }
    >
      {engine.setupVisible ? (
        <>
          <div className="flex items-center justify-between text-sm text-zinc-400">
            <Link href="/dashboard" className="rounded-lg px-2 py-1 hover:bg-white/10 hover:text-white">
              Back
            </Link>
            <span className="tracking-wide">New session</span>
            <span className="w-12" />
          </div>
          <div className="mx-auto flex min-h-0 w-full max-w-xl flex-1 flex-col gap-4 pt-4">
            <p className="text-center text-zinc-300">Pick a length and a rhythm, then start. The phone can sit on the desk in either direction.</p>
            <div className="grid min-h-0 flex-1 grid-cols-2 gap-3">
              <Chooser
                label="Length"
                options={PRESET_MINUTES.map((minutes) => `${minutes} min`)}
                selected={totalIndex}
                onSelect={pickLength}
              />
              <Chooser
                label="Rhythm"
                options={availableRhythms.map((item) => item.label)}
                selected={Math.max(0, availableRhythms.findIndex((item) => item === selectedDivision))}
                onSelect={(index) => {
                  const next = availableRhythms[index];
                  if (!next) return;
                  setDivisionIndex(DIVISIONS.findIndex((item) => item === next));
                }}
              />
            </div>
            <p className="text-center text-sm text-zinc-400">{sessionSummary}</p>
            <div className="flex justify-center">
              <SessionBar
                segments={segmentFills(planSession(total, sessionDivision), 0)}
                running={false}
              />
            </div>
            <div className="grid gap-3">
              <Button primary onClick={startFromSetup}>
                Start
              </Button>
              {engine.everStarted ? (
                <Button
                  onClick={() => {
                    engine.hideSetup();
                    refresh();
                  }}
                >
                  Back
                </Button>
              ) : null}
            </div>
          </div>
        </>
      ) : (
        <>
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center">
            <p className="font-mono text-[min(28vw,42vh)] font-semibold leading-none tracking-tight tabular-nums landscape:text-[min(32vw,52vh)]">
              {formatClock(left)}
            </p>
            <SessionBar segments={sessionBar} running={engine.running} />
          </div>
          {showChrome ? (
            <div
              className="absolute inset-x-0 top-0 flex items-center justify-between px-[max(16px,env(safe-area-inset-left))] pr-[max(16px,env(safe-area-inset-right))] pt-[max(12px,env(safe-area-inset-top))] text-sm text-zinc-400"
              onClick={(event) => event.stopPropagation()}
            >
              {fullscreen ? (
                <button
                  type="button"
                  className="rounded-lg px-2 py-1 hover:bg-white/10 hover:text-white"
                  onClick={() => void leaveFullscreen()}
                >
                  Exit
                </button>
              ) : (
                <Link href="/dashboard" className="rounded-lg px-2 py-1 hover:bg-white/10 hover:text-white">
                  Back
                </Link>
              )}
              <span className="tracking-wide">{phase}</span>
              {fullscreen ? (
                <span className="w-12" />
              ) : (
                <button
                  type="button"
                  className="rounded-lg px-2 py-1 hover:bg-white/10 hover:text-white"
                  onClick={() => void enterFullscreen()}
                >
                  Full screen
                </button>
              )}
            </div>
          ) : null}
          {showChrome ? (
            <div
              className="absolute inset-x-0 bottom-0 grid w-full gap-3 bg-gradient-to-t from-zinc-950 via-zinc-950/95 to-transparent px-[max(16px,env(safe-area-inset-left))] pb-[max(12px,env(safe-area-inset-bottom))] pt-8 pr-[max(16px,env(safe-area-inset-right))] sm:mx-auto sm:max-w-xl"
              onClick={(event) => event.stopPropagation()}
            >
              <Button primary onClick={() => { engine.toggle(); refresh(); }}>
                {primary}
              </Button>
              <Button
                onClick={() => {
                  void leaveFullscreen();
                  engine.showSetup();
                  refresh();
                }}
              >
                New session
              </Button>
              <div className="grid grid-cols-3 gap-3">
                <Button onClick={() => { engine.adjust(-ADJUST_SECONDS); refresh(); }}>−1</Button>
                <Button onClick={() => { engine.reset(); refresh(); }}>Reset</Button>
                <Button onClick={() => { engine.adjust(ADJUST_SECONDS); refresh(); }}>+1</Button>
              </div>
              <Button onClick={() => { engine.skip(); refresh(); }}>Skip</Button>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}

function SessionBar({
  segments,
  running,
}: {
  segments: ReturnType<typeof segmentFills>;
  running: boolean;
}) {
  return (
    <div className="mt-6 flex h-2.5 w-[min(72vw,28rem)] gap-px" aria-hidden>
      {segments.map((segment, index) => (
        <div
          key={`${segment.kind}-${index}`}
          className="relative h-full overflow-hidden rounded-sm bg-zinc-800"
          style={{ flex: `${Math.max(segment.minutes, 0.25)} 1 0%` }}
        >
          <div
            className={`h-full ${
              running
                ? segment.kind === "focus"
                  ? "bg-blue-500"
                  : "bg-emerald-400"
                : "bg-zinc-500"
            }`}
            style={{ width: `${segment.fill * 100}%` }}
          />
        </div>
      ))}
    </div>
  );
}

function Chooser({
  label,
  options,
  selected,
  onSelect,
}: {
  label: string;
  options: string[];
  selected: number;
  onSelect: (index: number) => void;
}) {
  return (
    <div className="flex min-h-0 flex-col">
      <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-zinc-500">{label}</p>
      <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto rounded-2xl bg-zinc-900 p-1">
        {options.map((option, index) => {
          const active = index === selected;
          return (
            <li key={option}>
              <button
                type="button"
                onClick={() => onSelect(index)}
                className={`min-h-12 w-full rounded-xl px-3 text-left text-base ${
                  active ? "bg-blue-500 text-white" : "text-zinc-200 hover:bg-white/10"
                }`}
              >
                {option}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
