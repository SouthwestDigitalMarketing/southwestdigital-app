import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  IDEAS_GUIDANCE,
  focusTopic,
  generateIdeas,
  generatedIdeaSchema,
  ideaBrainDump,
  ideasPayload,
  ideasResult,
  type IdeasEvidence,
  type IdeasInput,
} from "./idea-generator";

const input: IdeasInput = {
  catalog: [
    { title: "How We Close the Books Each Month", kind: "video", state: "published", playlist: "Lessons", summary: "Close day." },
    { title: "Will They Sign? How We Do Contracts", kind: "episode", state: "published", playlist: "The $10K Month" },
  ],
  week: { title: "Week 3", question: "Can we onboard three books at once?", hookNext: "Hiring?" },
  storylines: ["A proposal is waiting"],
  shown: ["Receipts Landlords Lose"],
};

const idea = (over: Record<string, string> = {}) => ({
  title: "Why Your Rent Roll Lies",
  angle: "The rent roll and the bank never match. Here is why.",
  why: "Builds on the close video.",
  followsFrom: "how we close the books each month",
  watchNext: "Will They Sign? How We Do Contracts",
  playlist: "Lessons",
  viewer: "landlord",
  firstLine: "Your rent roll lies to you every month.",
  ...over,
});

describe("ideasResult", () => {
  it("keeps good ideas and maps Builds on / Watch next to real titles", () => {
    const [first] = ideasResult(JSON.stringify({ ideas: [idea()] }), input);
    expect(first.followsFrom).toBe("How We Close the Books Each Month");
    expect(first.watchNext).toBe("Will They Sign? How We Do Contracts");
    expect(first.playlist).toBe("Lessons");
  });

  it("drops made-up video titles instead of showing them", () => {
    const [first] = ideasResult(JSON.stringify({ ideas: [idea({ followsFrom: "A Video We Never Made", watchNext: "" })] }), input);
    expect(first.followsFrom).toBeUndefined();
    expect(first.watchNext).toBeUndefined();
  });

  it("drops repeats, bad playlists and bad viewers, and caps at 5", () => {
    const ideas = [
      idea({ title: "Receipts landlords lose" }),
      idea({ title: "How We Close the Books Each Month" }),
      idea({ title: "Daily one", playlist: "Day in the Life of a Bookkeeper" }),
      idea({ title: "Wrong viewer", viewer: "tenant" }),
      ...Array.from({ length: 7 }, (_, n) => idea({ title: `Idea ${n}` })),
      idea({ title: "Idea 0" }),
    ];
    const result = ideasResult(JSON.stringify({ ideas }), input);
    expect(result.map((i) => i.title)).toEqual(["Idea 0", "Idea 1", "Idea 2", "Idea 3", "Idea 4"]);
  });

  it("throws a plain message on junk or when nothing fits", () => {
    expect(() => ideasResult("not json", input)).toThrow(/did not come back right/);
    expect(() => ideasResult(JSON.stringify({ ideas: [idea({ title: "" })] }), input)).toThrow(/did not come back right/);
  });
});

describe("generateIdeas", () => {
  const saved = { openai: process.env.OPENAI_API_KEY, gemini: process.env.GEMINI_API_KEY };
  beforeEach(() => {
    process.env.OPENAI_API_KEY = "test";
    delete process.env.GEMINI_API_KEY;
  });
  afterEach(() => {
    process.env.OPENAI_API_KEY = saved.openai;
    if (saved.gemini === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = saved.gemini;
    if (saved.openai === undefined) delete process.env.OPENAI_API_KEY;
  });

  it("sends the show guidance and what exists, and returns checked ideas", async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ status: "completed", output_text: JSON.stringify({ ideas: [idea()] }) }), { status: 200 }));
    const ideas = await generateIdeas(input, fetcher as unknown as typeof fetch);
    expect(ideas).toHaveLength(1);
    const body = JSON.parse(String((fetcher.mock.calls[0] as unknown as [string, RequestInit])[1].body));
    expect(body.instructions).toBe(IDEAS_GUIDANCE);
    expect(body.instructions).toContain("100 speaking engagements to real estate investors");
    expect(body.instructions).toContain("realestatebookkeeper.com");
    const sent = JSON.parse(body.input);
    expect(sent.made[0].title).toBe("How We Close the Books Each Month");
    expect(sent.alreadyShown).toEqual(["Receipts Landlords Lose"]);
    expect(sent.week.question).toContain("onboard");
  });

  it("passes on a plain error when the model cannot be reached", async () => {
    const fetcher = vi.fn(async () => new Response("no", { status: 500 }));
    await expect(generateIdeas(input, fetcher as unknown as typeof fetch)).rejects.toThrow(/could not be reached/);
  });
});

