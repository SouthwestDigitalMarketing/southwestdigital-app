import { describe, expect, it } from "vitest";
import {
  ADJUST_SECONDS,
  DIVISIONS,
  Engine,
  FOCUS_MINUTES,
  PRESET_MINUTES,
  describeSession,
  formatClock,
  parseSnapshot,
  planSession,
  preferredRhythm,
  rhythmsFor,
  segmentFills,
} from "./engine";

class Clock {
  ms = 1_000_000;
  now = () => this.ms;
  advance(seconds: number) {
    this.ms += seconds * 1000;
  }
}

function makeEngine() {
  const clock = new Clock();
  return { clock, engine: new Engine({ now: clock.now }) };
}

describe("formatClock", () => {
  it("pads seconds", () => {
    expect(formatClock(25 * 60)).toBe("25:00");
    expect(formatClock(65)).toBe("1:05");
    expect(formatClock(0)).toBe("0:00");
    expect(formatClock(-3)).toBe("0:00");
  });
});

describe("Engine", () => {
  it("starts paused on a 25-minute focus round", () => {
    const { engine } = makeEngine();
    expect(engine.running).toBe(false);
    expect(engine.phase).toBe("focus");
    expect(engine.timeLeft()).toBe(FOCUS_MINUTES * 60);
    expect(engine.setupVisible).toBe(true);
  });

  it("counts down while running and holds the time while paused", () => {
    const { clock, engine } = makeEngine();
    engine.start();
    expect(engine.setupVisible).toBe(false);
    clock.advance(10);
    expect(engine.timeLeft()).toBeCloseTo(FOCUS_MINUTES * 60 - 10, 5);
    engine.pause();
    clock.advance(30);
    expect(engine.timeLeft()).toBeCloseTo(FOCUS_MINUTES * 60 - 10, 5);
    engine.toggle();
    clock.advance(5);
    expect(engine.timeLeft()).toBeCloseTo(FOCUS_MINUTES * 60 - 15, 5);
  });

  it("starts a 25/5 session on the first of four scaled focus rounds", () => {
    const { engine } = makeEngine();
    engine.startSession(25, 25, 5);
    const work = engine.sessionSegments()[0];
    expect(engine.running).toBe(true);
    expect(engine.phase).toBe("focus");
    expect(work?.kind).toBe("focus");
    expect(engine.timeLeft()).toBeCloseTo((work?.minutes ?? 0) * 60, 5);
    expect(engine.roundsPerLongBreak).toBe(4);
    expect(engine.sessionSegments()).toHaveLength(8);
  });

  it("fits a 100-minute 25/5 sitting into four focus blocks", () => {
    const { engine } = makeEngine();
    engine.startSession(100, 25, 5);
    expect(engine.sessionSegments().filter((segment) => segment.kind === "focus")).toHaveLength(4);
    expect(engine.sessionSegments().reduce((sum, segment) => sum + segment.minutes, 0)).toBe(100);
  });

  it("uses the whole total for one sitting", () => {
    const { engine } = makeEngine();
    engine.startSession(90, null, null);
    expect(engine.timeLeft()).toBe(90 * 60);
    expect(engine.phase).toBe("focus");
  });

  it("ignores a focus round that is longer than the sitting", () => {
    const { engine } = makeEngine();
    engine.startSession(15, 25, 5);
    expect(engine.timeLeft()).toBe(15 * 60);
    expect(engine.sessionSegments()).toEqual([{ kind: "focus", minutes: 15 }]);
  });

  it("auto-starts a short break when a focus round ends", () => {
    const { clock, engine } = makeEngine();
    engine.startSession(50, 25, 5);
    const plan = engine.sessionSegments();
    clock.advance((plan[0]?.minutes ?? 0) * 60);
    const alert = engine.poll();
    expect(alert?.summary).toBe("Focus session done");
    expect(alert?.body).toMatch(/Short break started/);
    expect(engine.phase).toBe("short");
    expect(engine.running).toBe(true);
    expect(engine.timeLeft()).toBeCloseTo((plan[1]?.minutes ?? 0) * 60, 5);
  });

  it("waits after a break instead of auto-starting focus", () => {
    const { clock, engine } = makeEngine();
    engine.startSession(50, 25, 5);
    const plan = engine.sessionSegments();
    clock.advance((plan[0]?.minutes ?? 0) * 60);
    engine.poll();
    clock.advance((plan[1]?.minutes ?? 0) * 60);
    const alert = engine.poll();
    expect(alert?.summary).toBe("Break's over");
    expect(alert?.body).toMatch(/Up next: focus/);
    expect(engine.phase).toBe("focus");
    expect(engine.running).toBe(false);
    expect(engine.timeLeft()).toBeCloseTo((plan[2]?.minutes ?? 0) * 60, 5);
  });

  it("takes a long break after the last focus round of a session", () => {
    const { clock, engine } = makeEngine();
    engine.startSession(60, 45, 15);
    const plan = engine.sessionSegments();
    for (let round = 0; round < 3; round += 1) {
      clock.advance((plan[round * 2]?.minutes ?? 0) * 60);
      engine.poll();
      clock.advance((plan[round * 2 + 1]?.minutes ?? 0) * 60);
      engine.poll();
      engine.start();
    }
    clock.advance((plan[6]?.minutes ?? 0) * 60);
    engine.poll();
    expect(engine.phase).toBe("long");
    expect(engine.timeLeft()).toBeCloseTo((plan[7]?.minutes ?? 0) * 60, 5);
    expect(plan[7]?.minutes).toBeCloseTo(plan[1]?.minutes ?? 0, 5);
  });

  it("catches up through skipped phases if the clock jumps", () => {
    const { clock, engine } = makeEngine();
    engine.startSession(50, 25, 5);
    const plan = engine.sessionSegments();
    clock.advance((plan[0]?.minutes ?? 0) * 60 + (plan[1]?.minutes ?? 0) * 60 + 1);
    engine.poll();
    expect(engine.phase).toBe("focus");
    expect(engine.running).toBe(false);
  });

  it("adds a minute, and will not subtract below one minute", () => {
    const { engine } = makeEngine();
    engine.adjust(ADJUST_SECONDS);
    expect(engine.timeLeft()).toBe(FOCUS_MINUTES * 60 + 60);
    engine.remaining = 90;
    engine.total = 90;
    engine.adjust(-ADJUST_SECONDS);
    expect(engine.timeLeft()).toBe(60);
  });

  it("reset restores the current phase length", () => {
    const { clock, engine } = makeEngine();
    engine.start();
    clock.advance(40);
    engine.reset();
    expect(engine.running).toBe(true);
    expect(engine.timeLeft()).toBe(FOCUS_MINUTES * 60);
    expect(engine.sittingLeft()).toBe(FOCUS_MINUTES * 60);
  });

  it("reset starts the whole sitting over after a new length and rhythm", () => {
    const { clock, engine } = makeEngine();
    engine.startSession(60, 45, 15);
    clock.advance(6);
    expect(engine.sittingLeft()).toBeCloseTo(60 * 60 - 6, 5);
    engine.reset();
    expect(engine.planIndex).toBe(0);
    expect(engine.sittingLeft()).toBeCloseTo(60 * 60, 5);
    expect(engine.timeLeft()).toBeCloseTo(11.25 * 60, 5);
    engine.startSession(25, 25, 5);
    expect(engine.sittingLeft()).toBeCloseTo(25 * 60, 5);
  });

  it("round-trips a snapshot, including a live deadline", () => {
    const { clock, engine } = makeEngine();
    engine.startSession(50, 50, 10);
    clock.advance(12);
    const snap = engine.snapshot();
    const restored = new Engine({ now: clock.now, snapshot: snap });
    expect(restored.running).toBe(true);
    expect(restored.phase).toBe("focus");
    expect(restored.timeLeft()).toBeCloseTo((engine.sessionSegments()[0]?.minutes ?? 0) * 60 - 12, 5);
    expect(parseSnapshot(snap)?.version).toBe(1);
    expect(parseSnapshot({ version: 2 })).toBeNull();
  });
});

