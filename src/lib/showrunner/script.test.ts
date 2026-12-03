import { describe, expect, it, vi, afterEach } from "vitest";
import { INTRO_LINE } from "./plan-guidance";
import type { Plan } from "./plan";
import { parseScript, scriptInstructions, withEditedPart, writeScript, type Script } from "./script";

const plan: Plan = {
  viewer: "landlord",
  playlist: "Lessons",
  length: "6-8 minutes",
  options: [{ title: "What Is Invoice Day?", thumbnail: "WHAT IS / INVOICE DAY?", firstLine: "What is invoice day, and why do our clients love it?" }],
  beats: [
    { name: "The setup", say: "Check the list.", show: "Checklist." },
    { name: "Send the batch", say: "Send in one batch.", show: "QuickBooks." },
  ],
  broll: ["Calendar"],
  lastLine: "Make getting paid boring.",
  cta: "Visit realestatebookkeeper.com",
  why: ["Packaging."],
  before: [],
  changed: "",
};

const script: Script = {
  parts: [
    { kind: "open", name: "Cold open", say: "What is invoice day?", tip: "" },
    { kind: "intro", name: "Your intro", say: INTRO_LINE, tip: "" },
    { kind: "beat", name: "The setup", say: "First we check the list.", tip: "Hold up the checklist." },
    { kind: "end", name: "Ending", say: "Make getting paid boring.", tip: "" },
  ],
  at: "2026-12-03T20:00:00Z",
  model: "gpt-5.5",
  ask: null,
};

afterEach(() => vi.unstubAllEnvs());

describe("writeScript", () => {
  it("adds the fixed intro between the open and the beats", async () => {
    vi.stubEnv("OPENAI_API_KEY", "k");
    const draft = { open: { say: "What is invoice day?", tip: "" }, beats: [{ name: "The setup", say: "We check.", tip: "" }], end: { say: "Bye.", tip: "" } };
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ status: "completed", output_text: JSON.stringify(draft) })));
    const out = await writeScript({ concept: "Invoice day", plan, picked: 0 }, fetcher as unknown as typeof fetch);
    expect(out.parts.map((p) => p.kind)).toEqual(["open", "intro", "beat", "end"]);
    expect(out.parts[1].say).toBe(INTRO_LINE);
    expect(parseScript(out)).not.toBeNull();
  });
});

describe("withEditedPart", () => {
  it("changes one part and keeps the intro fixed", () => {
    const edited = withEditedPart(script, 2, "We check the client list first.");
    if ("error" in edited) throw new Error(edited.error);
    expect(edited.script.parts[2].say).toBe("We check the client list first.");
    expect(withEditedPart(script, 1, "Hi")).toHaveProperty("error");
    expect(withEditedPart(script, 9, "Hi")).toHaveProperty("error");
  });
});

describe("scriptInstructions", () => {
  it("lists every clip in order", () => {
    expect(scriptInstructions(script)).toContain('3. The setup: "First we check the list."');
  });
});
