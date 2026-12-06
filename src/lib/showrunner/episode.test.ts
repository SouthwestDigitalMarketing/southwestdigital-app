import { describe, expect, it } from "vitest";
import { dueDate, parseSolution, solutionFrom, solutionLine } from "./episode";
import { toAssessment } from "./editorial";

const draft = {
  onePart: false,
  problem: "The firm's only work vehicle is stranded.",
  metaphor: "",
  books: { problem: "", beats: [], resolution: "" },
  title: "Add fluid, then drive it home",
  steps: ["Chock the wheels", "Pump fluid in", "Drive it home"],
  success: "It reaches the garage under its own power.",
  shots: ["The pump", "Under the Rodeo", "The test drive", "The garage"],
  dueDays: 1,
  endLine: "Will it get me home? Part 2.",
};

describe("solutionFrom and solutionLine", () => {
  it("turns Johnny's plan into a Part 2 with unfilmed shots and a due date", () => {
    const solution = solutionFrom(draft, new Date("2026-12-06T18:00:00Z"));
    expect(solution.due).toBe("2026-12-07");
    expect(solution.shots.every((shot) => shot.doneAt === null)).toBe(true);
    expect(parseSolution(solution)).toEqual(solution);
    expect(solutionLine(solution)).toBe("Part 2 · due Dec 7 · 0 of 4 shots");
    const filmed = { ...solution, shots: solution.shots.map((shot, at) => (at === 0 ? { ...shot, doneAt: "x" } : shot)) };
    expect(solutionLine(filmed)).toBe("Part 2 · due Dec 7 · 1 of 4 shots");
  });

  it("says the answer once Tom has one", () => {
    const solution = solutionFrom(draft);
    const result = { outcome: "partly" as const, text: "t", payoff: "p", newProblem: "n", endLine: "e", checks: { answers: true, leavesOpen: true }, at: "a", model: "m" };
    expect(solutionLine({ ...solution, result })).toBe("Part 2 · did it work? Partly");
  });

  it("dates in Central time", () => {
    expect(dueDate(0, new Date("2026-12-07T03:00:00Z"))).toBe("2026-12-06");
  });
});

describe("toAssessment plan", () => {
  const base = { threads: ["evolution"], storyId: "", newStory: { title: "", question: "" }, gates: [], outcome: "make", reason: "r", title: "t", angle: "a", hook: "h", audienceValue: "", question: "" };

  it("keeps a two-part plan and caps it", () => {
    const take = toAssessment(JSON.stringify({ ...base, plan: { ...draft, dueDays: 400, steps: Array(9).fill("step") } }), "m", []);
    expect(take.plan?.dueDays).toBe(90);
    expect(take.plan?.steps).toHaveLength(6);
  });

  it("has no plan on an old-style answer", () => {
    expect(toAssessment(JSON.stringify(base), "m", []).plan).toBeUndefined();
  });
});
