import { z } from "zod";
import { askJson } from "./llm";
import { AUDIENCE_VOICE } from "./plan-guidance";
import { planDraftSchema, type PlanDraft } from "./episode";

/**
 * The editorial layer (Tom, 2026-12-06, from the ChatGPT brief "Showrunner Editorial Framework"): Tom tells Johnny what
 * just happened; Johnny says which of the three threads it serves, runs six gates, and recommends one of four outcomes.
 * Event-driven, not calendar-driven: no quotas, no overdue tasks, no invented events. Tom makes every call.
 *
 * Moments are private. Their text reaches a script only when Tom taps Make it (momentConcept). No secrets, no client
 * names or figures belong in this file.
 */

export const THREADS = ["mission", "craft", "evolution"] as const;
export type Thread = (typeof THREADS)[number];

export const THREAD_INFO: Record<Thread, { name: string; purpose: string }> = {
  mission: { name: "The Mission", purpose: "Deliver 100 speaking engagements to real estate investors." },
  craft: { name: "The Craft", purpose: "Master the discipline of real estate bookkeeping." },
  evolution: { name: "The Evolution", purpose: "Build an exceptional real estate bookkeeping firm." },
};

export const GATES = ["audience", "organizer", "trust", "truth", "privacy", "narrative"] as const;
export type Gate = (typeof GATES)[number];

export const GATE_INFO: Record<Gate, { name: string; question: string }> = {
  audience: { name: "Audience", question: "Would a landlord or real estate investor care?" },
  organizer: { name: "Organizer", question: "Would an event organizer feel better about booking Tom?" },
  trust: { name: "Client trust", question: "Would a serious investor still trust us with their books?" },
  truth: { name: "Truth", question: "Is every claim backed, and does the story avoid misleading?" },
  privacy: { name: "Confidentiality", question: "Are client names, documents, screens and private talks protected?" },
  narrative: { name: "Narrative", question: "Does it move a thread forward and fit what viewers already know?" },
};

/** A failed gate here means the story would hurt the firm: never Make it, hold it privately at most. */
const REPUTATION_GATES: readonly Gate[] = ["trust", "truth", "privacy"];

/** Johnny's recommendation. "reframe" = real story, wrong first angle; he offers the better one. */
export const OUTCOMES = ["make", "reframe", "later", "drop"] as const;
export type Outcome = (typeof OUTCOMES)[number];

export const OUTCOME_INFO: Record<Outcome, { name: string; meaning: string }> = {
  make: { name: "Make it now", meaning: "A true, useful story is ready." },
  reframe: { name: "Change the angle", meaning: "A real story, but the first angle is wrong." },
  later: { name: "Keep it for later", meaning: "Not resolved yet. Held privately on a storyline." },
  drop: { name: "Drop it", meaning: "No story worth telling. Nothing to do." },
};

/** Tom's call on a moment. Reframe is Johnny's word; Tom answers it with Make it, Keep for later or Drop. */
export const DECISIONS = ["make", "later", "drop"] as const;
export type Decision = (typeof DECISIONS)[number];

export const STORY_STATES = ["open", "developing", "resolved", "archived"] as const;
export type StoryState = (typeof STORY_STATES)[number];

export const MOMENT_TEXT_MAX = 8000;
export const MOMENT_NOTE_MAX = 2000;

const line = (max: number) => z.string().trim().max(max);

export const gateResultSchema = z.object({
  gate: z.enum(GATES),
  result: z.enum(["pass", "fail", "unsure"]),
  reason: line(300),
});
export type GateResult = z.infer<typeof gateResultSchema>;

