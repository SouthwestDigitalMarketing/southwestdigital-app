import { describe, expect, it } from "vitest";
import { parseGraphics } from "./video-status";

describe("parseGraphics", () => {
  it("keeps numbered graphics with a JPEG still and drops bad rows", () => {
    const out = parseGraphics([
      { n: 1, kind: "Steps", headline: "How it works", start: 22, end: 30.5, picture: "data:image/jpeg;base64,AAA" },
      { n: 2, kind: "Statement", headline: "", start: 40, end: 50, picture: "javascript:alert(1)" },
      { n: 0, kind: "Bad", start: 1, end: 2 },
    ]);
    expect(out?.map((g) => [g.n, g.kind, g.picture ? "pic" : ""])).toEqual([[1, "Steps", "pic"], [2, "Statement", ""]]);
    expect(parseGraphics("nope")).toBeNull();
  });
});
