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
