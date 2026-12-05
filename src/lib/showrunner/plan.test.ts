import { afterEach, describe, expect, it, vi } from "vitest";
import { directPlan, parseVersions, planIdFromInstructions, planInstructions, planSchema, saysThumbnail, titleTooLong, withEditedOption, type Plan } from "./plan";
import { INTRO_LINE, PLAN_GUIDANCE } from "./plan-guidance";

const plan: Plan = {
  viewer: "landlord",
  playlist: "Lessons",
  length: "6-8 minutes",
  options: [
    { title: "How We Bill on the 1st and Get Paid Fast", thumbnail: "INVOICE DAY / SYSTEM", firstLine: "This is our invoice day system: bill on the 1st and get paid fast." },
    { title: "Our 1st-of-Month Billing Routine", thumbnail: "PAID FAST / ROUTINE", firstLine: "Our routine starts before the invoice goes out." },
  ],
  beats: [
    { name: "The setup", say: "Check the list before the 1st.", show: "Checklist on the desk." },
    { name: "Send the batch", say: "Send every invoice in one batch.", show: "QuickBooks sample company." },
  ],
  broll: ["Calendar on the 1st", "Laptop opening"],
  lastLine: "Make getting paid boring.",
  cta: "Visit realestatebookkeeper.com",
  why: ["Packaging: under 50 characters."],
  before: [],
  changed: "",
};
const id = "cmh1abcdefghijklmnopqrstu";

describe("withEditedOption", () => {
  it("replaces only that option with Tom's words", () => {
    const edit = { title: "Invoice Day Without the Chasing", thumbnail: "NO CHASING", firstLine: "No chasing: that is what invoice day should feel like." };
    const result = withEditedOption(plan, 1, edit);
    if ("error" in result) throw new Error(result.error);
    expect(result.plan.options[1]).toEqual(edit);
    expect(result.plan.options[0]).toEqual(plan.options[0]);
    expect(result.plan.changed).toBe("You edited option 2.");
  });
  it("refuses a blank field or an option that is not there", () => {
    expect(withEditedOption(plan, 0, { title: "x", thumbnail: " ", firstLine: "y" })).toHaveProperty("error");
    expect(withEditedOption(plan, 5, plan.options[0])).toHaveProperty("error");
  });
});

describe("saysThumbnail", () => {
  it("is true when the words are said in order, with words dropped between them", () => {
    expect(saysThumbnail(plan.options[0])).toBe(true);
  });
  it("is false when a word is missing or out of order", () => {
    expect(saysThumbnail(plan.options[1])).toBe(false);
    expect(saysThumbnail({ thumbnail: "SYSTEM / INVOICE", firstLine: "our invoice system" })).toBe(false);
  });
});

describe("titleTooLong", () => {
  it("flags titles of 50 characters or more", () => {
    expect(titleTooLong("x".repeat(49))).toBe(false);
    expect(titleTooLong("x".repeat(50))).toBe(true);
  });
});

describe("planInstructions", () => {
  it("carries the marker, the picked option, the beats and the ending", () => {
    const text = planInstructions(id, plan, 1);
    expect(planIdFromInstructions(text)).toBe(id);
    expect(text).toContain("Working title: Our 1st-of-Month Billing Routine");
    expect(text).toContain("Thumbnail words: PAID FAST / ROUTINE");
    expect(text).toContain("Beat 2, Send the batch: Send every invoice in one batch. Show: QuickBooks sample company.");
    expect(text).toContain("Call to action: Visit realestatebookkeeper.com");
  });
  it("stays within the 50000-character instructions limit, whole lines only", () => {
    const long = { ...plan, beats: Array.from({ length: 60 }, (_, i) => ({ name: `Beat ${i}`, say: "s".repeat(500), show: "w".repeat(300) })), broll: Array.from({ length: 100 }, () => "b".repeat(200)) };
    const text = planInstructions(id, long);
    expect(text.length).toBeLessThanOrEqual(50000);
    expect(text.split("\n").every((line) => line.length > 0)).toBe(true);
  });
  it("finds no plan in ordinary instructions", () => {
    expect(planIdFromInstructions("Open on the coffee shot")).toBeNull();
    expect(planIdFromInstructions(null)).toBeNull();
  });
});

