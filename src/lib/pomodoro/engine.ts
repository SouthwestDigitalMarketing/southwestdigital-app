/**
 * Pomodoro engine shared with the Mac/Linux timers: same rhythm, same
 * auto-start rules, no GUI. The clock is wall time so a phone that sleeps
 * still ends the round at the right moment.
 */

export const FOCUS_MINUTES = 25;
export const SHORT_BREAK_MINUTES = 5;
export const LONG_BREAK_MINUTES = 15;
export const FOCUS_ROUNDS_PER_LONG_BREAK = 4;
export const AUTO_START_BREAKS = true;
export const AUTO_START_FOCUS = false;
export const ADJUST_SECONDS = 60;
export const LONG_BREAK_RATIO = 3;
export const PRESET_MINUTES = [5, 10, 15, 20, 25, 30, 45, 60, 90] as const;
export const STORAGE_KEY = "swapp-pomodoro-v1";

export const DIVISIONS = [
  { label: "25 min focus / 5 min break", focus: 25, brk: 5 },
  { label: "50 min focus / 10 min break", focus: 50, brk: 10 },
  { label: "45 min focus / 15 min break", focus: 45, brk: 15 },
  { label: "90 min focus / 20 min break", focus: 90, brk: 20 },
  { label: "One sitting (no breaks)", focus: null, brk: null },
] as const;

export type Division = (typeof DIVISIONS)[number];

/** A 25-minute focus cannot run inside a 15-minute sitting. */
export function rhythmFits(totalMinutes: number, division: Division): boolean {
  return division.focus == null || division.focus <= totalMinutes;
}

export function rhythmsFor(totalMinutes: number): Division[] {
  return DIVISIONS.filter((division) => rhythmFits(totalMinutes, division));
}

export function preferredRhythm(totalMinutes: number): Division {
  const available = rhythmsFor(totalMinutes);
  return (
    available.find((division) => division.focus === totalMinutes) ??
    available.find((division) => division.focus === FOCUS_MINUTES) ??
    available.find((division) => division.focus == null) ??
    available[0]
  );
}

/** How much of each session block is filled, for the work/rest bar. */
export function segmentFills(
  segments: SessionSegment[],
  elapsedSeconds: number,
): Array<SessionSegment & { fill: number }> {
  let left = Math.max(0, elapsedSeconds);
  return segments.map((segment) => {
    const seconds = Math.max(0, segment.minutes) * 60;
    const used = seconds > 0 ? Math.min(1, left / seconds) : 0;
    left -= seconds;
    return { ...segment, fill: Math.max(0, Math.min(1, used)) };
  });
}

export function describeSession(totalMinutes: number, division: Division): string {
  if (!division.focus) {
    return `One ${totalMinutes}-minute sitting, no breaks.`;
  }
  const rounds = Math.max(1, Math.round(totalMinutes / division.focus));
  const longBreak = (division.brk ?? SHORT_BREAK_MINUTES) * LONG_BREAK_RATIO;
  if (rounds === 1) {
    return `One ${division.focus}-minute focus, then a ${longBreak}-minute long break.`;
  }
  return `${rounds} × ${division.focus}-minute focus with ${division.brk}-minute breaks, then a ${longBreak}-minute long break.`;
}

export type Phase = "focus" | "short" | "long";

export const PHASE_LABELS: Record<Phase, string> = {
  focus: "Focus",
  short: "Short break",
  long: "Long break",
};

export type Alert = { summary: string; body: string };

export type SessionSegment = { kind: Phase; minutes: number };

export type EngineSnapshot = {
  version: 1;
  phase: Phase;
  focusDone: number;
  phaseMinutes: Record<Phase, number>;
  roundsPerLongBreak: number;
  remaining: number;
  total: number;
  endsAt: number | null;
  everStarted: boolean;
  setupVisible: boolean;
  /** True when the sitting is one block with no breaks in the plan. */
  oneSitting: boolean;
};

const defaultPhaseMinutes = (): Record<Phase, number> => ({
  focus: FOCUS_MINUTES,
  short: SHORT_BREAK_MINUTES,
  long: LONG_BREAK_MINUTES,
});

export function formatClock(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return `${minutes}:${rest.toString().padStart(2, "0")}`;
}

