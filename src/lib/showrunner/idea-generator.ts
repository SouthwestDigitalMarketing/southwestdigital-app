import { z } from "zod";
import { askJson } from "./llm";
import { IDEA_PLAYLISTS, SHOW_GUIDANCE } from "./show-guidance";

/**
 * Spark phase, the idea generator (Tom, 2026-12-05: "an idea generator phase before the idea. It should draw from an
 * understanding of what we're trying to achieve with these videos, as well as an awareness of what has already been
 * built and how it all ties together"). Johnny reads the show's goal (show-guidance.ts) and a short list of what
 * exists (videos, plans, the series), and returns 5 ideas. Nothing is saved (Tom: no saved idea lists); the page keeps
 * them until Tom taps Use this, which writes one into the plan's brain dump.
 *
 * (src/lib/showrunner/ideas.ts is the older saved-ideas list; this file is separate on purpose.)
 */

export const IDEAS_PER_ASK = 5;
export const CATALOG_MAX = 60;

/** One thing that already exists, as the model sees it. */
export type CatalogItem = {
  title: string;
  /** "video" = ripley has it; "plan" = planned on SWapp, not filmed; "episode" = a $10K Month storyboard. */
  kind: "video" | "plan" | "episode";
  /** published, on YouTube (not public yet), in the works, planned, draft. */
  state: string;
  playlist?: string;
  /** One line: the brain dump, the episode question, or the start of the transcript. */
  summary?: string;
};

/**
 * The Map step's data as Spark's evidence (Tom, 2026-12-05): the channel's topics with how many videos cover them,
 * the topics people search for more than we cover (gaps), and the saved autocomplete terms. Built from map-data.ts by
 * the ideas route; missing until Map has refreshed the searches once.
 */
export type IdeasEvidence = {
  /** Channel topics with coverage. views is null when no video on it has a known number. */
  topics: { name: string; videos: number; views: number | null; demand: number }[];
  /** Topics sorted by gap (search share minus video share), with their strongest terms. */
  gaps: { topic: string; demand: number; videos: number; gap: number; terms: string[] }[];
  /** Every saved search term, strongest first (searches are checked against all of them; the model sees the top ones). */
  terms: { term: string; google: boolean; youtube: boolean; topic?: string }[];
  /** Videos on the channel map (titles and topics): "Sits next to" may name one of these too. */
  videos: { title: string; topics: string[] }[];
};

/** What the generator reads besides the guidance. */
export type IdeasInput = {
  catalog: CatalogItem[];
  /** This week's $10K Month wrap-up from ripley, when there is one. */
  week?: { title: string; question: string; hookNext: string } | null;
  /** The Series page's storyline headlines (real things that happened, from SWapp's numbers). */
  storylines?: string[];
  /** Idea titles already on screen; the next 5 must be different. */
  shown?: string[];
  /** Search and coverage data from Map; null or missing before the first refresh. */
  evidence?: IdeasEvidence | null;
  /** A channel topic Tom tapped "Spark ideas for this" on (checked with focusTopic by the caller); most ideas then fit it. */
  focus?: string | null;
};

export const SEARCHES_PER_IDEA = 4;
const TERMS_IN_PROMPT = 60;
const GAPS_IN_PROMPT = 6;
const MAP_VIDEOS_IN_PROMPT = 80;

const line = (max: number) => z.string().trim().min(1).max(max);

export const generatedIdeaSchema = z.object({
  title: line(100),
  angle: line(400),
  why: line(400),
  /** An existing video's title this builds on (must be in the catalog). */
  followsFrom: line(200).optional(),
  /** An existing video to point to at the end (must be in the catalog). */
  watchNext: line(200).optional(),
  playlist: z.enum(IDEA_PLAYLISTS),
  viewer: z.enum(["landlord", "bookkeeper"]),
  firstLine: line(300),
  /**
   * Why this idea, from real data: searches = saved autocomplete terms it answers (only terms that exist), gap = a
   * channel topic it fills, nextTo = an existing video title it sits next to. Missing on ideas made before Map.
   */
  evidence: z
    .object({
      searches: z.array(line(200)).max(SEARCHES_PER_IDEA),
      gap: line(80).optional(),
      nextTo: line(300).optional(),
    })
    .optional(),
});
export type GeneratedIdea = z.infer<typeof generatedIdeaSchema>;

const rawSchema = z.object({
  ideas: z.array(
    z.object({
      title: z.string(),
      angle: z.string(),
      why: z.string(),
      followsFrom: z.string(),
      watchNext: z.string(),
      playlist: z.string(),
      viewer: z.string(),
      firstLine: z.string(),
      evidence: z
        .object({ searches: z.array(z.string()).default([]), gap: z.string().default(""), nextTo: z.string().default("") })
        .optional(),
    }),
  ),
});

