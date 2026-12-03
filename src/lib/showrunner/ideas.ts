/** Ideas (Tom, 2026-12-03): a list of video ideas so they are not forgotten. Many are never made. */

export const IDEA_TEXT_MAX = 500;
export const IDEA_NOTE_MAX = 50000;

/** One idea as the page sees it (dates as ISO strings so it crosses to the client). */
export type Idea = {
  id: string;
  text: string;
  note: string | null;
  starred: boolean;
  archivedAt: string | null;
  planId: string | null;
  createdAt: string;
};

/** Trim and cap; empty means "no value". */
export function cleanIdeaText(value: unknown): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, IDEA_TEXT_MAX) : "";
}

export function cleanIdeaNote(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const note = value.replace(/\r\n/g, "\n").trim().slice(0, IDEA_NOTE_MAX);
  return note || null;
}

/** Starred first, then newest first. */
export function sortIdeas(ideas: Idea[]): Idea[] {
  return [...ideas].sort((a, b) => {
    if (a.starred !== b.starred) return a.starred ? -1 : 1;
    return b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id);
  });
}

/** What Plan it puts in the concept box: the idea, then its note. */
export function ideaConcept(idea: Pick<Idea, "text" | "note">): string {
  return (idea.note ? `${idea.text}\n\n${idea.note}` : idea.text).slice(0, 50000);
}

export function isIdeaId(id: unknown): id is string {
  return typeof id === "string" && /^[a-z0-9]{20,40}$/.test(id);
}