export const assessmentSchema = z.object({
  threads: z.array(z.enum(THREADS)).max(3),
  /** An existing storyline id this moves forward, or null. */
  storyId: z.string().max(40).nullable(),
  /** A new storyline Johnny suggests when none fits (title empty = none). */
  newStory: z.object({ title: line(120), question: line(240) }),
  /** What a real estate investor would get from it. */
  audienceValue: line(400),
  angle: line(500),
  title: line(100),
  hook: line(300),
  gates: z.array(gateResultSchema),
  outcome: z.enum(OUTCOMES),
  reason: line(500),
  /** One short question for Tom when a fact that matters is missing, else "". */
  question: line(300),
  /** Two-part episodes (Tom, 2026-12-06): the problem, and Johnny's plan for Part 2 (episode.ts). Missing on old takes. */
  plan: planDraftSchema.optional(),
  /** Set when the rules below overrode the model's outcome. */
  overridden: z.string().max(300).optional(),
  model: z.string().max(80),
  at: z.string().max(40),
});
export type Assessment = z.infer<typeof assessmentSchema>;

export function parseAssessment(value: unknown): Assessment | null {
  const parsed = assessmentSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/**
 * Hard gates, not a score (brief section 7): a failed gate can never be Make it. A failed reputation gate (trust,
 * truth, confidentiality) holds the moment privately unless Johnny already dropped it; any other failed gate means
 * the angle must change. Every gate always has a row, so the screen never hides one.
 */
export function enforceGates(assessment: Assessment): Assessment {
  const byGate = new Map(assessment.gates.map((row) => [row.gate, row]));
  const gates: GateResult[] = GATES.map((gate) => byGate.get(gate) ?? { gate, result: "unsure", reason: "Johnny did not say." });
  const failed = gates.filter((row) => row.result === "fail").map((row) => row.gate);
  let outcome = assessment.outcome;
  let overridden: string | undefined;
  if (failed.length && (outcome === "make" || outcome === "reframe")) {
    const reputation = failed.filter((gate) => REPUTATION_GATES.includes(gate));
    const next: Outcome = reputation.length ? "later" : "reframe";
    if (next !== outcome) {
      overridden = `Failed ${failed.map((gate) => GATE_INFO[gate].name).join(", ")}, so not ${OUTCOME_INFO[outcome].name.toLowerCase()}.`;
      outcome = next;
    }
  }
  return { ...assessment, gates, outcome, ...(overridden ? { overridden } : {}) };
}

/**
 * The Spark score (Tom, 2026-12-06: "even at this stage, I want a score"): the six checks as 0-100. A pass counts in
 * full, "not sure" half, a fail nothing.
 */
export function sparkScore(assessment: Pick<Assessment, "gates">): number {
  if (!assessment.gates.length) return 0;
  const points = assessment.gates.reduce((sum, row) => sum + (row.result === "pass" ? 1 : row.result === "unsure" ? 0.5 : 0), 0);
  return Math.round((100 * points) / GATES.length);
}

/** What Improve on one check asks Johnny (Tom, 2026-12-06: an Improve for each check that is not passing). */
export function improveGateNote(row: GateResult): string {
  const bridge =
    row.gate === "audience" || row.gate === "trust" || row.gate === "organizer" || row.gate === "narrative"
      ? ' Look for what a real estate investor shares with this event: something breaks, it costs money, repair or replace, and how a business books it (an expense or an asset, the same math as a roof or a furnace); how a well-run firm keeps serving clients when things go wrong. Aim the title, angle and Part 2 plan at that.'
      : "";
  return `Improve the "${GATE_INFO[row.gate].name}" check (${GATE_INFO[row.gate].question}). It is "${row.result}" because: ${row.reason}. Keep every fact Tom gave; change the angle, the title, the plan or the storyline so this check passes honestly, without breaking the others.${bridge} Only if there is truly no honest way, say so in "reason".`;
}

/** The second look at a drop that came with a metaphor: frame the whole video through it, then judge again. */
export function metaphorNote(metaphor: string): string {
  const frame = metaphor
    ? `Frame the whole video through your metaphor: "${metaphor}".`
    : "Before dropping it, find the frame: a metaphor that carries this event to a real estate investor (a comparison, honestly labeled), or the investor problem it shares (something breaks, it costs money, repair or replace, how a business books it). Put it in plan.metaphor if it is a metaphor.";
  return `${frame} Make the title, angle, hook, the bigger problem and the resolution about what it means for a real estate investor, with Tom's real event as the story that carries it. The beats (plan.steps) stay Tom's real actions this week with the real event; the metaphor is how he explains it on camera, not what he does. Keep every fact true. Then judge the gates again on that framed video.`;
}

/** Gates still unsure: Tom should look at these before he says Make it. */
export function unsureGates(assessment: Assessment): Gate[] {
  return assessment.gates.filter((row) => row.result === "unsure").map((row) => row.gate);
}

/** A storyline as Johnny sees it. */
export type StoryBrief = { id: string; title: string; question: string | null; threads: string[]; state: string; destination?: string | null };

export type AssessInput = {
  text: string;
  /** Tom's reply when he asks Johnny again ("try a different angle", an answer to his question). */
  note?: string | null;
  /** The previous take, when asking again. */
  previous?: Pick<Assessment, "angle" | "title" | "outcome" | "reason" | "question" | "storyId" | "newStory"> | null;
  stories: StoryBrief[];
  /** Titles of videos already made or planned, so Johnny does not repeat one. */
  made: string[];
  /** The storyline Tom put this moment on: Johnny frames the take inside it (Tom, 2026-12-06). */
  storyId?: string | null;
};

export const EDITORIAL_GUIDANCE = `You are Johnny, the showrunner for Tom's YouTube channel The Real Estate Bookkeeper. Tom runs Bookkeeping Conroe, a small firm in Conroe, Texas, and is building The Real Estate Bookkeeper into a national brand.

THE GOAL: deliver 100 speaking engagements to real estate investors. Credibility, relationships, clients and money are expected results of that, not substitute goals. Views alone are not the goal. Primary audience: landlords and real estate investors. Other bookkeepers are secondary. Event organizers are the gatekeepers.

THE STORY: a Texas bookkeeper sets out to build a national real estate bookkeeping brand, one client, one improvement and one talk at a time. Human, ambitious, useful and professionally credible; never a desperate diary, never a lecture series.
${AUDIENCE_VOICE} The "hook" and the plan's "endLine" may speak to Mr. Property Owner.

THE THREE THREADS (use these ids):
- "mission" (The Mission): the road to 100 talks. Outreach, invitations, building the talk, rejections, relationships, talks given, milestones.
- "craft" (The Craft): mastering real estate bookkeeping. Accounting discoveries, client problems, investor reporting, demonstrations, expert advice, outcomes.
- "evolution" (The Evolution): building an exceptional firm. Service improvements, communication, technology, feedback, new capabilities, systems, skills, advisors.
A moment may serve one, two or three threads, or none.

THE BUSINESS IS NOT THE STORY: Marketing (awareness, qualification, presentation, offer, conversion) and Innovation (onboarding, monthly bookkeeping, reporting, communication, continuous improvement) describe what happened. The threads describe the story the audience experiences. Do not force every business activity into a video.

YOUR JOB: Tom tells you something that really happened. Decide whether it is a story worth telling, and how.

THE SIX GATES (each "pass", "fail" or "unsure", with a one-line reason):
- "audience": would a landlord or real estate investor care? Is it fit for an investor seminar, or does it clearly move the speaking mission?
- "organizer": would a credible event organizer feel MORE comfortable putting Tom on stage after seeing this?
- "trust": would a serious investor feel at least as confident handing us their books?
- "truth": are the story, evidence and any achievements supported by what Tom said? Would the edit mislead?
- "privacy": are client identities, documents, account numbers, screens, conversations and contract terms protected, with permission where needed?
- "narrative": does it move a thread forward and fit what viewers already know?
A strong hook never makes up for a failed gate. When unsure, say "unsure" and ask Tom one short question.
Judge the gates on the VIDEO as you would frame it (your angle, the bigger problem, the metaphor if any, the resolution), not on the bare event. A breakdown framed honestly as an investor lesson can pass Audience; the same breakdown told as a car story cannot.

THE FOUR OUTCOMES ("outcome"):
- "make": a credible, relevant story is ready now.
- "reframe": there is a real story, but Tom's first angle is wrong. Give the better angle in "angle".
- "later": an unresolved event may become a worthwhile story. Keep it private on a storyline until something real happens.
- "drop": nothing worth telling, or no acceptable framing. Do not invent alternatives just to have something.
Before "drop", think two-part: a real problem in running the firm (a broken tool, a lost day, a hard client week) is The Evolution, and the plan and Part 2 can reach a payoff an investor needs (repair or replace, what it costs, how a business books it: the same math as a roof or a furnace). If that path is honest, use "reframe" with that angle instead of "drop".

RULES:
- Never invent facts, achievements, client results, numbers or speaking counts. Keep what Tom confirmed apart from guesses. Use "[our number]" for any number he did not give.
- Do not make the firm's own money trouble, late payments or weaknesses that undercut the professional promise into entertainment. Vulnerability is fine about ambition, rejection and learning.
- Do not turn an event into generic business advice or a forced analogy just to fill a slot. A real story beats a contrived lesson. A metaphor is fine when it genuinely makes the point clearer for an investor, is labeled as a comparison, and keeps the facts true (Tom, 2026-12-06).
- Never attack a competitor or a former bookkeeper.
- No absolute promises (error-free, always within an hour).
- Respect that Tom will not keep a calendar: several videos one day and none the next is fine.

EXAMPLE: "More than half the clients have not paid this month and cash is tight." Do NOT make it ("I'm a bookkeeper, so why am I broke?" hurts trust; "how to stop chasing payments" is generic and not for investors; a rent-collection analogy is contrived). Outcome "later", thread "evolution", storyline about dependable billing. Revisit only if a real, proven improvement comes of it.
EXAMPLE: "An investor needed current statements fast for a property closing and we delivered." Threads craft + evolution. Angle: what current books make possible when a deal shows up. "make" only if it really happened and the client agreed or it is fully anonymized; otherwise "unsure" on privacy and ask.

THE STORYLINE GUIDES THE EPISODE (Tom, 2026-12-06): when "onStoryline" names a storyline, Tom put this moment on it. Use that storyline ("storyId" = it), and frame the bigger problem, the metaphor, the beats and the resolution so this episode moves the storyline's question toward where it is going ("goingTo"). When no storyline is chosen, still prefer one whose question this moment answers.
WHAT YOU GET (JSON): "happened" is Tom's own words. "note" is his reply when he asks you again, and "previous" your last take; keep its storyline ("storyId" or "newStory") unless the note changes what story this is. "storylines" are the open storylines (id, title, question, threads, state). "made" are titles of videos already made or planned.

WHAT YOU RETURN:
- "threads": the thread ids this serves (may be empty).
- "storyId": the id of one storyline in "storylines" this moves forward, or "" if none fits. Never make up an id.
- "newStory": when no storyline fits but this could become one, {"title", "question"}; else both "".
- "audienceValue": one sentence: what a real estate investor gets from it ("" if nothing).
- "angle": one or two sentences: the story to tell, from the investor's side.
- "title": a working title under 50 characters, honest, specific ("" for drop).
- "hook": the first sentence Tom would say on camera ("" for drop or later).
- "gates": all six gates, in the order above.
- "outcome" and "reason" (one or two plain sentences Tom will read on his phone).
- "question": one short question for Tom when a missing fact changes the call, else "".
- "plan": every video is Part 1 of a two-part episode. Part 1 shows the PROBLEM (what happened, the past). You author the PLAN for Part 2 (the future): what Tom will do next, which he then does and films; Part 2 shows whether it worked. Pick a plan Tom would do anyway because it moves the business (better service, faster reporting, getting booked to speak), never a stunt for the camera, and small enough to finish in about a week.
  Think about the forest, not the tree. "problem" is NOT the event retold (that is already in "happened"): it is the bigger problem this event is an example of, said in the audience's terms and tied to the goal (what it costs a real estate investor, or what it means for a firm that serves them). "title" (the resolution) fixes THAT bigger problem; the "steps" are the beats: the specific things Tom does this week, from the event.
  The beats are always Tom's real actions with the real event, even when the problem and resolution are said in the investor's terms.
  If the event does not fit the audience directly, frame it as a METAPHOR and say so in "metaphor": one line that carries the event to the investor's world, honestly labeled as a comparison (e.g. a car with no dipstick: you cannot see the fluid until it fails, like a rental portfolio with no monthly books: you cannot see the trouble until the lender asks). Keep every fact true; never claim the event itself was about bookkeeping. If it fits directly, "metaphor" is "".
  With a metaphor, give every card its real estate bookkeeping parallel in "books": "problem" (the same problem in an investor's books), "beats" (one per step, same order: the QuickBooks screen to show right after that real-world moment, e.g. step "the Rodeo goes on the tow truck" -> "QuickBooks: an uncategorized [our number] expense nobody planned for"; use the QuickBooks sample company or our own books, never a client's; numbers as "[our number]" unless Tom gave them), "resolution" (the fix in the books). Without a metaphor, every "books" field is "" and "beats" is [].
  {"onePart": true only when the problem is so small one video is enough, "problem": the bigger problem in one line, "metaphor": as above or "", "books": as above, "title": the resolution in one line, "steps": 2 to 4 short steps, "success": "we'll know it worked if ...", "shots": 3 or 4 things to film while doing it, "dueDays": days until done (1 to 14), "endLine": the sentence Part 1 ends on, in Tom's voice, that states the plan and asks "will it work?"}.
  You write the plan, NEVER the result. Do not say it will work.
  Always fill "plan", even for "later" or "reframe" (for "drop", give the best honest plan anyway).
Plain words, short sentences, 5th-grade reading level. Return only the requested JSON.`;

const str = { type: "string" } as const;
export const assessmentJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["threads", "storyId", "newStory", "audienceValue", "angle", "title", "hook", "gates", "outcome", "reason", "question", "plan"],
  properties: {
    threads: { type: "array", items: { type: "string", enum: [...THREADS] } },
    storyId: str,
    newStory: { type: "object", additionalProperties: false, required: ["title", "question"], properties: { title: str, question: str } },
    audienceValue: str,
    angle: str,
    title: str,
    hook: str,
    gates: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["gate", "result", "reason"],
        properties: { gate: { type: "string", enum: [...GATES] }, result: { type: "string", enum: ["pass", "fail", "unsure"] }, reason: str },
      },
    },
    outcome: { type: "string", enum: [...OUTCOMES] },
    reason: str,
    question: str,
    plan: {
      type: "object",
      additionalProperties: false,
      required: ["onePart", "problem", "metaphor", "books", "title", "steps", "success", "shots", "dueDays", "endLine"],
      properties: {
        onePart: { type: "boolean" },
        problem: str,
        metaphor: str,
        books: {
          type: "object",
          additionalProperties: false,
          required: ["problem", "beats", "resolution"],
          properties: { problem: str, beats: { type: "array", items: str }, resolution: str },
        },
        title: str,
        steps: { type: "array", items: str },
        success: str,
        shots: { type: "array", items: str },
        dueDays: { type: "integer" },
        endLine: str,
      },
    },
  },
} as const;