describe("presets", () => {
  it("includes 25 minutes and the 25/5 rhythm", () => {
    expect(PRESET_MINUTES).toContain(25);
    expect(DIVISIONS[0]).toMatchObject({ focus: 25, brk: 5 });
  });

  it("hides focus rounds that are longer than the sitting", () => {
    expect(rhythmsFor(15).map((item) => item.focus)).toEqual([null]);
    expect(rhythmsFor(25).map((item) => item.focus)).toEqual([25, null]);
    expect(rhythmsFor(90).map((item) => item.focus)).toEqual([25, 50, 45, 90, null]);
  });

  it("prefers a matching focus length, then 25/5 if it fits", () => {
    expect(preferredRhythm(15).focus).toBeNull();
    expect(preferredRhythm(25).focus).toBe(25);
    expect(preferredRhythm(45).focus).toBe(45);
    expect(preferredRhythm(30).focus).toBe(25);
  });

  it("says in plain words what Start will do", () => {
    expect(describeSession(15, preferredRhythm(15))).toBe("One 15-minute sitting, no breaks.");
    expect(describeSession(25, DIVISIONS[0])).toBe("25 minutes in four work/break pairs at 25:5.");
    expect(describeSession(60, DIVISIONS[0])).toBe("60 minutes in four work/break pairs at 25:5.");
    expect(describeSession(60, DIVISIONS[2])).toBe("60 minutes in four work/break pairs at 45:15.");
    expect(describeSession(50, DIVISIONS[0])).toBe("50 minutes in four work/break pairs at 25:5.");
  });
});

