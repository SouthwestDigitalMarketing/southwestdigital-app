import { afterEach, describe, expect, it, vi } from "vitest";
import { INTRO_LINE } from "./plan-guidance";
import type { Script } from "./script";
import {
  analyzeResult,
  analyzeScript,
  applyCards,
  diffVersions,
  diffWords,
  liveScore,
  parseStoredScript,
  readSeconds,
  requiredSections,
  scriptJsonWithNewVersion,
  storedScriptJson,
  withNewVersion,
  type SuggestionCard,
} from "./script-analyze";

const script: Script = {
  parts: [
    { kind: "open", name: "Cold open", say: "What is invoice day? It is the one day a month clients know what they owe.", tip: "" },
    { kind: "intro", name: "Your intro", say: INTRO_LINE, tip: "" },
    { kind: "beat", name: "The reminder", say: "The first step isn't the invoice. It's the reminder on the 23rd.", tip: "" },
    { kind: "beat", name: "Invoice on the 1st", say: "On the 1st every client gets the invoice, net 30.", tip: "" },
    { kind: "end", name: "Ending", say: "Make getting paid boring. Visit realestatebookkeeper.com.", tip: "" },
  ],
  at: "2026-12-05T10:00:00.000Z",
  model: "gpt-5.5",
  ask: null,
};

const card = (over: Partial<SuggestionCard>): SuggestionCard => ({
  id: "c1",
  part: 2,
  newName: "",
  where: "BEAT 1",
  who: "Story editor",
  area: "body",
  title: "Lead with the payoff",
  before: "The first step isn't the invoice.",
  after: "Here's the trick: we warn them first.",
  points: 6,
  ...over,
});

afterEach(() => vi.unstubAllEnvs());

describe("requiredSections", () => {
  it("does not count the ending's call to action as the Pitch", () => {
    expect(requiredSections(script.parts)).toEqual({ pitch: null, watchNext: null });
  });
  it("finds a part named Pitch and a watch-next line", () => {
    const parts = [
      ...script.parts.slice(0, 3),
      { kind: "beat" as const, name: "Pitch", say: "Unlike my gym membership, this gets paid.", tip: "" },
      { kind: "end" as const, name: "Ending", say: "Next, watch the video where we caught up three years of books.", tip: "" },
    ];
    expect(requiredSections(parts)).toEqual({ pitch: 3, watchNext: 4 });
  });
});

describe("readSeconds", () => {
  it("reads at 150 words a minute", () => {
    expect(readSeconds([{ kind: "beat", name: "b", say: Array(150).fill("word").join(" "), tip: "" }])).toBe(60);
  });
});

describe("diffWords", () => {
  it("marks removed and added words", () => {
    const segments = diffWords("the invoice, net 30.", "the invoice, net 7.");
    expect(segments).toEqual([
      { op: "same", text: "the invoice, net " },
      { op: "del", text: "30." },
      { op: "add", text: "7." },
    ]);
  });
});

describe("diffVersions", () => {
  it("shows no changes for the first version", () => {
    const { parts } = diffVersions(null, script);
    expect(parts.every((p) => !p.changed && p.segments === null)).toBe(true);
  });
  it("matches parts by name and flags new parts", () => {
    const next: Script = {
      ...script,
      parts: [...script.parts.slice(0, 3), { ...script.parts[3], say: "On the 1st every client gets the invoice, net 7." }, { kind: "beat", name: "Pitch", say: "Ad.", tip: "" }, script.parts[4]],
    };
    const { parts, removed } = diffVersions(script, next);
    expect(parts[2].changed).toBe(false);
    expect(parts[3].changed).toBe(true);
    expect(parts[3].segments?.some((s) => s.op === "add" && s.text.includes("7."))).toBe(true);
    expect(parts[4].segments).toBeNull();
    expect(removed).toEqual([]);
  });
});

describe("applyCards", () => {
  it("replaces the quoted words and inserts a missing Pitch after the middle beat and Watch next at the end", () => {
    const cards = [
      card({}),
      card({ id: "c2", part: -1, newName: "Pitch", where: "PITCH", before: "", after: "Unlike my gym membership, our invoices get paid." }),
      card({ id: "c3", part: -1, newName: "Watch next", where: "WATCH NEXT", before: "", after: "Next: the client three years behind." }),
      card({ id: "c4", part: 3, before: "not in the text", after: "x" }),
    ];
    const result = applyCards(script, cards, new Set(["c1", "c2", "c3", "c4"]), "2026-12-05T11:00:00.000Z");
    expect(result.applied).toEqual(["c1", "c2", "c3"]);
    expect(result.skipped).toEqual(["c4"]);
    const names = result.script.parts.map((p) => p.name);
    expect(names).toEqual(["Cold open", "Your intro", "The reminder", "Pitch", "Invoice on the 1st", "Ending", "Watch next"]);
    expect(result.script.parts[2].say).toBe("Here's the trick: we warn them first. It's the reminder on the 23rd.");
    expect(result.script.parts[1].say).toBe(INTRO_LINE);
    expect(result.script.at).toBe("2026-12-05T11:00:00.000Z");
  });
  it("never edits the intro", () => {
    const result = applyCards(script, [card({ part: 1, before: "I'm Thomas." })], new Set(["c1"]));
    expect(result.skipped).toEqual(["c1"]);
  });
});

