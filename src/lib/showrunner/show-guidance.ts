/**
 * What the show is going after (Tom, 2026-12-06: the goal is now 100 talks and three threads; 2026-12-05: the idea generator "should draw from an understanding of what we're
 * trying to achieve with these videos"). Read by the Spark phase (ideas.ts) and shown in short on its screen.
 *
 * Sources (refresh this file when they change): Johnny's memories "Show format" (2026-12-03), "Two playlists",
 * "Series arc, weekly", "Thumbnail matches title"; showrunner-app SHOW-BIBLE.md and CTA-MATRIX.md; canon.json.
 * The channel rules for planning one video stay in plan-guidance.ts; this file reuses its constants.
 * No secrets, no client names or figures belong here.
 */
import { DEFAULT_CTA, INTRO_LINE, PLAYLISTS } from "./plan-guidance";

/** The playlists new ideas go in. Day in the Life is left out: no daily publishing (Tom, 2026-12-03). */
export const IDEA_PLAYLISTS = ["Lessons", "The $10K Month"] as const satisfies readonly (typeof PLAYLISTS)[number][];
export type IdeaPlaylist = (typeof IDEA_PLAYLISTS)[number];

/** The one line the Spark screen shows at the top (5th-grade words). */
export const SEASON_GOAL_LINE =
  "The goal is 100 talks to real estate investors. Every video moves the Mission, the Craft or the Evolution.";

export const SHOW_GUIDANCE = `WHAT THE SHOW IS GOING AFTER
- Channel: The Real Estate Bookkeeper on YouTube. Tom runs a small bookkeeping firm in Conroe, Texas (Bookkeeping Conroe) and is growing it into the national real estate bookkeeper. Tom's intro line in every video: "${INTRO_LINE}"
- THE GOAL (Tom, 2026-12-06): deliver 100 speaking engagements to real estate investors. Credibility, clients and money are expected results, not substitute goals. Views alone are not the goal.
- Three threads carry the story, and an idea serves one or more: The Mission (the road to 100 talks), The Craft (mastering real estate bookkeeping), The Evolution (building an exceptional firm).
- Footage is captured as things really happen; the best of it is later cut into about 8 weekly episodes. Never invent an event to fill a slot.
- Never make the firm's own money trouble or late payments into a story; it undercuts trust.
- The show is CHARACTER-DRIVEN: Tom is the main character, and the viewer follows a real person building a real firm. It is weekly. There is no daily publishing.
- The spine of the show is Tom's speaking engagements and the real work of running a small real estate bookkeeping firm: winning clients, proposals and contracts, onboarding, monthly closes, hiring, systems, setbacks and wins.

WHO WE MAKE VIDEOS FOR (pick ONE per idea)
1. "landlord": a landlord or real estate investor who needs a bookkeeper. Prospects come first: show what working with us is like and how easy it is.
2. "bookkeeper": a bookkeeper growing a firm. They should feel they get an inside look at how we do it.
Default to the landlord.

PLAYLISTS (pick one per idea)
- "Lessons": one bookkeeping question a landlord or investor really asks, answered. How-to, good for search.
- "The $10K Month": the weekly series following the climb (the playlist keeps its name for now; the goal is now 100 talks). Each episode is a question up front, stakes, an obstacle, the answer, the scoreboard, and a hook for next week.

HOW IT ALL TIES TOGETHER
- The series arc is question -> answer: an episode asks a question it pays off, and can leave the next question open.
- Every video ends by pointing to another video (watch next). Name a real existing video when one fits.
- The one call to action is "${DEFAULT_CTA}" (realestatebookkeeper.com). The next video is the end screen, not the CTA.
- Title and thumbnail are about the same subject. Prospects first; an inside look for bookkeepers.
- Fewer, better videos beat many average ones.

RULES
- Never invent facts, client results, prices or numbers. If an idea needs a number, say "[our number]".
- Privacy is absolute: no client names, people, companies or client-specific figures.
- Never say or imply Tom answers the phone himself.
- Plain words, short sentences, 5th-grade reading level, in Tom's voice (clear, candid, practical, a little self-deprecating).`;