export function defaultSnapshot(): EngineSnapshot {
  const phaseMinutes = defaultPhaseMinutes();
  const remaining = FOCUS_MINUTES * 60;
  return {
    version: 1,
    phase: "focus",
    focusDone: 0,
    phaseMinutes,
    roundsPerLongBreak: FOCUS_ROUNDS_PER_LONG_BREAK,
    remaining,
    total: remaining,
    endsAt: null,
    everStarted: false,
    setupVisible: true,
    oneSitting: false,
  };
}

export function parseSnapshot(raw: unknown): EngineSnapshot | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Partial<EngineSnapshot>;
  if (value.version !== 1) return null;
  if (value.phase !== "focus" && value.phase !== "short" && value.phase !== "long") return null;
  if (typeof value.focusDone !== "number" || !Number.isFinite(value.focusDone)) return null;
  const minutes = value.phaseMinutes;
  if (
    !minutes ||
    typeof minutes.focus !== "number" ||
    typeof minutes.short !== "number" ||
    typeof minutes.long !== "number"
  ) {
    return null;
  }
  if (typeof value.roundsPerLongBreak !== "number" || value.roundsPerLongBreak < 1) return null;
  if (typeof value.remaining !== "number" || typeof value.total !== "number") return null;
  if (value.endsAt != null && typeof value.endsAt !== "number") return null;
  return {
    version: 1,
    phase: value.phase,
    focusDone: Math.max(0, Math.floor(value.focusDone)),
    phaseMinutes: { focus: minutes.focus, short: minutes.short, long: minutes.long },
    roundsPerLongBreak: Math.floor(value.roundsPerLongBreak),
    remaining: value.remaining,
    total: value.total,
    endsAt: value.endsAt ?? null,
    everStarted: Boolean(value.everStarted),
    setupVisible: Boolean(value.setupVisible),
    oneSitting: Boolean(value.oneSitting),
  };
}

export class Engine {
  phase: Phase;
  focusDone: number;
  phaseMinutes: Record<Phase, number>;
  roundsPerLongBreak: number;
  remaining: number;
  total: number;
  endsAt: number | null;
  everStarted: boolean;
  setupVisible: boolean;
  oneSitting: boolean;
  private now: () => number;

  constructor(options: { now?: () => number; snapshot?: EngineSnapshot } = {}) {
    this.now = options.now ?? Date.now;
    const snap = options.snapshot ?? defaultSnapshot();
    this.phase = snap.phase;
    this.focusDone = snap.focusDone;
    this.phaseMinutes = { ...snap.phaseMinutes };
    this.roundsPerLongBreak = snap.roundsPerLongBreak;
    this.remaining = snap.remaining;
    this.total = snap.total;
    this.endsAt = snap.endsAt;
    this.everStarted = snap.everStarted;
    this.setupVisible = snap.setupVisible;
    this.oneSitting = snap.oneSitting;
  }

  get running(): boolean {
    return this.endsAt != null;
  }

  duration(): number {
    return this.phaseMinutes[this.phase] * 60;
  }

  timeLeft(): number {
    if (this.endsAt == null) return this.remaining;
    return (this.endsAt - this.now()) / 1000;
  }

  snapshot(): EngineSnapshot {
    return {
      version: 1,
      phase: this.phase,
      focusDone: this.focusDone,
      phaseMinutes: { ...this.phaseMinutes },
      roundsPerLongBreak: this.roundsPerLongBreak,
      remaining: this.running ? this.timeLeft() : this.remaining,
      total: this.total,
      endsAt: this.endsAt,
      everStarted: this.everStarted,
      setupVisible: this.setupVisible,
      oneSitting: this.oneSitting,
    };
  }

  /** Whole session as work/rest blocks, same plan as the Mac menu-bar. */
  sessionSegments(): SessionSegment[] {
    if (this.oneSitting) {
      return [{ kind: "focus", minutes: Math.max(this.total, 1) / 60 }];
    }
    const segments: SessionSegment[] = [];
    for (let i = 0; i < this.roundsPerLongBreak; i += 1) {
      segments.push({ kind: "focus", minutes: this.phaseMinutes.focus });
      if (i < this.roundsPerLongBreak - 1) {
        segments.push({ kind: "short", minutes: this.phaseMinutes.short });
      } else {
        segments.push({ kind: "long", minutes: this.phaseMinutes.long });
      }
    }
    return segments;
  }