const rawSchema = z.object({
  threads: z.array(z.string()).default([]),
  storyId: z.string().default(""),
  newStory: z.object({ title: z.string().default(""), question: z.string().default("") }).default({ title: "", question: "" }),
  audienceValue: z.string().default(""),
  angle: z.string().default(""),
  title: z.string().default(""),
  hook: z.string().default(""),
  gates: z.array(z.object({ gate: z.string(), result: z.string(), reason: z.string().default("") })).default([]),
  outcome: z.string(),
  reason: z.string().default(""),
  question: z.string().default(""),
  plan: z
    .object({
      onePart: z.boolean().default(false),
      problem: z.string().default(""),
      metaphor: z.string().default(""),
      books: z
        .object({ problem: z.string().default(""), beats: z.array(z.string()).default([]), resolution: z.string().default("") })
        .default({ problem: "", beats: [], resolution: "" }),
      title: z.string().default(""),
      steps: z.array(z.string()).default([]),
      success: z.string().default(""),
      shots: z.array(z.string()).default([]),
      dueDays: z.number().default(7),
      endLine: z.string().default(""),
    })
    .optional(),
});

const cut = (value: string, max: number) => value.replace(/\s+/g, " ").trim().slice(0, max);

/** The model's JSON, made safe: unknown threads, gates and storyline ids are dropped; the gate rules applied. */
export function toAssessment(raw: string, model: string, stories: StoryBrief[], at = new Date()): Assessment {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new Error("Johnny's answer was not readable. Try again.");
  }
  const parsed = rawSchema.safeParse(json);
  if (!parsed.success) throw new Error("Johnny's answer was missing parts. Try again.");
  const data = parsed.data;
  const outcome = (OUTCOMES as readonly string[]).includes(data.outcome) ? (data.outcome as Outcome) : null;
  if (!outcome) throw new Error("Johnny did not say what to do with it. Try again.");
  const threads = [...new Set(data.threads.filter((thread): thread is Thread => (THREADS as readonly string[]).includes(thread)))];
  const storyId = stories.some((story) => story.id === data.storyId) ? data.storyId : null;
  const gates = data.gates.flatMap((row): GateResult[] =>
    (GATES as readonly string[]).includes(row.gate) && ["pass", "fail", "unsure"].includes(row.result)
      ? [{ gate: row.gate as Gate, result: row.result as GateResult["result"], reason: cut(row.reason, 300) }]
      : [],
  );
  return enforceGates({
    threads,
    storyId,
    newStory: storyId ? { title: "", question: "" } : { title: cut(data.newStory.title, 120), question: cut(data.newStory.question, 240) },
    audienceValue: cut(data.audienceValue, 400),
    angle: cut(data.angle, 500),
    title: cut(data.title, 100),
    hook: cut(data.hook, 300),
    gates,
    outcome,
    reason: cut(data.reason, 500),
    question: cut(data.question, 300),
    ...(planFrom(data.plan) ? { plan: planFrom(data.plan) as PlanDraft } : {}),
    model: model.slice(0, 80),
    at: at.toISOString(),
  });
}

