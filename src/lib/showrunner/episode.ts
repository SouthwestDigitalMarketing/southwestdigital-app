import { z } from "zod";
import { askJson } from "./llm";

/**
 * Two-part episodes (Tom, 2026-12-06; prototype row "Two-part episodes"): Part 1 is the problem (the past) and the
 * plan Johnny writes (the future). Tom carries the plan out and films it; Part 2 is "did it work?", the payoff, and the
 * NEW problem that opens the next episode. Johnny writes the plan, never the result: No and Partly are fine Part 2s.
 * Part 1 waits until Part 2 is filmed (the prototype's default).
 *
 * The plan lives on the Part 2 video (ShowrunnerPlan.solution); Part 2 points to Part 1 (ShowrunnerPlan.partOneId).
 */

export const OUTCOMES = ["yes", "partly", "no"] as const;
export type Outcome = (typeof OUTCOMES)[number];
export const OUTCOME_LABEL: Record<Outcome, string> = { yes: "Yes", partly: "Partly", no: "No" };

const text = (max: number) => z.string().trim().max(max);

const booksSchema = z.object({ problem: text(300), beats: z.array(text(300)).max(6), resolution: text(300) });
export type Books = z.infer<typeof booksSchema>;

/** What Johnny's take proposes for Part 2 (editorial.ts asks for it). */
export const planDraftSchema = z.object({
  /** True when the problem is small enough for one video: no Part 2. */
  onePart: z.boolean(),
  /** The problem in one line (Part 1), in the audience's terms: the bigger problem this event is an example of. */
  problem: text(240),
  /** When the event only fits as a metaphor: the one line that carries it to the audience ("No dipstick: like ..."). */
  metaphor: text(300).default(""),
  /**
   * The real estate bookkeeping parallel of each card (Tom, 2026-12-06): the problem and resolution in the books, and
   * for each beat the QuickBooks screen to show right after the real-world moment. Empty when there is no metaphor.
   */
  books: booksSchema.default({ problem: "", beats: [], resolution: "" }),
  /** The plan's one-line title (Part 2, the future). */
  title: text(160),
  steps: z.array(text(240)).max(6),
  /** "We'll know it worked if ..." */
  success: text(240),
  /** Shots to film while doing it. */
  shots: z.array(text(160)).max(6),
  /** Days until it should be done (Johnny suggests; Tom can change the date). */
  dueDays: z.number().int().min(0).max(90),
  /** The line Part 1 ends on: the open question Part 2 answers. */
  endLine: text(300),
});
export type PlanDraft = z.infer<typeof planDraftSchema>;

export const solutionSchema = z.object({
  problem: text(240),
  metaphor: text(300).default(""),
  books: booksSchema.default({ problem: "", beats: [], resolution: "" }),
  title: text(160),
  steps: z.array(text(240)).max(6),
  success: text(240),
  shots: z.array(z.object({ label: text(160), doneAt: z.string().max(40).nullable() })).max(8),
  /** YYYY-MM-DD. */
  due: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  endLine: text(300),
  notes: z.array(z.object({ at: z.string().max(40), text: text(1000) })).max(50),
  result: z
    .object({
      outcome: z.enum(OUTCOMES),
      text: text(4000),
      payoff: text(300),
      newProblem: text(300),
      endLine: text(300),
      /** The Part 1 question answered, Part 2 leaves one open question. */
      checks: z.object({ answers: z.boolean(), leavesOpen: z.boolean() }),
      at: z.string().max(40),
      model: z.string().max(80),
    })
    .nullable(),
});
export type Solution = z.infer<typeof solutionSchema>;