const str = { type: "string" } as const;
export const ideasJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["ideas"],
  properties: {
    ideas: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["title", "angle", "why", "followsFrom", "watchNext", "playlist", "viewer", "firstLine", "evidence"],
        properties: {
          title: str,
          angle: str,
          why: str,
          followsFrom: str,
          watchNext: str,
          playlist: { type: "string", enum: [...IDEA_PLAYLISTS] },
          viewer: { type: "string", enum: ["landlord", "bookkeeper"] },
          firstLine: str,
          evidence: {
            type: "object",
            additionalProperties: false,
            required: ["searches", "gap", "nextTo"],
            properties: { searches: { type: "array", items: str }, gap: str, nextTo: str },
          },
        },
      },
    },
  },
} as const;

export const IDEAS_GUIDANCE = `You are Johnny, the showrunner for Tom's YouTube channel. Tom is about to make a new video and wants ideas. Give him exactly ${IDEAS_PER_ASK} video ideas that move the show toward its goal and fit with what already exists.

${SHOW_GUIDANCE}

WHAT YOU GET (JSON): "made" lists what already exists: videos ripley has (published or not), videos planned but not filmed, and $10K Month storyboard episodes; each with a title, state, maybe a playlist and a one-line summary. "week" is this week's $10K Month wrap-up when there is one. "storylines" are real things that happened in the business this week. "alreadyShown" are idea titles Tom has seen; do not repeat them or their angle.
When Map has run you also get: "topics" (the channel's topics, how many videos cover each, and how many search hits each has), "gaps" (topics people search for more than the channel covers them, best first, each with its top searches), "searches" (real phrases people type into Google and YouTube, from autocomplete; G = Google, YT = YouTube, topic when known) and "channelVideos" (videos on the channel with their topics). When "focus" is set, Tom picked that topic: at least 3 of the ideas must be about it. Prefer ideas that answer real searches and fill a gap; never invent a search.

FOR EACH IDEA
- "title": under 50 characters, a strong specific position, honest, no clickbait.
- "angle": one or two sentences: what the video says or shows, and the question it answers.
- "why": one sentence on why this video now: what gap it fills, what it builds on, or how it moves the season.
- "followsFrom": the EXACT title of one item in "made" that this idea builds on or answers, or "" if none fits. Never make up a title.
- "watchNext": the EXACT title of one item in "made" (best a published one) to point to at the end, or "" if none fits. Never make up a title.
- "playlist": "Lessons" or "The $10K Month".
- "viewer": "landlord" or "bookkeeper" (mostly landlord).
- "firstLine": the cold-open sentence Tom says first, natural speech, that confirms the title at once.
- "evidence": {"searches": up to ${SEARCHES_PER_IDEA} EXACT phrases copied from "searches" that this video answers ([] if none or no searches given); "gap": the EXACT topic name from "gaps" this video fills, or ""; "nextTo": the EXACT title of one video in "channelVideos" or "made" that this video sits next to on the map, or ""}. Never make up a search, topic or title.

MIX: at least 2 "Lessons" ideas a landlord would search for, at least 1 "The $10K Month" idea from the real work (the week, storylines, speaking engagements, clients won, systems), and at least 1 idea that answers a question an existing video left open. Do not repeat a video that already exists; build on it instead.

Return only the requested JSON.`;

const norm = (value: string) => value.toLowerCase().replace(/[^a-z0-9$]+/g, " ").trim();

/** Index of real names by their loose form, first spelling kept. */
function indexOf(names: Iterable<string>): Map<string, string> {
  const out = new Map<string, string>();
  for (const name of names) {
    const key = norm(name);
    if (key && !out.has(key)) out.set(key, name);
  }
  return out;
}

/** The catalog title this names, matched loosely; undefined when it is not a real one. */
function realTitle(name: string, titles: Map<string, string>): string | undefined {
  const key = norm(name);
  return key ? titles.get(key) : undefined;
}

/**
 * The model's raw JSON as ideas: each one checked, "Builds on" and "Watch next" kept only when they name something
 * that really exists, repeats of titles on screen or in the catalog dropped. Throws a plain message when none fit.
 */
export function ideasResult(raw: string, input: IdeasInput): GeneratedIdea[] {
  let data: z.infer<typeof rawSchema>;
  try {
    data = rawSchema.parse(JSON.parse(raw));
  } catch {
    throw new Error("Johnny's ideas did not come back right. Try again.");
  }
  const titles = indexOf(input.catalog.map((item) => item.title));
  const evidence = input.evidence ?? null;
  const nextToTitles = indexOf([...(evidence?.videos ?? []).map((video) => video.title), ...input.catalog.map((item) => item.title)]);
  const searchTerms = indexOf((evidence?.terms ?? []).map((term) => term.term));
  // Only real gaps (searched for, and more than we cover) back a "Fills a gap in X" claim.
  const gapTopics = indexOf((evidence?.gaps ?? []).filter((gap) => gap.gap > 0 && gap.demand > 0).map((gap) => gap.topic));
  const taken = new Set([...(input.shown ?? []), ...input.catalog.map((item) => item.title)].map(norm));
  const ideas: GeneratedIdea[] = [];
  for (const idea of data.ideas) {
    const parsed = generatedIdeaSchema.safeParse({
      title: idea.title,
      angle: idea.angle,
      why: idea.why,
      followsFrom: realTitle(idea.followsFrom, titles),
      watchNext: realTitle(idea.watchNext, titles),
      playlist: idea.playlist,
      viewer: idea.viewer,
      firstLine: idea.firstLine,
      evidence: ideaEvidence(idea.evidence, searchTerms, gapTopics, nextToTitles),
    });
    if (!parsed.success) continue;
    const key = norm(parsed.data.title);
    if (taken.has(key)) continue;
    taken.add(key);
    ideas.push(parsed.data);
    if (ideas.length === IDEAS_PER_ASK) break;
  }
  if (ideas.length === 0) throw new Error("Johnny's ideas did not come back right. Try again.");
  return ideas;
}

