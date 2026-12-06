import { afterEach, describe, expect, it, vi } from "vitest";
import {
  applyIdeaCards,
  buildHookOption,
  hookRead,
  ideaRead,
  knownHookReasons,
  liveImproveScore,
  mergeReasons,
  readHook,
  reviewReasons,
  toggleTaken,
  type ImproveCard,
} from "./improve";
import { parsePhaseState } from "./phases";
import type { VideoReview } from "./review";

const option = {
  title: "How we get paid in 10 days",
  thumbnail: "INVOICE / DAY",
  firstLine: "Invoice day is the one day a month our clients pay us.",
};

const card = (over: Partial<ImproveCard>): ImproveCard => ({
  id: "c1",
  target: "title",
  where: "TITLE",
  title: "Sharper title",
  before: option.title,
  after: "Landlords: get your books back in 10 days",
  points: 6,
  who: "Johnny",
  ...over,
});

describe("liveImproveScore", () => {
  it("adds the taken cards' points and caps at 100", () => {
    const cards = [card({ id: "c1", points: 6 }), card({ id: "c2", points: 9 })];
    expect(liveImproveScore(60, cards, new Set())).toBe(60);
    expect(liveImproveScore(60, cards, new Set(["c1"]))).toBe(66);
    expect(liveImproveScore(95, cards, new Set(["c1", "c2"]))).toBe(100);
  });
});

describe("toggleTaken", () => {
  const cards = [card({ id: "c1", target: "title" }), card({ id: "c2", target: "title" }), card({ id: "c3", target: "thumbnail" })];
  it("keeps one card per field for the hook", () => {
    const one = toggleTaken(cards, new Set(), "c1", true);
    const two = toggleTaken(cards, one, "c2", true);
    expect([...two]).toEqual(["c2"]);
    expect([...toggleTaken(cards, two, "c3", true)].sort()).toEqual(["c2", "c3"]);
  });
  it("stacks idea cards and untakes on a second tap", () => {
    const both = toggleTaken(cards, toggleTaken(cards, new Set(), "c1", false), "c2", false);
    expect([...both].sort()).toEqual(["c1", "c2"]);
    expect([...toggleTaken(cards, both, "c1", false)]).toEqual(["c2"]);
  });
});

describe("buildHookOption", () => {
  it("puts the taken words in their fields only", () => {
    const cards = [card({ id: "c1" }), card({ id: "c2", target: "thumbnail", after: "PAID / FAST" })];
    expect(buildHookOption(option, cards, new Set(["c1"]))).toEqual({ ...option, title: "Landlords: get your books back in 10 days" });
    expect(buildHookOption(option, cards, new Set())).toEqual(option);
  });
});

describe("applyIdeaCards", () => {
  const concept = "Invoice day. how we bill on the 1st";
  it("replaces a quoted part and adds new lines for the rest", () => {
    const cards = [
      card({ id: "c1", target: "angle", before: "how we bill on the 1st", after: "how a landlord gets a clean bill on the 1st" }),
      card({ id: "c2", target: "question", before: "", after: "The question: why do landlords pay us in 10 days?" }),
    ];
    expect(applyIdeaCards(concept, cards, new Set(["c1", "c2"]))).toBe(
      "Invoice day. how a landlord gets a clean bill on the 1st\n\nThe question: why do landlords pay us in 10 days?",
    );
    expect(applyIdeaCards(concept, cards, new Set())).toBe(concept);
  });
});

describe("ideaRead", () => {
  it("keeps up to 3 cards and turns quotes that are not there into new lines", () => {
    const raw = JSON.stringify({
      score: 140,
      reasons: ["No clear question.", " "],
      cards: [
        { kind: "angle", title: "Aim at landlords", before: "how we bill", after: "How a landlord gets billed", points: 30, who: "" },
        { kind: "story", title: "A story", before: "not in the dump", after: "Tell the time [what happened].", points: 4, who: "Johnny" },
        { kind: "payoff", title: "", before: "", after: "  ", points: 3, who: "Johnny" },
        { kind: "question", title: "Ask it", before: "", after: "Why pay on the 1st?", points: 5, who: "Johnny" },
        { kind: "payoff", title: "Payoff", before: "", after: "The 10-day number at the end.", points: 5, who: "Johnny" },
      ],
    });
    const read = ideaRead(raw, "Invoice day: how we bill on the 1st");
    expect(read.score).toBe(100);
    expect(read.reasons).toEqual(["No clear question."]);
    expect(read.cards.map((c) => [c.id, c.target, c.before, c.points, c.who])).toEqual([
      ["c1", "angle", "how we bill", 15, "Johnny"],
      ["c2", "story", "", 4, "Johnny"],
      ["c3", "question", "", 5, "Johnny"],
    ]);
  });
  it("throws a plain message on bad JSON", () => {
    expect(() => ideaRead("nope", "x")).toThrow(/did not fit/);
  });
});