  /** Seconds run so far across the current session cycle. */
  sessionElapsed(): number {
    const segments = this.sessionSegments();
    if (this.oneSitting) {
      return Math.max(0, this.total - this.timeLeft());
    }
    const done = this.phase === "focus" ? this.focusDone * 2 : this.focusDone * 2 - 1;
    const earlier = segments.slice(0, Math.max(0, done)).reduce((sum, segment) => sum + segment.minutes * 60, 0);
    const current = segments[done];
    const currentSeconds = current ? current.minutes * 60 : 0;
    return earlier + Math.max(0, currentSeconds - this.timeLeft());
  }

  start(startedAt?: number): void {
    if (this.running) return;
    this.everStarted = true;
    this.setupVisible = false;
    const startMs = startedAt ?? this.now();
    this.endsAt = startMs + this.remaining * 1000;
  }

  pause(): void {
    if (this.running) {
      this.remaining = Math.max(0, (this.endsAt! - this.now()) / 1000);
      this.endsAt = null;
    }
  }

  toggle(): void {
    if (this.running) this.pause();
    else this.start();
  }

  adjust(seconds: number): void {
    let delta = seconds;
    const left = this.timeLeft();
    if (delta < 0) {
      delta = Math.max(delta, Math.min(0, 60 - left));
    }
    if (this.running) this.endsAt = this.endsAt! + delta * 1000;
    else this.remaining += delta;
    this.total += delta;
  }

  reset(): void {
    this.pause();
    this.remaining = this.total = this.duration();
  }

  skip(): void {
    this.pause();
    if (this.phase === "focus") {
      this.focusDone += 1;
      this.phase = this.focusDone % this.roundsPerLongBreak === 0 ? "long" : "short";
    } else {
      if (this.phase === "long") this.endSession();
      this.phase = "focus";
    }
    this.remaining = this.total = this.duration();
  }

  endSession(): void {
    this.phaseMinutes = defaultPhaseMinutes();
    this.roundsPerLongBreak = FOCUS_ROUNDS_PER_LONG_BREAK;
    this.focusDone = 0;
    this.oneSitting = false;
  }

  startSession(totalMinutes: number, focusMinutes: number | null, breakMinutes: number | null): void {
    this.pause();
    this.endSession();
    const useDivision = Boolean(focusMinutes && focusMinutes <= totalMinutes);
    this.oneSitting = !useDivision;
    if (useDivision && focusMinutes) {
      this.phaseMinutes.focus = focusMinutes;
      this.phaseMinutes.short = breakMinutes ?? SHORT_BREAK_MINUTES;
      this.phaseMinutes.long = (breakMinutes ?? SHORT_BREAK_MINUTES) * LONG_BREAK_RATIO;
      this.roundsPerLongBreak = Math.max(1, Math.round(totalMinutes / focusMinutes));
    }
    this.phase = "focus";
    this.remaining = this.total = useDivision ? this.duration() : totalMinutes * 60;
    this.start();
  }

  showSetup(): void {
    this.pause();
    this.setupVisible = true;
  }

  hideSetup(): void {
    this.setupVisible = false;
  }

  poll(): Alert | null {
    let last: Alert | null = null;
    let steps = 0;
    while (this.running && this.endsAt != null && this.now() >= this.endsAt && steps < 48) {
      last = this.advance();
      steps += 1;
    }
    return last;
  }

  private advance(): Alert {
    const finished = this.phase;
    const endedAt = this.endsAt!;
    this.skip();
    const label = PHASE_LABELS[this.phase];
    const minutes = this.phaseMinutes[this.phase];
    const autoStart = this.phase === "focus" ? AUTO_START_FOCUS : AUTO_START_BREAKS;
    if (autoStart) {
      this.start(endedAt);
      return {
        summary: finished === "focus" ? "Focus session done" : "Break's over",
        body: `${label} started (${minutes} min)`,
      };
    }
    return {
      summary: finished === "focus" ? "Focus session done" : "Break's over",
      body: `Up next: ${label.toLowerCase()} (${minutes} min)`,
    };
  }
}