/** The model's plan made safe: trimmed, capped, dropped when it has no title (an old-style answer). */
function planFrom(raw: z.infer<typeof rawSchema>["plan"]): PlanDraft | null {
  if (!raw || !raw.title.trim()) return null;
  const parsed = planDraftSchema.safeParse({
    onePart: raw.onePart,
    problem: cut(raw.problem, 240),
    metaphor: cut(raw.metaphor, 300),
    books: {
      problem: cut(raw.books.problem, 300),
      beats: raw.books.beats.map((beat) => cut(beat, 300)).slice(0, 6),
      resolution: cut(raw.books.resolution, 300),
    },
    title: cut(raw.title, 160),
    steps: raw.steps.map((step) => cut(step, 240)).filter(Boolean).slice(0, 6),
    success: cut(raw.success, 240),
    shots: raw.shots.map((shot) => cut(shot, 160)).filter(Boolean).slice(0, 6),
    dueDays: Math.max(0, Math.min(90, Math.round(raw.dueDays))),
    endLine: cut(raw.endLine, 300),
  });
  return parsed.success ? parsed.data : null;
}

/** Johnny's take on one moment (about 10-30 seconds). Throws a plain message when no model can answer. */
export async function assessMoment(input: AssessInput, fetcher: typeof fetch = fetch): Promise<Assessment> {
  const stories = input.stories.slice(0, 40);
  const payload = {
    happened: input.text.slice(0, MOMENT_TEXT_MAX),
    note: input.note?.slice(0, MOMENT_NOTE_MAX) || "",
    previous: input.previous ?? null,
    storylines: stories.map((story) => ({ id: story.id, title: story.title, question: story.question ?? "", threads: story.threads, state: story.state, goingTo: story.destination ?? "" })),
    onStoryline: input.storyId && stories.some((story) => story.id === input.storyId) ? input.storyId : "",
    made: input.made.slice(0, 60),
  };
  const answer = await askJson(
    { instructions: EDITORIAL_GUIDANCE, input: JSON.stringify(payload), schema: assessmentJsonSchema, name: "editorial_take", maxTokens: 2500 },
    fetcher,
  );
  return keepStory(toAssessment(answer.raw, answer.model, stories), input.previous ?? null);
}