describe("hookRead", () => {
  const raw = (cards: object[]) => JSON.stringify({ score: 55, reasons: ["Title is mild."], cards });
  it("drops firstLine cards once filmed, repeats, no-ops and thumbnails the first line does not say", () => {
    const read = hookRead(
      raw([
        { field: "firstLine", title: "Say it sooner", after: "Paid fast: invoice day.", points: 5, who: "Johnny" },
        { field: "title", title: "Sharper", after: "Get paid in 10 days, every month", points: 7, who: "Packaging editor" },
        { field: "title", title: "Another", after: "Second title", points: 3, who: "Johnny" },
        { field: "thumbnail", title: "Same", after: "INVOICE / DAY", points: 2, who: "Johnny" },
      ]),
      option,
      ["title", "thumbnail"],
    );
    expect(read.cards.map((c) => [c.id, c.target, c.before, c.after])).toEqual([["c1", "title", option.title, "Get paid in 10 days, every month"]]);
    const unsaid = hookRead(raw([{ field: "thumbnail", title: "New words", after: "PAID / FAST", points: 4, who: "Johnny" }]), option, ["title", "thumbnail"]);
    expect(unsaid.cards).toEqual([]);
  });
  it("keeps a thumbnail card when a firstLine card in the same answer says it", () => {
    const read = hookRead(
      raw([
        { field: "thumbnail", title: "New words", after: "PAID / FAST", points: 4, who: "Johnny" },
        { field: "firstLine", title: "Say them", after: "We get paid fast, and here is how.", points: 5, who: "Johnny" },
      ]),
      option,
      ["title", "thumbnail", "firstLine"],
    );
    expect(read.cards.map((c) => c.target)).toEqual(["thumbnail", "firstLine"]);
  });
});

describe("reasons", () => {
  const review = {
    items: [
      { id: "1", title: "Title under 50", points: 5, max: 5, reason: "", at: "" },
      { id: "2", title: "Strong position", points: 1, max: 6, reason: "Too mild.", at: "" },
      { id: "3", title: "Thumbnail adds", points: 3, max: 6, reason: "Repeats the title.", at: "" },
      { id: "A", title: "Reveal first", points: 0, max: 8, reason: "Warm-up.", at: "" },
    ],
  } as unknown as VideoReview;

  it("takes the review's lost points for the hook, biggest first", () => {
    expect(reviewReasons(review.items).map((r) => r.text)).toEqual(["Reveal first: Warm-up.", "Strong position: Too mild.", "Thumbnail adds: Repeats the title."]);
    expect(knownHookReasons(review, {}).map((r) => [r.text, r.source])).toEqual([
      ["Strong position: Too mild.", "review"],
      ["Thumbnail adds: Repeats the title.", "review"],
    ]);
  });
  it("falls back to the saved note, then nothing", () => {
    expect(knownHookReasons(null, { notes: { hook: "Title is long." } })).toEqual([{ text: "Title is long.", source: "estimate" }]);
    expect(knownHookReasons(null, {})).toEqual([]);
  });
  it("tops up fewer than two real reasons with the model's read", () => {
    expect(mergeReasons([{ text: "A", source: "estimate" }], ["B", "A", "C", "D"]).map((r) => r.text)).toEqual(["A", "B", "C"]);
    const two = [
      { text: "A", source: "review" as const },
      { text: "B", source: "review" as const },
    ];
    expect(mergeReasons(two, ["C"])).toEqual(two);
    expect(mergeReasons([], ["X", "Y"]).map((r) => r.source)).toEqual(["johnny", "johnny"]);
  });
});

describe("phases estimate", () => {
  it("drops an old idea strength and keeps the hook", () => {
    expect(parsePhaseState({ estimate: { idea: 64, hook: 70 } }).estimate).toEqual({ hook: 70 });
  });

  it("keeps an idea score tied to the words it scored", () => {
    const estimate = { idea: 64, ideaParts: { fit: 8, angle: 14, question: 12, story: 15, payoff: 15 }, ideaFor: "12-abc" };
    expect(parsePhaseState({ estimate }).estimate).toEqual(estimate);
  });
});

describe("readHook", () => {
  afterEach(() => vi.unstubAllEnvs());
  it("tells the model which fields may change and validates the answer", async () => {
    vi.stubEnv("OPENAI_API_KEY", "test");
    vi.stubEnv("GEMINI_API_KEY", "");
    let sent = "";
    const fetcher = vi.fn(async (_url: unknown, init?: RequestInit) => {
      sent = String(init?.body);
      return new Response(
        JSON.stringify({
          status: "completed",
          output_text: JSON.stringify({ score: 50, reasons: ["Mild."], cards: [{ field: "title", title: "Sharper", after: "Paid in 10 days", points: 6, who: "Johnny" }] }),
        }),
      );
    }) as unknown as typeof fetch;
    const read = await readHook({ concept: "x", option, viewer: "landlord", allowed: ["title", "thumbnail"], known: [] }, fetcher);
    expect(JSON.parse(JSON.parse(sent).input).ALLOWED_FIELDS).toEqual(["title", "thumbnail"]);
    expect(read.cards).toHaveLength(1);
    expect(read.score).toBe(50);
  });
});