describe("parseVersions", () => {
  it("keeps valid versions and drops broken ones", () => {
    const good = { at: "2026-12-03T12:00:00.000Z", ask: null, plan, model: "gpt-5.5", ms: 1200 };
    expect(parseVersions([good, { at: "x" }, null])).toEqual([good]);
    expect(parseVersions("nope")).toEqual([]);
  });
});

describe("guidance", () => {
  it("carries the intro line and the scorecard rules", () => {
    expect(PLAN_GUIDANCE).toContain("realestatebookkeeper.com");
    expect(PLAN_GUIDANCE).toContain("under 50 characters");
    expect(INTRO_LINE).toBe("I'm Thomas. I own a small local bookkeeping firm, and I'm growing it into a national brand doing $100,000 a month in recurring revenue.");
  });
});

describe("directPlan", () => {
  afterEach(() => vi.unstubAllEnvs());

  function reply(body: unknown, status = 200) {
    return vi.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;
  }

  it("refuses without a key", async () => {
    vi.stubEnv("OPENAI_API_KEY", "");
    await expect(directPlan({ concept: "Invoice day" }, reply({}))).rejects.toThrow(/not set up/);
  });

  it("returns the parsed plan and clears 'changed' on a first plan", async () => {
    vi.stubEnv("OPENAI_API_KEY", "k");
    vi.stubEnv("SHOWRUNNER_PLAN_MODEL", "");
    const fetcher = reply({ status: "completed", output_text: JSON.stringify({ ...plan, changed: "something" }) });
    const result = await directPlan({ concept: "Invoice day" }, fetcher);
    expect(result.plan).toEqual(planSchema.parse(plan));
    expect(result.model).toBe("gpt-5.5");
    const body = JSON.parse(((fetcher as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls[0]![1].body) as string);
    expect(body.reasoning).toEqual({ effort: "none" });
    expect(body.store).toBe(false);
    expect(JSON.parse(body.input)).toMatchObject({ concept: "Invoice day", introLine: INTRO_LINE });
  });

  it("sends the current plan and Tom's ask when refining", async () => {
    vi.stubEnv("OPENAI_API_KEY", "k");
    const fetcher = reply({ status: "completed", output_text: JSON.stringify({ ...plan, changed: "Shorter." }) });
    const result = await directPlan({ concept: "Invoice day", current: plan, asks: ["punchier"], ask: "shorter" }, fetcher);
    expect(result.plan.changed).toBe("Shorter.");
    const body = JSON.parse(((fetcher as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls[0]![1].body) as string);
    expect(JSON.parse(body.input)).toMatchObject({ tomAsks: "shorter", earlierAsks: ["punchier"], currentPlan: { length: "6-8 minutes" } });
  });

  it("throws a plain error on a failed call or a plan that does not fit", async () => {
    vi.stubEnv("OPENAI_API_KEY", "k");
    await expect(directPlan({ concept: "x" }, reply({}, 500))).rejects.toThrow(/could not be reached \(OpenAI 500\)/);
    await expect(directPlan({ concept: "x" }, reply({ status: "completed", output_text: "{\"viewer\":\"cat\"}" }))).rejects.toThrow(/did not fit/);
    await expect(directPlan({ concept: "x" }, reply({ status: "incomplete" }))).rejects.toThrow(/returned nothing/);
  });
  it("falls back to Gemini when OpenAI has no credit", async () => {
    vi.stubEnv("OPENAI_API_KEY", "k");
    vi.stubEnv("GEMINI_API_KEY", "g");
    const calls: string[] = [];
    const fetcher = (async (url: string) => {
      calls.push(String(url));
      if (String(url).includes("openai")) return new Response("{}", { status: 429 });
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(plan) }] } }] }));
    }) as unknown as typeof fetch;
    const out = await directPlan({ concept: "Invoice day" }, fetcher);
    expect(out.model).toBe("gemini-flash-latest");
    expect(calls.map((u) => (u.includes("openai") ? "openai" : "gemini"))).toEqual(["openai", "gemini"]);
  });
});
