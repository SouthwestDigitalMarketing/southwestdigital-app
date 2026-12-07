import { describe, expect, it } from "vitest";
import { enforceGates, GATES, keepStory, safeBack, momentConcept, toAssessment, unsureGates, type Assessment } from "./editorial";
import { summarizeTalks } from "./talks";

const pass = (gate: (typeof GATES)[number]) => ({ gate, result: "pass" as const, reason: "ok" });

function take(overrides: Partial<Assessment> = {}): Assessment {
  return {
    threads: ["craft"],
    storyId: null,
    newStory: { title: "", question: "" },
    audienceValue: "Faster closings.",
    angle: "What current books make possible.",
    title: "Statements by Friday",
    hook: "The lender wanted statements by Friday.",
    gates: GATES.map(pass),
    outcome: "make",
    reason: "A true, useful story.",
    question: "",
    model: "test",
    at: "2026-12-06T00:00:00.000Z",
    ...overrides,
  };
}

describe("enforceGates", () => {
  it("keeps make when every gate passes", () => {
    expect(enforceGates(take()).outcome).toBe("make");
  });

  it("holds a failed reputation gate privately instead of making it", () => {
    const gates = GATES.map((gate) => (gate === "trust" ? { gate, result: "fail" as const, reason: "Hurts trust." } : pass(gate)));
    const result = enforceGates(take({ gates }));
    expect(result.outcome).toBe("later");
    expect(result.overridden).toContain("Client trust");
  });

  it("asks for a new angle when only a non-reputation gate fails", () => {
    const gates = GATES.map((gate) => (gate === "audience" ? { gate, result: "fail" as const, reason: "Not for investors." } : pass(gate)));
    expect(enforceGates(take({ gates })).outcome).toBe("reframe");
  });

  it("never upgrades drop or later", () => {
    const gates = GATES.map((gate) => (gate === "truth" ? { gate, result: "fail" as const, reason: "" } : pass(gate)));
    expect(enforceGates(take({ gates, outcome: "drop" })).outcome).toBe("drop");
    expect(enforceGates(take({ gates, outcome: "later" })).overridden).toBeUndefined();
  });

  it("fills a missing gate as unsure so the screen shows all six", () => {
    const result = enforceGates(take({ gates: [pass("audience")] }));
    expect(result.gates).toHaveLength(6);
    expect(unsureGates(result)).toEqual(["organizer", "trust", "truth", "privacy", "narrative"]);
  });
});

describe("toAssessment", () => {
  const stories = [{ id: "storyaaaaaaaaaaaaaaaaaaaa", title: "Billing", question: null, threads: ["evolution"], state: "open" }];

  it("drops unknown threads, gates and made-up storyline ids", () => {
    const raw = JSON.stringify({
      threads: ["craft", "drama", "craft"],
      storyId: "invented",
      newStory: { title: "Property reports", question: "Can owners see each property?" },
      audienceValue: "",
      angle: "a",
      title: "t",
      hook: "h",
      gates: [{ gate: "audience", result: "pass", reason: "" }, { gate: "vibes", result: "pass", reason: "" }],
      outcome: "make",
      reason: "r",
      question: "",
    });
    const result = toAssessment(raw, "m", stories);
    expect(result.threads).toEqual(["craft"]);
    expect(result.storyId).toBeNull();
    expect(result.newStory.title).toBe("Property reports");
    expect(result.gates.map((row) => row.gate)).toEqual([...GATES]);
  });

  it("keeps a real storyline id and clears the new-story suggestion", () => {
    const raw = JSON.stringify({ threads: ["evolution"], storyId: stories[0].id, newStory: { title: "x", question: "y" }, gates: [], outcome: "later", reason: "r" });
    const result = toAssessment(raw, "m", stories);
    expect(result.storyId).toBe(stories[0].id);
    expect(result.newStory).toEqual({ title: "", question: "" });
  });

  it("rejects an answer with no outcome", () => {
    expect(() => toAssessment(JSON.stringify({ outcome: "publish" }), "m", stories)).toThrow(/did not say/);
    expect(() => toAssessment("not json", "m", stories)).toThrow(/not readable/);
  });
});

describe("momentConcept", () => {
  it("puts Johnny's angle first and Tom's words last", () => {
    const concept = momentConcept("The lender called.", take({ threads: ["craft", "evolution"] }));
    expect(concept.startsWith("Working title: Statements by Friday")).toBe(true);
    expect(concept).toContain("Thread: The Craft + The Evolution");
    expect(concept.endsWith("What happened (Tom's words):\nThe lender called.")).toBe(true);
  });

  it("is just Tom's words when there is no take", () => {
    expect(momentConcept("Raw.", null)).toBe("Raw.");
  });
});

describe("summarizeTalks", () => {
  it("keeps delivered, booked ahead and in-talks apart", () => {
    const now = new Date("2026-12-06T12:00:00Z");
    const rows = [
      { status: "booked", eventDate: new Date("2026-12-20T18:00:00Z") },
      { status: "booked", eventDate: new Date("2026-11-20T18:00:00Z") },
      { status: "talking", eventDate: null },
      { status: "contacted", eventDate: null },
      { status: "researching", eventDate: null },
    ];
    expect(summarizeTalks(rows, 3, now)).toEqual({ delivered: 3, booked: 1, talking: 2 });
  });
});

describe("keepStory", () => {
  const suggested = { storyId: null, newStory: { title: "The Friday Lender Crunch", question: "Did we make it?" } };

  it("carries the previous suggestion when the new take names no storyline", () => {
    expect(keepStory(take(), suggested).newStory.title).toBe("The Friday Lender Crunch");
    expect(keepStory(take(), { storyId: "storyaaaaaaaaaaaaaaaaaaaa", newStory: { title: "", question: "" } }).storyId).toBe("storyaaaaaaaaaaaaaaaaaaaa");
  });

  it("keeps the new take's own storyline, and does nothing on a first take", () => {
    expect(keepStory(take({ newStory: { title: "Other", question: "" } }), suggested).newStory.title).toBe("Other");
    expect(keepStory(take(), null).newStory.title).toBe("");
  });
});

describe("safeBack", () => {
  it("allows only Showrunner pages on this site", () => {
    expect(safeBack("/showrunner/video/abc?phase=ideas")).toBe("/showrunner/video/abc?phase=ideas");
    expect(safeBack("https://evil.example/showrunner/")).toBeNull();
    expect(safeBack("//evil.example/showrunner/x")).toBeNull();
    expect(safeBack("/settings")).toBeNull();
    expect(safeBack(["/showrunner/editor"])).toBeNull();
  });
});