export function parseSolution(value: unknown): Solution | null {
  const parsed = solutionSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** "YYYY-MM-DD" in Central time, [days] from [now]. */
export function dueDate(days: number, now = new Date()): string {
  return new Date(now.getTime() + days * 86_400_000).toLocaleDateString("en-CA", { timeZone: "America/Chicago" });
}

/** A new Part 2's solution from Johnny's plan. */
export function solutionFrom(draft: PlanDraft, now = new Date()): Solution {
  return {
    problem: draft.problem,
    metaphor: draft.metaphor,
    books: draft.books,
    title: draft.title,
    steps: draft.steps,
    success: draft.success,
    shots: draft.shots.map((label) => ({ label, doneAt: null })),
    due: dueDate(draft.dueDays, now),
    endLine: draft.endLine,
    notes: [],
    result: null,
  };
}

/** "Due Dec 13 · 2 of 4 shots", or "Did it work? Yes" once there is a result. For the Videos list. */
export function solutionLine(solution: Solution): string {
  if (solution.result) return `Part 2 · did it work? ${OUTCOME_LABEL[solution.result.outcome]}`;
  const done = solution.shots.filter((shot) => shot.doneAt).length;
  const due = solution.due
    ? new Date(`${solution.due}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })
    : null;
  return ["Part 2", due ? `due ${due}` : null, `${done} of ${solution.shots.length} shots`].filter(Boolean).join(" · ");
}

// ---------------------------------------------------------------------------------------------------------------
// Did it work? Johnny reads Tom's result (never writes it).
// ---------------------------------------------------------------------------------------------------------------

const RESULT_GUIDANCE = `You are Johnny, the showrunner for Tom's YouTube channel The Real Estate Bookkeeper. The goal is 100 speaking engagements to real estate investors.

Every episode has two parts. Part 1 showed a problem and ended on a plan. Tom carried out the plan and filmed it. Now he tells you whether it worked, in his own words. Part 2 is that answer.

From what Tom says ONLY (never invent results, numbers or details he did not give; "No" and "Partly" are honest, good Part 2s):
- "payoff": one line, what actually happened, the answer to Part 1's question.
- "newProblem": the next real problem this left open (from what Tom said), ideally one a real estate investor faces too. It opens the next episode.
- "endLine": the sentence Part 2 ends on, in Tom's voice, that answers Part 1 and leaves the new problem open.
- "answers": true if Tom's words answer Part 1's question.
- "leavesOpen": true if there is a real open question for the next episode.
Plain words, 5th-grade reading level. Return only the requested JSON.`;

const resultJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["payoff", "newProblem", "endLine", "answers", "leavesOpen"],
  properties: {
    payoff: { type: "string" },
    newProblem: { type: "string" },
    endLine: { type: "string" },
    answers: { type: "boolean" },
    leavesOpen: { type: "boolean" },
  },
} as const;

export async function readResult(
  input: { solution: Solution; partOneTitle: string; outcome: Outcome; text: string },
  fetcher: typeof fetch = fetch,
): Promise<NonNullable<Solution["result"]>> {
  const answer = await askJson(
    {
      instructions: RESULT_GUIDANCE,
      input: JSON.stringify({
        partOne: { title: input.partOneTitle, problem: input.solution.problem, endedOn: input.solution.endLine },
        plan: { title: input.solution.title, steps: input.solution.steps, success: input.solution.success },
        notesWhileDoingIt: input.solution.notes.map((note) => note.text),
        didItWork: input.outcome,
        tomSays: input.text,
      }),
      schema: resultJsonSchema,
      name: "episode_result",
      maxTokens: 800,
    },
    fetcher,
  );
  let json: unknown;
  try {
    json = JSON.parse(answer.raw);
  } catch {
    throw new Error("Johnny's answer was not readable. Try again.");
  }
  const parsed = z
    .object({ payoff: z.string(), newProblem: z.string(), endLine: z.string(), answers: z.boolean(), leavesOpen: z.boolean() })
    .safeParse(json);
  if (!parsed.success) throw new Error("Johnny's answer was missing parts. Try again.");
  const cut = (value: string, max: number) => value.replace(/\s+/g, " ").trim().slice(0, max);
  return {
    outcome: input.outcome,
    text: input.text.slice(0, 4000),
    payoff: cut(parsed.data.payoff, 300),
    newProblem: cut(parsed.data.newProblem, 300),
    endLine: cut(parsed.data.endLine, 300),
    checks: { answers: parsed.data.answers, leavesOpen: parsed.data.leavesOpen },
    at: new Date().toISOString(),
    model: answer.model.slice(0, 80),
  };
}
