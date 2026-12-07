/**
 * The hero's journey's eight stages (Tom, 2026-12-06): a video is told as a hero's journey and each stage is one of its
 * beats (beats.ts), clockwise around the wheel. Plain data, safe to import in the browser.
 */
export const STAGES = [
  { id: "ordinary", name: "The ordinary world", plain: "How things are now" },
  { id: "call", name: "The call", plain: "The problem shows up" },
  { id: "doubt", name: "Doubt", plain: "Why it’s hard" },
  { id: "crossing", name: "Crossing over", plain: "Committing to the plan" },
  { id: "tests", name: "Tests and allies", plain: "Trying things, getting help" },
  { id: "ordeal", name: "The ordeal", plain: "The big test or low point" },
  { id: "reward", name: "The reward", plain: "What worked" },
  { id: "return", name: "The return", plain: "What it means for investors" },
] as const;
export type StageId = (typeof STAGES)[number]["id"];

/** A beat title that only repeats its stage's name ("The Call") says nothing: treated as none (Tom, 2026-12-07). */
export function isStageName(title: string, index: number): boolean {
  const plain = (text: string) => text.toLowerCase().replace(/[^a-z]/g, "");
  return Boolean(title) && plain(title) === plain(STAGES[index]?.name ?? "");
}

/**
 * What the viewer is shown in a stage (Tom, 2026-12-07: each stage has what Tom does, and what it means for the viewer
 * with something to show). The same kinds as a plan beat's visual (plan.ts VISUAL_KINDS).
 */
export const VIEW_KINDS = ["quickbooks", "double", "taxreturn", "diagram", "chart", "number", "talk"] as const;
export type ViewKind = (typeof VIEW_KINDS)[number];
export const VIEW_LABELS: Record<ViewKind, string> = {
  quickbooks: "QuickBooks",
  double: "Double report",
  taxreturn: "Tax return",
  diagram: "Animation",
  chart: "Chart",
  number: "Big number",
  talk: "Just you",
};

/**
 * The viewer notes tell the books' own story, problem to solution, beside the hero's journey (Tom, 2026-12-07): the
 * problem books first, fixes in the middle, then the finished books, the Double report and the tax return.
 */
export const VIEW_ROLES = ["problem", "fix", "result"] as const;
export type ViewRole = (typeof VIEW_ROLES)[number];
export const ROLE_LABELS: Record<ViewRole, string> = { problem: "Problem", fix: "Fix", result: "Result" };

/**
 * Hook strength (Tom, 2026-12-07: whether the hook is "hooky", apart from the packaging lining up). Six parts, 100 in all.
 */
export const HOOK_PARTS = [
  { id: "curiosity", label: "Curiosity", max: 25, asks: "opens a question the viewer needs answered and cannot guess" },
  { id: "stakes", label: "Stakes", max: 20, asks: "something real to lose or gain, ideally for the viewer" },
  { id: "surprise", label: "Surprise", max: 15, asks: "breaks an expectation" },
  { id: "specific", label: "Specific", max: 15, asks: "a concrete picture, number or real moment, not a general idea" },
  { id: "you", label: "You", max: 15, asks: "the viewer sees their own problem in it" },
  { id: "speed", label: "Speed", max: 10, asks: "it lands in the first five seconds" },
] as const;
export type HookPartId = (typeof HOOK_PARTS)[number]["id"];

/** Kinds of hook, so the options are genuinely different. */
export const HOOK_TYPES = ["mid-action", "question", "bold claim", "mistake", "stakes", "before and after"] as const;
export type HookType = (typeof HOOK_TYPES)[number];