describe("liveScore", () => {
  it("adds taken points to their area and a third to the total", () => {
    const base = { hook: 88, open: 71, body: 64, total: 74 };
    const cards = [card({ points: 6 }), card({ id: "c2", points: 3 }), card({ id: "c3", area: "hook", points: 20 })];
    expect(liveScore(base, cards, new Set(["c1", "c2"]))).toEqual({ hook: 88, open: 71, body: 73, total: 77 });
    expect(liveScore(base, cards, new Set(["c3"])).hook).toBe(100);
  });
});

describe("stored script", () => {
  it("keeps history and carries strengths only for unchanged parts", () => {
    const analysis = analyzeResult(
      JSON.stringify({
        parts: script.parts.map((_, index) => ({ index, strength: 4, energy: index === 2 ? 2 : 4, note: "" })),
        cards: [],
        estimate: { hook: 80, open: 70, body: 60, total: 70 },
        notes: { hook: "", open: "", body: "" },
      }),
      script,
      "gpt-5.5",
    );
    const stored = parseStoredScript(storedScriptJson({ current: script, history: [], analysis }));
    expect(stored?.analysis?.parts[2]?.energy).toBe(2);
    const next = applyCards(script, [card({})], new Set(["c1"]), "2026-12-05T12:00:00.000Z").script;
    const after = withNewVersion(stored!, next);
    expect(after.history.map((s) => s.at)).toEqual([script.at]);
    expect(after.analysis?.forAt).toBe(next.at);
    expect(after.analysis?.parts[2]).toBeNull();
    expect(after.analysis?.parts[3]?.strength).toBe(4);
  });
  it("reads a plain script with no history", () => {
    expect(parseStoredScript(script)).toEqual({ current: script, history: [], analysis: null });
    expect(parseStoredScript({ nope: true })).toBeNull();
  });
  it("keeps older versions when a whole new script is saved from outside the Script phase", () => {
    const next: Script = { ...script, at: "2026-12-05T12:00:00.000Z", ask: "shorter" };
    expect(scriptJsonWithNewVersion(null, next)).toEqual({ ...next, history: [] });
    const twice = scriptJsonWithNewVersion(scriptJsonWithNewVersion(script, next), { ...next, at: "2026-12-05T13:00:00.000Z" });
    expect(parseStoredScript(twice)?.history.map((s) => s.at)).toEqual([script.at, next.at]);
  });
});

describe("analyzeResult", () => {
  it("keeps only cards that can be applied and clamps scores", () => {
    const raw = JSON.stringify({
      parts: [{ index: 0, strength: 9, energy: 0, note: "ok" }],
      cards: [
        { id: "x", part: 2, newName: "", where: "beat 1", who: "All three", area: "body", title: "Lead with it", before: "the first step isn't the invoice.", after: "We warn them first.", points: 40 },
        { id: "y", part: 1, newName: "", where: "INTRO", who: "Fresh eyes", area: "open", title: "Shorter intro", before: "I'm Thomas.", after: "Hi.", points: 2 },
        { id: "z", part: 3, newName: "", where: "BEAT 2", who: "Cutting editor", area: "body", title: "Made up", before: "not there", after: "x", points: 2 },
        { id: "p", part: -1, newName: "Pitch", where: "PITCH", who: "Story editor", area: "body", title: "Add the pitch", before: "", after: "A joke and the site.", points: 5 },
      ],
      estimate: { hook: 120, open: 70, body: 60, total: -3 },
      notes: { hook: "", open: "", body: "Slow middle." },
    });
    const result = analyzeResult(raw, script, "gpt-5.5");
    expect(result.cards.map((c) => [c.id, c.part, c.where, c.points])).toEqual([
      ["c1", 2, "BEAT 1", 15],
      ["c2", -1, "PITCH", 5],
    ]);
    expect(result.parts[0]).toEqual({ strength: 5, energy: 1, note: "ok" });
    expect(result.parts[1]).toBeNull();
    expect(result.estimate).toEqual({ hook: 100, open: 70, body: 60, total: 0 });
  });
  it("throws a plain message on bad JSON", () => {
    expect(() => analyzeResult("not json", script, "m")).toThrow("did not fit");
  });
});

describe("analyzeScript", () => {
  it("sends the parts to the model and validates the answer", async () => {
    vi.stubEnv("OPENAI_API_KEY", "k");
    vi.stubEnv("GEMINI_API_KEY", "");
    const answer = { parts: [], cards: [], estimate: { hook: 80, open: 70, body: 60, total: 70 }, notes: { hook: "", open: "", body: "" } };
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ status: "completed", output_text: JSON.stringify(answer) }), { status: 200 }));
    const result = await analyzeScript({ concept: "Invoice day", script, option: null, viewer: "landlord" }, fetcher as unknown as typeof fetch);
    expect(result.estimate.total).toBe(70);
    const body = JSON.parse(String((fetcher.mock.calls[0] as unknown as [string, RequestInit])[1].body));
    expect(JSON.parse(body.input).parts).toHaveLength(5);
  });
});
