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

import { parseEditors, transcriptText } from "./video-status";

describe("parseEditors", () => {
  it("keeps each editor's score, verdict and notes, and an editor that is off", () => {
    const out = parseEditors({
      at: "2026-12-04T15:00:00Z",
      editors: [
        { name: "Claude", model: "opus", state: "done", score: 42, summary: "Buried lede.", notes: [{ at: "4:02", kind: "move", text: "Move it up." }, { text: "" }] },
        { name: "Grok", model: "grok-4", state: "off", message: "Add a Grok API key to turn this editor on." },
      ],
    });
    expect(out?.editors.map((e) => [e.name, e.state, e.score, e.notes.length])).toEqual([["Claude", "done", 42, 1], ["Grok", "off", null, 0]]);
    expect(parseEditors({ editors: "nope" })).toBeNull();
    const talked = parseEditors({ editors: [{ name: "Claude", state: "done", notes: [] }], chat: [{ at: "x", from: "Tom", text: "It feels like a vlog." }, { from: "", text: "dropped" }] });
    expect(talked?.chat).toEqual([{ at: "x", from: "Tom", text: "It feels like a vlog." }]);
  });
});

describe("transcriptText", () => {
  it("puts the time in front of each line", () => {
    expect(transcriptText(null, [{ start: 62.4, end: 65, text: "We finished." }])).toBe("[1:02] We finished.");
  });
});