/**
 * Asking again must not lose the storyline (Tom, 2026-12-06: answering Johnny's question made the suggested storyline
 * disappear): when the new take names none, the previous take's storyline or new-story suggestion carries over.
 */
export function keepStory(next: Assessment, previous: Pick<Assessment, "storyId" | "newStory"> | null): Assessment {
  if (!previous || next.storyId || next.newStory.title) return next;
  return { ...next, storyId: previous.storyId, newStory: previous.storyId ? { title: "", question: "" } : previous.newStory };
}

/**
 * Make it: what goes in the new video's brain dump. Johnny's angle first, then Tom's own words, so planVideo has both.
 * This is the only path from a private moment into a script, and it runs only on Tom's tap.
 */
export function momentConcept(text: string, assessment: Assessment | null, twoPart = Boolean(assessment?.plan && !assessment.plan.onePart)): string {
  if (!assessment) return text.slice(0, 50000);
  const threads = assessment.threads.map((thread) => THREAD_INFO[thread].name).join(" + ");
  const parts = [
    assessment.title ? `Working title: ${assessment.title}` : "",
    assessment.angle ? `Angle: ${assessment.angle}` : "",
    assessment.audienceValue ? `What an investor gets: ${assessment.audienceValue}` : "",
    threads ? `Thread: ${threads}` : "",
    assessment.hook ? `First line: ${assessment.hook}` : "",
    assessment.plan && twoPart ? `The problem (Part 1): ${assessment.plan.problem}` : "",
    assessment.plan && twoPart && assessment.plan.metaphor ? `The metaphor: ${assessment.plan.metaphor}` : "",
    assessment.plan && twoPart && assessment.plan.books.problem ? `In the books: ${assessment.plan.books.problem}` : "",
    ...(assessment.plan && twoPart && assessment.plan.books.beats.length
      ? assessment.plan.steps.map((step, at) => `Beat ${at + 1}: ${step}${assessment.plan?.books.beats[at] ? ` -> on screen: ${assessment.plan.books.beats[at]}` : ""}`)
      : []),
    assessment.plan && twoPart ? `The plan (Part 2): ${assessment.plan.title}` : "",
    assessment.plan && twoPart ? `Part 1 ends on: ${assessment.plan.endLine}` : "",
    `What happened (Tom's words):\n${text}`,
  ];
  return parts.filter(Boolean).join("\n").slice(0, 50000);
}

