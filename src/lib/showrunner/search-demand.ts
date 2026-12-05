import { z } from "zod";

/**
 * Search demand for the Map step and Spark's evidence (Tom, 2026-12-05): what people type into Google and YouTube
 * around the channel's topics, from the public autocomplete (signed out, no cookies: what an incognito window shows).
 * Refreshed about weekly; saved on ShowrunnerStudio.searchDemand. A term seen in more expansions, and in both Google
 * and YouTube, ranks higher. Nothing here is a search volume: hits only count how often autocomplete offered a term.
 */

export const searchTermSchema = z.object({
  term: z.string().min(1).max(200),
  google: z.boolean(),
  youtube: z.boolean(),
  /** How many of our expansions (seed + letter or question word, either source) suggested this term. */
  hits: z.number().int().min(0),
  /** The channel topic it fits best, by keywords; missing when none fits. */
  topic: z.string().min(1).max(80).optional(),
});
export type SearchTerm = z.infer<typeof searchTermSchema>;

export const searchDemandSchema = z.object({
  at: z.string(),
  seeds: z.array(z.string()),
  terms: z.array(searchTermSchema),
  /** Requests that failed or timed out (skipped). */
  failed: z.number().int().min(0),
  /** Requests planned and actually asked (missing on data saved before these were kept). */
  planned: z.number().int().min(0).optional(),
  asked: z.number().int().min(0).optional(),
  /** Stopped early (time limit or a run of failures), so some planned requests were never asked. */
  incomplete: z.boolean().optional(),
});
export type SearchDemand = z.infer<typeof searchDemandSchema>;

