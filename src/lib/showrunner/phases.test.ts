import { describe, expect, it } from "vitest";
import {
  PHASES,
  PHASE_GROUPS,
  PHASE_IDS,
  currentPhase,
  groupDone,
  groupOf,
  groupTarget,
  stepNumber,
  donePhases,
  emptyPhaseState,
  isPhaseId,
  markJohnnyUsed,
  mergePhaseState,
  parsePhaseState,
  phasePatchSchema,
  type PhasePlanInput,
} from "./phases";

const plan = (over: Partial<NonNullable<PhasePlanInput>> = {}): PhasePlanInput => ({
  versions: [],
  script: null,
  startedAt: null,
  phases: emptyPhaseState(),
  ...over,
});

describe("PHASES", () => {
  it("lists the 13 steps in Tom's order, Hero's journey then Concept first", () => {
    expect(PHASES.map((p) => p.id)).toEqual([
      "journey", "ideas", "hook", "script", "beats", "broll", "screens", "graphics", "animations", "build", "review", "publish", "results",
    ]);
    expect(PHASES).toHaveLength(13);
    expect(PHASES[1]).toEqual({ id: "ideas", label: "Concept" });
    expect(PHASES[5].label).toBe("B-roll");
    expect(isPhaseId("idea")).toBe(false);
    expect(isPhaseId("beats")).toBe(true);
    expect(isPhaseId("leads")).toBe(false);
    expect(isPhaseId("map")).toBe(false);
  });
});

describe("PHASE_GROUPS", () => {
  it("puts every step in exactly one group, in PHASES order", () => {
    expect(PHASE_GROUPS.map((g) => g.id)).toEqual(["journey", "plan", "make", "ship", "youtube"]);
    expect(PHASE_GROUPS.flatMap((g) => g.steps)).toEqual(PHASE_IDS);
  });

  it("finds a step's group and its number in the group", () => {
    expect(groupOf("ideas").id).toBe("plan");
    expect(groupOf("script").id).toBe("plan");
    expect(groupOf("beats").id).toBe("make");
    expect(groupOf("results").id).toBe("youtube");
    expect(groupOf("publish").id).toBe("youtube");
    expect(groupOf("review").id).toBe("ship");
    expect(stepNumber("ideas")).toBe(1);
    expect(groupOf("journey").id).toBe("journey");
    expect(currentPhase(null, null)).toBe("ideas"); // Hero's journey is a view, never the current step
    expect(stepNumber("broll")).toBe(2);
    expect(stepNumber("build")).toBe(1);
  });

  it("says a group is done only when all its steps are", () => {
    const plan5 = ["ideas", "hook", "script"] as const;
    expect(groupDone("plan", [...plan5])).toBe(true);
    expect(groupDone(PHASE_GROUPS[1], ["ideas", "hook"])).toBe(false);
    expect(groupDone("make", [...plan5])).toBe(false);
  });

  it("taps a group to its current step, else its first step not done, else its first step", () => {
    expect(groupTarget(PHASE_GROUPS[1], "hook", ["ideas"])).toBe("hook");
    expect(groupTarget(PHASE_GROUPS[2], "hook", [])).toBe("beats");
    expect(groupTarget(PHASE_GROUPS[1], "build", ["ideas", "hook", "script"])).toBe("ideas");
    expect(groupTarget(PHASE_GROUPS[1], "build", ["ideas"])).toBe("hook");
  });
});

describe("parsePhaseState", () => {
  it("never throws and returns defaults for junk", () => {
    for (const junk of [null, undefined, 3, "x", [], { hook: 5, approvals: "no", beats: [1] }]) {
      expect(parsePhaseState(junk)).toEqual(emptyPhaseState());
    }
  });

  it("keeps good entries and drops bad ones", () => {
    const state = parsePhaseState({
      hook: { picked: 2 },
      approvals: { graphics: { g1: true, g2: "yes" }, storyboard: { f1: false } },
      beats: { "0": { state: "received", clipName: "beat1.mp4" }, "1": { state: "lost" }, x: { state: "sent" } },
      broll: { "3": { state: "sent", at: "2026-12-05T10:00:00Z" } },
      publish: { tags: ["bookkeeping"], language: "en" },
      estimate: { hook: 88, total: 74 },
    });
    expect(state.hook.picked).toBe(2);
    expect(state.approvals.graphics).toEqual({ g1: true });
    expect(state.approvals.storyboard).toEqual({ f1: false });
    expect(state.beats).toEqual({ "0": { state: "received", clipName: "beat1.mp4" } });
    expect(state.broll["3"].state).toBe("sent");
    expect(state.publish).toEqual({ tags: ["bookkeeping"], language: "en" });
    expect(state.estimate).toEqual({ hook: 88, total: 74 });
  });

  it("drops a bad section but keeps the rest", () => {
    const state = parsePhaseState({ estimate: { hook: 500 }, hook: { picked: 1 } });
    expect(state.estimate).toEqual({});
    expect(state.hook.picked).toBe(1);
  });
});