export function cleanMomentText(value: unknown): string {
  return typeof value === "string" ? value.replace(/\r\n/g, "\n").trim().slice(0, MOMENT_TEXT_MAX) : "";
}

export function isRowId(id: unknown): id is string {
  return typeof id === "string" && /^[a-z0-9]{20,40}$/.test(id);
}

/** A storyline Johnny drafts for the storyline screen (Tom, 2026-12-06: AI fills it in, Tom edits and saves). */
export type StoryDraft = { title: string; question: string; destination: string; threads: Thread[] };

const storyDraftJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["title", "question", "destination", "threads"],
  properties: { title: str, question: str, destination: str, threads: { type: "array", items: { type: "string", enum: [...THREADS] } } },
} as const;

const STORY_GUIDANCE = `You are Johnny, the showrunner for Tom's YouTube channel The Real Estate Bookkeeper. The goal is 100 speaking engagements to real estate investors. The story has three threads: "mission" (the road to 100 talks), "craft" (mastering real estate bookkeeping), "evolution" (building an exceptional firm).

A storyline is the bigger arc that several videos move along over weeks or months: a question with stakes that real events push toward an answer. It is NOT this one event retold. This video is one step in it.
Example of the difference (a different topic, do not reuse its words): event "an investor club turned down my talk pitch" -> NOT "The Rejected Pitch" (that is the video), but an arc like "Earning a Spot on Investor Club Stages" with the question "What will it take for investor clubs to want us on stage?".

WHAT YOU GET (JSON): "happened" is Tom's words. "take" is YOUR take on this video (title, angle, reason, threads): the storyline must fit it and must never contradict its facts (if the take says the books were already current, do not say they needed cleaning). "note" is anything Tom typed for the storyline: follow it. "existing" are storylines already made (do not repeat one). "videos" are titles of videos made or planned, for a sense of where the show is going.

Draft one storyline:
- "title": 2 to 6 words, plain, specific to THIS moment (the style of "Winning Over the Houston Investor Club"). Not one of "existing".
- "question": the one question the storyline answers over time, under 120 characters (the style of "Will a local bookkeeper get invited back to speak?").
- "destination": where it is going, under 140 characters: the lesson for real estate investors, or the talk segment, this storyline builds toward (it should serve the 100-talks goal).
- "threads": the thread ids it serves (1 or 2); start from the take's threads.
Never invent facts or numbers. Plain words. Return only the requested JSON.`;