/** Stored JSON as search demand, or null when missing or not the right shape. */
export function parseSearchDemand(value: unknown): SearchDemand | null {
  const parsed = searchDemandSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

// ---- Seeds: short and editable -------------------------------------------------------------------------------

/** Landlord phrases asked for every refresh, whatever the topics. */
export const BASE_SEEDS = [
  "rental property bookkeeping",
  "quickbooks for landlords",
  "real estate bookkeeping",
  "landlord taxes",
  "rental income",
  "property management accounting",
];

/** A few landlord phrases per channel topic (topics not listed here only add their own name). */
export const TOPIC_SEEDS: Record<string, string[]> = {
  "AI & workflows": ["ai bookkeeping"],
  "Firm building": ["bookkeeping business"],
  "Office & growth": ["bookkeeping office"],
  Marketing: ["bookkeeping marketing"],
  "Lead generation": ["bookkeeping clients"],
  "Real-estate workflows": ["rental property expenses", "real estate accounting"],
  "Cash & payments": ["rent payments", "security deposit accounting"],
  QuickBooks: ["quickbooks rental property", "quickbooks online"],
};

/** Words that put a term under a topic (plus the words of the topic's own name). */
export const TOPIC_KEYWORDS: Record<string, string[]> = {
  "AI & workflows": ["ai", "chatgpt", "automation", "automate", "workflow", "software", "app"],
  "Firm building": ["business", "start", "starting", "firm", "career", "become", "salary", "certification", "pricing"],
  "Office & growth": ["office", "hire", "hiring", "grow", "growth", "team"],
  Marketing: ["marketing", "advertising", "ads", "seo", "social", "website", "google business"],
  "Lead generation": ["leads", "clients", "client", "customers", "prospects", "referrals"],
  "Real-estate workflows": [
    "rental", "landlord", "landlords", "real estate", "property", "properties", "tenant", "tenants", "investor",
    "schedule e", "depreciation", "taxes", "tax", "llc", "airbnb", "str", "property management",
  ],
  "Cash & payments": ["rent", "payment", "payments", "deposit", "deposits", "cash", "income", "receive", "collect", "bank"],
  QuickBooks: ["quickbooks", "qbo", "intuit", "reconcile", "reconciliation", "chart of accounts"],
};

export const QUESTION_PREFIXES = ["how to ", "how do i ", "why ", "can i ", "what is ", "best "];
const LETTERS = "abcdefghijklmnopqrstuvwxyz".split("");

export const MAX_REQUESTS = 300;
export const MAX_TERMS = 200;
const MAX_SEEDS = 24;

const seedForm = (value: string) => value.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

/** Base seeds, each topic's phrases and the topic names; deduped, with the topic each came from. */
export function seedsFor(topics: string[]): { seed: string; topic?: string }[] {
  const out: { seed: string; topic?: string }[] = [];
  const seen = new Set<string>();
  const add = (raw: string, topic?: string) => {
    const seed = seedForm(raw);
    if (!seed || seen.has(seed)) return;
    seen.add(seed);
    out.push({ seed, topic });
  };
  for (const seed of BASE_SEEDS) add(seed);
  for (const topic of topics) for (const seed of TOPIC_SEEDS[topic] ?? []) add(seed, topic);
  for (const topic of topics) add(topic, topic);
  return out.slice(0, MAX_SEEDS);
}

export type Source = "google" | "youtube";
export type SuggestRequest = { source: Source; query: string; seed: string; topic?: string };

/** Expansions in the order they are asked: the seed alone, then question words and letters taken in turn. */
export function expansionOrder(): string[] {
  const out = [""];
  for (let i = 0; i < Math.max(QUESTION_PREFIXES.length, LETTERS.length); i++) {
    if (QUESTION_PREFIXES[i]) out.push(QUESTION_PREFIXES[i]);
    out.push(` ${LETTERS[i]}`);
  }
  return out;
}

/**
 * Every request for one refresh, most useful first, capped: expansion by expansion across all seeds (so a cap cuts
 * the last letters, never whole seeds). Each query is asked of both sources.
 */
export function planRequests(seeds: { seed: string; topic?: string }[], max = MAX_REQUESTS): SuggestRequest[] {
  const out: SuggestRequest[] = [];
  for (const expansion of expansionOrder()) {
    for (const s of seeds) {
      const query = expansion.startsWith(" ") ? s.seed + expansion : expansion + s.seed;
      for (const source of ["google", "youtube"] as const) {
        if (out.length >= max) return out;
        out.push({ source, query, seed: s.seed, ...(s.topic ? { topic: s.topic } : {}) });
      }
    }
  }
  return out;
}

// ---- Fetching ------------------------------------------------------------------------------------------------

const USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0";

export function suggestUrl(source: Source, query: string): string {
  const params = new URLSearchParams({ client: "firefox", hl: "en", gl: "us", q: query });
  if (source === "youtube") params.set("ds", "yt");
  return `https://suggestqueries.google.com/complete/search?${params}`;
}

/** ["query", ["suggestion", ...], ...] */
const suggestSchema = z.tuple([z.string(), z.array(z.string())]).rest(z.unknown());

async function fetchSuggestions(request: SuggestRequest, fetcher: typeof fetch, timeoutMs: number): Promise<string[]> {
  const response = await fetcher(suggestUrl(request.source, request.query), {
    headers: { "User-Agent": USER_AGENT, Accept: "application/json, text/javascript, */*" },
    credentials: "omit",
    cache: "no-store",
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) throw new Error(`suggest ${response.status}`);
  const parsed = suggestSchema.parse(JSON.parse(await response.text()));
  return parsed[1];
}

// ---- Ranking and topics --------------------------------------------------------------------------------------

export const normTerm = (value: string) => value.toLowerCase().replace(/\s+/g, " ").trim();

const wordsOf = (value: string) => seedForm(value).split(" ").filter((word) => word.length > 2 || word === "ai");

/** The topic whose keywords match the term best; ties go to [fallback], then to list order. */
export function topicForTerm(term: string, topics: string[], fallback?: string): string | undefined {
  const text = ` ${seedForm(term)} `;
  let best: string | undefined;
  let bestScore = 0;
  for (const topic of topics) {
    const keywords = new Set([...(TOPIC_KEYWORDS[topic] ?? []).map(seedForm), ...wordsOf(topic)]);
    let score = 0;
    for (const keyword of keywords) if (keyword && text.includes(` ${keyword} `)) score += keyword.includes(" ") ? 2 : 1;
    if (score > bestScore || (score === bestScore && score > 0 && topic === fallback)) {
      best = topic;
      bestScore = score;
    }
  }
  if (best) return best;
  return fallback && topics.includes(fallback) ? fallback : undefined;
}

type Tally = { term: string; google: Set<string>; youtube: Set<string>; topics: Map<string, number> };

/** Rank tallied suggestions: hits, doubled when both sources offered it; top [MAX_TERMS]. */
export function rankTerms(tallies: Iterable<Tally>, topics: string[]): SearchTerm[] {
  const rows = [...tallies].map((tally) => {
    const hits = tally.google.size + tally.youtube.size;
    const both = tally.google.size > 0 && tally.youtube.size > 0;
    const seedTopic = [...tally.topics.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    const topic = topicForTerm(tally.term, topics, seedTopic);
    const term: SearchTerm = { term: tally.term, google: tally.google.size > 0, youtube: tally.youtube.size > 0, hits, ...(topic ? { topic } : {}) };
    return { term, score: hits * (both ? 2 : 1) };
  });
  rows.sort((a, b) => b.score - a.score || b.term.hits - a.term.hits || a.term.term.localeCompare(b.term.term));
  return rows.slice(0, MAX_TERMS).map((row) => row.term);
}

export type DemandOptions = {
  fetcher?: typeof fetch;
  /** Workers take no new request after this many ms (default 180 s); the result is partial and incomplete. */
  deadlineMs?: number;
  /** Stop after this many failures in a row (default 10): the source is down or rate limiting us. */
  maxConsecutiveFailures?: number;
  /** Pause each worker takes between requests (default 200 ms). */
  delayMs?: number;
  maxRequests?: number;
  concurrency?: number;
  timeoutMs?: number;
  now?: () => Date;
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export const DEMAND_DEADLINE_MS = 180_000;

/**
 * Whether a refresh found enough to replace the saved demand: some terms, and at least a quarter of the planned
 * requests answered. A blocked or rate-limited run (every request failing) is not usable.
 */
export function demandUsable(demand: SearchDemand): boolean {
  if (!demand.terms.length) return false;
  if (demand.planned === undefined || demand.asked === undefined) return true;
  const answered = demand.asked - demand.failed;
  return answered >= Math.max(1, Math.ceil(demand.planned / 4));
}

/**
 * One refresh: asks Google and YouTube autocomplete for every planned query, gently (2 at a time, a pause between
 * requests, at most 300, 5 s each, failures skipped), and returns the ranked terms with their topic. Stops taking new
 * requests at the deadline or after a run of failures, and then marks the result incomplete.
 */
export async function fetchSearchDemand(topics: string[], options: DemandOptions = {}): Promise<SearchDemand> {
  const fetcher = options.fetcher ?? fetch;
  const delayMs = options.delayMs ?? 200;
  const timeoutMs = options.timeoutMs ?? 5_000;
  const seeds = seedsFor(topics);
  const requests = planRequests(seeds, Math.min(options.maxRequests ?? MAX_REQUESTS, MAX_REQUESTS));
  const tallies = new Map<string, Tally>();
  const deadline = Date.now() + (options.deadlineMs ?? DEMAND_DEADLINE_MS);
  const maxRun = Math.max(1, options.maxConsecutiveFailures ?? 10);
  let failed = 0;
  let run = 0;
  let next = 0;
  let stopped = false;

  const worker = async () => {
    while (next < requests.length) {
      if (run >= maxRun || Date.now() >= deadline) {
        stopped = true;
        return;
      }
      const request = requests[next++];
      try {
        const expansion = `${request.source}:${request.query}`;
        for (const raw of await fetchSuggestions(request, fetcher, timeoutMs)) {
          const term = normTerm(raw).slice(0, 200);
          if (!term) continue;
          const tally = tallies.get(term) ?? { term, google: new Set<string>(), youtube: new Set<string>(), topics: new Map<string, number>() };
          tally[request.source].add(expansion);
          if (request.topic) tally.topics.set(request.topic, (tally.topics.get(request.topic) ?? 0) + 1);
          tallies.set(term, tally);
        }
        run = 0;
      } catch {
        failed += 1;
        run += 1;
      }
      if (next < requests.length && delayMs > 0) await sleep(delayMs + Math.floor(Math.random() * 50));
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(options.concurrency ?? 2, 2)) }, worker));

  return {
    at: (options.now?.() ?? new Date()).toISOString(),
    seeds: seeds.map((s) => s.seed),
    terms: rankTerms(tallies.values(), topics),
    failed,
    planned: requests.length,
    asked: next,
    ...(stopped && next < requests.length ? { incomplete: true } : {}),
  };
}
