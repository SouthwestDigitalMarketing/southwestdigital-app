import { z } from "zod";
import { askJson } from "./llm";
import { IDEA_PLAYLISTS, SHOW_GUIDANCE } from "./show-guidance";

/**
 * Ideas phase, the idea generator (Tom, 2026-12-05: "an idea generator phase before the idea. It should draw from an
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

/** What the generator reads besides the guidance. */
export type IdeasInput = {
  catalog: CatalogItem[];
  /** This week's $10K Month wrap-up from ripley, when there is one. */
  week?: { title: string; question: string; hookNext: string } | null;
  /** The Series page's storyline headlines (real things that happened, from SWapp's numbers). */
  storylines?: string[];
  /** Idea titles already on screen; the next 5 must be different. */
  shown?: string[];
};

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
        required: ["title", "angle", "why", "followsFrom", "watchNext", "playlist", "viewer", "firstLine"],
        properties: {
          title: str,
          angle: str,
          why: str,
          followsFrom: str,
          watchNext: str,
          playlist: { type: "string", enum: [...IDEA_PLAYLISTS] },
          viewer: { type: "string", enum: ["landlord", "bookkeeper"] },
          firstLine: str,
        },
      },
    },
  },
} as const;

export const IDEAS_GUIDANCE = `You are Johnny, the showrunner for Tom's YouTube channel. Tom is about to make a new video and wants ideas. Give him exactly ${IDEAS_PER_ASK} video ideas that move the show toward its goal and fit with what already exists.

${SHOW_GUIDANCE}

WHAT YOU GET (JSON): "made" lists what already exists: videos ripley has (published or not), videos planned but not filmed, and $10K Month storyboard episodes; each with a title, state, maybe a playlist and a one-line summary. "week" is this week's $10K Month wrap-up when there is one. "storylines" are real things that happened in the business this week. "alreadyShown" are idea titles Tom has seen; do not repeat them or their angle.

FOR EACH IDEA
- "title": under 50 characters, a strong specific position, honest, no clickbait.
- "angle": one or two sentences: what the video says or shows, and the question it answers.
- "why": one sentence on why this video now: what gap it fills, what it builds on, or how it moves the season.
- "followsFrom": the EXACT title of one item in "made" that this idea builds on or answers, or "" if none fits. Never make up a title.
- "watchNext": the EXACT title of one item in "made" (best a published one) to point to at the end, or "" if none fits. Never make up a title.
- "playlist": "Lessons" or "The $10K Month".
- "viewer": "landlord" or "bookkeeper" (mostly landlord).
- "firstLine": the cold-open sentence Tom says first, natural speech, that confirms the title at once.

MIX: at least 2 "Lessons" ideas a landlord would search for, at least 1 "The $10K Month" idea from the real work (the week, storylines, speaking engagements, clients won, systems), and at least 1 idea that answers a question an existing video left open. Do not repeat a video that already exists; build on it instead.

Return only the requested JSON.`;

const norm = (value: string) => value.toLowerCase().replace(/[^a-z0-9$]+/g, " ").trim();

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
  const titles = new Map<string, string>();
  for (const item of input.catalog) {
    const key = norm(item.title);
    if (key && !titles.has(key)) titles.set(key, item.title);
  }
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

/** The compact JSON the model reads. */
export function ideasPayload(input: IdeasInput): string {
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
  ];
  return lines.filter(Boolean).join(" ").slice(0, 50000);
}