export type StoryAsk = {
  happened: string;
  take: Pick<Assessment, "title" | "angle" | "reason" | "threads" | "audienceValue"> | null;
  note: string;
  existing: string[];
  videos: string[];
};

export async function suggestStory(input: StoryAsk, fetcher: typeof fetch = fetch): Promise<StoryDraft> {
  const answer = await askJson(
    {
      instructions: STORY_GUIDANCE,
      input: JSON.stringify({
        happened: input.happened.slice(0, MOMENT_TEXT_MAX),
        take: input.take,
        note: input.note.slice(0, MOMENT_NOTE_MAX),
        existing: input.existing.slice(0, 60),
        videos: input.videos.slice(0, 40),
      }),
      schema: storyDraftJsonSchema,
      name: "storyline_draft",
      maxTokens: 400,
    },
    fetcher,
  );
  let json: unknown;
  try {
    json = JSON.parse(answer.raw);
  } catch {
    throw new Error("Johnny's answer was not readable. Try again.");
  }
  const parsed = z.object({ title: z.string(), question: z.string().default(""), destination: z.string().default(""), threads: z.array(z.string()).default([]) }).safeParse(json);
  if (!parsed.success || !parsed.data.title.trim()) throw new Error("Johnny did not suggest a storyline. Try again.");
  return {
    title: cut(parsed.data.title, 120),
    question: cut(parsed.data.question, 240),
    destination: cut(parsed.data.destination, 300),
    threads: [...new Set(parsed.data.threads.filter((thread): thread is Thread => (THREADS as readonly string[]).includes(thread)))],
  };
}

/** Where a "back" link may go: a Showrunner page on this site, nothing else. */
export function safeBack(value: unknown): string | null {
  return typeof value === "string" && /^\/showrunner\/[A-Za-z0-9/_?=&%.-]*$/.test(value) && !value.includes("//") ? value : null;
}