/** The model's evidence kept only where it names real searches, a real topic and a real video. */
function ideaEvidence(
  raw: { searches: string[]; gap: string; nextTo: string } | undefined,
  searchTerms: Map<string, string>,
  gapTopics: Map<string, string>,
  nextToTitles: Map<string, string>,
): GeneratedIdea["evidence"] {
  if (!raw) return undefined;
  const searches = [...new Set(raw.searches.map((term) => realTitle(term, searchTerms)).filter((term): term is string => Boolean(term)))].slice(
    0,
    SEARCHES_PER_IDEA,
  );
  const gap = realTitle(raw.gap, gapTopics);
  const nextTo = realTitle(raw.nextTo, nextToTitles);
  if (!searches.length && !gap && !nextTo) return undefined;
  return { searches, ...(gap ? { gap } : {}), ...(nextTo ? { nextTo: nextTo.slice(0, 300) } : {}) };
}

/** focus as one of the channel's topic names (loosely matched), or null. */
export function focusTopic(focus: string | null | undefined, topics: string[]): string | null {
  if (!focus) return null;
  return realTitle(focus, indexOf(topics)) ?? null;
}

/** The compact JSON the model reads. */
export function ideasPayload(input: IdeasInput): string {
  const evidence = input.evidence ?? null;
  const focus = input.focus?.trim().slice(0, 80);
  return JSON.stringify({
    made: input.catalog.slice(0, CATALOG_MAX).map((item) => ({
      title: item.title.slice(0, 150),
      kind: item.kind,
      state: item.state,
      ...(item.playlist ? { playlist: item.playlist } : {}),
      ...(item.summary ? { summary: item.summary.replace(/\s+/g, " ").trim().slice(0, 200) } : {}),
    })),
    ...(input.week ? { week: input.week } : {}),
    ...(input.storylines?.length ? { storylines: input.storylines.slice(0, 8) } : {}),
    alreadyShown: (input.shown ?? []).slice(0, 50),
    ...(evidence
      ? {
          topics: evidence.topics.map((topic) => ({ name: topic.name, videos: topic.videos, searchHits: topic.demand, ...(topic.views !== null ? { views: topic.views } : {}) })),
          gaps: evidence.gaps
            .filter((gap) => gap.demand > 0)
            .slice(0, GAPS_IN_PROMPT)
            .map((gap) => ({ topic: gap.topic, videos: gap.videos, searchHits: gap.demand, topSearches: gap.terms.slice(0, 5) })),
          searches: evidence.terms.slice(0, TERMS_IN_PROMPT).map((term) => ({
            term: term.term,
            where: term.google && term.youtube ? "G+YT" : term.youtube ? "YT" : "G",
            ...(term.topic ? { topic: term.topic } : {}),
          })),
          channelVideos: evidence.videos.slice(0, MAP_VIDEOS_IN_PROMPT).map((video) => ({ title: video.title.slice(0, 150), topics: video.topics })),
        }
      : {}),
    ...(focus ? { focus } : {}),
  });
}

/** One call: Johnny's 5 ideas. Throws with a plain message on failure. */
export async function generateIdeas(input: IdeasInput, fetcher: typeof fetch = fetch): Promise<GeneratedIdea[]> {
  const { raw } = await askJson(
    { instructions: IDEAS_GUIDANCE, input: ideasPayload(input), schema: ideasJsonSchema, name: "video_ideas", maxTokens: 4000 },
    fetcher,
  );
  return ideasResult(raw, input);
}

/** What Use this writes into the plan's brain dump: the card as a paragraph Plan it can work from. */
export function ideaBrainDump(idea: GeneratedIdea): string {
  const lines = [
    `${idea.title}.`,
    idea.angle,
    `Why now: ${idea.why}`,
    `For: ${idea.viewer === "landlord" ? "a landlord or investor who needs a bookkeeper" : "a bookkeeper growing a firm"}. Playlist: ${idea.playlist}.`,
    `First line: "${idea.firstLine}"`,
    idea.followsFrom ? `Builds on our video "${idea.followsFrom}".` : "",
    idea.watchNext ? `At the end, point to "${idea.watchNext}" (watch next).` : "",
    idea.evidence?.searches.length ? `People search: ${idea.evidence.searches.map((term) => `"${term}"`).join(", ")}.` : "",
    idea.evidence?.gap ? `Fills a gap in ${idea.evidence.gap}.` : "",
    idea.evidence?.nextTo ? `Sits next to "${idea.evidence.nextTo}".` : "",
  ];
  return lines.filter(Boolean).join(" ").slice(0, 50000);
}
