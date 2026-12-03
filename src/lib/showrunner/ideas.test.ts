import { describe, expect, it } from "vitest";
import { cleanIdeaNote, cleanIdeaText, ideaConcept, isIdeaId, sortIdeas, type Idea } from "./ideas";

function idea(id: string, createdAt: string, starred = false): Idea {
  return { id, text: id, note: null, starred, archivedAt: null, planId: null, createdAt };
}

describe("sortIdeas", () => {
  it("puts starred ideas first, then newest first", () => {
    const list = [
      idea("a", "2026-12-01T10:00:00.000Z"),
      idea("b", "2026-12-03T10:00:00.000Z"),
      idea("c", "2026-11-20T10:00:00.000Z", true),
      idea("d", "2026-12-02T10:00:00.000Z", true),
    ];
    expect(sortIdeas(list).map((row) => row.id)).toEqual(["d", "c", "b", "a"]);
  });
  it("does not change the list it was given", () => {
    const list = [idea("a", "2026-12-01T10:00:00.000Z"), idea("b", "2026-12-02T10:00:00.000Z")];
    sortIdeas(list);
    expect(list.map((row) => row.id)).toEqual(["a", "b"]);
  });
});

describe("cleaning", () => {
  it("trims, joins dictated line breaks and caps the idea", () => {
    expect(cleanIdeaText("  Invoice day\n how we bill  ")).toBe("Invoice day how we bill");
    expect(cleanIdeaText("x".repeat(900))).toHaveLength(500);
    expect(cleanIdeaText(undefined)).toBe("");
  });
  it("keeps line breaks in a note and treats blank as none", () => {
    expect(cleanIdeaNote(" one\r\ntwo ")).toBe("one\ntwo");
    expect(cleanIdeaNote("   ")).toBeNull();
    expect(cleanIdeaNote(3)).toBeNull();
  });
});

describe("ideaConcept", () => {
  it("is the idea, then the note", () => {
    expect(ideaConcept({ text: "Invoice day", note: null })).toBe("Invoice day");
    expect(ideaConcept({ text: "Invoice day", note: "Show the batch" })).toBe("Invoice day\n\nShow the batch");
  });
});

describe("isIdeaId", () => {
  it("accepts cuids only", () => {
    expect(isIdeaId("cmh1abcdefghijklmnopqrstu")).toBe(true);
    expect(isIdeaId("../x")).toBe(false);
    expect(isIdeaId(null)).toBe(false);
  });
});
