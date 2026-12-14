import { describe, expect, it } from "vitest";
import { groupTasks, isFinished, planFor, splitQuestions, stageProgress } from "./plan";

const t = (stage: string, slug: string, extra: Partial<{ done: boolean; answer: string; group: string }> = {}) => ({ stage, slug, done: false, answer: "", group: "", ...extra });

describe("transmission plan", () => {
  const plan = planFor("trans")!;

  it("has seven stages in order and unique task slugs on known stages", () => {
    expect(plan.stages.map((s) => s.key)).toEqual(["questions", "inspect", "prep", "remove", "install", "test", "disposal"]);
    const slugs = plan.tasks.map((x) => x.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    const keys = new Set(plan.stages.map((s) => s.key));
    expect(plan.tasks.every((x) => keys.has(x.stage))).toBe(true);
    expect(plan.stages.every((s) => plan.tasks.some((x) => x.stage === s.key))).toBe(true);
  });

  it("seeds the call's answers and leaves the follow-ups open", () => {
    const qs = plan.tasks.filter((x) => x.stage === "questions");
    expect(qs.find((x) => x.slug === "q-price")?.answer).toContain("$700");
    expect(qs.find((x) => x.slug === "q-hit")?.answer).toBeUndefined();
  });

  it("only repairs with a plan get one", () => {
    expect(planFor("brakes")).toBeNull();
  });
});

describe("progress", () => {
  it("counts a question once answered and anything else once ticked", () => {
    expect(isFinished(t("questions", "a", { answer: " yes " }))).toBe(true);
    expect(isFinished(t("questions", "a", { done: true }))).toBe(false);
    expect(isFinished(t("prep", "b", { answer: "note" }))).toBe(false);
    expect(isFinished(t("prep", "b", { done: true }))).toBe(true);
  });

  it("splits questions and counts a stage", () => {
    const tasks = [t("questions", "a", { answer: "x" }), t("questions", "b"), t("prep", "c", { done: true }), t("prep", "d")];
    const { open, answered } = splitQuestions(tasks);
    expect(open.map((x) => x.slug)).toEqual(["b"]);
    expect(answered.map((x) => x.slug)).toEqual(["a"]);
    expect(stageProgress(tasks, "prep")).toEqual({ total: 2, finished: 1 });
  });

  it("groups in first-seen order", () => {
    const g = groupTasks([t("prep", "a", { group: "Tools" }), t("prep", "b", { group: "Supplies" }), t("prep", "c", { group: "Tools" })]);
    expect(g.map((x) => [x.name, x.tasks.length])).toEqual([["Tools", 2], ["Supplies", 1]]);
  });
});