describe("session plan", () => {
  it("scales a 60-minute 45/15 sitting into four work and four break blocks", () => {
    expect(planSession(60, DIVISIONS[2])).toEqual([
      { kind: "focus", minutes: 11.25 },
      { kind: "short", minutes: 3.75 },
      { kind: "focus", minutes: 11.25 },
      { kind: "short", minutes: 3.75 },
      { kind: "focus", minutes: 11.25 },
      { kind: "short", minutes: 3.75 },
      { kind: "focus", minutes: 11.25 },
      { kind: "long", minutes: 3.75 },
    ]);
    const { engine } = makeEngine();
    engine.startSession(60, 45, 15);
    expect(engine.sessionSegments()).toEqual(planSession(60, DIVISIONS[2]));
    expect(engine.timeLeft()).toBeCloseTo(11.25 * 60, 5);
    expect(engine.sittingLeft()).toBeCloseTo(60 * 60, 5);
  });

  it("scales a 60-minute 25/5 sitting into four 12.5/2.5 pairs", () => {
    expect(planSession(60, DIVISIONS[0])).toEqual([
      { kind: "focus", minutes: 12.5 },
      { kind: "short", minutes: 2.5 },
      { kind: "focus", minutes: 12.5 },
      { kind: "short", minutes: 2.5 },
      { kind: "focus", minutes: 12.5 },
      { kind: "short", minutes: 2.5 },
      { kind: "focus", minutes: 12.5 },
      { kind: "long", minutes: 2.5 },
    ]);
    const { engine } = makeEngine();
    engine.startSession(60, 25, 5);
    expect(engine.sessionSegments()).toEqual(planSession(60, DIVISIONS[0]));
  });

  it("keeps four work/break pairs inside a 50-minute 25/5 sitting", () => {
    const { engine } = makeEngine();
    engine.startSession(50, 25, 5);
    const plan = engine.sessionSegments();
    expect(plan).toHaveLength(8);
    expect(plan.filter((segment) => segment.kind === "focus")).toHaveLength(4);
    expect(plan.reduce((sum, segment) => sum + segment.minutes, 0)).toBeCloseTo(50, 5);
  });

  it("keeps a one-sitting session as a single work block", () => {
    const { engine } = makeEngine();
    engine.startSession(15, null, null);
    expect(engine.sessionSegments()).toEqual([{ kind: "focus", minutes: 15 }]);
  });

  it("counts elapsed across finished work and rest blocks", () => {
    const { clock, engine } = makeEngine();
    engine.startSession(60, 45, 15);
    clock.advance(10 * 60);
    expect(engine.sessionElapsed()).toBeCloseTo(10 * 60, 5);
    clock.advance(1.25 * 60);
    engine.poll();
    clock.advance(2 * 60);
    expect(engine.phase).toBe("short");
    expect(engine.sessionElapsed()).toBeCloseTo(13.25 * 60, 5);
  });

  it("fills each block in order", () => {
    const { engine } = makeEngine();
    engine.startSession(60, 45, 15);
    const fills = segmentFills(engine.sessionSegments(), 13.25 * 60);
    expect(fills.map((item) => Number(item.fill.toFixed(2)))).toEqual([1, 0.53, 0, 0, 0, 0, 0, 0]);
  });
});
