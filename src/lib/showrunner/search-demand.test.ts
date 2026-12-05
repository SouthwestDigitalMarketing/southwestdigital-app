import { describe, expect, it, vi } from "vitest";
import {
  MAX_REQUESTS,
  demandUsable,
  expansionOrder,
  fetchSearchDemand,
  parseSearchDemand,
  planRequests,
  seedsFor,
  suggestUrl,
  topicForTerm,
} from "./search-demand";

const TOPICS = ["QuickBooks", "Cash & payments", "Real-estate workflows", "Lead generation"];

function reply(body: unknown, ok = true) {
  return { ok, status: ok ? 200 : 500, text: async () => JSON.stringify(body) } as unknown as Response;
}

describe("seeds and plan", () => {
  it("starts with the landlord phrases and adds each topic's phrases and name once", () => {
    const seeds = seedsFor(TOPICS).map((s) => s.seed);
    expect(seeds[0]).toBe("rental property bookkeeping");
    expect(seeds).toContain("quickbooks for landlords");
    expect(seeds).toContain("cash and payments");
    expect(new Set(seeds).size).toBe(seeds.length);
  });

  it("asks the seed alone first, then question words and letters in turn, both sources, capped", () => {
    expect(expansionOrder().slice(0, 4)).toEqual(["", "how to ", " a", "how do i "]);
    const plan = planRequests(seedsFor(TOPICS));
    expect(plan.length).toBe(MAX_REQUESTS);
    expect(plan[0]).toMatchObject({ source: "google", query: "rental property bookkeeping" });
    expect(plan[1]).toMatchObject({ source: "youtube", query: "rental property bookkeeping" });
    expect(plan.some((r) => r.query === "how to landlord taxes")).toBe(true);
    expect(plan.some((r) => r.query === "landlord taxes a")).toBe(true);
  });

  it("builds signed-out Google and YouTube links", () => {
    expect(suggestUrl("google", "rent a")).toBe("https://suggestqueries.google.com/complete/search?client=firefox&hl=en&gl=us&q=rent+a");
    expect(suggestUrl("youtube", "rent")).toContain("&ds=yt");
  });
});

describe("topicForTerm", () => {
  it("matches keywords and falls back to the seed's topic", () => {
    expect(topicForTerm("quickbooks reconcile rent", TOPICS)).toBe("QuickBooks");
    expect(topicForTerm("how to collect rent online", TOPICS)).toBe("Cash & payments");
    expect(topicForTerm("zzz nothing", TOPICS, "Lead generation")).toBe("Lead generation");
    expect(topicForTerm("zzz nothing", TOPICS)).toBeUndefined();
  });
});

describe("fetchSearchDemand", () => {
  it("ranks terms seen in both sources and more expansions first, and counts failures", async () => {
    const fetcher = vi.fn(async (url: string | URL | Request) => {
      const link = new URL(String(url));
      const q = link.searchParams.get("q") ?? "";
      if (q.endsWith(" z")) throw new Error("timeout");
      if (q === "landlord taxes b") return reply("not json at all", true);
      const yt = link.searchParams.get("ds") === "yt";
      const out = ["quickbooks for landlords tutorial"];
      if (yt) out.push("youtube only rental video");
      if (!yt && q.startsWith("how to ")) out.push("how to collect rent");
      return reply([q, out, [], {}]);
    });
    const demand = await fetchSearchDemand(TOPICS, { fetcher: fetcher as unknown as typeof fetch, delayMs: 0, maxRequests: 120, now: () => new Date("2026-12-05T00:00:00Z") });
    expect(fetcher).toHaveBeenCalledTimes(120);
    expect(demand.at).toBe("2026-12-05T00:00:00.000Z");
    const [top] = demand.terms;
    expect(top).toMatchObject({ term: "quickbooks for landlords tutorial", google: true, youtube: true, hits: 120, topic: "QuickBooks" });
    const yt = demand.terms.find((t) => t.term === "youtube only rental video");
    expect(yt).toMatchObject({ google: false, youtube: true });
    expect(demand.terms.find((t) => t.term === "how to collect rent")?.topic).toBe("Cash & payments");
    expect(parseSearchDemand(JSON.parse(JSON.stringify(demand)))).toEqual(demand);
  });

  it("skips failed requests and keeps going", async () => {
    let n = 0;
    const fetcher = vi.fn(async () => {
      n += 1;
      if (n % 2) return reply(null, false);
      return reply(["q", ["rental income tax"]]);
    });
    const demand = await fetchSearchDemand(TOPICS, { fetcher: fetcher as unknown as typeof fetch, delayMs: 0, maxRequests: 10 });
    expect(demand.failed).toBe(5);
    expect(demand.terms[0]).toMatchObject({ term: "rental income tax", hits: 5 });
  });

  it("never runs more than 2 at a time", async () => {
    let live = 0;
    let peak = 0;
    const fetcher = vi.fn(async () => {
      live += 1;
      peak = Math.max(peak, live);
      await new Promise((resolve) => setTimeout(resolve, 2));
      live -= 1;
      return reply(["q", []]);
    });
    await fetchSearchDemand(TOPICS, { fetcher: fetcher as unknown as typeof fetch, delayMs: 0, maxRequests: 12, concurrency: 5 });
    expect(peak).toBe(2);
  });

  it("stops after 10 failures in a row (blocked or rate limited) and is not usable", async () => {
    const fetcher = vi.fn(async () => reply(null, false));
    const demand = await fetchSearchDemand(TOPICS, { fetcher: fetcher as unknown as typeof fetch, delayMs: 0 });
    expect(fetcher.mock.calls.length).toBeLessThanOrEqual(12);
    expect(demand).toMatchObject({ terms: [], incomplete: true, planned: MAX_REQUESTS });
    expect(demandUsable(demand)).toBe(false);
  });

  it("takes no new request after the deadline and returns what it has", async () => {
    const fetcher = vi.fn(async () => {
      await new Promise((resolve) => setTimeout(resolve, 15));
      return reply(["q", ["rental income tax"]]);
    });
    const demand = await fetchSearchDemand(TOPICS, { fetcher: fetcher as unknown as typeof fetch, delayMs: 0, deadlineMs: 40 });
    expect(fetcher.mock.calls.length).toBeLessThan(20);
    expect(demand.incomplete).toBe(true);
    expect(demand.terms[0]).toMatchObject({ term: "rental income tax" });
    expect(demandUsable(demand)).toBe(false);
  });

  it("is usable when most requests answered", async () => {
    const fetcher = vi.fn(async () => reply(["q", ["rental income tax"]]));
    const demand = await fetchSearchDemand(TOPICS, { fetcher: fetcher as unknown as typeof fetch, delayMs: 0, maxRequests: 20 });
    expect(demand).toMatchObject({ planned: 20, asked: 20, failed: 0 });
    expect(demand.incomplete).toBeUndefined();
    expect(demandUsable(demand)).toBe(true);
  });
});