describe("ideasPayload and ideaBrainDump", () => {
  it("keeps the catalog short", () => {
    const many: IdeasInput = { catalog: Array.from({ length: 100 }, (_, n) => ({ title: `V${n}`, kind: "video", state: "published", summary: "x ".repeat(500) })) };
    const sent = JSON.parse(ideasPayload(many));
    expect(sent.made).toHaveLength(60);
    expect(sent.made[0].summary.length).toBeLessThanOrEqual(200);
    expect(sent.week).toBeUndefined();
  });

  it("turns a card into a brain dump paragraph", () => {
    const [card] = ideasResult(JSON.stringify({ ideas: [idea()] }), input);
    const dump = ideaBrainDump(card);
    expect(dump).toContain("Why Your Rent Roll Lies.");
    expect(dump).toContain('First line: "Your rent roll lies to you every month."');
    expect(dump).toContain('Builds on our video "How We Close the Books Each Month".');
    expect(dump).toContain("Playlist: Lessons.");
  });
});

const evidence: IdeasEvidence = {
  topics: [
    { name: "QuickBooks", videos: 6, views: 900, demand: 40 },
    { name: "Cash & payments", videos: 1, views: null, demand: 30 },
  ],
  gaps: [{ topic: "Cash & payments", demand: 30, videos: 1, gap: 0.3, terms: ["rent payments app", "security deposit accounting"] }],
  terms: [
    { term: "quickbooks for landlords", google: true, youtube: true, topic: "QuickBooks" },
    { term: "rent payments app", google: true, youtube: false, topic: "Cash & payments" },
    ...Array.from({ length: 90 }, (_, n) => ({ term: `filler term ${n}`, google: true, youtube: false })),
  ],
  videos: [{ title: "The BEST Receive Payments Tutorial", topics: ["QuickBooks", "Cash & payments"] }],
};

describe("Spark evidence", () => {
  const withEvidence: IdeasInput = { ...input, evidence };

  it("keeps only real searches, a real gap topic and a real video", () => {
    const raw = idea({}) as Record<string, unknown>;
    raw.evidence = {
      searches: ["Rent Payments App", "made up search", "quickbooks for landlords", "rent payments app", "filler term 80"],
      gap: "cash & payments",
      nextTo: "the best receive payments tutorial",
    };
    const [card] = ideasResult(JSON.stringify({ ideas: [raw] }), withEvidence);
    expect(card.evidence).toEqual({
      searches: ["rent payments app", "quickbooks for landlords", "filler term 80"],
      gap: "Cash & payments",
      nextTo: "The BEST Receive Payments Tutorial",
    });
  });

  it("drops a gap claim for a topic that is not a real gap", () => {
    const raw = { ...idea(), evidence: { searches: ["rent payments app"], gap: "QuickBooks", nextTo: "" } };
    expect(ideasResult(JSON.stringify({ ideas: [raw] }), withEvidence)[0].evidence).toEqual({ searches: ["rent payments app"] });
  });

  it("drops evidence that names nothing real, and every search when there is no demand data", () => {
    const raw = { ...idea(), evidence: { searches: ["quickbooks for landlords"], gap: "Taxes", nextTo: "Nope" } };
    expect(ideasResult(JSON.stringify({ ideas: [raw] }), input)[0].evidence).toBeUndefined();
    const bad = { ...idea(), evidence: { searches: ["nobody typed this"], gap: "Taxes", nextTo: "" } };
    expect(ideasResult(JSON.stringify({ ideas: [bad] }), withEvidence)[0].evidence).toBeUndefined();
    // Old answers without evidence still parse; old cards without evidence still pass Use this.
    expect(ideasResult(JSON.stringify({ ideas: [idea()] }), withEvidence)[0].evidence).toBeUndefined();
    expect(generatedIdeaSchema.safeParse(ideasResult(JSON.stringify({ ideas: [idea()] }), input)[0]).success).toBe(true);
  });

  it("sends gaps, top searches, coverage and focus to the model", () => {
    const sent = JSON.parse(ideasPayload({ ...withEvidence, focus: "Cash & payments" }));
    expect(sent.focus).toBe("Cash & payments");
    expect(sent.gaps[0]).toEqual({ topic: "Cash & payments", videos: 1, searchHits: 30, topSearches: ["rent payments app", "security deposit accounting"] });
    expect(sent.searches).toHaveLength(60);
    expect(sent.searches[0]).toEqual({ term: "quickbooks for landlords", where: "G+YT", topic: "QuickBooks" });
    expect(sent.topics[1]).toEqual({ name: "Cash & payments", videos: 1, searchHits: 30 });
    expect(sent.channelVideos[0].title).toBe("The BEST Receive Payments Tutorial");
    expect(JSON.parse(ideasPayload(input)).searches).toBeUndefined();
  });

  it("accepts focus only when it is a channel topic", () => {
    expect(focusTopic("cash & payments", ["QuickBooks", "Cash & payments"])).toBe("Cash & payments");
    expect(focusTopic("Crypto", ["QuickBooks"])).toBeNull();
    expect(focusTopic(null, ["QuickBooks"])).toBeNull();
  });

  it("puts the evidence in the brain dump", () => {
    const raw = { ...idea(), evidence: { searches: ["rent payments app"], gap: "Cash & payments", nextTo: "" } };
    const dump = ideaBrainDump(ideasResult(JSON.stringify({ ideas: [raw] }), withEvidence)[0]);
    expect(dump).toContain('People search: "rent payments app".');
    expect(dump).toContain("Fills a gap in Cash & payments.");
  });
});