describe("mergePhaseState", () => {
  it("merges maps and fields, null removes", () => {
    const base = parsePhaseState({
      hook: { picked: 1 },
      approvals: { graphics: { g1: true, g2: true } },
      beats: { "0": { state: "sent" } },
      publish: { description: "old", tags: ["a"] },
      estimate: { total: 70 },
    });
    const patch = phasePatchSchema.parse({
      approvals: { graphics: { g2: null, g3: false } },
      beats: { "0": { state: "received", clipName: "retake.mp4" }, "1": { state: "sent" } },
      publish: { description: null, category: "Education" },
    });
    const next = mergePhaseState(base, patch);
    expect(next.hook.picked).toBe(1);
    expect(next.approvals.graphics).toEqual({ g1: true, g3: false });
    expect(next.beats).toEqual({ "0": { state: "received", clipName: "retake.mp4" }, "1": { state: "sent" } });
    expect(next.publish).toEqual({ tags: ["a"], category: "Education" });
    expect(next.estimate).toEqual({ total: 70 });
    expect(base.approvals.graphics).toEqual({ g1: true, g2: true });
  });

  it("replaces or clears the estimate and the hook pick", () => {
    const base = parsePhaseState({ hook: { picked: 1 }, estimate: { total: 70, hook: 80 } });
    expect(mergePhaseState(base, { estimate: { total: 60 } }).estimate).toEqual({ total: 60 });
    expect(mergePhaseState(base, { estimate: null }).estimate).toEqual({});
    expect(mergePhaseState(base, { hook: { picked: null } }).hook).toEqual({});
  });

  it("rejects unknown sections and bad values in a patch", () => {
    expect(phasePatchSchema.safeParse({ leads: {} }).success).toBe(false);
    expect(phasePatchSchema.safeParse({ beats: { "0": { state: "lost" } } }).success).toBe(false);
    expect(phasePatchSchema.safeParse({ estimate: { total: 101 } }).success).toBe(false);
  });
});

describe("currentPhase", () => {
  it("starts a new video on Map with no plan or an empty plan", () => {
    expect(currentPhase(null, null)).toBe("ideas");
    expect(currentPhase(plan(), null)).toBe("ideas");
    expect(currentPhase(plan({ concept: "   " }), null)).toBe("ideas");
    expect(donePhases(plan(), null)).toEqual([]);
  });

  it("stays on Concept with a brain dump until the video is planned", () => {
    expect(currentPhase(plan({ concept: "Why landlords lose receipts" }), null)).toBe("ideas");
    expect(donePhases(plan({ concept: "x" }), null)).toEqual([]);
  });

  it("counts Ideas done for a planned or filmed video with no brain dump", () => {
    expect(donePhases(plan({ versions: [{}] }), null)).toContain("ideas");
    expect(donePhases(plan({ versions: [{}] }), null)).toContain("ideas");
    expect(donePhases(plan(), { url: null, visibility: null })).toContain("ideas");
    expect(donePhases(plan(), { url: null, visibility: null })).toContain("ideas");
  });

  it("walks Hook, Script and Beats before filming", () => {
    expect(currentPhase(plan({ versions: [{}] }), null)).toBe("hook");
    const picked = emptyPhaseState();
    picked.hook.picked = 0;
    expect(currentPhase(plan({ versions: [{}], phases: picked }), null)).toBe("script");
    expect(currentPhase(plan({ versions: [{}], script: { parts: [] } }), null)).toBe("beats");
    expect(currentPhase(plan({ versions: [{}], script: {}, startedAt: new Date() }), null)).toBe("beats");
  });

  it("follows ripley once the video exists", () => {
    const p = plan({ versions: [{}], script: {} });
    expect(currentPhase(p, { url: null, visibility: null })).toBe("build");
    expect(currentPhase(p, { url: "https://youtu.be/x", visibility: "private" })).toBe("review");
    expect(currentPhase(p, { url: "https://youtu.be/x", visibility: "public" })).toBe("results");
    expect(currentPhase(p, { url: "https://youtu.be/x", visibility: "scheduled" })).toBe("results");
    expect(donePhases(p, { url: null, visibility: null })).toEqual([
      "ideas", "hook", "script", "beats", "broll", "screens", "graphics", "animations",
    ]);
  });
});

describe("publish When and used Johnny tokens", () => {
  it("saves visibility and a go-public time, and clears them with null", () => {
    const patch = phasePatchSchema.parse({ publish: { visibility: "public", publishAt: "2026-12-10T15:00:00.000Z" } });
    const state = mergePhaseState(emptyPhaseState(), patch);
    expect(state.publish).toEqual({ visibility: "public", publishAt: "2026-12-10T15:00:00.000Z" });
    expect(phasePatchSchema.safeParse({ publish: { visibility: "scheduled" } }).success).toBe(false);
    expect(mergePhaseState(state, { publish: { visibility: null, publishAt: null } }).publish).toEqual({});
  });
  it("never lets a page patch johnnyUsed, and caps the list", () => {
    expect(phasePatchSchema.safeParse({ johnnyUsed: ["abcdefgh"] }).success).toBe(false);
    let state = emptyPhaseState();
    for (let i = 0; i < 60; i += 1) state = markJohnnyUsed(state, `token${String(i).padStart(4, "0")}`);
    expect(state.johnnyUsed).toHaveLength(50);
    expect(state.johnnyUsed.at(-1)).toBe("token0059");
    expect(parsePhaseState(mergePhaseState(state, {})).johnnyUsed).toHaveLength(50);
  });
  it("accepts index-and-hash keys for beats", () => {
    expect(parsePhaseState({ beats: { "2-1k3f9x": { state: "received" }, bad: { state: "received" } } }).beats).toEqual({ "2-1k3f9x": { state: "received" } });
  });
});
