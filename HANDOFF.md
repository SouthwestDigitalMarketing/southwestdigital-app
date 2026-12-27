# SWapp handoff

## 2026-12-27 — Music: move or copy a song to another set list (Ummon)

- **Screen:** `/music/lists/[id]`, each song row has **Move or copy** (shown only when another list exists). It opens an inline picker: list select, **Copy**, **Move**, Cancel. A status line says what happened.
- **Action:** `copySongToListAction(fromListId, songId, toListId, move)` in `src/app/(app)/music/actions.ts`. Appends to the end of the target list; a song already there is not doubled (`added: 0`); a move still takes it off the source and renumbers. Both lists are locked `FOR UPDATE` in sorted id order, so opposite moves cannot deadlock. No schema change.
- **Checks:** new `actions.copySong.test.ts` (5, in-memory tx) and a screen test; vitest music 41 pass, `tsc` clean, eslint clean on `src/app/(app)/music`. Not seen signed in by an agent.

## 2026-12-21 — `/runsheet`: a client's workspace reads and updates the Run Sheet (Ummon)

Tom (2026-12-21): client workspaces in Herdr and the Run Sheet should talk; `/runsheet` updates the list for
the workspace's client and shows it as a table. Before this the live board had almost no evidence, so nearly
every duty read Overdue whether or not the work was done.
- `GET /api/run-sheet/list` (pipe token, read-only), `src/lib/run-sheet/clientList.ts` (`matchClient`: workspace
  label or folder name to one client, never a guess), `scripts/runsheet.mjs` (tool; see
  `docs/operations-api.md`). Installed copy on ripley: `~/.local/share/swapp-run-sheet/runsheet.mjs`; copy it
  there again after a change. Rules for agents: All Thing `sops/sop-runsheet.md`.
- Finishing `onboarding-opening-balances` moves the client to monthly, so the tool refuses it without
  `--moves-to-monthly`.
- Checks: typecheck and lint clean, `npm test` passes; every verb run against the dev server and dev DB (test
  rows removed).

## 2026-12-21 — Run Sheet: two panes, Clients | Everything else (Ummon)

Tom (2026-12-21): split the Run Sheet down the middle, client work on one side and everything else on
the other, each pane expandable/collapsible. Branch `ummon/run-sheet-panes`;
Tom approved the merge 2026-12-21.
- **Which pane** (`src/lib/run-sheet/panes.ts`): client-scope duties and unpaid invoices = Clients;
  firm-scope duties and the Isuzu = Everything else. Tasks, offers and agent rows go to Clients only
  when the text names a known client (`OperationsClient`, or any `CustomerArSnapshot` customer), by
  two of the name's own words or its only one. So prospects' callbacks and offers are Everything else.
- **Override:** "Move to ..." on a task's page sets the tag `pane-clients` / `pane-other`
  (`PipeTaskTag`, no migration). The old pipe sync (`src/lib/pipe/tasks.ts`) replaces a task's tags,
  so it would drop the override if something still pushes that task.
- **Screen:** `Panes.tsx`, side by side from `lg`, stacked below. Two small stacked arrows on the
  divider fold a pane (Tom, 2026-12-21); a folded pane is gone and the divider sits at the edge. An
  arrow pushes the divider its way: back to the middle first, then to the edge, so never both folded.
  Kept per browser in the cookie `run-sheet-folded`.
- **Client filter:** the Clients header is a drop-down (native select), `?client=<name>`. Rows carry
  `clients` (name + that client's due day), so a grouped "6 clients" row shows for each of them with
  its own date. `knownClients` folds a QuickBooks billing name into its Operations client. A task moved
  to Clients by hand that names no client shows only under All clients.
- **Removed** (Tom, 2026-12-21): the counts line and the "agent moved N up and M down" line under the
  title. Also the row icons: state glyphs (! ○ ◷ ·), SOP dot and
  ↑ ↓ marks (state, due date, SOP and priority reason are on the item page). Due dates
  show on rows only in Sort mode (Tom, 2026-12-21); Later keeps its day lines. Title, month, colour key, Add task and Sort share one line on
  desktop; the open Add task form drops to its own line.
- **Owner icons** (Tom, 2026-12-21): the Auto / Needs you / Trusted pills are round icons in front of the
  title, in Sort mode too, with tooltips:
  Claude burst (inline SVG), "!", check (`OwnerIcon` in `RunRow.tsx`). A working agent makes the burst
  move, ringed orange (`.run-claude-working`), replacing the star before the title; a blocked agent is "!".
- **Overlap:** `ummon/run-sheet-chat` (unmerged, f682ae6b) also edits `page.tsx`, `RunRow.tsx`,
  `[id]/page.tsx` and `actions.ts`; whichever merges second needs a rebase.
- Checks: typecheck and changed-file lint clean; `npm test` 3169 passed / 5 skipped. Dev server
  (:3032, dev DB) in headless Chrome: every client picked in turn, filter kept through the 8 s refresh
  and Sort, both arrows, fold kept on reload, no overflow at 412 px, a task moved to Clients and back.

## 2026-12-17 — Showrunner: each video built on its Hero's journey tab (Johnny)

Merged: #446 (2026-12-06, migrations 20261206180000-230000) and #447 (2026-12-07, no migrations). Branch
`johnny/brain-dump-no-talk`: the brain dump has no Talk button (phone keyboard dictates).

- **Video page tabs:** Hero's journey (step id `ideas`) · Plan (Hook, Script) · Make · Ship (Build, Review) · YouTube
  (Publish, Results); icons, the open tab named. Concept/Idea steps are gone; Journeys left the Showrunner tab bar
  (`/showrunner/journeys` and `/showrunner/start` redirect to Videos). A storyline is background facts + an episode list.
- **Hero's journey** (`src/components/showrunner/phases/journey/`, actions `video/beats-actions.ts`, prompts
  `src/lib/showrunner/beats.ts`, stages/kinds/hook parts `src/lib/showrunner/journey.ts`, browser-safe). Everything is in
  `ShowrunnerPlan.phases.journey` (parseEpisode; parsePhaseState keeps the key raw, merge never touches it).
  Brain dump (`plan.concept`) → Roll ideas (score, holds back, six angle cards: client work or a metaphor landing on the
  viewer's books) → card + notes → eight beats. Overview (wheel's Overview stop): Your input, Angle (logline), Business
  goal (provisional/actual), Outline. Editing the overview offers Rewrite stages from overview (preview; beats with Tom's
  words kept). Each stage: story line, viewer note (the books' own story Problem → Fix → Result; visual QuickBooks /
  Double report / Tax return / Animation / Chart / Big number / Just you), shot and script (Edit; Change the shot asks
  Johnny for three), Approve this stage (any change clears it). Stage 1: the hook, three options of different types
  scored on hook strength (Curiosity 25, Stakes 20, Surprise 15, Specific 15, You 15, Speed 10; All Thing
  `sops/sop-video-scorecard.md` § Hook strength) with code packaging checks. Approve the stages · N of 8, then Go film:
  `readyToFilm` saves a plan version and the script straight from the stages (no planner pass), opens Make → Beats.
- **Not proven live yet:** the AI flows ran on dev's free Gemini, which returned 503 most of 2026-12-07; dev examples were
  hand-written into plan `cmxcpz5wd000djj8najjw7ebc`. Tom's next video on production (OpenAI first) is the real test.
- **Dev server:** `:3110` from this worktree, now a persistent user unit `swapp-live-3110.service` (enabled).
- **Viewer line:** "If you're a property owner who uses QuickBooks, …" (no "Mr. Property Owner"; All Thing
  `concepts/show-format.md`). Filming notes (`episode.filmingNotes`) have no on-screen remove yet.
- **Lessons (Johnny, 2026-12-06/07):**
  - Free Gemini copies prompt examples word for word (titles, "$1,800", metaphor labels). Describe the shape; never
    put example phrases in a prompt.
  - A writer grades its own rewrite up (a reworded beat went 25 → 65). Score rewrites with a separate judge call and
    hold the code to its yes/partly/no.
  - Metaphors and client work must land on the viewer's books (bookkeeping, accounting, records, taxes, working with a
    bookkeeper), never property upkeep or investing advice (Tom, 2026-12-06).
  - `git commit -- <dir>` skips new files: `git add` them first (ImproveSheet.tsx was missing from #446 for hours).
  - Tom's own words (brain dump, beat input, angle notes) are saved and shown in full; summaries never replace them.

## 2026-12-14 — Proposal: holiday discount bar, payment card lines, QuickBooks plan pick, phone notice (Sol)

Branch `sol/payment-card-lines` (BBQ Grill People proposal, Tom 2026-12-13/14).
- **Rules (Tom):** a struck price is always the same font size as the price beside it (`STRUCK` in
  `ProposalPaymentPlan.tsx` carries no size). Every line with an amount shows on the payment card:
  each picked monthly add-on on its own line, struck price then the real one, bonuses at $0.00.
  Client dates carry the year, except the short discount bar ("Sat. Dec. 19").
- **Discount bar:** `SignupWaiverBar` (fixed top, website hero yellow #ffd236, "Save $X on
  onboarding … · countdown"), shown for an active `onboarding-waiver` catalog discount. Discounts can
  end at a set time: Discounts page "Ending at" (Conroe time) stores the exact instant in
  `BrandDiscount.deadlineDate`; midnight values stay whole-day (`src/lib/discounts/deadlineTime.ts`).
  Offer-assigned discounts apply even when the snapshot has `suppressPromotions`.
- **Steps:** brand-navy step headers; step 1 is a header card with "All plans include"; Google-style
  reviews in step headers (`STEP_REVIEWS`, desktop only, must not grow the header); total step shows
  Ongoing service (left) and Due today (right) on desktop (`sideBySide`); picked pay-by choice is
  slate so the green Continue stays the call to action.
- **QuickBooks plan pick:** add-on field `qboPlanChoice` ("real-estate" | "rentals" | "general";
  builder dropdown). Yes opens a dialog with Simple Start and Plus (`src/lib/quotes/qboPlans.ts`:
  list prices, 30% client-billed firm discount for 12 months, 30 days free, as of 2026-12-14; update
  with Intuit). Order turns on the client's MAIN business: Plus first only when real estate is it.
  Nothing pre-picked. The pick is saved in `onboardingData.proposalBuilderState.qboPlans` so the
  file can be opened right after signing. Simple Start has no per-property P&L (tags moved to custom
  fields 2025-05-16); class tracking needs Plus.
- **Phones:** below 1024px the public proposal shows only "Please open this on a computer" with
  Email me the link / Copy the link (`PhoneGate`, CSS-only). Remove when the phone layout is ready.
- **Not verified:** Intuit's 30-day trial and whether the 12 discounted months follow it.

## 2026-12-13 — Tasks live in SWapp; pipe is being decommissioned (Ummon)

Tom (2026-12-13): decommission `pipe`; everything lives in SWapp; reviews, upsells and referrals
pipelines move into SWapp too ("we don't need terminal commands for that stuff anymore").
- **Step 1 (this change):** Run Sheet "Add task" (title, optional due date, brand; numbering continues
  pipe's, next free number across all `PipeTask.pipeId`s) and, on a task's page, Done (archived +
  `completed` tag + closedAt, as `pipe task complete` did), Waiting on someone / Back to to-do, Add
  note. `src/lib/run-sheet/tasks.ts`, `AddTask.tsx`, `TaskControls.tsx`, actions in
  `src/app/(app)/run-sheet/actions.ts` (platform operator only). Detail label now just "Task".
- **Task API for scripts and agents** (replaces `pipe task`): `/api/run-sheet/tasks` on the pipe
  token. GET `?stage=&q=&number=`; POST `{op:"add", title, brand, due ("today" ok), instructions,
  owner | agent, tags, by}` returns `{number}`; `{op:"note"|"instructions", number, text}`,
  `{op:"move", number, stage:"todo"|"waiting"}`, `{op:"done", number}`. Tested on dev (#30).
- **Still on pipe (next steps):** voicemail-intake timer (`pipe contact`/`task add`), bookbot
  onboarding-watch (`pipe next/note/contact untag`), the SWapp scanner MCP tool (`pipe task …`),
  `/lead-invite`, ~15 All Thing SOPs, agent guidance and machine-setup. Deal notes pipe writes stay
  in its local sales.db (deal push was disabled), 39 in the last 30 days. Reviews / upsells /
  referrals pipelines exist only in pipe. Keep `~/.config/lochside-sales/env`, `sales-sync.timer`
  and `sales.db` (other jobs use them). Full inventory: Ummon's 2026-12-13 board note.
- Checks: typecheck clean; lint 0 errors; `npm test` passed. Dev server: added #29, noted, Waiting,
  Back, Done (gone from the list).

## 2026-12-13 — Run Sheet: an agent keeps priorities current (Ummon)

Tom (2026-12-13): prioritization is the most important feature, and it must be ongoing ("our list
regularly crawled by an agent"); every 5 minutes, but only re-reading what changed.
- **Who decides** (`src/lib/run-sheet/priority.ts`): Tom (`RunSheetPriority.setBy = "tom"`, or an old
  `RunSheetKind.priority` from the first Sort) > the agent (`setBy = "agent"`, with a reason) > no-AI
  rules (big-three task Urgent; offer expiring today/tomorrow Urgent, in 2-3 days High; over 30 days
  late at least High) > Normal. Target = the item id (tasks, offers, invoices, Isuzu) or, for recurring
  duties, the kind. Migration `20261213200000_run_sheet_item_priority`.
- **Change detection:** `fingerprint(item, today)` hashes title, who, owner, state, due, a coarse due
  step (late>30 / 8-30 / 1-7 / today / 1-3 / 4-7 / later), notes and agent status. The agent only
  re-judges an item whose fingerprint changed, plus everything on the morning full pass.
- **API (pipe token):** `GET /api/run-sheet/judge[?full=1]` (items to judge + whole-list context,
  never Tom's), `POST /api/run-sheet/priorities` (`saveJudgments` skips Tom's rows; records `previous`
  and `changedAt` when the group changes).
- **Agent:** `scripts/run-sheet-prioritize.mjs`, installed copy in `~/.local/share/swapp-run-sheet/`.
  `claude -p --model sonnet` with `--system-prompt`, `--setting-sources ""`, `--tools ""`,
  `--strict-mcp-config`, `--disable-slash-commands`, `--json-schema` (about 1k tokens of overhead
  instead of 32k). Skips the AI when any Claude limit in
  `~/.local/state/omarchy/agents/usage/claude.json` is over 80% used. Batches of 40.
  Timers: `swapp-run-sheet-prioritize.timer` (every 5 min) and `-full.timer` (06:30) against
  production (env `~/.config/lochside-sales/env`); `-dev.timer` against the dev server
  (env `~/.config/swapp/run-sheet-dev.env`). After changing the script, copy it there again.
- **Screens:** purple ↑/↓ after a title the agent moved in the last 24 h, a "The agent moved N up and
  M down today" line, and on the item page "Set by you (locked) / the agent: reason / a rule: reason /
  Default" with Hand back to the agent. Sort and the item page now set per-item priority.
- Checks: typecheck clean; lint 0 errors; `npm test` 3147 passed / 5 skipped (new priority.test.ts).
  Dev: full pass judged 39 (16 moved), a repeat pass "nothing changed" with no AI call; lock and
  hand-back tested in the browser; the 5-minute timer re-judged a handed-back item.

## 2026-12-13 — Run Sheet: Claude star on working rows, Later in one card (Ummon)

- **Working rows:** Tom tried a gradient sweep (shipped in #484), then blinking text colours, then
  random per-row blinking, and liked none: "using the 'claude' animation in front of the title" won.
  `ClaudeStar.tsx`: Claude Code's star frames (· ✢ ✶ ✻ ✽, orange #d97757) in the glyph column for any
  row an agent is working on, whatever the agent kind; each star starts at a random frame so rows do
  not tick together; still under reduced motion. No ✳ frame: some systems draw it as a green emoji
  even with U+FE0E. The `.run-working` gradient CSS is gone. Blocked agent: amber "?".
- **Later this month:** one card (Tom: no card per day), a slim grey date line starts each day and
  carries its marks ("Wed 12/23 · Reminder Day").
- **Dev preview:** `/run-sheet?preview=shimmer` puts the working star on the first three Now rows,
  only when `NODE_ENV=development`.
- **Dev server data:** `swapp-run-sheet-dev` now uses its own database `swapp_runsheet` (restored from
  `~/.local/share/swapp-live/prod.dump`, the production copy from 2026-12-13 11:40), set in the
  worktree's `.env.development.local`. It used to share `swapp_live`, which Sol's
  `swapp-dev-reset-bbq` / `-ari` drop and reload, wiping Run Sheet priorities. Refresh it with
  `swapp-live refresh` and then the same pg_restore into `swapp_runsheet` (see `~/.local/bin/swapp-live`).
  Demo priorities set there: Comptroller letter Urgent, unpaid invoices High, Purchase items Low.
- Checks: typecheck clean; lint 0 errors; `npm test` 3140 passed / 5 skipped. Dev server at 412 px:
  two cards (Now, Later), row colours on, stars on different frames, no horizontal overflow.

## 2026-12-13 — Run Sheet: one card, priority as row background (Ummon)

Tom (2026-12-13): one card instead of a card per priority group; show priority with a background
colour, since it takes no extra column or element.
- Now is one card in `sheet.now` order (lone live agents, then Urgent, High, Normal, Low; oldest first
  inside each). Row backgrounds (`priorityStyle.ts`): Urgent red-100, High orange-100, Normal white,
  Low slate-100; agent rows white. A small key (four swatches) sits right of the "Now" heading.
  Later this month uses the same backgrounds; the "Urgent ·" / "High ·" title prefix and the left
  stripes are gone. Chips got a thin ring so they stay readable on tinted rows. `nowGroups` is still
  computed (tests) but the page no longer draws per-group cards.
- Dev server: `swapp-run-sheet-dev` (systemd user service on ripley, port 3031, local DB, worktree
  `~/projects/worktrees/run-sheet`, Tom 2026-12-13 "give us a dev server for runsheet development");
  open http://100.98.89.93:3031/run-sheet. The dev DB has demo priorities set (Comptroller letter
  Urgent, unpaid invoices High, Purchase items Low).
- Checks: typecheck clean; lint 0 errors; `npm test` 3139 passed / 5 skipped. Dev server at 412 and
  1280 px: one card, tinted rows, no horizontal overflow.

## 2026-12-13 — Run Sheet: Sort mode, all four groups visible, colour stripes (Ummon)

Tom (2026-12-13): the priority groups were not apparent (everything sat in Normal, empty groups were
hidden, and setting a priority took a trip to each item's page). Ummon proposed three fixes; Tom: "go
with your recommendations".
- **Sort mode:** a Sort button (platform operator only) opens `/run-sheet?sort=1`; every row with a kind
  gets U H N L buttons (`SortButtons.tsx`, calls the existing `setPriority` action; optimistic, rolls
  back with a red ring if the save fails). Chip, SOP dot and due date hide while sorting so it fits a
  phone. Auto refresh pauses while sorting so rows do not jump between taps.
- **All four groups always show** (`arrange` keeps empty Urgent/High/Normal/Low; the agents band only
  when there are agents), with "Nothing here. Use Sort to move items in."
- **Colour:** `priorityStyle.ts` holds one colour per group: left stripe on every row (Now and Later),
  bigger coloured group headers.
- Checks: typecheck clean; lint 0 errors; `npm test` 3139 passed / 5 skipped (new: all four groups
  test). Dev server: groups Urgent 0 / High 0 / Normal 41 / Low 0 shown; Sort -> U on the Comptroller
  letter moved it to Urgent; reset to N; 412 px no horizontal overflow in Sort mode.

## 2026-12-13 — Isuzu items on the Run Sheet, broad lines only (Ummon)

Tom (2026-12-13): the Isuzu details live in the Isuzu tab; the Run Sheet item is just broad, like
"Replace Isuzu transmission".
- `src/lib/run-sheet/load.ts` `isuzuRows`: reads each brand's `Vehicle` (key `isuzu-rodeo`) and its
  `VehicleItem`s inside that brand's RLS context (`createBrandDataContext` with the viewer's user id,
  so `loadRunSheet` now takes `actorUserId`). Read only; never calls `ensureIsuzu`.
- Which items: open repairs (status not Done), upgrades Planned / In progress (not Idea),
  maintenance due soon or overdue (`onRunSheet` in `src/lib/vehicle/isuzu.ts`). Titles from
  `runSheetTitle` (named lines for the five seeded repairs, else "Isuzu repair: X" etc.).
- Row: source `isuzu`, kind `isuzu:<kind>-<slug>` (priority/SOP/trust work like any kind), owner
  Needs you, "Open" link = the Isuzu tab page. Maintenance due by miles only counts as due today.
- Possible duplicate: pipe Front Desk task 27 "Rodeo transmission swap" also shows if still open.
- Checks: typecheck clean; lint 0 errors; `npm test` 3138 passed / 5 skipped (new isuzu.test.ts
  case). Dev server: five Isuzu lines on the Run Sheet, the transmission one opens
  `/isuzu/repairs/trans` from its details page.

## 2026-12-13 — Run Sheet priority groups (Ummon)

Tom (2026-12-13): items go into priority groups, highest first; inside a group, oldest first.
- Groups: Urgent, High, Normal, Low (`PRIORITIES` in `src/lib/run-sheet/build.ts`). Set per kind on
  the item's details page (`PriorityPicker.tsx`, operator only), stored in `RunSheetKind.priority`
  (migration `20261213170000_run_sheet_priority`; null = default). Defaults: Normal; pipe tasks in
  the `big3` stage start Urgent.
- "Oldest" is `RunItem.since`: the (oldest) due day, else the day the task was created (undated pipe
  tasks). No date sorts last.
- Now: live agents that match no item get their own band on top ("Agents at work"), then the
  priority groups. State (overdue etc.) no longer orders rows; the glyph still shows it. Later this
  month stays by day, highest priority first inside a day, with "Urgent ·" / "High ·" before titles.
- Checks: typecheck clean; lint 0 errors; `npm test` 3137 passed / 5 skipped (new ordering tests in
  build.test.ts and kinds.test.ts). Dev server (local DB): set bank feeds Urgent -> own Urgent group
  on top; Normal oldest first; back to default; 412 px no horizontal overflow.

## 2026-12-11 — Run Sheet step 1: an SOP on every row, and Trust (Ummon)

Tom (2026-12-11): every item should show its SOP in SWapp; if he is confident the SOP gets the item
done right and safely, one tap sets it so the AI does it; if not, other options (step 2: a chat with
the AI to fix or write the SOP; step 3: ripley's agents pick up trusted items). This is step 1.

- **Kinds.** Trust and the SOP link hang off the kind of item, not one row: `duty:<dutyId>`,
  `offer:expiry`, `invoice:unpaid`, `task:<pipeId>` (one-offs are their own kind). Built-in links
  (`src/lib/run-sheet/kinds.ts` `DEFAULT_SOP`) only where the SOP plainly covers the work: bank feeds,
  client messages, monthly close, the six onboarding duties -> client setup. Everything else shows
  "No SOP" on purpose.
- **Tables** (migration `20261211150000_run_sheet_sops_and_trust`, platform-level, no brandId/RLS;
  only a platform operator writes): `RunSheetSop` (All Thing SOP text, path/title/summary/body/sha)
  and `RunSheetKind` (sopPath override, trust, trustedAt/By, `trustedSha`). Trust holds only for the
  SOP version Tom trusted: a changed SOP shows "changed since you trusted it" and counts as not
  trusted. Linking a different SOP drops trust. The Trust action refuses if the SOP changed since his
  page loaded.
- **Sync.** `scripts/sync-run-sheet-sops.mjs` reads ripley `~/vaults/all-thing/sops/sop-*.md` and posts
  all of them to `POST /api/run-sheet/sops` (pipe's bearer token: `SWAPP_BASE_URL` /
  `SWAPP_PIPE_TOKEN` from `~/.config/lochside-sales/env`); SOPs gone from the vault are removed.
  Idempotent by sha. The All Thing stays the source; SWapp never writes to it.
  Production filled 2026-12-11 (54 SOPs). Ripley runs an installed copy hourly:
  `~/.local/share/swapp-run-sheet/sync-run-sheet-sops.mjs` via `swapp-run-sheet-sops.timer`
  (journal: `journalctl --user -u swapp-run-sheet-sops`). The script needs no packages; after
  changing it, copy it there again.
- **Screens.** Every row now opens `/run-sheet/[id]` (the old target is the "Open" link). Row: green
  dot = SOP linked, hollow = none; chip "Trusted" (green) beats Auto / Needs you. Header: "SOPs on N
  of M · K trusted". Details: trust state, "I trust this SOP. The AI does these." / "Take back
  trust", SOP picker, then the SOP text (`SopText.tsx`: Markdown as plain React text, no HTML), then
  the item's notes (folded when there is an SOP). Trust only records the choice for now.
- **Checks:** typecheck clean; lint 0 errors (11 warnings elsewhere); `npm test` 3119 passed / 5
  skipped (new: kinds 6, sops 3, SopText 2). Dev server on ripley :3031 against the local DB: synced
  54 SOPs (re-run: 0 changed; wrong token: 401), trusted bank feeds in the browser -> row chip
  Trusted -> took it back; 412 px no horizontal overflow.
- **Local DB quirk:** `swapp_live` on :5434 holds another app's `_prisma_migrations` rows, so
  `prisma migrate dev` asks to reset it. Do not. Write the migration with `prisma migrate diff`
  (from `origin/main`'s schema) and apply with `prisma migrate deploy`.

## 2026-12-10 — Run Sheet (Ummon, for Donna on Tom's ask)

Branch `donna/run-sheet`, worktree `~/projects/worktrees/run-sheet`. Tom saw it on dev ("very close
already to my vision") and said ship it, 2026-12-10; full width on his ask. `/run-sheet` (nav item under Dashboard): one scroll for
the firm month (America/Chicago). **Now** = due, overdue, undated or an agent on it; **Later this month**
= grouped by day, with day names (Reminder Day 23rd, Late fees 8th, "<company> offer expires").
One-line rows: glyph or live spinner · title · who · Auto / Needs you · due. Row opens the item's own
page (Operations, Offers) or `/run-sheet/[id]`. Page re-reads every 8 s while visible.

Sources (`src/lib/run-sheet/load.ts`, read-only): open `PipeTask` rows (pipe's Front Desk tasks;
ownerKind `agent` = Auto); Operations playbook + evidence via `loadBoard` (open items grouped per duty
and state, plus weekly/monthly duties still ahead this month); open `Quote`s expiring this month (not
test proposals); `CustomerArSnapshot` unpaid invoices due by month end. Platform operator sees every
brand; others the active brand.

Live agents (`src/lib/run-sheet/agents.ts`): `herdr agent list` (kind, status, title per pane) plus
live board `now` notes from `~/controllers/bridge.jsonl` (last 24 h, not yet `now-done`). A working or
blocked agent lights the row whose title shares 2+ keywords with its pane title / its lead's `now`
note; one that matches nothing becomes its own row in Now. Blocked pane = Needs you. Spinners
(`AgentSpinner.tsx`) echo each CLI: Claude star, Codex braille, Grok half-moon, Muse quadrants,
others `|/-\`; still under `prefers-reduced-motion`. Only works where Herdr runs (ripley): on Vercel
the sheet says "live agents show only on ripley". Matching is keyword-only, a first cut.

Not done / stubbed: no Double close status (SWapp has none to read; Operations `monthly-close` stands
in); no month switcher; done items not listed; offer rows say "follow up" (no send). Local DB is an
older copy with no Operations evidence, so most duties show overdue locally.

Dev server: `NODE_OPTIONS=--max-http-header-size=32768 npx next dev -H 0.0.0.0 -p 3031`, env
`.env.development.local` copied from `swapp-music-setlists` with
`PLATFORM_BASE_URL=http://100.98.89.93:3031`. Open **http://100.98.89.93:3031/run-sheet**. The name
`http://ripley:3031` shows "Portal not configured": `src/auth.ts` and `allowedDevOrigins` trust only the
tailnet IP for dev; adding `ripley` there is an auth change for Ummon, not done here.
Checks: `tsc` clean; eslint clean on touched files; vitest `src/lib/run-sheet` 6 pass; Playwright
screenshots at 412 px and 1280 px, 0 px horizontal overflow; spinner frames change.

## 2026-12-10 — Music song page: info, versions, chord shapes, AI chart draft, lyrics, Ardour requests (Ummon)

- **Ask (Tom):** after "What's playing?" found Winter Wonderland, the stage screen was empty. He wants to see how to play a song, the history (who first recorded it, when), the versions/covers to choose from, a backing track made in Ardour to practice/record/jam with, and chart + lyrics on screen as it plays. Tom picked: Draft chart button in SWapp, full Ardour mix like Refugee, tracks on YouTube Unlisted.
- **Data:** migration `20261210240000_music_song_lyrics_backing` adds to `MusicSong`: lyrics, chartDraft, backingStatus/RequestedAt/Note, writers, firstRecorded, history, versions (JSON), infoSources (JSON), infoAt. `artist` is the version Tom plays; "Use this version" changes it and marks a checked chart to check again.
- **AI** (`@anthropic-ai/sdk@1.14.0`, `ANTHROPIC_API_KEY`, `claude-opus-5-5` with `fallbacks: "default"`): `src/lib/music/draft.ts` (chart in the backing-track format, marked draft until "It's right" or a hand edit) and `src/lib/music/songInfo.ts` (web search research, then structured fields; sources kept and shown). Never lyrics.
- **Lyrics:** Tom pastes his own copy; `parseLyrics`/`lineLyrics` in chart.ts follow video.py (line k of a section run). Shown under the chart on the song page and in stage mode. Private: never in public videos.
- **Chord shapes:** `src/lib/music/shapes.ts` (open shapes, else E/A barre), SVG `ChordDiagram` in ui.tsx.
- **Backing requests:** song page button sets `backingStatus=requested`. Agent queue: `GET/POST /api/music/backing` (operations token, docs/operations-api.md). The build itself is hand work in Ardour on ripley (`~/Music/setlist-backing`, `ardour9-*`), upload Unlisted, then POST `ready` with the link.
- **Needs Tom:** add `ANTHROPIC_API_KEY` to Vercel production (staged in `~/ummon`); optional `AUDD_API_TOKEN` (lookups now ride AudD's free daily allowance).

## 2026-12-10 — Music: songs, set lists, stage mode, What's playing? (Ummon)

- **Ask (Tom):** named set lists (blues night, Christmas, open mic jam, top 40) in play order; spreadsheet upload; a page per song to learn it; stage mode (phone on a stand, Go plays the backing track and shows the Nashville chart); "Shazam" in a cafe that offers the right list or a new one. Tom picked AudD for recognition and "app plays YouTube + draws its own chart".
- **Data:** `MusicSong` (title, artist, key, numbersKey, tempo, feel, chart text, countIn, firstBarAt, backingUrl, originalUrl, notes), `MusicList` (name, position), `MusicListSong` (position). Forced RLS on all three. Migration `20261210220000_music_songs_and_lists` moves the morning's JSON `MusicSetList.lists` into rows and drops the column. Wedding list (`MusicSetList.songs`) unchanged.
- **Chart rules** (`src/lib/music/chart.ts`) match ripley:~/Music/setlist-backing/video.py: chart text `Section: F#m | A E`, `End: X` final hit, one bar = 240/BPM s, 1-bar count-in, lines break at sections and every 4 bars, numbers from the relative major for minor keys unless `numbersKey` is set (minor blues). `src/lib/music/catalog.ts` holds Refugee + 6 ZZ Top charts generated from songs.py (bar counts checked against each bars.json) with their YouTube backing links; "Add our backing-track songs" imports them.
- **Screens:** tabs Overview, Set lists, Songs, Wedding, People. `/music/lists` (What's playing?, ordered lists, Go), `/music/lists/[id]` (drag or arrows, type/paste, spreadsheet .xlsx/.csv via `read-excel-file@9.3.20` in the browser with column picker, from library), `/music/songs`, `/music/songs/[id]` (chart editor with live preview, YouTube embeds, find links), `/music/stage?list=&song=` (YouTube IFrame API, chart follows `getCurrentTime()`, "Tap on bar 1" saves `firstBarAt` for other people's tracks, click count-in when no backing track, wake lock, arrow/PageUp/PageDown for pedals).
- **What's playing?:** `whatsPlayingAction` sends ~9 s of mic audio to AudD (`AUDD_API_TOKEN`, not set yet; AudD allows a few test lookups without it), then `suggestList` picks a list from genre/year. The microphone needs https: it will not work on the http ripley preview.
- **Checks:** unit tests (chart, songs, AudD reader) and server-render tests of the four screens; full vitest, tsc, eslint clean. Not seen signed in by an agent; Tom's preview `http://100.98.89.93:3150/music/lists` (local `swapp_live`, migration applied there by hand).
- **Open:** Tom creates the AudD account and the key goes into Vercel `AUDD_API_TOKEN`; building new backing tracks from the app (today: ripley scripts); offline use on stage (needs network for YouTube).

## 2026-12-10 — Proposal payment: pay-by-bank discount (Sol)

- **Rule (Tom):** never eat card fees on the one-time proposal payment. The card price is the posted price; Bank transfer (ACH) takes 3% off (`src/lib/stripe/bankDiscount.ts`, card = round(bank / 0.97)). A discount, not a surcharge: card networks bar surcharges on debit cards; discounts are always allowed.
- **Money path:** `buildAcceptedPayment` freezes `cardAmountInCents` beside `amountInCents` (bank) at signing. `payment-intent` takes `{method: "bank"|"card"}` (bank default) and makes a single-method intent at that price; switching cancels and recreates. `matchesProposalPayment` requires the one method type, `metadata.payMethod`, and that method's price. `markEngagementDepositPaid` accepts either signed price. Obligations signed before this have no card price and keep the old one-intent, both-methods flow.
- **UI:** pricing step has real Bank transfer (ACH) / Credit or debit card buttons, bank preselected; Review and sign has no price box; the payment screen opens on the picked method and its summary shows that method's prices. Link is off in the Payment Element (it offered Klarna, about 6%).
- **Not covered:** the PayPal create-order route still charges the bank price (no client UI reaches it). Earlier steps (catch-up tile, add-on tiles) still show bank prices.
- **Dev Stripe:** test keys must be the platform account's (Southwest Digital Marketing). Dev Bookkeeping Conroe points at a test connected account; after `swapp-live refresh` run `psql <dev db> -f ~/.config/swapp/dev-stripe-connect.sql` on ripley. Plain-http dev hosts lack `crypto.randomUUID`; `useProposalTracking` falls back.

## 2026-12-08 — Proposal page: staged plan → add-ons → total (Sol)

Branch `sol/proposal-desktop-tiers` (not merged; Tom iterating on the ripley dev server
`http://100.98.89.93:3140`, worktree `~/projects/worktrees/swapp-tom-dev`, db `swapp_live`).

- Desktop (lg+) shows all three plan cards side by side, full window width; phones keep tabs + swipe.
- Client page (`!embedded`, unpaid) runs the services step in three stages: plan cards with
  **Choose**, then step 2 (one-time + monthly add-ons) and step 3 (Your pricing + Select) render
  below the cards through portals. Builder preview and paid proposals keep the all-in-one cards.
- Stepper bar removed; "Go back" link on the plans heading line, "Back to plans/add-ons" above steps.
- **Readable text (Tom):** many leads are older — client copy is 16px body, 14px notes, 12px tags
  minimum. Don't add `text-xs`/`text-[10px]` to client-facing proposal copy. On the desktop plans
  step, body copy is fluid (`clamp(0.875rem,2.2vh,1rem)`): 16px on tall windows, 14px floor.
- **Above the fold (Tom):** every staged step fits a 1366x768 laptop (657px of page). Spacing is
  fluid with `clamp()` on `vh`, never breakpoints, and content is never dropped to fit. Re-measure
  1366x657, 1440x757, 1536x730 and 1920x950 after layout changes. `leading-[clamp(...)]` mixing
  unitless and vh is invalid CSS and silently ignored; use a plain number.
- **Test trap:** `OfferProposalPreview.spec06.test.ts` mocks `useState` by counting `null`, `0` and
  `false` initial values. New state in `OfferProposalPreview` must not start as `null`/`0`/`false`
  (use an object or `undefined`), or the staff-preview tests break.
- Ref callbacks that set state must be stable (`useCallback`); inline ones loop ("Maximum update depth").

## 2026-12-06 — Showrunner two-part episodes, idea score, storylines (Johnny)

Branch `johnny/phase-labels` (PR #446, not merged). Tom-directed polish of the Plan/Make/Ship screens, then:
- Idea score: five parts of 20 (Fit to the goal first) in `improve.ts`, saved in `phases.estimate.idea*` tied to `ideaKey(text)`; first number in the score row; under 70 Improve idea is the red button.
- Storylines: `/showrunner/storylines` (list) and `/new` (Fill in with Johnny from his take; Back returns with it picked).
- Two-part episodes (prototype row "Two-part episodes" in the design canvas): Johnny's take adds the problem and a plan (`assessment.plan`, `episode.ts`). Make it with "Two-part episode" ticked creates a Part 2 plan (`ShowrunnerPlan.partOneId`, `solution` JSON; migration `20261206180000_showrunner_episodes`). Part 2's Spark: plan, shots, notes, due date, Did it work? (`readResult` never invents a result), Start the next episode (`?seed=`).
- Gotcha: `globals.css` has unlayered theme rules (`[data-theme] .bg-white`, `.border-slate-300`, `.text-slate-500/700`, `.bg-slate-50/100`) that beat Tailwind utilities, including `hover:`/`group-hover:` colors on elements that also carry those base classes. Use `!` (e.g. `group-hover:!bg-[#0f172a]`) or avoid the themed base class. Found on the journey wheel's slot hover.
- Not done: Part 1 publishing does not yet wait on Part 2 (only the list says "waits for Part 2"); Hook/Script do not yet score Fit to the goal; Improve idea cards can still invent story details (Tom saw one; tighten next).

## 2026-12-06 — Showrunner editorial layer: What just happened? (Johnny)

Branch `johnny/editorial-layer`, stacked on #442 (`johnny/discard-plans`). Source: the ChatGPT brief "Showrunner Editorial Framework" (Gmail, 2026-12-06) and the review deck Tom approved; Tom said "implement the updates".

- Goal is now 100 speaking engagements to real estate investors. Three threads: Mission, Craft, Evolution. Event-driven, no calendar or quotas.
- New tables `ShowrunnerMoment` (Tom's words, Johnny's take as JSON, Tom's decision make/later/drop, storyline, plan) and `ShowrunnerStory` (title, question, threads, state). Migration `20261206120000_showrunner_editorial`, RLS like ShowrunnerIdea. The prod deploy applies it.
- `src/lib/showrunner/editorial.ts`: the guidance, six gates, four outcomes. `enforceGates` is the hard rule: a failed gate is never Make it; a failed trust/truth/confidentiality gate becomes Keep for later.
- Pages: `/showrunner/moment/new` (capture), `/showrunner/moment/[id]` (Johnny's take, storyline pick, Make it / Keep for later / Drop, Ask again). Make it creates a plan with `momentConcept` in the brain dump and opens the Idea phase. That is the only path from a private moment into a script.
- Videos page: 100-talk counter (Speaking "spoke" activities on the home brand, via `showLinksBrand`), What just happened? is the red button, New video from scratch is outline; Waiting on you, Kept for later, Storylines lists.
- show-guidance.ts: the goal text now says 100 talks and the threads. The $10K Month playlist keeps its name until Tom decides.
- Checks: tsc clean; eslint clean on changed files; 271 Showrunner tests pass. Live model run (Gemini Flash-Lite; no OpenAI key on dev): the late-payments case went to Keep for later, the closing case asked for client permission, a declined pitch went to Make it (Mission), a routine reconciliation was dropped.
- Dev db swapp_phases: 20261205120000 was marked applied by hand (phases column existed) and the two ShowrunnerStudio Map columns added to match.
- Not done: signed-in check of the new pages (agent cannot sign in); season timeline; automatic intake; what counts as a talk (open for Tom); Map screen retirement (open for Tom).
## 2026-12-05 — Speaking: three tabs, Calendar · Funnel · Presentations (Ummon)

Tom: "tabs, starting with three tabs: the calendar/upcoming speaking engagements tab, then the speaking
engagement leads funnel, then the presentations tab." Replaces the 2026-12-03 "funnel only, no tabs".

- Route group `src/app/(app)/speaking/(tabs)/` with its own `SectionTabs` layout: `/speaking` = Calendar
  (booked talks, groups' own events in the next 30 days, past talks, Zoho/Cal.com links folded at the
  bottom), `/speaking/funnel` = the funnel page (was `/speaking`), `/speaking/presentations`. The group
  page `opportunities/[id]` stays outside the group so it keeps only its own tabs; its back link is
  "Funnel". `/speaking/calendar` → `/speaking`, `/speaking/opportunities` → `/speaking/funnel`.
- New `SpeakingPresentation` (migration `20261205200000_speaking_presentations`, RLS like the other
  Speaking tables): title, topic (links to `SpeakingOpportunity.topic`), audience, summary, lengths,
  status draft|ready|retired, slidesUrl, notes, sortOrder. Edit in the tab; API `view=presentations`,
  `op=presentation` (same title updates instead of duplicating).
- Checks: vitest 3015 passed / 5 skipped (Speaking 93); eslint 0 errors; tsc clean apart from the shared
  local node_modules lag (CI installs). Not checked on screen locally (#384 slug clash still blocks
  `next dev`).

## 2026-12-05 — Showrunner video page: Plan · Make · Ship (Johnny)

Branch `johnny/video-phases`, draft PR #431 (do not merge until Tom approves on dev). Worktree ripley
`~/projects/worktrees/swapp-video-phases` (own node_modules). Dev: http://100.98.89.93:3110 on a private
prod copy db `swapp_phases` (migration applied there); sign in as thomas@bookkeepingconroe.com.
- Done and pushed: 12→14-step video page `/showrunner/video/[id]?phase=` (Map, Spark, Idea, Hook, Script /
  Beats, B-roll, Screens, Graphics, Animations / Build, Review, Publish, Results), score bar (~ = estimate),
  Johnny modal (`/api/showrunner/johnny`, one-use token), Improve idea/hook/script (`/api/showrunner/improve`),
  Spark idea generator (`/api/showrunner/ideas`), Gemini Flash→Flash-Lite fallback in llm.ts.
- Map, weekly search demand (Google+YouTube autocomplete), live channel map, gap cards and Spark evidence are now
  implemented. Commit `738178f` adds them; main was merged locally (do not rebase the already-published branch).
- Checks: `npm test` 2,948 passed / 5 skipped; `npm run lint` 0 errors / 11 existing warnings; `npm run typecheck`
  passes after `npx next typegen` clears a stale `.next/types` route reference.
- **One red button per screen (Tom, 2026-12-05):** red only for the button that moves the video on. Current group
  tab, current step pill, picked hook and repeated card buttons are `bg-slate-900` (`6327af2`). Scores keep green/yellow/red.
- Still needed: Tom's signed-in 390px browser pass and a real search refresh. `http://100.98.89.93:3110/showrunner`
  currently redirects to `/login`; agents do not sign in for Tom.
- Migration `20261205120000_showrunner_plan_phases` (additive: 3 JSONB columns) is applied by the production deploy
  (`scripts/vercel-build.sh` runs `prisma migrate deploy`); nothing to run by hand.
  Local-only: `src/app/api/proposal/[token]` is moved aside to run `next dev` (main's
  slug clash, reported to Ummon) — never commit that deletion.
- ripley follow-ups (not built): auto-tag clips to beats, auto screen capture + robot-check flag, hold build
  for approvals, read publish details, YouTube "up next" capture in a signed-out Chrome.
## 2026-12-05 — Phone pomodoro timer (Ummon)

Tom: add the pomodoro timer to SWapp so a phone can sit on the desk in landscape or portrait.
Branch `ummon/pomodoro-phone` from `origin/main`. Staff route `/pomodoro` (sidebar **Timer**, `g t`):
full-screen, same 25/5/15 rhythm as the Mac app, setup screen for length + rhythm, wake-lock while
running, localStorage so a refresh keeps the round. No server state.

A 15-minute sitting used to keep 25/5 selected. Rhythm list now hides any focus round longer than
the length, Start ignores a too-long focus, and a one-line summary says what Start will do.

The running clock bar is the whole session: blue work blocks and green rest blocks, same as the
Mac menu-bar. `/pomodoro` paints html/body black and sets `viewport-fit=cover` so iOS landscape
does not show a white home-indicator strip.

The running view is the clock. Controls hide after Start. Tap the screen to bring them back.
The page stays a normal Safari tab: native fullscreen put a persistent
"drag to exit full screen" banner over the clock, so Start no longer calls
`requestFullscreen`. `html.pomodoro-immersive` still paints the page black.

The session bar is always four work blocks and four breaks when a rhythm is on, filling the
sitting and sized by the focus:break ratio. 60 min at 45/15 is 11.25 / 3.75 eight times
(last rest tagged long). 60 min at 25/5 is 12.5 / 2.5 eight times. One sitting stays one
block. Block widths follow those minutes.

The big clock is time left in the whole sitting (60:00 for a 60-minute pick), not the
first 11-minute slice. Reset starts the sitting over: bar empty, clock back to the
length you picked. Start from setup rebuilds the plan from the current length and rhythm.

## 2026-12-03 — Speaking calls go through Quo (Ummon)

Tom: Call opened the phone's own dialer; speaking calls must go out on the Real Estate Bookkeeper Quo line
(+1 888-270-8119, Quo id PN9lcH05Bv). `quoDialLink` in `speaking/format.ts` builds Quo's documented deep
link `openphone://dial?number=…&from=8882708119&action=call` (mobile only; support.quo.com deep-linking).
Used by the Call button and the Contacts tab; "Copy number" is the fallback. Heading is "Opportunities".
Not verified on Tom's phone yet.

## 2026-12-03 — Speaking: funnel landing, group page tabs (Ummon)

Tom: no Today/Calendar/Results tabs; land on the funnel; tap a group for its page with tabs, including
Organization, Contacts (the people) and a needs tab filled from the recorded discovery call.
- `/speaking` = the funnel (+ Add / Import underneath, small "Calendar link for Zoho" to the kept
  `/speaking/calendar`). `/speaking/opportunities` redirects there. Today, Results, `ListTable` and the
  section layout are gone.
- `/speaking/opportunities/[id]` has a layout (step bar, next step, Who to talk to, ReachOut buttons)
  over `SectionTabs`: Organization (facts + Research notes + Edit), Contacts (organizer + everyone in
  Contacts at the same company, with their notes), Needs, History (log, drafts, leads). One read per
  request via `react` `cache` (`[id]/load.ts`).
- Needs: `SpeakingOpportunity.needs` JSON + `needsSource` + `needsUpdatedAt` (migration
  `20261203230000_speaking_needs`); keys in `src/lib/speaking/needs.ts`. API `op=needs` writes them;
  `op=contact_research` appends to a Contact's notes, Speaking-tagged contacts only.
- Open: the call → recording → transcript → needs step is not built (needs how Tom records calls).

## 2026-12-03 — Speaking: phone-first; one person per Contact (Ummon)

Tom changed course: no email campaign; call the groups with a phone number to learn what members want.
Batch `~/Documents/speaking/phone-first-batch.csv`: 50 open rows with a phone (25 distinct numbers), Silver
Fox Lunch & Learn left out (already in SWapp; re-import would blank David's name). `researchedPerson` in
`store.ts`: "Graeme Ward (Owner/President); Jim Robertson (…)" → Contact "Graeme Ward", roleTitle
"Owner/President"; the full researched text stays on the opportunity. Call questions draft:
`~/Documents/speaking/discovery-call.md`.

## 2026-12-03 — Speaking: stacked buttons; API op=edit (Ummon)

Tom: the call/log buttons looked scattered; asked for full width, stacked. `ReachOut` is now one column:
Call, Email, Website, then "Log what happened" with Left a message / Emailed / Talked to them. Tom also
asked what "Backup talk" was (a second topic in Silver Fox's notes): one talk per opportunity; another
event is its own opportunity. New `POST /api/speaking op=edit {id, fields}`: current values with only the
given fields replaced, through the same `toInput`/`saveOpportunity` as the screen (upsert keeps notes and
other progress fields, so it can't correct them). ISO next-event values no longer add an "as researched" note.

## 2026-12-03 — Speaking: who to call first, warm intro is a side note (Ummon)

Tom: Giorgio should be a small mention; "what we need is a number to call and ideally a person to talk
to". Opportunity page leads with "Who to talk to" (real Contact name, else the researched name, else
"No name yet: ask who books speakers") above the Call button; the green warm-intro line is gone (Introduced
by stays in the facts). Today's call list shows the next step, not the intro. `namePlaceholder` in
`store.ts`: a linked "Unknown …" Contact takes the researched person's name on save or re-import; a real
name is never replaced. Silver Fox data: David Neuberger (Programs Committee Chair per an undated LinkedIn
post; confirm on the call), office (713) 467-5900.

## 2026-12-03 — Speaking uses the dashboard funnel card (Ummon)

Tom: "we already have a leads funnel … repurpose it" (screenshots: Speaking step chips vs the dashboard
"Next sales actions" card). The card's step list moved to `src/components/FunnelStages.tsx` (thermometer
heat by step 1-5, step 4 shakes, step 5 lock, tap a step to open its items, `RankMarker`); the dashboard
`PipelineMrrStatCard` now renders through it (same markup, same output), and Speaking › Opportunities is
`OpportunityFunnel` on the same component: steps named by the next action (Reach out, Follow up until
they answer, Agree a date, Give the talk, Log the leads), "N due" on the right, groups in call order,
each linking to its opportunity page. The chips and the Opportunities table are gone; Today and Results
still use `ListTable`. Not moved into the CRM data model (Pipeline/MeetingLead): Speaking groups stay
out of the sales lead counts.

## 2026-12-03 — Speaking is a 5-step funnel (Ummon)

Tom (Silver Fox showed "Follow-up due" though nobody had reached out): "a funnel … similar to our leads
funnel". `src/lib/speaking/fields.ts`: statuses are the steps 1 Not contacted (researching) → 2 Waiting on
reply (contacted) → 3 Talking (new `talking`) → 4 Booked → 5 Talk given (done), plus Declined. `FUNNEL`,
`funnelStep`, `NEXT_STEP`. The old `follow_up` status and `effectiveStatus` are gone: being due is shown
apart from the step (`dueText` in `format.ts`); old `follow_up` rows read as contacted (`funnelStatus`).
`logActivity` only moves forward: replied → talking; contacted/followed_up never pull a talking row back.
Quick buttons on the opportunity page: Left a message / Emailed (step 2), Talked to them (step 3).
Opportunities page: step chips with counts as the filter; detail page: 5-segment progress bar + "to move on".

## 2026-12-03 — Speaking lists fit the phone (Ummon)

Tom (phone screenshot of Opportunities): no sideways scrolling; a table with little in it, tap a row for the
detail page. `src/app/(app)/speaking/ListTable.tsx`: two fixed columns (name + one grey line | status/due),
whole row links to `/speaking/opportunities/<id>`. Used by Opportunities, Today (call list, talks next 7 days)
and Results (talks given). Call cards removed; Call / Email / Website and "I just called / left message /
emailed" moved to the top of the opportunity page (`ReachOut`). No `min-w-[…]` tables left in Speaking.
Not checked on screen locally (`next dev` still blocked by the #384 slug clash).

## 2026-12-03 — Showrunner Ideas tab; Plan a video first on New video (Johnny)

Tom: "a tab for ideas so I don't forget them, but not necessarily do them … a table with the ideas and a way to star
certain ones so they're at the top." Showrunner tabs are now Overview, **Ideas**, Series, Leads, Reports, Videos.
- `/showrunner/ideas`: one box + Add at the top (phone keyboard mic works). List = starred first, then newest.
  Star is one tap, optimistic (the row moves at once; a failed save puts it back with a message). Tap a row to open
  it: edit the idea, a longer Notes field, Save, **Plan it**, Archive. Archive shows an "Undo" toast (7 s); archived
  ideas sit under "Show archived (n)" with Restore and a two-tap delete-for-good. No browser dialogs.
- Plan it opens `/showrunner/plan?idea=<id>` with the idea (and its note) in the concept box; `createPlan` links the
  idea to the new plan (`ShowrunnerIdea.planId`, SET NULL if the plan is deleted) and the row shows **Planned**
  (links to the plan); the button becomes "Plan it again".
- New video (`/showrunner/new`): a **Plan a video first** card at the top (links to `/showrunner/plan`); when opened
  from Start filming it says "Plan: <title>" with the plan link instead.
- Data: `ShowrunnerIdea` (migration `20261203190000_showrunner_ideas`, additive, forced RLS), scoped to the channel
  brand (`showChannelBrand`) like plans. Actions return `{ ok, error }` (no revalidate; the client owns the list).
- Checks: tsc, eslint 0 errors, vitest 2751 passed (new `ideas.test.ts`); scratch-DB `migrate deploy` + `migrate diff
  --exit-code` clean. Headless 412 px on a private DB copy (dropped after): add x3, star moves to top, note saves,
  archive + Undo, archive survives reload, Show archived, Plan it prefill, Planned badge, New video card; 0 px
  sideways scroll, no page errors. Not run locally: a real plan created from an idea (no OpenAI key in local env).
## 2026-12-03 — Speaking phase 2: Contacts as the record, phone call list (Ummon)

Tom's requirements via ChatGPT (`~/Documents/speaking/2026-12-03-requirements-from-tom-via-chatgpt.md`,
board 33ccdc5f6ea5); plan `~/Documents/speaking/swapp-speaking-phase2-plan.md`. No Asana.

- **Organizer = Contact.** `src/lib/speaking/store.ts` `findOrganizer` (pure): email in any of the
  4 email fields → phone where names fit → same name + same company; 2+ hits = `ambiguous`
  (left for a person). `linkOrganizer` fills blanks only, adds one provenance line
  (`Speaking <date>: <org> (<source>)`), tags `speaking` (CUSTOM, so no funnel/pipeline
  automation). No person name → placeholder `Unknown Speaker Booker - <company>` (Donna's
  rule, never an invented name). No name/email/phone → no Contact, reported "No organizer yet".
  Company = organization text before " - ".
- **Dry run.** `importOpportunities(..., { dryRun })` runs the real import in the transaction and
  throws a sentinel to roll back; the report (counts + per-row organizer outcome + introducer)
  is exact. Import CSV screen previews first, then "Save"; API `op=upsert` takes `dry_run: true`.
- **New fields** (migration `20261203200000_speaking_contacts`, additive): intent, topic, region,
  nextEventAt, applicationDeadline/Url, speakerAdmission, costNotes, audienceFit, recording,
  introducedById (→ Contact, relation `SpeakingIntroducer`; organizer relation renamed
  `SpeakingOrganizer`, no DB change). Settings: dailyCallTarget 5, monthlyContactTarget 25.
  CSV accepts Donna's research-expansion names (engagement_intent, next_event_date, cost);
  unreadable research wording goes to notes, never rejects a row. `parseEventDate` reads "6:00 PM".
- **Today page** = goals (talks/week, calls today, organizers reached this month, booked · given),
  call list cards (region tier → priority → due; tap call/email/site; "I just called / left
  message / emailed" logs and sets follow-up +7/+3/+5 days), talks next 7 days, drafts.
- Checks: vitest 2763 passed / 5 skipped (Speaking 80); tsc clean apart from `leaflet` missing in
  the shared local node_modules (main's dependency, CI installs it); eslint 0 errors. Local dry run
  of `~/Documents/speaking/silver-fox-test.csv`: 1 new opportunity, 1 new Contact, Contacts 14 → 14
  (rolled back). Not checked on screen: local `next dev` still fails on the #384 slug clash.
- Open: Tom's yes for the live Silver Fox import (one row), then the 154; Tom to decide whether
  form-only rows (106) get placeholder Contacts.

## 2026-12-03 — Plan a video: the director before filming (Johnny)

Tom: give Showrunner a concept on the phone and get the key points, the first line and a thumbnail-ready title
before anything is filmed (the scorecard only grades after). Overview now has **Plan a video** beside New video.
- `/showrunner/plan`: concept textarea (phone keyboard mic for dictation) → `createPlan` → Johnny's plan; saved
  plans listed below. `/showrunner/plan/<id>`: 2-3 title + thumbnail-word options (each with its own first line;
  "Use this one" picks), running order with Tom's fixed intro line, 3-5 beats (say / show), b-roll, last line + CTA,
  "Before you film", "Why this should score well". **Change something** rewrites the whole plan (`refinePlan`);
  every version is kept (`versions`, last 30) and Tom's asks are listed. **Start filming** sets `startedAt` and opens
  `/showrunner/new?plan=<id>` with `planInstructions()` prefilled (≤4000 chars, first line `[Video plan <id>]`),
  which goes through the existing instructions path (app intent / `/phone?instructions=` → gate.json
  `instructions` → `tom_note` in Johnny's prompts). The episode page finds the marker in `instructions` and shows the
  plan in a folding **Plan** section above the scorecard. Delete is behind a second tap.
- AI: OpenAI Responses, `gpt-5.5` with `reasoning.effort: "none"` (`SHOWRUNNER_PLAN_MODEL` /
  `SHOWRUNNER_PLAN_EFFORT` override), strict JSON schema, `store:false`, 55 s timeout, 40 plans/hour/user. Measured
  ~15 s per plan or rewrite (gpt-5.5 low ~21 s, gpt-5.4 low ~28 s; gpt-4.1 ~7 s but invented facts). No Anthropic
  key exists for SWapp; the existing `OPENAI_API_KEY` is used. Failure = plain error, nothing saved (no fallback).
- Guidance: `src/lib/showrunner/plan-guidance.ts` is the condensed, public-safe copy of All Thing
  `sops/sop-video-scorecard.md`, the autopilot `PACKAGING_RULES` + thumbnail-word rule, SHOW-BIBLE,
  CHANNEL-STRATEGY (three playlists) and CTA-MATRIX (realestatebookkeeper.com, editable per plan by chat). Refresh it
  by hand when those change (SWapp cannot read ripley). Intro line is a constant there, never AI-written.
- Data: `ShowrunnerPlan` (migration `20261203120000_showrunner_plans`, forced RLS like ShowrunnerStudio), scoped to
  the channel brand (`showChannelBrand`, TREB for Lochside) so the episode page finds it.
- Checks: tsc, eslint 0 errors, vitest 2745 passed (12 new in `plan.test.ts`). Local 412 px run on a private DB
  copy (`swapp_plan`, dev-bypass QA user): concept → plan 15.8 s, rewrite 14.4 s, Start filming prefilled New video,
  episode Plan section; no sideways scroll, no page errors. `next dev` still needs `api/proposal/[token]` moved aside.
- Not built (next): a filming checklist from the beats, and the scorecard checking the video against its plan.

## 2026-12-03 — Original audio switch on the episode page (Johnny)

Pairs with showrunner-app `johnny/original-audio-switch`. `ShowrunnerVideoStatus.originalAudio Boolean?` (migration
`20261203070000_showrunner_original_audio`, additive; null = ripley has not said, shown as off).
- `OriginalAudio` switch under Full auto on `/showrunner/editor/<batch>`, at every stage (published too, with "Applies
  on the next rebuild."). Tap → `saveOriginalAudio` sets `originalAudio` + `settingsRequestedAt` (no `url: null`
  filter, unlike `saveVideoSettings`). `GET /api/showrunner/settings` sends `originalAudio` only when non-null;
  ripley writes it into gate.json (or `.batch.json` while sending) and reports it back via `episode_card` /
  `push_video_status.py`; the status push leaves it alone while a request is pending.
- Ripley does not rebuild an idle video for the switch alone; Request changes / Add clips do (the change planner also
  understands "original audio" / "camera sound" requests). Request changes copy now lists "original audio".
- Checks: tsc, eslint (0 errors), vitest showrunner suites, `test_push_video_status.py`. Local preview at 412 px
  (private local DB copy, dev-bypass login): switch ON for TREB 261202 test row, tap on a published row → ON +
  "Applies on the next rebuild." + "Sending to ripley…", no sideways scroll. `next dev` still needs the
  `api/proposal/[token]` folder moved aside (see Speaking entry below).

## 2026-12-02 — Request changes, Clips on this video, folding scorecard (Johnny)

Episode page `/showrunner/editor/<batch>`. Pairs with showrunner-app `johnny/request-changes`.
- `ShowrunnerVideoStatus` + `changeRequest`, `changeRequestedAt`, `changes` (Json), `footage` (Json) (migration
  `20261203040000_showrunner_change_requests`, additive).
- **Request changes** (`RequestChanges`, shown once the video has a YouTube link or a request exists): textarea
  (phone keyboard mic works) + Send → `requestChanges` sets `changeRequest`/`changeRequestedAt`. Ripley's
  `showrunner_review.py --requests` reads `GET /api/showrunner/changes`, records it, POSTs `{batch, requestedAt}` to
  clear (only that request, not a newer one). Johnny plans and the autopilot rebuilds and uploads a NEW private video;
  the old one is deleted only if still private and the sign-in allows it. Status comes back on the status push as
  `changes` {text, state queued|planning|rebuilding|waiting|uploading|done|error, message, summary, cannot[], newUrl,
  oldVideo}; the box shows "Working on your changes" / "Re-uploading" / "Done — new video is up" / the error.
- **Clips on this video** (`EpisodeClips`): ripley's `footage` (every file under the episode's 02 Video, via
  `episode_card`) as "On ripley", then phone clips still coming (`files`, including Add clips batches folded in by
  `push_video_status.py`) as Sending NN% / Waiting. No change to `push_video_status.py`: queue.json fields pass through.
- **Scorecard** folds (`Collapsible`, closed by default, choice kept per browser in localStorage
  `showrunner.episode.scorecard`, guarded with try/catch).

## 2026-12-02 — Speaking engagements (Ummon)

Tom: a Speaking section "to track it all and help us get opportunities and leads and follow ups
and bookings". Spec `ripley:~/Documents/speaking/swapp-speaking-spec.md` (Tom OK 2026-12-02: 2
talks a week, one morning line on the calendar, Zoho subscription yes); fields follow Donna's
`~/Documents/speaking/swapp-fields.md`. Menu **Speaking** (after CRM, `g k`), tabs Today ·
Opportunities · Calendar · Results; detail at `/speaking/opportunities/<id>`.
- Migration `20261203000000_speaking` (additive, RLS on all 5 tables): `SpeakingOpportunity`,
  `SpeakingActivity`, `SpeakingLead` (→ `MeetingLead`), `SpeakingDraft`, `SpeakingSettings`.
  Enums are text, validated in `src/lib/speaking/fields.ts`; day fields are Central "YYYY-MM-DD".
- "Follow-up due" is derived (open row with next_follow_up ≤ today). Weekly goal counts booked/done
  talks dated Mon–Sun Central. Booking needs the slot; booking adds the contact to Contacts.
- CSV import (Opportunities → Import CSV) and Donna's API `GET/POST /api/speaking` (pipe token;
  ops upsert, activity, draft, handed_off). Re-import matches id, else organization + city, and
  keeps SWapp progress fields (status, follow-ups, dates, counts, notes) unless empty. Research
  text is tidied: "not published" → blank, first email/link pulled out, rest kept in notes.
- Calendar feed `/api/speaking/feed/<brand>.<user>.<version>.<hmac>.ics` (AUTH_SECRET HMAC; new
  link bumps version; creator must still be active staff). Talks timed; one all-day line per day
  ("Speaking: 3 follow-ups, 1 talk", overdue rolls into today). Tom subscribes in Zoho.
- Drafts never send: no mail/SMS import (a test checks). Approve = Tom's accounts only
  (`PIN_REQUIRED_EMAILS`); Donna lists approved drafts, makes the Zoho draft, marks handed_off,
  and sends only on Tom's same-turn "send".
- Checks: tsc, eslint, vitest 2722 passed (62 Speaking), `next build` ok. Local preview (ripley
  :3048, local DB): Donna's 154-row CSV imported 154/0 skipped, re-import 0 added/154 updated;
  follow-up, draft, approve, booking, goal "2 of 2", feed served, old link 404 after a new one;
  412 px no sideways scroll on all five pages.
- **Open (main, not this PR):** since #384 `src/app/api/proposal/[engagementId]` and `[token]`
  are sibling slugs, so `next dev` on main refuses to start ("different slug names for the same
  dynamic path"). `next build` and Vercel pass. For the preview the `[token]` folder was moved
  aside and put back. Fix: move `[token]/version` under `[engagementId]` or rename.
- Not done: Cal.com "Speaking inquiry" event type is not created (store its link in Calendar);
  Cal.com booking sync and Zoho reply reading are phase 2.

## 2026-12-02 — Phone app 3.13: the send is a real foreground service (Johnny)

Tom's send `mx6kdmvx-132084` stopped at 65% (15:52, again 15:59): every SWapp WorkManager job sat
`BACKGROUND_NOT_RESTRICTED` unsatisfied on the Pixel.
- App 3.13 (versionCode 16): `UploadService` (dataSync FGS, wake lock) started from the picker hop / splash / resume
  when Android allows; `UploadWorker` is the fallback; shared `Sender`. 30 s retry, no growing backoff.
- `blocked=1|0` on every request → `phone_intake.py` keeps `.batch.json` `phoneBlocked` (latest wins, also on
  upload-status) → `push_video_status.py` → `ShowrunnerVideoStatus.phoneBlocked` (migration
  `20261202233000_showrunner_phone_blocked`) → episode page "Phone is blocking background uploads — tap to fix"
  (opens `swappsend://fix`, the app's Android settings page) and the production bar label.
- Not tested on a device: whether a dataSync FGS keeps running for an app set to battery "Restricted".

## 2026-12-02 — Instructions and Full auto on the episode page (Johnny)

- `ShowrunnerVideoStatus` + `instructions`, `fullAuto`, `settingsRequestedAt` (migration
  `20261202230000_showrunner_video_settings`).
- Episode page (`VideoSettings`, unpublished videos, also while sending): instructions textarea + Save, Full auto
  switch (saves on tap). `saveVideoSettings` sets `settingsRequestedAt`; ripley's `showrunner_review.py --requests`
  reads `GET /api/showrunner/settings`, applies, and POSTs to clear it. "Applies from the next build or Add clips"
  shows once the b-roll step is done.
- Video status push carries ripley's `instructions`/`fullAuto` (episodes from `gate.json` via queue.json; sending
  batches from `.batch.json` in `scripts/push_video_status.py`) but never overwrites a pending save.
- Pairs with showrunner-app #220.

## 2026-12-02 — Phone app 3.12: no screen of its own (Johnny)

Tom: status shows only on SWapp's navy episode page; the white New video screen in the app must go.
- App 3.12 (versionCode 15): `MainActivity` is a translucent hop, excluded from recents. `swappsend://pick`
  (with `auto`, `wifi`, `instructions`) → playlists question → picker → queue → SWapp on the new video's page.
  `swappsend://add?batch=` → picker → back on that video. `swappsend://cancel?batch=` stops the send, calls
  ripley `/cancel`, back to SWapp. Any other open goes straight to SWapp. Notification tap opens the video's page.
  Long-press shortcut opens SWapp `/showrunner/new`. Store/batch format unchanged, so running sends carry on.
- SWapp: Full auto and Wi-Fi only switches on `/showrunner/new` (localStorage, both on by default), passed to the
  app in the link; Add clips passes Wi-Fi only too. Episode page: Stop sending (Android) while clips are still
  sending; an unknown new batch id shows "On its way to ripley" and refreshes until ripley lists it.
- APK published on ripley (`send-to-ripley.apk`, `/app/version` 15); v14 kept as `*.bak-v14`.
- Gap: "Waiting for Wi-Fi" now shows nowhere (it was on the app screen); ripley cannot see it.

## 2026-12-02 — Every video in the bar; Add clips opens the app (Johnny)

- Bar: one thin row per video in production (cap 3, then "+N more" to Videos), sending/building first, then
  waiting, then stopped, newest first in each. It showed only the oldest unpublished row before (upserts bump
  updatedAt in push order, so the oldest row looked newest).
- Add clips on Android opens the app (`swappsend://add?batch=`, app 3.10, versionCode 13) instead of ripley's
  web send page, which stops when the browser leaves the screen (batch mx6kpgni-u8caos stalled at 7 MB).
  Older apps fall back to the web page.
- App 3.11 (versionCode 14, published to ripley's /app.apk): **Wi-Fi only** switch next to Full auto, on by
  default; sends need an unmetered network ("Waiting for Wi-Fi" on mobile data). Not yet installed on Tom's phone.
- `push_video_status.py` folds Add clips batches into the video they join (files, counts); `phone_intake.py`
  reports `addTo` for live batches.

## 2026-11-30 — Japan day tabs: Lodging, Transit, Cafes, Gyms, Music (Ummon)

Five new tabs after Overview, each showing its slice: stays, travel legs, and
the matching day-to-day spots (Cafes = Cafe + Work spot; Gyms = Gym + Martial
arts; Music). Adding from a day tab files the spot under its kind. New "Cafe"
spot kind. Places keeps options + places to go; "Travel & essentials" is now
"Essentials" (documents, needs, entry, home). Checks: travel vitest 36 passed,
tsc 0, eslint 0 errors, next build clean. Branch `ummon/japan-day-tabs`.

## 2026-11-30 — Japan Gate tab (Ummon)

The money steps have their own first tab, "Gate": opening the Japan trip lands
on Gate (target date, fund, the 8 steps in order). The prep tab keeps
documents and home tasks only. No model, action or test changes; travel vitest
35 passed, tsc 0, eslint 0 errors, next build clean. Branch `ummon/japan-gate`.

## 2026-11-30 — More coming hold and Stopped state (Johnny)

Episode page: next to Add clips, **More coming** sets `ShowrunnerVideoStatus.held=true`
and `holdRequestedAt=now`; held shows **Waiting for more clips** and a **Go ahead**
button (`held=false`, `holdRequestedAt=now`). Migration
`20261130230000_showrunner_hold`. Ripley polls `GET /api/showrunner/hold?brand=<slug>`
(status token) for `{batch, project, held, holdRequestedAt}`, acts, then
`POST {brand, batch}` clears the request; `POST {brand, batch, held:false}` when
Add clips or Finish released it on ripley. A stage line starting `Stopped:` now
shows red (production bar, episode page, Videos list "Stopped") instead of the
old step. Ripley half (review timer, autopilot hold, crash Stopped line) is a
separate showrunner-app change.

## 2026-11-30 — Japan money steps and fund (Ummon)

The Japan trip's prep tab opens with "Money steps, in order": the 8 debts and
money tasks in attack order (taxes, comptroller letter, both cards, Jimmy,
VA/teeth, Rodeo, then the USAA Japan fund), each with amount, due date and a
tick box. The header shows the target trip date (or "not set yet") and the
Japan fund (USAA savings) against the trip budget. Overview has a Money steps
progress tile. New `money` section in `src/lib/travel/plan.ts` (generic detail
pages, add/edit/remove/move all work); seeds in `src/lib/travel/starter.ts`
(USAA Visa 2356 at $16,675.23 from Nov 28 books; Southwest card balance still
unknown, not in QuickBooks); old trips load them with "Load the money steps"
(new `loadMoney` action) or get them filled in by Switch to Japan. Checks:
travel vitest 35 passed, tsc 0, eslint 0 errors, next build clean. Branch
`ummon/japan-money-steps`.

## 2026-11-30 — Phone sends resume by themselves (Johnny)

Phone app 3.9 (versionCode 12): no Pause on the notification or in the app;
`ResumeWorker` restarts every unsent batch on app open and every 15 min
(KEEP, so a running send is untouched); failed files retried. Unsent batches
show in the app at any age. APK published to
`~/.local/share/swapp-phone-intake/send-to-ripley.apk` (v10 kept as
`.bak-v10`). Not tested on the emulator or phone. `mx2c2zqq-ef14da` (paused
at 73% on 3.7) resumes on first open of 3.9. Branch `johnny/phone-autoresume`.

## 2026-11-30 — Clip send status on the Videos tab (Johnny)

The episode page lists every clip in a live phone send (Paused/Sending/
Arrived/Waiting). The Videos list stays one compact card. Branch
`johnny/clip-list-on-detail`. Do not restart `swapp-phone-intake` while
`mx2c2zqq-ef14da` still has a `.part`.

## 2026-11-30 — In-progress sends on the Videos tab (Johnny)

The Videos list hid phone sends with no title or project. They now sit at
the top as **New video** with the stage line (Paused / Sending). Branch
`johnny/videos-in-progress`. Do not restart `swapp-phone-intake` while
`mx2c2zqq-ef14da` still has a `.part`.

## 2026-11-29 — Custom instructions when creating a video (Johnny)

New video / send app / send page take an optional instructions box. It rides
on the upload as `instructions` in `.batch.json`. Pair with showrunner-app
`johnny/custom-instructions` so ingest copies named extra footage and Johnny
follows the note. Phone app 3.8. Do not restart `swapp-phone-intake` while
`mx2c2zqq-ef14da` is still sending.

## 2026-11-28 — Approve title screen recuts the video (Johnny)

Approve sets `titleScreenApprovedAt` and `titleScreenRecutRequestedAt`.
Ripley `showrunner_review.py --requests` recuts the show with that open
(private). Page shows “Putting this title screen on the video…”. Pair
with showrunner-app `johnny/title-recut`.

## 2026-11-28 — YouTube reconnect vs Showrunner (Johnny)

Settings “connected” was Bookkeeping Conroe’s YouTube row; Showrunner
Overview always reads The Real Estate Bookkeeper (`showChannelBrand`).
Reconnecting from Settings while on BKC saved a new refresh token on BKC
and left TREB on the old one (`invalid_grant`). Prod copy 2026-11-28
17:19Z: TREB ciphertext now matches BKC (channel `UCK8UR3T14CPAH-XeX_eBTKA`).
Code: reconnect fans the token out to every brand already on that channel;
disconnect revokes at Google only if no sibling remains; expired analytics
marks TREB ERROR so Settings can show Needs attention. Branch
`johnny/youtube-share`.

## 2026-11-28 — Mailroom retired; mail tools live in `tools/mail` (Ummon)

Tom retired Mailroom. PR #357 moved `mail`, `zoho-html-draft`, `text`, `calendar`/`cal`,
`calendar-notify`, `mail-retain` (+ config, units, 212 tests) into `tools/mail`; install on
ripley with `tools/mail/install.sh` (→ `~/.local/share/swapp-mail`, `~/.local/bin` wrappers,
units). Re-run it after any merge touching `tools/mail`. Donna's worker loads the mail tool from
the install (`DONNA_MAIL_BIN`); Tom's never-block and keep rules now live in `~/.config/mailroom/`.
The Scanner no longer runs mail-sort, spam sweep/patrol or the spam/newsletter reviews;
`/scanner/spam` and `/scanner/newsletters` redirect to Donna. `swapp-scan-prod` moved to #357.
Off and deleted on ripley: spam-patrol, spam-sweep, mail-sort, spam-report, digest-sweep units,
the Mailroom web app; dalliance's `mail`/`cal` forward to ripley. GitHub `lochsidellc/mailroom-app`
archived (read-only); local checkouts in the Trash. Left alone: dalliance's old checkout, which holds
uncommitted `gdrive` (Google Drive) work its `~/.local/bin/gdrive` still runs. Older notes below that
name `~/projects/mailroom-app` are history.

## 2026-12-05 — Van removed (Donna)

Tom no longer wants Van in SWapp. The code as it stood (origin/main 5c98f4d) is kept on the
branch `archive/van`; restore from there. Removed: `src/app/(app)/van/` (5 tab pages, layout,
load, client, actions + test), `src/lib/van/` (plan, starter + test), the AppShell **Van** nav line
(and its Caravan icon import) and the `nav.van` / `g v` command. **Kept on purpose:** the `VanHunt`
Prisma model, the `Brand.vanHunt` relation and table (migration `20261128160000_van_hunt`).
Dropping the table deletes production rows, which needs Tom's yes; if he gives it, add a migration
that drops `VanHunt` and its policy, and remove the model. `~/Documents/van` is untouched.
Checks: tsc clean; lint 0 errors (11 old warnings); vitest 2,764 passed / 5 skipped; `next build` ok.
The two 2026-11-28 Van entries below are history.

## 2026-11-28 — Van: tabs, savings bar, one top pick (Donna)

Tom: tabs like Showrunner, swipe between them; open on a savings status bar (target $40,000) and
ONE top option. Tabs (`van/layout.tsx`, `SectionTabs` + `SwipeBetweenTabs`): **Overview** `/van` ·
**Vans** `/van/vans` · **Checklist** `/van/checklist` · **Costs** `/van/costs` · **Must-haves**
`/van/needs`; each page reads the hunt through `van/load.ts` and renders `VanClient` with a `view`.
Overview: "Savings for the van" (saved, %, progress bar, "$X to go", top pick's cash needed;
Update savings edits saved and target), then the top pick card. Plan JSON gains `savings`
({target, saved}, default {40000, 0}) and `topPickId` (cleared if that van is removed; unknown ids
read as null) — no migration, `parsePlan` fills both. Before a pick is chosen, Overview shows the
first van not Passed and says so. The shortlist starter makes Donna's #1 (2018 ProMaster, Austin)
the top pick. "Make top pick" on each van card. Checklist tab: one van's 16 ticks, open, starting
on the top pick, with a van picker. Actions revalidate `/van` as a layout.
Saved amount starts at $0: Tom enters it (no bank data is read).
Checks: tsc clean; lint 0 errors (11 old warnings); vitest 2,508 passed / 5 skipped (52 van);
`next build` ok (5 van routes). Headless at 412 px with touch on a private local DB (`swapp_van2`,
port 3126, `connection_limit=3`): starter, savings $10,000 -> 25% (survives reload), swipe left
Overview -> Vans -> Checklist, Make top pick then Overview shows it, checklist tick saves, swipe
right on Overview stays, no sideways scroll on any tab, no page errors.

## 2026-11-28 — Van hunt menu (Donna; built by a Codex Worker, finished by Donna)

Tom: a new menu item **Van** for the camper-van hunt, "use your best guess". Brief:
`ripley:~/Documents/van/codex-brief.md`; research: `~/Documents/van/shortlist.md`. Added **Van**
(`/van`, Caravan icon, `g v`, aliases van/camper/shortlist), modeled on Travel (#254): `VanHunt`
is one brand-scoped JSON plan with forced RLS (migration `20261128160000_van_hunt`, additive, one
table); staff-only reads and actions use the authorized brand transaction; edits lock the row
before applying one change; status and checklist changes touch only that van; starting never
overwrites an existing hunt.

`src/lib/van/plan.ts`: must-haves, candidates, costs, seven statuses (Watching · Asked seller ·
Going to see · Inspected · Offer made · Passed · Bought), 16 inspection / test-drive ticks per van
(in a closed "Inspection & test drive · n / 16" section), validation, sort (status, then price),
cash needed = price + 6.25% Texas tax + $33 title ("before registration, inspection, insurance";
$44,000 -> $46,783), cost totals. `starter.ts`: Donna's 2026-11-28 five vans (3 picks, 2 backups),
six must-haves, five unquoted cost lines; unknown specs stay blank. Plain listing links only; no
contact or send features. `formatMoney` shows cents as two digits ($47,845.50, not $47,845.5).

Checks: `tsc` clean; `npm run lint` 0 errors (11 old warnings); `vitest` 2,504 passed / 5 skipped
(48 van tests); `next build` ok. Headless click-through on a private local DB (`swapp_van`, cloned
from `swapp_travel`, port 3125, dev bypass): empty page offers the shortlist; starter shows 5 vans;
status change and a checklist tick both survive reload; cash $46,783 shown; 412 px has no sideways
scroll; no page errors. Note: the shared local Postgres on :5434 was full (`swapp_live` held 82
connections from other dev servers); the preview used `connection_limit=3`. Codex's sandbox could
not run `next build`, headless Chromium or git; those were done outside it.

## 2026-11-28 — Website traffic: domain links + all sites (Johnny)

Traffic overview headings are the bare domain (`bookkeepingconroe.com`) and
open the live site in a new tab. Combined stays business-only (BKC + TREB).
After those two, swipe includes the three music sites from `src/lib/sites.ts`
(easyweddingband.com, southernrockguitarist.com, bluesbandforhire.com). Music
analytics show an amber "not connected yet" until GA4 is wired. Demo :3118
`/website`. Music page now imports the same site list.

## 2026-11-28 — Title screen preview + collapsed voice tests (Johnny)

Episode page: Hear the voice is a closed accordion. Every episode shows the
open-card still (daily: domain + Day N; weekly: custom series open) with
Approve. Approval is SWapp-only; it does not recut or publish. Demo :3117
`/showrunner/editor/mwzglzlj-5643aa`. Showrunner worktree
`showrunner-title-preview` draws the daily card and pushes `titleScreen`.

## 2026-11-27 — Bigger SM7B punch A/B (Johnny)

Tom picked 7, said 5–7 still had no real low-end punch and the differences
felt tiny. Cause: first EQ was ~+4 dB at 110 Hz, then loudnorm ate it, and
phones barely play 110 Hz. New clips 8 (180–250 Hz phone punch), 9 (Pixel
lows grafted under SM7B), 10 (radio wall, too much on purpose). Recut waits
on 8, 9, 10, or a blend.

## 2026-11-27 — SM7B chest / Stern EQ on the episode page (Johnny)

Tom picked clip 5 (SM7B STS). It was thin on bass. Same take now has 6
(+5 dB @ 110 Hz chest) and 7 (more proximity bass + radio compression +
3.5 kHz bite). 5 stays as the uneq'd reference. Recut still waits on 6 or 7.
Files `public/showrunner/audio-ab/6-sm7b-chest.mp3` and `7-sm7b-stern.mp3`.

## 2026-11-27 — Proposal builder spec 06: start on the 1st, full first month, credits carry over (Ummon)
- `src/lib/quotes/serviceStart.ts`: `serviceStartMonth` (default 1st of next month, Chicago; with a cleanup plan always the wrap-up month), frozen at selection. Proposal/agreement/receipt: "Service starts <Month 1, YYYY>. Billing is on the 1st of each month after." Live defaults never shown to clients before selection.
- "The first month is billed in full..." line; no proration.
- Credit reason shown to client; remainder above today's payment stored at signing in `proposalAcceptance.creditRemaining` (+ reason), shown to staff on the offer page for the next invoice (SWapp does not bill monthly; applied by hand). Duplicate/replace clears credit, reason and explicit start month.
- Follow-up: no "Mark credit applied" step yet.

## 2026-11-27 — Hear the voice on the episode page (Johnny)

TREB 261127 (`mwzglzlj-5643aa`) episode page plays five 20-second treatments
under Watch / visibility: Pixel original, original at −14 LUFS, Isolator
(what shipped), light local chain, SM7B speech-to-speech. Files in
`public/showrunner/audio-ab/`. Other episodes hide the block. Recut waits
on Tom picking 2, 4, or 5. Demo :3114.

## 2026-11-27 — Proposal builder spec 05: Desktop -> Online migration priced by size (Ummon)
- `src/lib/quotes/desktopMigration.ts`: none / Fresh start ($640) / Full history ($640 + $150/yr up to 5 + band add $0/150/300/500); add-ons payroll history $150, inventory $200, open jobs $150, each extra Desktop file (spec 02 companies) $250; balance check included. Placeholders pending Tom; editable in options templates.
- The flat $640 option lives only in the DB (options template row). Legacy proposals keep it via their snapshot. New proposals detect it by exact-name match or `role: "desktop-migration"` (options-templates editor) and suppress it when a sized migration is chosen: never stacks. No DB reads were used.
- Open minors: role-tagged option suppressed even if monthly; invalid text in override inputs clears the saved override.

## 2026-11-27 — Proposal builder spec 04: cleanup wrap-up date, fixed monthly start, payment plan (Ummon)
- `src/lib/quotes/cleanupPlan.ts`: per-proposal cleanup plan (created only by explicit staff action). Wrap-up default = start + max(30 d, ceil(backlog months / 3) months), Chicago calendar. Before selection surfaces show "about N weeks after you accept"; at selection start = +14 d, default recomputed, stale overrides reset with a staff flag.
- Monthly start = wrap-up date or cleanup completion, whichever first. New clause "Cleanup Wrap-Up and Extension": client delay billed at the monthly rate (replaces the $150 file fee that month), our delay free.
- Cleanup payment plan: monthly installments (default) / pay in full / 50-50; nothing charged today.
- 12-month + cleanup agreements no longer claim service is "paid in full today" (it never was; recurringDueNow is 0 with cleanup).
- Open minors: installment count can vary by start day for ~30-day plans; plan month count skips the legacy period availability filter.

## 2026-11-27 — Proposal builder spec 03: complexity checklist + "Why this price" (Ummon)
- One checklist on the complexity step (`src/lib/quotes/complexityDrivers.ts`): inventory/COGS, POS, online store, MCA/loan splits, personal commingling, 1099 filing (new, priced; placeholders pending Tom), plus payroll / sales tax / project tracking / mixed books folded in as "Included in <line>" (no double charge).
- Online store / POS rows have a "Payouts come through" picker; the chosen platform is counted once. Commingling and MCA/loans add a per-cleanup-month line only when there is cleanup.
- Client-facing "Why this price" per selected tier from the published snapshot; hidden for legacy proposals. Per-company checklists for added companies with own files. Defaults editable in options templates.
- Open minors: Grow display lines can differ from the charged total when every driver has an exact override; no builder toggle yet for Sales Tax / Project Tracking add-ons.

## 2026-11-27 — Proposal builder spec 02: multiple companies as one bundle (Ummon)
- Package pricing moved out of the builder into `src/lib/quotes/packagePricing.ts` (golden tests: 19 prices + thresholds identical); bundle math in `src/lib/quotes/companyBundle.ts`.
- `assessment.companies` is canonical (`assessment.accounts` mirrors the main company). Added companies with their own QBO file are priced from their own accounts + properties, 20% off (rounded up to $5); locations $25/mo each; new-file setup one-time (override -> template -> catalog `new-quickbooks-file` if > $0 -> $150). Defaults editable under "Bundle pricing" in options templates; final amounts pending Tom.
- `pricing.companyBundle` in the snapshot is what preview, public page, checkout, select and agreement read. Legacy proposals byte-identical.
- Select/agreement routes now load `engagement.status` for the freeze check.
- Not yet per company: payroll/complexity (spec 03), cleanup/onboarding scaling (spec 04).

## 2026-11-27 — Review privately, restore teaser, visibility (Johnny)

Tom: Start on the title is full width; Put the teaser back is the same slot
when it is off (visible while the remake runs). Published line names
Private / Unlisted / Public. Watch is full width. Private / Unlisted /
Public buttons change YouTube privacy. New uploads stay private until he
okays them. Audio sample not built this round.

Migration `20261128020000_showrunner_visibility`. Pair with showrunner-app
`johnny/review-visibility`.

## 2026-11-27 — Proposal builder spec 08: expiry, replace, tests hidden, company warning (Ummon)
- Every send/publish path stamps `expiresAt = min(sentAt + validity (default 30 d, editable 1-365 on the offer page), promo deadline)` via `src/lib/quotes/sendExpiry.ts`; re-send extends/revives; frozen quotes never get one. Expired unsigned page shows "This proposal has expired"; select/sign/pay refused server-side.
- "Replace this proposal" (offer page): draft with `replacesQuoteId`; publishing/sending it expires the old one, whose page links to the new one. No email.
- `/offers/review`: one-time list of sent, unaccepted quotes with no expiry; "Expire now" per row/selection.
- Test proposals hidden from offers list/dashboard/metrics (`?showTests=1`) and can no longer take real payments (payment-intent 409, webhook won't settle).
- Follow-ups: editing validity on an already-sent quote only affects future sends (should it move the current expiry?); publish promo cap ignores `suppressPromotions`; `/offers/review` take 100 no paging.

## 2026-11-27 — Teaser before the title (Johnny)

On the episode page transcript: Johnny's teaser is highlighted. Highlight
another stretch and tap **Use this as the teaser**, or **Start on the title —
no teaser**. Ripley splices the existing show (no graphics re-run) and recuts
YouTube if the episode is live. Migration `20261128013000_showrunner_teaser`.
Pair with showrunner-app `johnny/teaser`.

## 2026-11-27 — Proposal builder spec 01: account inventory + volume clause (Ummon)
- Builder Scale step: per-account inventory (kind, label, last 4, open/closed, monthly count, measured/estimated, source). Open total sets the transaction band everywhere (`src/app/(app)/offers/builder/effectiveAssessment.ts`); manual override needs a reason. Core: `src/lib/quotes/accountInventory.ts`.
- Public/preview "How we sized this" table from the whitelisted `accountInventory` payload (open rows only, no ids/sources); shown only when the snapshot has open accounts.
- Agreement: "Volume-Based Pricing" inserted at render time after "Service and Price Guarantee" (later clauses renumbered); not stored in the default template; hourly agreements never get it; signed text never rebuilt. Hourly builder strips raw `{{tokens}}`.
- Open: hourly brand templates with fee tokens now show blanks; mobile table scrolls sideways at 390 px.

## 2026-11-27 — Proposal builder spec 00: accepted proposals frozen + saved copy (Ummon)
- Rule (Tom, SJ Equity): an accepted, signed or paid quote is never changed, re-published, re-priced, expired, replaced, reminded or emailed by any code, job or migration. Guard: `src/lib/quotes/isQuoteFrozen.ts`, enforced under the row lock in `src/lib/quotes/mutationLock.ts`. No new code may send a client anything automatically.
- Saved copy: `src/lib/quotes/acceptedCopy.ts` self-fetches the public page (`?internal=1` + internal-viewer cookie, no view logged) and stores gzip+base64 HTML + sha256 in `Engagement.onboardingData.acceptedProposalCopy` (set-if-absent). Made after signing; staff "Save accepted copy" backfills old ones on the offer page.
- Paid (`completed`) quotes are readable again (receipt/confirm-payment 404 fixed); select/pay still refused. A staff email send claim never blocks a client select/sign.
- Follow-ups: backfill SJ Equity after deploy; move the copy to its own column (migration); PayPal stub always 409; waived zero-due path skips `onClientWon`. Specs and crew status: `~/.claude/team/proposal-builder/`.

## 2026-11-27 — Thumbnail wording looks confirmed (Johnny)

Tom's phone shot of the episode page showed radios and "Use this text",
which read as an unconfirmed pick. The current line is already on the
graphic. Resting state is now "{WORDING} — that's what's on the thumbnail."
Alternatives sit behind **Use different wording**.

## 2026-11-27 — Thumbnail text ships without waiting (Johnny)

Autopilot already publishes Johnny's pick. The episode page picker is a later
edit, collapsed under **Change thumbnail text**, available while encoding and
after YouTube (ripley remakes the picture and calls `set_thumbnail`). Tom
does not approve the wording to ship.

## 2026-11-27 — Transcript + thumbnail text on the production page (Johnny)

The top status bar and the Videos-in-production card open the same episode
page (`/showrunner/editor/<batch>`; old `/showrunner/production/<batch>`
redirects there). That page has the step list and render bars, the thumbnail,
3–5 wording options plus a custom field, a transcript accordion, Add clips,
and the scorecard once it is live. Picking new thumbnail words remakes the
picture while the video keeps encoding (ripley `johnny/thumbnail-copy`).
Migration `20261127233000_showrunner_thumbnail_copy`.

## 2026-11-27 — Render bars on the production page (Johnny)

The step list already had cut / whole-video bars under the current step when
ripley sends `render`. Layout now stacks on a phone (label above the bar) and
the page refreshes every 4s. Pair with showrunner-app `johnny/render-progress`,
which writes those numbers while ffmpeg is encoding.

## 2026-11-27 — Add clips on every episode (Johnny)

Tom: future uploads should not wait for more clips. Add clips stays available
at every production step, including after publish: recut, take down the current
YouTube video, republish. **Add clips** is on the Videos episode page (published
included), the production page, and the job bar. Finish stays only on videos
still waiting at the old gate. Pair with showrunner-app `johnny/add-clips-anytime`.
Did not touch AppShell NAV or Studio.

## 2026-11-27 — Tap the waiting card to act (Johnny)

Tom's phone screenshot is the Videos episode page on live SWapp: the card
tap already goes there, and that page had no buttons. Finish / Add clips
now sit on that same card. Videos list marks it "Waiting on you". Demo
`:3110`. Live still needs merge.

## 2026-11-27 — Waiting on you: Finish and Add clips in SWapp (Johnny)

Tom: "waiting on me" needs a button, not copy that sends him to the send app.
Full auto off parks the video at step 6. SWapp now has **Add clips** (signed
`/phone?addTo=<batch>` → ripley send page) and **Finish** (sets
`finishRequestedAt`, writes `done/<batch>/.finish.json` on ripley). On the
Videos episode page, the production page, and the job bar. Demo
`http://100.98.89.93:3110`. Merge only when Tom says merge. Production Vercel
still needs `showrunner_review.py` to poll `/api/showrunner/video-finish` after
merge; :3110 writes the file itself.

## 2026-11-27 — Video job bar missing during a live phone send (Johnny)

Tom: bar at the top of every page while a video is being made, like Donna's job bar; tap for
that video's progress page. It was already in PR #249 but hidden during the current send
(`mwzglzlj-5643aa`). Cause: `loadVideoStatus` took 12 rows by `updatedAt` desc. Ripley upserts
the live send first, then 12 published videos in the same push, so the send is 13th and dropped.
Fix: load unpublished rows on their own (take 50), then recent published (take 12). Sending
stage percent fills the bar before steps exist. `ProductionBar` layout matches `DonnaCleanBar`.
Branch `johnny/video-bar`, worktree `~/projects/worktrees/swapp-video-bar`, demo
`http://100.98.89.93:3110`. Merge only when Tom says merge. Did not touch AppShell NAV or Studio.

## 2026-11-26 — Japan Budget tab as a compact table (Ummon)

Tom: Budget tab should use the same table styling as trip-prep / logistics.
`renderSections(["budget"], true)` with columns Item, Category, Planned, Actual,
Notes, plus a totals row. Branch `ummon/travel-budget-table`, worktree
`~/projects/worktrees/swapp-travel-budget`. No schema, AppShell, ads, scanner,
or showrunner changes.

## 2026-11-26 — Contacts: Close family / Family groups (Ummon)

Tom: two more groups, Close family and Family. Dropdown is All people / Close
family / Family / Close friend / Friend / Client. Tags seeded, no schema.
Google Contacts export (tmacdonald7@gmail.com, 432 cards, same book as the
Pixel) imported into Bookkeeping Conroe via pipe; Google Family/Friends labels
mapped to family/friend tags. Close family still needs Tom. Branch
`ummon/contacts-family`.

## 2026-11-26 — Contacts: Close friend / Friend / Client filter (Ummon)

Tom: try relationship instead of the All clients company picker. Dropdown is
All people / Close friend / Friend / Client. Tags `close-friend`, `friend`,
`client` are seeded (no schema). Client also matches `active-client` or a
company link so current bookkeeping clients show up. Close friend and Friend
need a tag on the person. Branch `ummon/contacts-relationship`.

## 2026-11-26 — Contacts: drop heading and filter card (Ummon)

Tom: remove the "Contact directory" heading and the filter card chrome (border,
background, padding, "Filters" label) so the search row sits on the page.
sr-only "Contacts" heading stays. Branch `ummon/contacts-filter-chrome`.

## 2026-11-26 — Contacts directory: hide the tag chip wall (Ummon)

Tom: the filter tag chips on `/contacts` are too many to show. Search, status,
client, brand, sort stay. Add contact / Import CSV / Tags (settings) stay. Per-row
tags in the list stay. URL `?tag=` still filters if present. Branch
`ummon/contacts-hide-tag-chips`.

## 2026-11-26 — Contacts directory: drop the three stat cards (Ummon)

Tom asked to remove the Showing / Tags / Page cards at the top of `/contacts`. Filters,
tag chips, Add contact / Import CSV / Tags, the list, and Previous/Next paging stay.
Branch `ummon/contacts-cards`, worktree `~/projects/worktrees/swapp-contacts`. No schema,
AppShell, travel, ads, scanner, or showrunner changes. Group-message work is a proposal
only until Tom says yes.

## 2026-11-26 — Client tags in Zoho (Tom: "just get a client tag")

Branch `donna/client-tags`. Step 2 can tag client emails with the client's name in Zoho,
optionally then Archive. Uses SWapp's Zoho OAuth connection (new scopes; Tom must click
**Reconnect so Donna can tag mail** in Settings once). Checks: worker unittest 27 OK, vitest
emailConnections+donna 61 OK, integration + UI scripts pass, `next build` clean. Not live-tested
against Zoho until Tom reconnects and runs a step. Open: "addressed" step (archive handled
client mail), tag Undo, Archive cold-storage policy.

## 2026-11-26 — Steps and gates (Tom: "just one step… buckets… options for those buckets")

Branch `donna/steps`. Donna now works in steps by default (`DonnaMailbox.settings.steps`,
missing = on). Step 1 sorts Inbox into buckets with a reason per email and moves nothing;
the step 1 page is the gate (per-bucket choice, per-email tick, live "step 2 will move"
line); step 2 moves only that. Automatic work is held in steps (notify, reconcile, history,
`idle:` cleans). `archive_rest` and the `inboxZero` setting are gone. Detail:
`docs/donna-email-pilot.md` (Steps). Checks: worker unittest 26 OK, vitest donna 25 OK,
`test_donna_integration.mjs` and `test_donna_ui.mjs` pass on the isolated dev DB/server.
Not done: client tags/folders in Zoho (Tom to choose), unread flag on bucket rows, the 36
put-back items still show as "filed to Archive" on old clean reports.

## 2026-11-26 — Inbox zero rolled back (Tom: "I don't trust this yet")

`archive_rest()` archived every *decided* Inbox thread, which bypassed the "never file client or
sales mail" rule and Mailroom's `keep` rules (final notice, will expire, collection, Double client
questions). 36 conversations went to Archive with no per-email reason, no client tag. On
2026-11-26 Ummon stopped `swapp-donna` (inactive), moved all 36 back to INBOX via
`unfile_via_imap` (36/36 verified), marked them `kept_in_inbox`, and relabelled their
`clean_filed` rows `Archive (put back)`. Backup of the local DB is in the session scratchpad.
SWapp's clean reports still list them as filed to Archive (stale). Do not restart the worker
with inbox zero on. Next: reasons on every move, client tagging, ask-when-unsure, a run report,
and Mailroom's rules (`~/projects/mailroom-app/config/mail-sort-rules.json`) as hard guards.

## 2026-11-25 (late) — Inbox zero (Tom: "clear the conversations")

- Setting `inboxZero` (default on, Limits on the Overview): after a Clean,
  every Inbox conversation Donna has decided on and did not file elsewhere is
  moved to Archive (verified copy, recorded for Undo, `filed` activity). Its
  request keeps its state, so needs-you work stays on Need you in SWapp. Mail
  she could not read, has not reviewed, or that Tom put back stays in Inbox.
  No extra model reviews.
- A daily limit is no longer an error: the pass stops, completes, and the next
  history pass waits until 00:05 UTC. No more red "Needs attention" for it.

## 2026-11-25 (late) — Donna Overview = live status and controls (Tom: clarity and control in SWapp)

- `/donna` Overview now says what Donna is doing (working / listening /
  paused / not running / daily limit reached), last check-in, what is queued,
  with Pause/Resume, Clean inbox now and Stop this clean. Today: filed (links
  to Undo), need you, reviews used of the daily limit (history share). *What
  she did*: last 12 filed / drafted / undo / problem / control events.
  *Limits*: reviews a day, background history on/off, history cap.
- `DonnaMailbox.settings` (migration `20261126100000_donna_mailbox_settings`).
  The worker applies settings from claim and heartbeat replies; heartbeats send
  `stats` (today's reviews) stored as `coverage.worker`. History off: backlog,
  reconcile and incoming jobs are not claimed or enqueued; cleans still run.
- Ripley service runs `--daily-reviews 500 --background-reviews 60`; SWapp
  settings override those once saved.

## 2026-11-25 (late) — Room for new mail; attachments only block mail that matters

- `swapp-donna.service` is installed and running on ripley (linger on), from
  `~/.local/share/swapp-donna/runtime/donna_worker.py`. First clean filed 13,
  left 26 on purpose, 8 for attachments, 17 deferred for retry.
- History (non-Clean) reviews now have their own cap (`--background-reviews
  60` of `--daily-reviews 200`); claims take clean/undo jobs before backlog.
- An unreadable attachment blocks filing only when some assessment is not
  `noise`/`information`.
- Repo unit template matches the installed unit.

## 2026-11-25 (late) — Donna files on her own (Tom: "yes. yes")

Tom saw the check-first flow make more work, not less. Decision: Donna files
allowlisted Inbox mail on her own inside the existing limits (allowlisted
folders, never Trash, never clients/contacts, never sends); Tom checks her
record with Undo afterwards. She runs as a standing service; Pause is the off
switch. Branch `donna/auto-clean`.

- Clean (`options.manual`, or `{auto}` from new mail) files directly and
  records each move for Undo. `options.preview` still moves nothing.
- Worker keeps `clean_decisions` (thread + fingerprint) so a decided Inbox
  conversation is not reviewed again until it changes; `--clean-threads`
  (default 100) per Clean.
- IDLE `notify` now queues one quiet automatic Clean (`eventKey` prefix
  `idle:`, `AUTO_CLEAN_PREFIX`) instead of an `incoming` job. The bar only shows
  cleans Tom starts. Lesson: a Prisma JSON-path `NOT` filter drops rows missing
  the key (SQL NULL), so filter on a non-null column.
- `/donna/email` lists **Filed by Donna** (last five cleans that moved mail).

## 2026-11-25 (night) — Clean inbox safety: check first, cancel, pause, undo (Ummon, Tom)

Branch `donna/clean-safety` off `origin/main`. Tom approved items 1–3 of the
plan (stop control incl. a Cancel button, undo, preview). Merged as #266
(`275bf87`); production migrations applied by the deploy. Ripley runtime
worker replaced with this version (old copy kept at
`~/.local/share/swapp-donna/donna_worker.py.before-clean-safety`).
- Follow-up (same night): queued cleans now say **Donna is not running** when
  there is no worker heartbeat in 90 s, instead of "starts when Donna is
  running" (Tom could not tell nothing would happen).

- **Check first.** Clean inbox now starts a read-only check (`options.preview`).
  Any clean job without a `plan` is a check, including production's pending
  `cmwwt5eee0001if07m0dvl8f1`. The clean page lists *Donna would file*, all
  ticked; *File the ticked emails* enqueues a clean with
  `{previewJobId, plan}` built server-side from the stored check. The worker
  files only plan threads whose fingerprint is unchanged, without another model
  review. The check now reviews already-assessed Inbox threads too (before, an
  assessed thread was silently skipped by Clean).
- **Cancel** on the clean page. Queued → `cancelled`, never claimed. Running →
  `cancelled` with the lease kept; heartbeat answers `cancelled: true`; the
  worker stops before the next move and reports what it filed.
- **Pause stops Clean.** Removed the paused-mailbox exemption in `claimJob` and
  `lockLease`; a running worker gets 409 and stops quietly (`LeaseLost`).
  Clean inbox is refused while paused.
- **Undo** per filed row and *Undo all*: enqueues `kind=undo`; the worker reads
  its own `clean_filed` record, copies back to Inbox, verifies, removes the
  filed copy, and marks the thread kept in Inbox. Logged as a `corrected`
  activity.
- Migrations `20261126090000_donna_clean_safety` (`DonnaJob.options`,
  `DonnaJob.result`) and `20261126090100_donna_job_cancelled` (status check
  adds `cancelled`). Applied to local `swapp_donna` only; no drift.
- Checks: typecheck clean; lint 0 errors (1 old warning); vitest 1,419 passed /
  5 skipped; worker unittest 18 passed; Donna integration and UI checks passed
  on 3130 (UI covers check/cancel/approve/undo, no sideways scroll at 360 /
  412 / 1280). Phone screenshots looked right. No live mail touched, worker
  not started.
- **Before any worker runs against production:** recopy
  `scripts/donna_worker.py` to `~/.local/share/swapp-donna/runtime/`. The old
  runtime copy files mail directly with no check.
- Known limit: a check reviews `--max-threads` (default 10) conversations per
  pass, within 50 reviews a day, so 75 Inbox emails take several checks.

## 2026-11-25 — Clean page must not show leftover mailbox lastError

- Inbox clean shows `job.error` only. A successful pass no longer writes
  “conversations could not be assessed” into mailbox `lastError`. Those
  retries already queue a backlog job. Email status shows a quiet
  “will be tried again” note from `deferred_threads`.

## 2026-11-25 — Richer Cleaning inbox bar (Tom: progress, n of total, ETA)

- The app-wide bar now matches the production-bar shape: current work, n of
  total, a progress track, percent, and an ETA once the worker has leased the
  job. Queued jobs say **Waiting for Donna** (amber). Tapping **Cleaning…** in
  the Donna modal closes it so the bar is visible.
- Worker heartbeats write `coverage.cleanProgress`. No standing worker; a
  live Clean still files Zoho Inbox mail on `--once`. Preview
  `http://100.98.89.93:3130/donna`.

## 2026-11-25 — Clean inbox status bar (Tom: modal closes, bar until done)

- Tapping **Clean inbox** closes the Donna modal. A light **Cleaning inbox**
  bar sits at the top of the app shell on every screen until that `kind=clean`
  job is no longer pending/leased. Tapping the bar opens `/donna/cleans/[id]`.
- `DonnaCleanBar` sits next to `ProductionBar` in AppShell (no NAV change).
  Status comes from `GET /api/donna/clean`. A `swapp:donna-clean` event shows
  the bar immediately after enqueue.
- Local preview still `http://100.98.89.93:3130/donna`. Do not tap Clean on
  production; that files live Zoho Inbox mail when a worker runs.

## 2026-11-25 — Production Donna mailbox enrolled (Tom: test the merge live)

- Production `DonnaMailbox` row exists for Bookkeeping Conroe: id
  `c662beac91b5701c499f15fd6`, key `zoho`, address
  `thomas@bookkeepingconroe.com`. Was paused; **resumed** for the first live
  inventory. DIRECT insert matched `addMailbox`. No schema SQL. Pooler 6543
  was not used.
- Vercel production now has `DONNA_WORKER_TOKEN` (secret),
  `DONNA_WORKER_USER_ID` (config, `cmoue64aq0000inegl7hgmqjr`),
  `DONNA_WORKER_BRAND` (config, `bookkeeping-conroe`). Redeployed
  `swapp-jtzmr0dxx`; unauthenticated `/api/donna/worker` is 401 (configured).
- Ripley worker config `~/.config/swapp-donna/env` (mode 600), runtime copy
  `~/.local/share/swapp-donna/runtime/donna_worker.py`, state
  `~/.local/state/swapp-donna`. One-shot `--once` finished exit 0 in ~2 min.
  Coverage: 16 folders, 3134 locations, INBOX 75, remaining 1928, mode
  read-only. Mailbox lastError: 1 conversation could not be assessed; retries
  queued. Extra reconcile/backlog jobs still pending; no standing service.
  No Clean. Refresh https://app.bookkeepingconroe.com/donna and Email.
- PR #260 is on `origin/main` (`ee8409e`). Later main also has #262.

## 2026-11-25 — Clean inbox (Tom: implement the four-step list)

- A **Donna** button sits top left above the Overview/Email tabs (full width on
  the phone). The modal has no extra title. It lists Clean inbox, Empty spam,
  Clear notifications, Empty trash, Clean drafts, and Do it all, each with the
  folder count from the Email tables. Only Clean inbox is enabled. That starts
  a `kind=clean` job.
  Inbox only: read, file allowlisted folders on Zoho (verified copy, never
  Trash), draft replies (never send), write `coverage.clean` (filed / waiting /
  needs you / still in Inbox).
- Paused mailboxes still claim/lock **clean** jobs; other jobs stay blocked.
  Clean does not enqueue a backlog pass.
- Known contacts, client/sales mail, drafts, and attachment gaps stay in Inbox.
- Preview still `http://100.98.89.93:3130/donna` on `swapp_donna`. Worker is not
  a standing service; start `donna_worker.py` against 3130 to process Clean.
- Other modal options later. No merge, deploy, or send.

## 2026-11-25 — Compact Donna screens and separate Scorecard (Tom's correction)

- Donna now opens Overview, with only a brief status and Email card. Its other
  top-level tab is Email: mailbox health, Zoho folders and custom folders with
  message counts, last checked and history remaining. Scorecard is a separate
  main-menu item
  and compact hub. Work queues remain on `/donna/email/work`.
- Work states are filters on `/donna/email/work`, two requests per page. Request
  summary/reply/source/activity, direction and management are separate views;
  long source text and notes use bounded readers. Settings are split into views.
- Email counts moved to `/scorecard/email`, grouped into small sets with paged
  activity. Old `/donna/activity` and `?tab=` links redirect compatibly. Existing
  client response-time data and reports are preserved.
- Lesson from Tom: top-level Donna tabs are work areas (Overview, Email), not
  work states or other menu items. Keep default screens above the fold on phone
  and desktop, using progressive disclosure and pagination for detail.
- QA now checks every new Donna view and Scorecard group at 360x640, 412x915 and
  1280x800. A fast-edit test caught SSR textarea hydration appending initial text;
  RequestForm now stays disabled until hydration via useSyncExternalStore.
- Mailbox, worker, model review and source records were not changed. Pilot remains
  read-only and paused. This updates draft PR #260 on donna/email; no merge authorized.
- Checks: typecheck and lint passed; 1,410 JS tests passed, five existing skips.
  Browser checks passed for all new views at the three sizes, counts-only privacy,
  server-rendered disabled fields, repeated quick reply edits and operator actions.
  All Thing decisions and hydration fix pushed (`b3ee339`, `4ee9de4`); vault lint
  still reports 132 existing findings, none on the updated decision page.
- Production build passed with `PLATFORM_BASE_URL=http://localhost:3130` after
  the first build correctly rejected the development-only HTTP tailnet URL.
- Tom: Donna and Scorecard page containers now fill the AppShell width like
  Clients/Dashboard (`w-full`, no `max-w-4xl`). Nested `<main>` removed; padding
  matches `px-4 py-5 sm:p-8`. UI checks still pass at 360x640 / 412x915 / 1280x800.
- Tom: dropped the Read-only pilot badge, the extra Email heading, and the
  repeated Donna page title (the sidebar already names the area). Settings
  stays on the Overview/Email tab row.

## 2026-11-25 — Donna read-only email pilot built (Ummon, Tom)

- Branch `donna/email`; review this first slice before adding live execution. The full
  six-stage build is not complete. Do not merge or deploy until Tom says merge.
- Preview: `http://100.98.89.93:3130/donna`, unit `swapp-donna-dev-3130`, isolated local
  Docker database `swapp_donna`. Dev sign-in uses `thomas@bookkeepingconroe.com`.
  The pilot mailbox is paused; no standing Donna worker/service was installed.
- Built: Donna's four-tab desk, request detail/evidence/drafts/direction/follow-up/completion,
  optimistic versions and preservation of edited drafts, settings/pause/enrollment, granular
  action Scorecard + dashboard summary, privacy counts-only mode, Scanner redirect and legacy view.
- Backend: four RLS-protected tables, three additive migrations, signed/size-bounded Zoho
  webhook enrollment with encrypted secret, durable deduplicated queue, exclusive renewable
  leases and retry/backlog recovery. Worker reads full IMAP threads and local cached sources,
  including Sent and unsent Drafts, and uses the existing configurable Codex reviewer.
  Python 3.14 INBOX IDLE push is supported; other folders use webhook/reconciliation.
- Live read-only evidence: 16 selectable folders, 3,130 message locations, 2,556 cached source
  messages, two published thread assessments, 1,932 conversations still awaiting review.
  Main page explicitly shows the unreviewed backlog. No client mail was moved, tagged or sent.
  A live read-only IDLE subscription was accepted, but no actual incoming test email or public
  Zoho webhook was configured. Arrival-to-action latency remains unverified.
- Model work is capped per pass/day, unchanged threads are cached, credentials are stripped
  from the reviewer environment, and failed/oversized conversations defer without blocking
  the rest of the mailbox. Daily-limit failures keep the job pending.
- Checks: typecheck, lint, production build, schema/migration diff, signed-hook/lease/RLS
  integration checks, 412px and desktop click-through, privacy and operator-action checks.
  Unit results are recorded in the PR; five pre-existing JS tests remain skipped.
- All Thing: Donna direction + verified Playwright caret/hydration lesson saved/pushed
  (`596c33c`, `a72a1dd`). Vault lint still has 132 existing findings; two edited-page
  footer issues were repaired. No new client records or secrets were put in the vault.
- Lessons: enforce model-generated keys in the JSON schema; Maildir U= is a near UID and
  needs `.mbsyncstate` far/near mapping + server UIDVALIDITY; screenshots should use
  `caret: "initial"` after hydration; Python requests need a custom User-Agent for Cloudflare.
- Next after review: assess the remaining backlog; implement verified reversible filing,
  tagging and document handling, real Zoho drafts and exact-message send approval, CRM/role
  work handoff, follow-up execution/alerts, full source/file access and timing/outcome metrics.
  Proposed reply text currently stays in SWapp; counts for unimplemented writes stay zero.
- Runbook: `docs/donna-email-pilot.md`; plan: `docs/design/donna-email-build-plan.md`.
  Private cache/QA images: `~/.local/state/swapp-donna-dev` and
  `~/.local/share/swapp-donna-dev`; local credentials are gitignored. Keep `BRIEF-scanner.md`
  untracked until merge, as that brief directs. It is superseded by the email-first plan.

## 2026-11-25 — Donna email build plan (Ummon, Tom)

- Plan: `docs/design/donna-email-build-plan.md`, on `donna/email`.
- Tom's goal: an employee who owns the email desk, removes routine work and decisions,
  serves clients quickly and keeps sales opportunities moving. Zoho email first.
- Six proposed slices: prove mailbox coverage; understand requests; execute useful work;
  build the Donna decision view; follow through; prove the benefit and roll out.
- Next implementation slice: durable Zoho intake/request queue and a read-only Donna view
  with evidence and recommended next actions. No application implementation started.
- This supersedes the multi-channel build order in the untracked `BRIEF-scanner.md`.
  Outbound still requires Tom's same-turn yes; merging waits for his instruction.
- Documentation saved locally; no commit, push, merge, deploy, or live mailbox change.

## 2026-11-25 — Scanner email scope and branch label (Ummon, Tom)

- Worktree: `~/projects/worktrees/swapp-scanner`; branch renamed from
  `johnny/scanner-requests` through `ummon/scanner-email` to `donna/email`; HEAD unchanged.
- Tom narrowed the scanner redesign to email first. Agree the workflow before implementation.
- Product vision: Donna owns the email desk like a capable employee, reducing Tom’s work and
  routine decisions while shortening client/prospect waits and supporting company growth.
- Lesson: Herdr shows the Git branch beneath the tab label. Correct a stale owner prefix
  when taking over a worktree; explaining the handoff alone does not fix the visible label.
- Local handoff note only; no application changes, commit, push, merge, or deploy.

## 2026-11-25 (evening) — Video scorecard, Videos tab, send app 3.7 playlists, ghost-row prune (Johnny, Tom's asks)

Branch `johnny/showrunner-dev10`.

- Videos tab (was Editor): list shows each video's score; `/showrunner/editor/[batch]` shows the scorecard
  (All Thing `sops/sop-video-scorecard.md`: 16 items, 100 points, Fix now, Next video, YouTube numbers) and
  Run review. `ShowrunnerVideoStatus.review` / `reviewRequestedAt` (migration 20261125120000). ripley talks to
  `/api/showrunner/video-review` with the status token: GET lists Run review taps, POST stores a scorecard.
- Send app 3.7 (versionCode 10): "Which playlists?" before picking a new video (list from ripley
  `/playlists.json`, `~/.config/showrunner/playlists.json`); uploads carry `playlists`. Receiver self-test covers it.
- The scoring, cold open and playlist filing are showrunner-app (`showrunner_review.py`, `showrunner_studio.mjs`).
- Checks: vitest, lint 0 errors, typecheck; dev Playwright for the list chip, scorecard page and Run review loop.

## 2026-11-25 (later) — Overview toggle, Editor tab, phone Full auto / Add more clips / Finish (Johnny, Tom's asks)

Branch `johnny/showrunner-dev8`.

- Showrunner tabs: Overview (was This Week; This Month folded in) with a Week / Month / Year toggle (`?period=`,
  `thisYear`, year chart one bar per month, views goal 12x monthly), Series, Leads, Reports, Editor.
  `/showrunner/month` and `/metrics` redirect to `?period=month`.
- Editor tab: episode picker from `ShowrunnerVideoStatus` (`loadEpisodes`), `/showrunner/editor/[batch]` shows the
  episode; the editing tools are not built.
- `scripts/phone_intake.py`: uploads carry `addTo` and `auto` into `.batch.json`; `POST /finish` writes
  `done/<batch>/.finish.json`. Deployed by copying to `~/.local/share/swapp-phone-intake/` and restarting
  `swapp-phone-intake.service`.
- `android/phone-send` 3.6 (versionCode 9): Full auto switch (off by default), + Add more clips and Finish on a
  waiting video. APK published as `~/.local/share/swapp-phone-intake/send-to-ripley.apk`.
- Production bar: amber when a video is waiting for Tom. Waiting, adding clips and Finish handling live in
  showrunner-app #196.
- Not tested end to end with a real video (it would publish); unit tests and the receiver self-test cover it.

## 2026-11-25 — Production bar on every page; New video flow (Johnny, Tom's ask)

Branch `johnny/showrunner-dev7`.

- `ProductionBar` (src/components/showrunner) sits under the top bar in `AppShell` on every page while ripley is
  making a video: current step, step N of M, % (done steps + current render share, `productionItem` in
  src/lib/showrunner/production.ts, tested). Polls `GET /api/showrunner/production` (session auth, channel brand
  via `showChannelBrand`) every 10 s while visible; hidden when nothing is unpublished.
- Tap → `/showrunner/production/[batch]`: `VideosInProgress` for that video, then any others in production.
- This Week keeps the New video button; the in-page in-progress list was replaced by the bar.
- Published rows are excluded because ripley's pusher (`~/.local/share/swapp-phone-intake/push_video_status.py`)
  re-sends every row at least every 5 minutes, so `updatedAt` is not "last changed". `loadVideoStatus` take 12.
- Open: batch `mwql4qoy-c42d57` (TREB 261121, private voice test, on YouTube as X4uqPpWHLp0) is stuck at step 12
  "Checking everything on YouTube" (autopilot.json state running since 2026-11-21) and will hold the bar until it
  is marked finished. Asked Tom; not changed.

## 2026-11-24 (late night) — Offers list, lead funnel card, New video button (Johnny, Tom's asks)

Branch `johnny/showrunner-dev6`.

- Dashboard Offers card lists only offers still in play: signed (`completed`) and `archived` are left out. Archived
  offers are also no longer counted as sent in `getCompanyMetrics` (dashboard, Showrunner Leads, monthly reports).
- The lead funnel card (`PipelineMrrStatCard`, Cold to Secured thermometers, Hot shakes) is on the company view
  right under New leads, passed into `CompanyCarousel` as `funnel`. It merges `pipe-prospects` across both company
  brands, so it no longer reads $0 with The Real Estate Bookkeeper active (TREB has no funnel items yet).
  Tom tried folding the thermometers into New leads, then asked for the two cards separate again (reverted).
- Showrunner This Week: red New video button above the calendar, to `/showrunner/new` (it went missing when This
  Week was cleared to the calendar).
- Checks: Playwright at 412px (card order, funnel stages, button tap). The funnel was not seen with TREB active: the
  test browser's `swd-active-brand` cookie did not switch brands. Lint 0 errors, typecheck clean.

## 2026-11-24 (night) — Urgent lead actions live on the New leads card (Johnny, Tom's ask)

- The separate "Paid, GSA not signed" card (GsaAlarm) no longer shows on the Lochside dashboard (other brands keep
  it). Its items become `leadAlerts`: the New leads card turns red (rose border) and shows "N lead(s) need action
  now" with each item linking to the lead's #gsa, whether the card is open or closed. Card arrows moved onto the
  value row so the strip cannot hide them.
- Data fixed on production the same night (Tom: "they have signed it"; documented in the All Thing SJ Equity diary:
  QBO Contracts GSA v5 Completed 11/22, Derek's "Done." 1:22 PM CT): Engagement cmw0upoyy0002jv07b3qr2g4u
  gsaSignedAt 2026-11-22 19:22Z, linked leads' serviceAgreementSignedAt (same) and firstPaymentReceivedAt (paidAt,
  2026-11-20), as setGsaStep would. Contact cmw9tyw5k0001l208zv48urd4 (Dan Ruiz) company "Rental properties
  (Bryan / Willis)" -> "Rodan Properties, LLC" (signed agreement, All Thing client page). Both by direct SQL on
  the production database, read back.

## 2026-11-24 (night) — Scan button only on the Scanner page (Johnny, Tom's ask)

- Tom: move Scan from the side menu to the Scanner page and drop the round refresh icon (the compact ScanButton) from
  the phone top bar. AppShell no longer renders ScanButton; /scanner shows it beside the heading (platform operator
  in a Lochside brand, same rule as before). The desktop sidebar keeps a privacy-switch row; the phone drawer's
  close button floats top right over the first menu row.

## 2026-11-24 (night) — Company dashboard: one set of cards split by brand (Johnny, Tom's ask)

- `/dashboard` (Lochside view): no BrandSwipe. `CompanyCarousel` shows one card per metric with the Lochside total
  as the big number with its label beside it ("4 new leads", "$3,105 MRR") and a bar split by brand underneath
  (MRR, new leads, offers). No legends: tapping the bar opens a small pop-up with each brand's amount and share
  (closes on a second tap or a tap elsewhere). The MRR card opens in place: every paying client of both brands
  (brand dot, name, monthly amount, largest first; privacy aliases apply) and a Details link to /dashboard/revenue.
  The New leads card opens the same way: each lead counted in the period (both brands, newest first) with its
  funnel stage (CRM pipeline stage, else pipe's lead step label), linking to /leads/[id]; Details -> /pipeline.
  (A TREB lead's page needs the TREB brand active; TREB has no leads yet.)
  The Offers card opens too: each offer sent in the period (client company or name, amount when the quote row has
  totals, status chip: Sent / Viewed (firstViewedAt) / Accepted / Signed (completed) / Archived), linking to
  /offers/[id]; Details -> /offers. The list hides signed (completed) and archived offers; getCompanyMetrics no
  longer counts archived offers as sent (dashboard, Showrunner Leads, monthly reports).
  The other cards are links (stretched, chevron):
  response time -> /scorecard; free cash flow has no page yet.
  Targets (Tom, 2026-11-24): each bar's track is the target and the brand pieces fill their share of the way;
  the note says "21% of $15,000". MRR and offers from Settings > Dashboard goals (BC theme monthlyMrrGoal,
  monthlyOffersSentGoal; Tom wants 15,000 and 10, production had 10,000 and none), leads 30 per 30 days
  (no setting yet, constant), response time the Scorecard's 1-hour target (green under, red over), free cash
  flow $10,000 (the series goal).
  The swipe calendar strip (Showrunner's ReleaseCalendar: billing dates + episode releases) is the first thing on
  /dashboard. Colours: Bookkeeping Conroe = its theme darkColor (navy #1b263b),
  The Real Estate Bookkeeper = its theme accentColor (red #d70407); `.brand-split-seg` lightens them on dark.
  Response time shows the median with each brand's in the note (medians do not add). Free cash flow is company-only.
  The Website page still uses BrandSwipe.

## 2026-11-24 (evening) — Monthly reports, first version (Johnny)

- `REPORT_SECTIONS` (src/lib/showrunner/reports.ts) now holds three sections in
  `src/app/(app)/showrunner/reports/sections/`: **YouTube** (views vs monthly goal, watch hours, avg view %, top 3),
  **Video links** (clicks in the month by video: `getSourceTagClicksCumulative(..., since, until)` stops at the
  month end, snapshots only), **Business** (platform operator: new leads and offers in the month via
  getCompanyMetrics; clients and MRR at month end from service-record dates (`clientMrrOn`), because the live
  count is driven by today's service tags; free cash flow from CompanyCashFlowMonth when that month is closed).
  `monthRange()` bounds a month in Central time (DST-safe `centralMidnight`).
- Fix (live since #242): clicks moved to TREB with the channel, but the short links are Bookkeeping Conroe's
  (bookkeepingconroe.com/s?, /b?), so This Week/Month and Leads showed no clicks. `showLinksBrand()` points click
  counts at Bookkeeping Conroe from either Lochside brand. The link column of the clicks table hides on phones.

## 2026-11-24 (evening) — Series as a streaming-style show page (Johnny)

- Tom: make Series look like a Netflix series page. Dark page: banner = text-free key art `public/showrunner/series-banner.jpg` (gpt-image-2: lit small-town
  office on a pine road, city skyline far off) under a dark gradient; title, "New episodes Sundays ·
  Season 1 · 6 episodes", white Play (The $10K Month playlist PLV4Wps_g39RI), Next episode (Sunday wrap-up page),
  canon logline and season question; episode rows from release-schedule.json (16:9 number tile, red for next,
  title = the week's wrap-up title for the next one, else "Week of ..."). Studio, New series and the channel map
  stay at the bottom.

## 2026-11-24 (evening) — Swipe between Showrunner tabs (Johnny)

- `SwipeBetweenTabs` (src/components/SectionTabs.tsx) wraps the Showrunner pages: a sideways swipe (>= 70 px, mostly
  horizontal, < 0.8 s) goes to the next/previous tab with `router.replace` (Back leaves the section). Touches that
  start in something that scrolls sideways (calendar strip, tables), a field, or `data-no-swipe` are ignored.
  While mounted it sets `overscroll-behavior-x: none` on <html>: in Chrome's mobile emulation a right swipe also
  fired the browser's swipe-back, which skips history entries made without a user activation and landed on
  /dashboard. `SectionTabs` now scrolls the current tab into view.
- Verified with CDP touch events at 412 px: month->week->series, series->week->month, no move on the calendar strip
  or past the last tab.

## 2026-11-24 (evening) — Side menu: no brand logo or brand switcher (Johnny)

- Tom: "Lochside LLC is what this whole thing is about"; no Bookkeeping Conroe logo and no selector at all.
  AppShell's sidebar block with the brand logo and the `selectBrand` dropdown is removed for everyone; the menu
  goes profile, Scan, nav. `/select-brand` and its action still exist (nothing links to them from the menu);
  `accessibleBrands` is still passed to AppShell but unused. Later the same evening: the phone top bar shows no
  brand name at all; the profile row (initial, name, profile popup) is gone too (one user): Sign out is the last
  menu item, the drawer's close button sits on the Scan row, and the privacy toggle moved to the Scan row (or its
  own row when there is no Scan).

## 2026-11-24 (evening) — This Month and Reports (Johnny)

- Tom: the first tab is **This Month**: every number on it counts from the 1st (Central) and resets monthly.
  `src/lib/showrunner/month.ts` (`thisMonth`, 3-day YouTube lag; nothing settled on days 1-3 shows zeros);
  `getSourceTagClicksCumulative(brandId, slug, since)` takes a start date ("Since Nov 1").
- **This Week** is the first tab and the landing page (`/showrunner`; `/showrunner/week` redirects there); This Month
  moved to `/showrunner/month` (`/showrunner/metrics` redirects there). Originally:
- **This Week** tab (`/showrunner/week`): the same page (`ChannelPeriod.tsx`, period "week") from Sunday, the
  Sunday wrap-up's week. Views goal = monthly goal x 7/30, not editable there. With the 3-day YouTube lag, views
  are 0 Sunday-Tuesday; the page says from which day they show. Link clicks are live.
- **Reports** tab: `/showrunner/reports` lists every month from 2026-08 (first tracked clicks) newest first;
  `/showrunner/reports/YYYY-MM` renders `REPORT_SECTIONS` (src/lib/showrunner/reports.ts), empty for now: Tom asked
  for the frame only. Add a report by appending a section there.

## 2026-11-24 (evening) — Showrunner shows only The Real Estate Bookkeeper's YouTube (Johnny)

- Tom: only TREB's YouTube numbers matter. `showChannelBrand()` (src/lib/showrunner/channel-brand.ts): from either
  Lochside brand, Overview and Leads read TREB's theme, goals, YouTube connection and link clicks; other brands keep
  their own. `updateYouTubeGoal` accepts the brand the page shows. Overview: no "Channel performance" title or date
  line; goals are narrow rows; tighter gaps.

## 2026-11-24 (later) — Sample YouTube numbers on dev servers (Johnny)

- Local SWapp cannot read the production YouTube connection (encrypted with production secrets Vercel will not
  hand out), so YouTube pages were blank in dev. `SWAPP_DEV_SAMPLE_YOUTUBE=1` under `next dev` (never production:
  `youtubeSampleMode()` needs NODE_ENV=development) makes `getYouTubeRefreshToken` return a sample token that the
  analytics, source-tag and click readers answer with made-up, steady numbers (`src/lib/youtube/devSample.ts`);
  no banner (Tom: he knows dev is fake data).
- On ripley, `swapp-live serve` appends `~/.local/share/swapp-live/extra-<port>.env`; `extra-3110.env` turns it on
  for Johnny's dev server only.

## 2026-11-24 (later) — Showrunner Overview = calendar strip + channel numbers (Johnny)

- Tom: put the metrics on Overview. `/showrunner` is now the former Metrics page with the release calendar strip on
  top (every branch, including "connect YouTube"); `/showrunner/metrics` redirects there. Tabs: Overview, Series, Leads.

## 2026-11-24 — Showrunner phone tabs: Overview, Series, Metrics, Leads (Johnny)

- Tom chose (2026-11-24) to build the mock-up screens in SWapp. Tabs now Overview / Series / Metrics / Leads; Studio,
  Videos and New video stay as pages (Overview covers /new and /videos, Series covers /studio and /new-series).
- Overview (`/showrunner`): only the swipe calendar strip, no card, countdown or episode chips (Tom: rename Today to Overview, clear everything but the
  calendar). The in-progress list, New video button and last-out list are no longer on any tab; `/showrunner/new`
  and `/showrunner/videos` still exist and count as Overview.
  Metrics (`/showrunner/metrics`): the former Overview analytics, moved unchanged; `LinkClicksTable` is its own file.
  Leads (`/showrunner/leads`): views, link clicks, new leads and offers (getCompanyMetrics, platform operator), with
  a plain note that lead-to-video attribution is not recorded yet. Series: season list + Sunday card; channel map
  folded into a details block. `/showrunner/series/sunday`: talking points, numbers, clips.
- Data: `ShowrunnerStudio.weekly` (migration 20261124180000_showrunner_weekly) filled by
  `POST /api/showrunner/weekly` (SHOWRUNNER_STATUS_TOKEN) from ripley's showrunner-app `showrunner_weekly.py prepare`.
- Checks: tsc clean, lint 0 errors (11 existing warnings), vitest 1351 passed. Phone screenshots (412 px) of all five
  pages on local dev :3110 with swapp_live: 200, no horizontal scroll, no page errors. Metrics/Leads YouTube numbers
  show "—" locally because the saved YouTube connection cannot be read off production.

## 2026-11-23 — Live Quo activity in the scan modal

Intake now publishes activity from inside each operation through
scripts/swapp_scan_progress.py. Events cover inventory, history/call reads,
recording download/verification, local transcription, transcript saving,
analysis, filing, hold creation and verified contact updates. These occur
before/after the actual operations, rather than only when an MCP call ends.

The progress endpoint validates structured stage/reviewed/total/remaining
fields and retains six recent stages per source. Final plain status posts
preserve this state. Scan step 1 shows current action, a reviewed-conversation
progress bar, exact reviewed/pending counts and recent activity. Polling is
two seconds. Counts describe reviewed conversations, including prior scans;
pending holds and unresolved actions still prevent completion.

Tests cover phase ordering, no false contact-verification event on failure,
invalid counter rejection, retained activity and final counter preservation.
Dev uses this worktree and hot reloads the UI. Verification run
cmwu3ohlf0000jjdfpnr267wk retained real inventory stages and exact counters
in its sources.progress JSON. Explicit MCP environment forwarding binds child
activity to its run/source/config for both providers. Regression tests cover
that handoff. UI is active on dev 3101; production has not been updated.

## 2026-11-23 — Quo intake implemented and active on dev

Native backend scripts/swapp_quo_intake.py now supports full inventory, per-thread
media preparation, evidence-based classification, verified Quo contact updates,
lead/client comms filing, durable event/export queues and 14-day caller holds.
New MCP quo_intake tool is bounded to those operations. No sends, blocks or
deletes. Native contact Role stores reversible SWapp status markers, preserving
phone/email arrays, custom fields and prior role text. Silence is provisional,
never confirmed spam; known contacts and established leads are protected.
Hold starts when first flagged and survives retries. New genuine evidence
cancels it. Due dates and verified actions display in scan steps 2 and 3.

Dev 3101 runs this worktree. Its swapp-scan.service override uses this script
and Codex gpt-6-luna, with SWAPP_SCAN_REVIEW_SOURCES=quo-sms for Tom's source-by-
source rollout. That review includes cross-channel voicemail evidence. Other
SOP sources remain pending. Production service/checkout has not been changed.
The dev .env.development.local is a symlink to the existing scan-fixes env.

Real verification: native inventory 394 conversations/two lines; real Luna
review applied two provisional contact labels; patched Quo contact arrays
include added server IDs, so compare name/value pairs when reading back.
Retried label checks succeeded. Downloaded and verified a real voicemail and
saved its provider transcript. Local transcription fallback passed after
switching audio decoding to ffmpeg (installed PyAV rejects metadata_errors).
Queue state is ~/.local/state/swapp-quo-intake/intake.sqlite; recording evidence
is private under clients/_unfiled-calls/date and clients/_leads/lead/comms.

Dev uses next dev --webpack because Turbopack rejects its shared node_modules
symlink outside the project root. Typecheck, changed-file lint, 22 scan tests
and 10 intake regression tests passed. Normal poller verification scan
cmwu38bvd0000jj5tnktu1va1 finished successfully through the dev API. Its source
remained needs-you (393 outstanding conversations), with three verified actions
and five retained caller holds saved in the summary. Full backlog cleanup has
not completed; each scan resumes the queue. Production has not been deployed.

## 2026-11-23 — Recording and provisional-spam policy

Tom specified voicemail download/transcription/analysis, filing on Ripley,
lead folders and native Quo contact updates, plus a two-week provisional hold
for unknown callers who leave no message (may be saving a sign's number).
Captured in docs/scan-sops/quo-intake-policy.md and loaded into every Quo source
review. Existing storage is clients/_leads/<lead>/comms and _unfiled-calls/date;
All Thing lead pages/diaries link to those files. Existing clients and genuine
non-sales contacts are protected. Age alone never confirms spam. Day 14
raises a cleanup decision, with no automatic delete. Stable caller IDs and
hold timestamps must survive retries. This is the policy definition; media
download/transcription, native Quo labels/contact writes and the persisted
14-day hold are not yet implemented in the bounded tool bridge.

## 2026-11-23 — Temporary Codex Luna reviewer

Tom requested Codex Luna until Sonnet is available. Default reviewer is now
codex / gpt-6-luna; switch via SWAPP_SCAN_REVIEW_PROVIDER=claude and
SWAPP_SCAN_REVIEW_MODEL=sonnet. Both providers share the bounded stdio MCP bridge
in scripts/swapp_scan_tools.py, with no arbitrary shell execution or sends.
Codex ignores user plugins/config and has shell tools disabled. Only this
bridge tool is preapproved. Tool commands are argv arrays with a verb allowlist.

Verified a real Luna call to quo status and ran the Texts SOP. Luna correctly
reported incomplete native coverage, unknown remaining work and no completed
actions. It found the cache had 177 conversation threads and 32 unread threads;
initial lists covered 25 each. Native line inventory and spam/archive actions
are still missing from the bridge. Added the read-only tasks alias and made
the SOP explicit about --limit and the needs-reply category following the trial.
Private trial report: ~/.local/state/swapp-source-review/luna-texts-trial.json.
No live service or production deployment changed.

## 2026-11-23 — Source SOP review draft

Tom reported that green scan checks did not reflect native Quo spam and pending
work. Added seven source SOPs in docs/scan-sops and a sequential Sonnet reviewer
in scripts/swapp_scan_review.py. The collector now waits for SOP review, and
the complete endpoint preserves per-source results instead of blanket checks.
Only full coverage, zero remaining items, read-back evidence and no pending
decisions earn a check. Native-account coverage must be verified separately
from the capped Sales cache. Unsupported native Quo cleanup, browser access,
proposal and GA4 queries remain explicit blockers with this runner's bounded
CLI tool set. Live cleanup has NOT been demonstrated.

The runner allows inspected read verbs and internal task/draft/folder work,
excludes sends/permanent deletion, serializes demo/prod reviews, and records
private evidence in ~/.local/state/swapp-source-review/reviews.jsonl. Max
runtime is five minutes per source; the stale-running bound is one hour.
No timer, service or production deployment has been changed for this draft.

Checks: TypeScript, changed-file ESLint, Python compilation, 22 scan tests and
six fixture review-status cases passed. Real Sonnet CLI check failed with
HTTP 429 usage_limit_reached; account weekly limit resets 9pm Chicago.
Next live verification requires available Sonnet quota. Keep this draft
separate from the active swapp-scan-fixes poller until verified.


## 2026-11-23 — Calendar popup above; remove guide clutter

Tom wants the date popup above the calendar. Shared strip now anchors it with bottom-full. Tap details replace the legend: BillingLegendButton removed from both calendars; Showrunner Week N of 6 / swipe / calendar-colors guide and dashboard episode guide removed. Keep the countdown, release date and episode timeline. Do not reintroduce explanatory calendar chrome when the date popup already supplies it.

## Learned 2026-11-23 (Ummon) — do not re-learn these
- `gh pr checks` empty + `mergeable: UNKNOWN` means the PR conflicts with main (it diverged while open): rebase first, then checks appear — do not chase CI ghosts.
- Never edit an applied migration file, not even an unmerged branch's: verify with a scratch DB (`migrate deploy` + `migrate diff --to-schema --exit-code`, exactly what CI runs) before pushing.
- Dictated machine names are guesses until `tailscale status` confirms them ("solverwings" was `silverwings`).

## 2026-11-23 — Production cutover (Ummon, PR #232)

Tom: make the scan work on production. (1) Generated `SCAN_STATUS_TOKEN` (64 hex; lives only in Vercel as a production secret and `~/.config/swapp-scan-prod/token` on ripley — never in chat or the repo) and added it via `vercel env add`; redeployed production so functions pick it up; verified 200 with token / 401 without on `/api/scan/pending`. (2) New ripley timer `swapp-scan-prod.{service,timer}` (every 10s) running `scripts/swapp_scan.py --once` from the `swapp-scan-prod` worktree (tracks origin/main) with `SWAPP_SCAN_CONFIG`/`SWAPP_SCAN_STATE` overrides pointing at prod env + state. Separate state is critical — sharing seen-ids would blind one copy. First manual prod scan completed (10 changes, 1 lead). Tom's earlier prod press vanished from pending because the freshly enabled prod timer claimed and finished it — mystery solved. Fix for unclaimed presses: `requestScan` supersedes stale ones; claims run stale requested runs outright and only reap dead running runs. Broaden-rule proposals proven on swapp_live (3 seeded same-domain rules → "Always spam *@domain?" question; test rows cleaned). Left: merge #232 on Tom's yes, then refresh the prod worktree to new main.

## 2026-11-23 — Tap calendar dates for details

Shared BillingCalendarStrip dates are now keyboard-accessible buttons. Tapping opens a small popup beneath the strip with that date’s billing event, payment window and episode release (all applicable items, including overlaps). Tap again, tap outside, scroll, press Escape or use Close to dismiss. The popup sits outside the scroll mask so text stays readable on phones. Applies to Dashboard and Showrunner.

## 2026-11-23 — Shared calendar includes billing dates

Tom clarified that the Showrunner calendar must keep the dashboard calendar’s business dates, including payday, invoice reminders, late fees and the payment window. ReleaseCalendar now preserves billingCalendarDays instead of clearing its events/payWindow and includes the existing billing legend. Episode markers remain additive; do not filter the calendar down to Showrunner releases.

## 2026-11-23 — Overview spacing

Tom requested matching nav/card edges and less inner padding. All four Showrunner Overview paths now use the same 16 px phone / 32 px desktop gutters as SectionTabs (previously 32 px on phones). Season card inner horizontal padding is 12 px phone / 16 px desktop (previously 16 / 24). No shared nav or other pages changed.

## 2026-11-23 — Showrunner season release calendar

Tom approved six weekly Sunday releases at 17:00 America/Chicago: Nov 29, Dec 6/13/20/27, Jan 3 (2027). Source: `src/lib/showrunner/release-schedule.json`. Overview replaces the Open Studio promo with a six-episode timeline, live minute-updated countdown and swipeable calendar (also visible when analytics is unavailable). Dashboard billing strip shows episode markers alongside its existing dates. Dates are planned deadlines; elapsed dates do not imply publication. Schedule edits in the app do not sync to Zoho automatically.

Created all six 15-minute release markers in the connected Zoho Thomas calendar (`thomas@bookkeepingconroe.com`), each verified by CalDAV readback; no invitations. UID receipts: `~/.local/share/showrunner/season-calendar-2026.json`. No duplicate pre-existing release events found. Phone preview at 390 px inspected: countdown, all six dates, calendar positioned at today, no page overflow. Temporary unauthenticated fixture route removed. Checks: typecheck/lint pass, 1332 tests passed / 5 skipped; production build and PR CI tracked in this job's board completion record.
## 2026-11-23 — Stuck scans explain themselves (Ummon, PR #229)

Tom: "why is the live SWapp spinning?" Diagnosis: his press on production created a requested run no poller picks up (the ripley poller watches 3101 only), so the icon spun forever and the sheet sat on Waiting. Same class of bug as a poller dying mid-run. Fix: `scanRunStaleness` (requested >4 min, running >30 min). requestScan supersedes stale runs with a fresh one; the claim endpoint reaps stale runs before claiming; getScanStatus reports `stuck` and the sheet says plainly the scan may never start and to tap Scan again. Verified live on 3101: planted a 10-minute-old requested run, poller run errored it ("Superseded...") instead of hanging; fresh presses still claim and finish. Gates: full suite 1332 passed / 5 skipped, PR #229 green. Production still has no poller and no SCAN_STATUS_TOKEN — that cutover is the follow-up.

## 2026-11-23 — Scan phone fixes (Ummon, PR #229)

Tom's phone review of production: the QuickBooks login screen came out of nowhere, the sheet vanished after switching apps, and the spinning icon ignored taps. Three small fixes, no data changes. (1) Scan button opens the sheet on every tap, even mid-scan (it was `disabled` while running — that was the dead tap); fresh scans still only requested when idle. (2) Sheet writes `#scan` to the URL while open and reopens from it after a reload, so a backgrounded phone tab no longer loses it; closing clears the hash. (3) One short line under the title explains the Log in link (opens QuickBooks in a new tab; the scan keeps running here). Note: 3101's `swapp-live serve` rewrites `.env.development.local`, wiping the appended SCAN_STATUS_TOKEN — re-append + restart after every serve. Gates: typecheck clean, eslint clean, full suite 1330 passed / 5 skipped, PR #229 all green. Demo on 3101 (fixes worktree); merge on Tom's yes.

## 2026-11-23 — SCAN PART 2: questions that teach (Ummon, PR #228)

Tap-answer questions, max 5 per scan (rest wait). New tables `ScanRule` (kind/matcher/action/active) and `ScanQuestion` (kind/ref/findingId/what/options/undo/answered), plus `pipeline` scan room (additive migration; baseline untouched). Kinds: sms-lead, form-brand, stale-lead, paid-verify, won-verify, no-contact, broaden. Answers apply immediately + save a rule + record undo (tags, leads, deals, contacts, rules all reversible); money/contract sends and deletes are never offered — those stay Tom's. `GET /api/scan/rules` feeds the poller; the poller consults keep/lead/form rules, syncs always-spam answers into the existing block list, and reports auto-applied items. Sync turns open fixLevel-2 findings into questions (domain-grouped broaden proposals after 3 similar answers; shared providers excluded; declines block re-proposals). Modal shows Needs-your-call with tap buttons, scoreboard (asked/answered/open this week, trending to zero), handled-automatically list, and Undo on recent answers. Rulebook seeded at All Thing `sops/scan-rulebook.md` (committed + pushed on main); agents add learned rows each scan session.

Verified: question-engine tests (answer/undo/sync/propose) plus live tap-answer + undo against disposable swapp_live (reopen-to-proposed and back, confirmed-paid rule + undo, DB left clean); forced scan created 5 questions from real judgments; rules endpoint live on 3101. Gates: typecheck clean, eslint clean, full suite 1330 passed / 5 skipped, PR #228 all green including migrations. Merge on Tom's yes; his taps start teaching from the next scan.

## 2026-11-23 — Scan tags engine + house-cleaning (Ummon, PR #228)

Tom's update: tags are the engine + every scan cleans house. New `src/lib/scan/tags.ts`: SIGNED engagements → `contract-signed` tag (proof: engagement row); DEPOSIT_PAID/ONBOARDING_PAID → `paid` tag + open deals moved to won (deposit implies the agreement; SOP: won needs both tags); stale NEW/CONTACTED leads 21+ days → judgment findings; won deals missing money/contract tags → judgments (room payments); `paid` tag with no payment proof → judgments, never auto-removed; `lead` tag with nothing open → removed (clear-cut per SOP). Judgment calls become ScanFinding rows (fixLevel 2 ask-first, roles sales-pipeline/mail-desk) plus a "N need your call (review list)" change line. Money/contract tags only ever land on proof. Added `pipeline` room via migration `20261123070000_scan_pipeline_room` (baseline 0_init untouched; schema-SQL test reads both).

House-cleaning in the poller: `mail-sort --apply` every scan (folders only, undoable); `mail-spam-patrol sweep` every scan (always-spam list → Spam, Tom's hourly review decides); full patrol `run` on manual scans only (AI cost; hourly timer covers auto). Never any permanent delete. Uncertain items file review findings instead: email-only texts, unknown-domain forms. Board note sent to Donna (cleanup rules owner) with what the scan runs.

Verified live on 3101 (prove-part1-1, manual): sort 0 moved, sweep 0, patrol judged 13 filed 0, tags 0 fixed + 9 judgments (real ones: won deals missing tags incl. SJ Equity, paid tag without proof), changes show "9 need your call". Gates: typecheck clean, eslint clean, full suite 1323 passed / 5 skipped, PR #228 all green. Merge still on Tom's yes (he is reviewing the sheet + now these lines). PART 2 (tap-answer questions → rulebook) builds after this, per brief.

## 2026-11-23 morning — QB one-liner + tick proof (Ummon, PR #228)

Tom's 8:47 AM update: QuickBooks line is now just `1. ! QuickBooks — Log in ↗` (explanation text removed from initial rows, legacy folds, and finalization). His screenshot still showed the old card + all waiting — diagnosis: his browser holds stale JS. The tall card has served on 3101 since 08:19 and his presses (14:14, 14:18, 14:46 UTC) all completed with correct rows; every dev-server restart invalidates the bundle, so his tab needs a manual refresh (HMR can't reach a slept/backgrounded phone tab). Proof run `prove-847-1`, timer-driven, no manual trigger: pressed 14:49:26 → running+all-scanning 14:49:34 → done 14:49:38, QuickBooks needs-you on top, rest done. Gates: typecheck clean, eslint clean, full suite 1318 passed / 5 skipped, PR #228 all green. Tom: refresh the 3101 tab, press Scan, rows tick within ~10s. Merge on his yes.

## 2026-11-23 morning — Full-screen sheet + proven pickup (Ummon, PR #228)

Tom's 8:09 AM update: modal fills the whole screen top-aligned (not a bottom sheet); long lines wrap so the Log in link never hides; scan still showed Waiting — fix and prove with a real run. `ScanModal` is now a full page (`fixed inset-0 bg-white`, `max-w-2xl`, `pt-6`), rows wrap (`break-words`, no truncate). Modal also refreshes on tab focus/visibility (backgrounded phone browsers throttle intervals — likely why his sheet looked frozen). Timer tightened to 10s (`OnCalendar=*:*:0/10`; idle fires are one cheap status check).

Diagnosis of his 8:09 screenshot: the backend was fine — his 8:09:04 press was claimed at 8:09:31 and done at 8:09:37 with correct rows. He was seeing the ≤60s minute-timer dead air (plus a possibly background-throttled modal). Proof run `prove-810-1` (row inserted exactly as requestScan writes it, timer left to claim it): pressed 14:11:12 UTC → claimed 14:11:18 → done 14:11:23, QuickBooks needs-you on top, rest done. Gates: typecheck clean, eslint clean, full suite 1318 passed / 5 skipped, PR #228 all green. Not eyeballed by me (no login); Tom reviews on 3101, merge on his yes.

## 2026-11-23 morning — Compact checklist + fast pickup (Ummon, PR #228)

Tom's 7:51 AM update: modal rows took too much space, and his screenshot showed every source stuck on Waiting. Two fixes. (1) Compact numbered checklist: one line per source (`1. ✓ Texts (Quo) — 2 new`), small glyphs (○ waiting, spinning scanning, ✓ done, ! needs-you), short result on the same line, no cards/pills/borders; login items stay on top with an inline `Log in ↗` text link; the two QBO rows merged into one QuickBooks line (access + Contracts share one sign-in; legacy two-row runs fold in the modal). (2) Stuck Waiting was real: the minute-timer left up to 60s of dead air after a press (his screenshot was ~8s after pressing, before the first poll). Timer now fires every 20s (`OnCalendar=*:*:0/20`; the 15-min auto decision still lives in the poller), and the poller posts scanning rows before the slow sync triggers.

Verified live on 3101: forced run claimed in seconds, closed with one `quickbooks` needs-you line on top and the rest done. Gates: typecheck clean, eslint clean, full suite 1318 passed / 5 skipped, PR #228 all green. Not eyeballed by me (no login); Tom reviews on 3101, merge on his yes.

## 2026-11-23 — Scan progress modal + logins first (Ummon, PR #228)

Tom's update: pressing Scan opens a modal with every source and live progress; login-needing sources are checked first and pinned at the top with a Log in button while everything else scans in parallel; closing never stops the scan. New migration `20261123050000_scan_sources` (`scan_runs.sources` JSON). `src/lib/scan/sources.ts` (8 sources, initial states, progress validation, needs-you-first sort) + tests. New token route `POST /api/scan/progress`; claim/request init sources; complete finalizes per-source detail (preserves needs-you; GA4 without a server key goes needs-you). Poller: login-check triggers first (`sales sync`, `voicemail-intake run` failures pin needs-you), then 4 sources read in parallel via threads, each posting progress; swapp/ga4 marked scanning until the server closes them. New `ScanModal` (polls 4s, Esc/backdrop close, Log in opens the sign-in page in a new tab — agents never sign in); `ScanButton` opens it on press, header icon still spins while running.

QBO Accountant + QBO Contracts rows are login-gated placeholders (status check only — the QBO sync itself stays later per the brief; no QBO session checker exists yet). Verified live on 3101: forced run wrote and finalized all 8 source rows (QBO needs-you on top, GA4 "Traffic refreshed: 199 sessions"). Gates: typecheck clean, eslint clean, full suite 1318 passed / 5 skipped, PR #228 all green. Not eyeballed by me (no login); Tom reviews the modal on 3101, merge on his yes.

## 2026-11-22 evening — Scan button v1 (Ummon, PR #228)

Tom's scan brief (`~/swapp-scan-brief.md`, money playbook `sops/sop-money-playbook.md`): one Scan button in the header; everything refreshable refreshes. Decisions Tom made: demo on local 3101 first (production wiring later), full auto-create into SWapp. Branch `ummon/scan-v1`, worktree `swapp-scan-v1`, demo `swapp-live serve <worktree> 3101` (swapp_live has migration `20261123040000_scan_runs`).

New: `ScanRun` table (requested/running/done/error + summary/changes JSON); token routes `/api/scan/pending|claim|complete` (`SCAN_STATUS_TOKEN`, video-status pattern); server actions `requestScan`/`getScanStatus`; `ScanButton` in the sidebar (collapsed: compact) and the phone header, Lochside operators only (Contigo excluded); ripley poller `scripts/swapp_scan.py` + minute systemd timer `swapp-scan.timer` (config `~/.config/swapp-scan/env`, state `~/.local/share/swapp-scan/state.json`).

Poller triggers `sales sync all` + `voicemail-intake run`, reads Quo SMS/DB-calls/voicemail (read-only sqlite), Zoho via `mail ls/read`; server creates Leads + contact cards (deduped) and matches signed-hints to open quotes by email or company name (statuses sent/completed, never auto-marks). Leads only for answered calls, genuine voicemails, real texts (2FA/system skipped), non-self forms; backfill bounded to 7 days.

Verified live on 3101: Derek Potts "Done." → "Stephanie Weddington: client says signed — check QuickBooks"; David Johns text + BCH call + 2 forms created leads; BBB robocall correctly spam; 2FA text and Tom's own form test filtered. Gates: typecheck clean, eslint clean (1 pre-existing warning), full suite 1313 passed / 5 skipped, PR #228 all checks green. Timer installed and fired (idle when nothing due). Pending: Tom's local review (I cannot log in; button rendering not eyeballed by me); merge on his yes. Production cutover later: SCAN token in Vercel + timer pointed at main checkout.

## 2026-11-22 evening — Brand colours on the carousels (Ummon, PR #226)

Tom's evening update: each carousel screen uses its brand's own BrandTheme colours for header, dots and card accents; Combined/Total gets a calm neutral. Readable in light and dark mode. New `src/lib/brands/swipePalette.ts` derives a light/dark palette from each brand's saved theme (contrast-adjusted, neutral fallback) with 2 unit tests. `BrandSwipe` accepts a per-view palette and paints the active slide's colours via CSS variables; the dashboard `CompanyCarousel` now rides on `BrandSwipe` (Total neutral, each brand themed) and the Website views pass their palettes through. Cards get a 3px accent top-border via `brand-swipe__card`. Gates: typecheck clean, eslint clean on touched files, full suite 1297 passed / 5 skipped, `git diff --check` clean, PR #226 commit `43f7c6c` all checks green (typecheck/lint/test, migrations, Vercel). Local review at `http://100.98.89.93:3101/website` and `/dashboard` is Tom's before merge; merge only on his yes.

## 2026-11-22 — Website three-view swipe (Ummon, PR #226)

Tom's 5:36 PM update adds the same Combined / Bookkeeping Conroe / The Real Estate Bookkeeper swipe pattern to `/website` for platform operators in Lochside. Desktop gets tabs and arrows; phone gets horizontal swipe and position dots. `BrandSwipe` is a reusable shell for other per-brand pages. The Website page keeps its period controls, cards, graph and tables in the same positions on all three views. Contigo continues to use its single-brand Website report. The app shell calls the combined Website view Lochside LLC and hides the settings brand picker there.

Both GA4 properties load in parallel from their saved brand themes (BKC `501531577`, TREB `543546215` in the local copy). Combined adds counts, trend points, goal targets and matching acquisition/landing/geography rows. Engagement and bounce rates are weighted by sessions, and comparisons are recomputed from the combined current and prior periods. Combined goal editing is disabled; each brand goal remains editable on its own view. If either property fails, Combined shows a clear unavailable message while the other brand view remains usable.

Real-data local review at `http://100.98.89.93:3101/website`: last 30 days showed 157 sessions combined = 140 BKC + 17 TREB, and 66 engaged sessions combined = 59 + 7. Desktop view showed the tabs and graph; a 390 px viewport showed position dots and switching to TREB. No client names appeared in the Website report. Tom's verdict on this updated local view is pending; merge only after his yes and green checks.

## 2026-11-22 — Lochside login and Contigo guard (Ummon, PR #226)

Tom's update makes Lochside Total the post-login destination for platform operators. `/auth/complete` now chooses the active Bookkeeping Conroe brand as the underlying data scope and redirects to `/dashboard` on the platform host, including the bare-IP local host. The dashboard names Lochside LLC in its shell and hides the brand picker there. Platform administration is a menu link; its page has a return link. The brand picker remains on other pages for settings. A brand-only user still cannot enter the platform host. A Contigo hostname retains its own brand after login, and the company carousel appears only when the active brand is Bookkeeping Conroe or The Real Estate Bookkeeper. Four new post-login route tests cover platform, bare IP, Contigo and access denial.

Local real-data review at `http://100.98.89.93:3101/dashboard`: a signed-in bare-IP `/auth/complete` opened Total directly; the sidebar showed Lochside LLC and the Platform admin link. I opened Platform admin and used its return link. Privacy mode was on during visual review. Tom's approval of the updated local view is pending; do not merge before he says it looks right.

## 2026-11-22 — Lochside real-data local review (Ummon, PR #226)

Rebased `ummon/lochside-view` onto `origin/main` after #227 added `SWAPP_DEV_SKIP_LOCK`. `swapp-live serve /home/tom/projects/worktrees/swapp-lochside-view 3101` runs as a persistent user systemd unit at `http://100.98.89.93:3101/dashboard`. It reads `swapp_live`, a local production copy made at 2026-11-22 16:17 CST. We reused that copy rather than running `swapp-live refresh`, which would forcibly drop the database while Tom's separate port 3100 server uses it. Additive migration `20261122221000_company_cash_flow` was applied to `swapp_live` only. Production was not changed.

For visual review, dev-bypass created `ummon-local-qa@example.invalid` as a local-only owner and gave it one active Bookkeeping Conroe membership in `swapp_live`. The browser's privacy mode is on. Real-data Total and BKC show $3,105 MRR / 5 active clients, 4 new leads and 8 offers sent in the last 30 days (4 awaiting now), and a 24-minute median business response time. TREB shows $0 / 0 clients, 0 leads, 0 offers and no replies. FCF says Awaiting closed books, as designed. Desktop and 390 px phone views were inspected, including switching to the TREB slide; no client names were in the inspected screenshots. The active-brand GSA alert is still present and uses privacy aliases. Tom's visual verdict on the live local link is pending; do not merge until he says it looks right.

Post-rebase checks: typecheck passed; lint 0 errors and 11 existing warnings; 1,289 tests passed and 5 skipped. Vercel/CI checks will rerun after the rebased branch is pushed.

## 2026-11-22 — Lochside company view (Ummon, branch `ummon/lochside-view`)

Tom asked for one calm company view with Bookkeeping Conroe and The Real Estate Bookkeeper as two front doors. `/dashboard` now opens for platform operators on a three-screen carousel: Lochside total, BKC, TREB. Each view keeps MRR/active clients, new leads, offers sent/awaiting and median response time in the same card positions; the total adds free cash flow. Public website links sit under each brand. Phone swipe, desktop tabs/arrows and phone dots navigate it. The previous active-brand dashboard stays in a collapsed Detailed dashboard panel; the brand switcher still governs settings and other pages. Single-brand users see only the previous dashboard.

Shared helper: `getCompanyMetrics({ actorUserId, isPlatformOperator, from, to, now? })` from `@/lib/companyMetrics` returns `{ total, brands, cashFlow, expectedMonth }`. It reads signed ServiceRecords and active recurring tags via `getRecordMrr`, brand-scoped leads/offers/Scorecard replies, and an exact median across both brands. It rejects non-operators. Showrunner Studio may use `cashFlow?.valueUsd` for the mountain, or `total.mrrUsd` with an explicit **MRR fallback** label; never call MRR free cash flow. Board notice `fa61b2e0eafd` carries the signature to the other Studio agent.

FCF storage is additive `CompanyCashFlowMonth` (migration `20261122221000_company_cash_flow`). It stores only a human-confirmed closed month from Lochside's own QBO, cash-basis P&L income and expenses, owner draw, tax set-aside, exact account names and close date. `scripts/company_cash_flow.mjs` reads QBO through the existing local `qb` command and posts through the existing operations token to `/api/company-metrics/cash-flow`; a nightly user timer template is included. It deliberately does **not** post without `~/.config/swapp/company-cash-flow.json` containing `closedThroughMonth`, `closedAt`, `ownerDrawAccount`, `taxSetAsideAccount`. It also refuses negative ledger components for review. The dashboard then shows the latest verified month and calls out when it is behind the prior calendar month. Before a verified row exists it says “Awaiting closed books.” Preview deployments share production's unmigrated DB; the helper treats the missing new table as no cash flow so preview stays usable. Production migration applies only after Tom approves preview and merge.

**Open accounting question:** QBO chart shows `Owners Draw` (Equity), but no identifiable tax set-aside account. `Taxes` is an expense; `Federal Taxes (941/943/944)` is payroll liability, and `Texas State Comptroller Payable` is sales tax. None can safely be called an income-tax reserve. Tom/Sol must name the actual tax set-aside account or decide how to record one, and confirm the last closed month and close date. Until then no FCF figure is posted. Owner Draw's October general-ledger net is negative, so the sync would require human review even if the missing tax account were resolved. Do not flip its sign automatically.

Phase 2 plan (not built): add an explicit brand label to lead, client and offer records, with a migration/backfill mapping the current two brand IDs to labels. Update all writes and filters to use that label inside one Lochside tenant, then reconcile counts and access. Keep the brand switcher until every settings and integration path has a company-level home, then remove it in a later release.

Checks: local Prisma migration applied; typecheck passed; lint 0 errors (11 existing warnings); 1,288 tests passed, 5 skipped, including new cross-brand and FCF tests; production build passed. PR #226 CI and Vercel deployment are green: `https://swapp-git-ummon-lochside-view-lochside-llc.vercel.app/dashboard`. A temporary local mock route (removed before commit) was viewed at desktop and 390 px phone widths; all three slide controls worked after using `localhost` so Next.js allowed its dev resources. The phone check led to moving position dots above the cards. **Pending:** Vercel preview itself redirects to Vercel login in this Codex browser; Tom must sign in before actual phone/desktop preview screenshots. `/unlock`, if reached, also belongs to Tom. No production merge before Tom reviews preview and says yes.

## 2026-11-22 — Showrunner Studio season update (Muse, branch `ummon/showrunner-studio-season`)

Tom's second update: season is local Conroe firm -> national brand. Metrics now read from the Bookkeeping Conroe brand (`resolveMetricsBrand`, falls back to the show brand when Conroe is absent); show-owned rows (episodes, mountain, videos) stay on the current brand. Every storyboard opens with the fixed logline as clip 1: guided draft, Johnny draft (prompt + post-enforce), beat-0 regenerate, and `validateForLock` all pin it; removing it fails the lock. Mountain card carries the milestone track (YouTube client auto-spotted from converted WON/youtube-source leads, outside-Texas + toll-free ticked by hand, manual override wins), stored as `ShowrunnerStudio.milestoneOverrides` (migration `20261122230000_studio_milestones`). New `national-shipped` storyline when an episode goes live. Canon synced from showrunner-app (logline, season question, brands, milestones). `canon.pilot` beats remain only as the contract-teaser fallback copy. Preview only; no prod merge until Tom says yes.

## 2026-11-22 — Showrunner Studio tells-rework (Muse, branch `ummon/showrunner-studio-tells`)

Tom's correction: Studio tells, not asks. Home screen now opens on "This week's story": `collectWeekSignals` counts the last 7 days from SWapp data only (quotes sent/viewed/accepted, new clients won, replies answered + median business reply time, ScorecardMonthly reports/transactions, videos live, CompanyRevenueMonth trend). `buildStorylines` turns them into 2-3 candidate storylines with metric bullets; a server refresh pre-drafts a 4-6 beat storyboard per candidate (Johnny, guided fallback). Tom picks one, optionally adds one line, or picks "none of these" and writes one line. The 5-question interview, its localStorage draft state, and the contract-pilot path are removed; edit/lock/shoot/publish flow unchanged. New `ShowrunnerStudio.storylines` column (migration `20261122220000_studio_storylines`). Privacy: headlines/metrics hold counts and the firm's own revenue position only; name filter widened for generic words (will/would/names/etc.) after a test proved "Will they sign?" blocked locking. No prod merge until Tom approves the preview.

## 2026-11-22 — Showrunner Studio (Ummon, branch `ummon/showrunner-studio`)

Tom asked for a phone-first weekly episode planner for The $10K Month. This branch adds `/showrunner/studio` (five-question interview, OpenAI outline, beat edit/reorder/regenerate, privacy check, lock, one-clip-at-a-time shoot mode, manual YouTube publish log), plus entry points on Showrunner Overview and Series. The contract pilot is selectable as a sanitized draft. `src/lib/showrunner/canon.json` is a deliberately public-safe port of the title, goal, waypoints, and five-beat `the-contract` pilot from ripley's `showrunner-app/Data/series/the-10k-month.json` as of 2026-11-22. It omits client-specific material and example pricing. Future canon changes need an intentional sync; SWapp cannot read ripley at runtime.

**State and handoff:** `ShowrunnerStudio` is one brand-scoped, RLS-protected SWapp database row containing the mountain setting and episode log. It starts at Base Camp with percent display until Tom supplies a number and chooses dollars. The publish action snapshots mountain and firm-wide service number onto the episode and carries its hook to the next draft. Private interview answers stay in SWapp; the authenticated `GET /api/showrunner/studio/locked?brand=<slug>` returns only the locked storyboard and mountain using the existing `SHOWRUNNER_STATUS_TOKEN`. `scripts/pull_locked_storyboard.py` atomically writes `~/.local/share/showrunner/locked-storyboard.json` on ripley using the existing video-status environment. Johnny must wire that file into the autopilot; board action notice `027acea6d30e` records the contract. Upload still uses the existing phone → ripley path. Publishing is logged by pasting the YouTube URL in Studio; automatic status-to-episode matching is not built because there is no stable episode ID in the phone batch contract yet.

**AI:** SWapp had no prior LLM integration or Vercel key. Tom directed use of available OpenAI/Anthropic keys in this session. `OPENAI_API_KEY` is now set as a **Preview-only** secret in Vercel's `lochside-llc/swapp` project, sourced without printing its value from ripley's existing Showrunner config. The API uses `gpt-4.1-mini` Responses with `store:false`, a 25-second timeout, structured JSON, and per-user rate limits; failures produce a visibly labeled guided outline. The key was live-probed (HTTP 200). Production needs the same key when Tom approves the preview and merge; do not deploy the new Studio to production without his preview approval for this job.

**Checks:** local Docker migration `20261122204139_showrunner_studio` plus RLS migration `20261122210000_showrunner_studio_rls` applied. `npm run build` passed. `npm run typecheck` and `npm run lint` passed (lint 0 errors, 10 existing warnings). Full `npm test` passed 1,273 tests, 5 skipped; Studio targeted tests (18) pass. Crew review ran three rounds and found privacy, data-loss, hook, snapshot, concurrency, cross-brand localStorage, and pilot gaps; those were fixed. PR #223 opened 2026-11-22: CI (typecheck/lint/test, migrations match schema) green, Vercel preview deployed. Phone/desktop eyeball screenshots were not taken (no agent browser for Muse; needs Tom). Tom approved merge same day. Privacy checks are defense in depth; Tom's lock attestation remains necessary because free-form names cannot be detected perfectly.

## 2026-11-22 — Ummon session close (agreements / GSA work)

- Shipped this session: #185 #186 #187 #189 #190 #192 #195 #199 #201 #203 (agreement PDFs from ripley,
  phone layout, GSA alarm strip + panel, DRAFT stamp, versioned names). ripley receiver installed copy ==
  origin/main `scripts/phone_intake.py`.
- SJ Equity: GSA v4 FINAL sent 2026-11-20 via QBO (0/1 signed at last check, 11/21). When Derek signs:
  save `~/projects/clients/sj-equity-llc/agreements/v4/2026-11-20_GSA_SJ-Equity-LLC_v4_SIGNED.pdf` and
  POST `/api/operations/gsa` step `signed` (strip then clears).
- Open: Sales PRs #84/#85 (builder changes, Kassad merges); Tom's idea 3 (payment = "Paid, GSA needed",
  only GSA signed = Won, needs Kassad); idea 4 (pre-fill Exhibit A from the proposal). Ummon's Zoho draft
  UID 478 (heads-up email) is stale: a version was sent 11/20 per the client diary; trash it, do not send.
- Lesson: run `npm run lint` before every PR (#185 merged with a lint error and failed main CI).

## Working agreement — SWapp merges (Tom, 2026-11-21)

"You don't have to keep asking to merge. Just go ahead and merge." Once a change is built, checks
are green and it is checked (preview or render), squash-merge it and report; do not stop to ask.
Still ask first for anything outside SWapp code (production data, outbound sends, secrets).

## 2026-11-24 — Scanner is the one place: spam and newsletter reviews in /scanner (Ummon)

Tom (2026-11-24): fold the `/scan` slash command's reviews (mailroom-app `bin/scan`: spam,
newsletters) into SWapp's Scanner; `/patrol` was removed from every machine the same day.
- `/scanner`: "Mail reviews" lines on top (Lochside platform operators only, like the Scan button):
  `1. ! Spam — 27 emails to check  Open`, `2. ! Newsletters — 80 senders to check  Open`. Findings are
  compact lines now, not cards.
- `/scanner/spam`: numbered list, every line starts as Spam, tap = Not spam. Done → ripley runs
  mailroom-app `mail-spam-patrol confirm` (mail STAYS in Spam, senders onto always-spam; Tom
  2026-11-24: no permanent delete from the app) and `restore` for the tapped ones.
- `/scanner/newsletters`: plan prefilled (Keep = payment/receipt mail, never-block list, people
  replying; Clear = the rest), tap flips, Apply → `mail-newsletter-review decide --keep/--clear
  --yes` (unsubscribe, exact address to always-spam, mail to Trash). "Undo last clear" → `undo`.
- Table `ScanReviewItem` (migration `20261124100000_scan_review_items`, additive). Routes (poller
  token): `GET /api/scan/reviews` (answered rows), `POST /api/scan/reviews` (`{lists:{spam,newsletter}}`),
  `POST /api/scan/reviews/applied`. `scripts/swapp_scan_mailreviews.py`: answers applied on every
  poll (10 s); lists pushed on every scan and after applying. Mailroom bin = `SWAPP_MAILROOM_BIN` or
  `~/projects/mailroom-app/bin` (needs mailroom-app PR #83).
- Production poller repointed 2026-11-24: `swapp-scan-prod.service` drop-in `main.conf` runs
  `~/projects/worktrees/swapp-scan-prod` (detached at origin/main; move it forward after each scan
  merge), reviewer codex/gpt-6-luna on quo-sms only (same as the tested 3101 setup). First run on
  main 09:57: 14 changes, 8 leads (Quo intake's first export to production).
- Local test copy: 3101 serves this worktree on `swapp_live`; `swapp-scan.timer` is stopped (run
  `systemctl --user start swapp-scan.service` for one pass). Its drop-in points answers at a stub
  mailroom in the session scratchpad that only logs; delete `SWAPP_MAILROOM_BIN` there before
  using it for real.
- Checks: tsc clean, lint 0 errors, vitest 1348 passed, python tests OK, migrate diff vs scratch DB
  "No difference". Local 3101 with real lists (27 spam / 80 senders): pages rendered at 412 px;
  tapped 1 not-spam + 1 flip + undo → poller ran restore/confirm/decide/undo (stub) and reported back.
- Open: confirm Zoho empties Spam on its own (oldest Spam mail 31 Oct on 2026-11-24); texts from
  Tom's Pixel (Google Messages for Web, ripley agent Chrome) as a Scanner source — next.

## 2026-11-26 — Travel: Apple-style redesign of the Japan pages (Codex helper + Ummon)

Tom: "update the view and layout of this page as per what Steve Jobs and his team would design".
A Codex helper (pane w30:p2, brief ripley ~/projects/worktrees/travel-scripts/codex-brief.md, local
commits only) reworked the trip page around one photo hero with the planned trip budget and one
"Open your Japan plan" button, a short "Next up" (passport status, next document, first home task),
and moved progress tiles, map, section links, trip edit, sort/filter and delete into quieter
`<details>` disclosures; the Japan (option) page gets a fact grid and the map leads Day-to-day life.
Ummon review fixed the passport chip (a blank expiry read as expired). Notes and before/after
screenshots: ripley ~/projects/worktrees/travel-scripts/design-notes.md and design-shots/.
Checks: tsc, eslint, vitest 1431 passed; Codex click-through at 412/1280 px incl. dark mode.

## 2026-11-26 — Travel: the Japan plan is Tokyo, then Kyoto and Osaka (Ummon)

Tom chose Tokyo (about 6 weeks, based in Koenji or Shimokitazawa near jam sessions) then Kyoto
and Osaka (about 2 weeks) over Fukuoka. `JAPAN_DESTINATION` = "Japan: Tokyo, Kyoto & Osaka" (one
option, so the big card stays). Starter: Tokyo photo and pin, round trip $1,036 (Air Canada
sample, Jan 2027), per month $1,362 (blend of Tokyo and Kansai), budget $5,359 (Black Ships
weightlifting, Carpe Diem BJJ, Shinkansen, shakes), two train legs, two itinerary blocks, a jam
video idea. 24 suggested spots (Tokyo, Kyoto, Osaka) carry approximate lat/lng (neighbourhood or
station, from Wikipedia) and two carry photos, so they never depend on lookups. Switch to Japan now
also moves Fukuoka-plan trips (drops Fukuoka and its spots, Fukuoka budget lines, keeps Tom's own;
adds legs/itinerary only when empty). Spot lookups use the city at the end of the spot's area;
Wikipedia is the fallback when OpenStreetMap refuses (it returned HTTP 629 to ripley on
2026-11-26). `pagePhoto` upgrades an http:// preview image when the https copy exists (HEAD check).
Research: ripley ~/Documents/travel/2026-11-26-tokyo-kansai-research.md. Checks: tsc, eslint,
vitest (34 travel tests); preview: Fukuoka trip switched, 24 spots, 20 photos, no errors.

## 2026-11-26 — Travel: one-time "Switch to Japan" for older trips (Ummon)

Tom's production trip was made from the five-place starter (screenshot 2026-11-26: old title, no
place, $130 budget, five pins). A trip with a Fukuoka option and either other options or no
Fukuoka destination (`needsJapanSwitch`, plan.ts) shows an amber banner with **Switch to Japan**.
`switchToJapan` (starter.ts) keeps the Fukuoka option and its spots, every tick, Tom's own budget
lines and any line with money spent, and a summary he wrote; drops the other options and their
spots; swaps old starter budget lines in place for the Japan ones ($5,045), the generic arrival
form for Visit Japan Web, and the old entry rules for Japan's; sets title (if still the old one)
and destination. Tests: switch.test.ts (old-style trip, run twice). Preview: an old-style copy
switched cleanly (16 pins to 12, Japan card on top, budget $5,045), then deleted.

## 2026-11-26 — Travel focuses on Japan (Ummon)

Tom: "focus on japan ... remove the other options ... change 'travel' in the sidebar to just
'japan' ... at the top of that page i want to see just our japan card". Sidebar label **Japan**
(route stays `/travel`; command menu title Japan, alias travel). `/travel` redirects to the trip
when there is exactly one. A trip with exactly one option shows it as a big card at the top
(photo, 60-day total, round trip, per month, time, visa) linking to the option page, and hides
the Options list and chip; the "All trips" link is gone. Starter is now "Japan: two months, no
car" (destination Fukuoka, Japan): Fukuoka only, budget filled from research ($5,045 planned),
Visit Japan Web document, Japan entry rules. Suggested spots: Fukuoka only (others in git history).
Existing trips keep their data: a trip with several options shows the list as before.
Checks: tsc, eslint, vitest; preview rebuilt as the Japan trip (12 Fukuoka spots, 8 photos), menu
reads Japan and opens the trip, no page errors.

## 2026-11-25 — Travel: Day-to-day life on each option (Ummon)

Tom: "show me like Airbnb options ... the coffee shops I'd work from ... images of the public
transportation and the clubs ... what day-to-day life would be". New list **Day-to-day spots**
(`spots`: name, photo, kind from `SPOT_KINDS`, for option, area, why, link, lat/lng). An option's
page shows **Day-to-day life**: Airbnb monthly-search buttons per neighbourhood (links to Airbnb's
own search; nothing scraped), photo rows per kind (swipe on phones), a map of the option and its
spots, Add a spot, and **Add suggested spots (N)** from `src/lib/travel/spots.ts` (66 researched
spots for the five starter options; sources ripley ~/Documents/travel/2026-11-25-spots-research.md).
Photos: a spot's own page og:image (`pagePhoto`: https, public hostnames only, no IP literals,
4 s, first 512 KB; Instagram/Facebook usually give none), Wikipedia for neighbourhoods and transit.
Pins: Wikipedia coords, then Nominatim with name+area, the street address in brackets, then the
plain neighbourhood (approximate); transit spots get no pin by design. Trip page spots list has a
"Show" filter by option; a spot's page links back to its option. Checks: tsc, eslint, vitest (30
travel tests); preview: Mexico City suggestions added (14 spots, 11 photos, 13 pins), no errors.

## 2026-11-25 — Travel: option totals, round trips only, sort by price or time zone (Ummon)

Tom: "keep these to round trips for now"; "on the cards we need to have the total"; sort by
"price and time zone". Options drop One way and gain `hoursAhead` (new field type `hours`,
-24..24). Trips gain `plan.days` (default 30; starter 60), editable in the trip header and used
until both dates are set (`tripDays`, inclusive). `optionTotal` = round trip + per month x
days/30; shown bold on option cards and the option page. Options list has a Sort menu: Your order,
Lowest total, Closest to Conroe time (|hours|, ties by total); missing values sort last; the
choice is per page view, not saved. Checks: tsc, eslint, vitest (23 travel tests); phone
preview rebuilt the starter: totals $3,214 / $2,700 / $2,892 / $3,609 / $2,800 for 60 days, both
sorts in the expected order, no page errors.

## 2026-11-25 — Travel: short cards, item pages, trip map (Ummon)

Tom: "simplify the info ... allow the card to be clicked ... 'detail page' ... a map that shows the
locations". Cards now show photo, name and the section's `summary` fields (plan.ts) and open
`/travel/[slug]/[section]/[id]`: big photo, every field, empty fields listed, checkboxes, Edit,
Remove (then back to the list), Previous/Next within the list, and a one-pin map. Trip page has a
**Map** of options (blue), stays (green) and places (amber); popups link to the item page.
Map = Leaflet 1.9.4 + OpenStreetMap tiles (new dependency; no key, so it works on previews; the
Google Maps key is production-only). Options, stays and places carry hidden `lat`/`lng`
("coordinate" fields): looked up on save (Wikipedia article coordinates, then OSM Nominatim for
area/destination; one request at a time), kept while name and area are unchanged. "Find photos and
pins" fills missing photos and pins for a list. Shared UI in `travel/[slug]/parts.tsx`.
Checks: tsc, eslint, vitest (21 travel tests); phone preview: 5 option pins, short cards, item page
with 13 fields + pin, Next, edit keeps the pin, no console errors.

## 2026-11-25 — Travel: Daily needs on every trip (Ummon)

Tom: gym for Olympic lifts, protein shakes twice a day (recipe in `src/lib/travel/needs.ts`),
BJJ/Muay Thai, fast internet, guitar and blues gigs, "for any travel". New list **Daily needs**
(need, how we cover it here, where, cost per month, link, covered); every new trip starts with the
five standing needs, older trips get an "Add my usual needs" button; tile "Needs covered". Options
gain gym, shakes per month, BJJ/Muay Thai, internet, guitar and blues. The starter trip fills them
for the five places from 2026-11-25 research (sources: ripley ~/Documents/travel/
2026-11-25-needs-research.md), adds budget lines for shakes and gym, and a home task to freeze or
confirm Anytime Fitness. Checks: tsc, eslint, vitest (17 travel tests); phone preview rebuilt the
starter: 5 photos, 5 needs, no page errors.

## 2026-11-25 — Travel: photos on options, places and stays (Ummon)

Tom: "add photos to these options". New field type `photo` (https link) on Options, Places to go
and Stays; cards show it 16:9 across the top. Options and places saved without a photo get the
lead image of the best-matching English Wikipedia article (`src/lib/travel/photos.ts`, 4 s
timeout, only upload/thumb.wikimedia.org accepted, looked up before the locked transaction, never
blocks a save); stays are usually rentals, so no guess. "Find photos" fills cards still missing
one; the starter trip gets option photos at creation. Paste any https image link with Edit to
replace one. Checks: tsc, eslint, vitest (16 travel tests); phone preview at :3120 filled all
five options (960 px Wikimedia photos), no page errors.

## 2026-11-25 — Travel menu: one page per trip (Ummon)

Tom: "click on travel and select one of the items for our trips ... the Bible for that trip"; later
"there may be other documents necessary for travel". New sidebar item **Travel** (`/travel`, Plane
icon, command-menu aliases trip/itinerary/budget, no chord). Table `Trip` (migration
`20261125180000_travel_trips`, brand-scoped, forced RLS like ShowrunnerStudio): title, slug
(unique per brand), status (idea/planning/booked/underway/done), destination, startsOn/endsOn
(`YYYY-MM-DD` text), `plan` jsonb. The plan's lists are defined once in `src/lib/travel/plan.ts`
(`SECTIONS`): Options, Documents, Budget, Getting there, Stays, Places to go, Itinerary, Entry rules,
Home checklist, Videos. Adding a list = one entry there; saved plans need no migration
(`parsePlan` fills missing lists, skips bad items). Documents warn at the top of the trip when one
has expired or expires before the trip ends (Chicago date). `/travel` with no trips offers
"Start from the two-months-abroad research" (`src/lib/travel/starter.ts`, Donna's 2026-11-25
research; prices are snapshots, not live fares). Edits go through `changeTripAction`, which
returns `{ error }` (production hides thrown server-action messages).
Checks: tsc, eslint, vitest (12 travel tests, full suite passed); headless click-through on a
private local DB (`swapp_travel`, port 3120): starter, add budget line, tick a checklist item
(survives reload), edit dates, passport expiry warning, bad link rejected with a plain reason,
delete trip; 1280 and 412 px, no page errors, no sideways scroll.
Open: Showrunner tie-in (trip videos to a series) is Johnny's call; not built.

## 2026-11-28 — ChatGPT bridge ON/OFF switch (Ummon)

Tom: an easy switch for the ChatGPT Voice <-> Herdr Gmail bridge, from his phone. Settings > **Bridge**
tab (platform operators only; `settings/layout.tsx` is now async to know that). `/settings/bridge` shows
the state (Off / Turning on / On, fast / On, idle / failing / Ripley not answering), when ripley last
checked in, the last Gmail check, the last bridge message (Gmail UID) and who switched it; one big
Turn on / Turn off button; refreshes every 10 s. Model `BridgeSwitch` (migration
`20261128150000_bridge_switch`, additive, no row = off). API `/api/operations/bridge` with the existing
operations token (no new secret): ripley POSTs its heartbeat and gets `{ enabled }`; `turnOff` only.
Ripley side: `ripley:~/controllers/chatgpt-bridge` (`bridged.py`). Checks: tsc clean, eslint (one old
warning in BrandAppearanceForm.tsx), vitest 2452 passed (13 new), `next build` ok; local preview on a
copy of the dev DB (`swapp_bridge_preview`, port 3141) at 412 px with a real ripley test daemon: tap
Turn on -> ripley on and Gmail connected within ~15 s, page "On, fast"; test message showed as Gmail
#147252; Turn off -> ripley closed Gmail 16 s later.

2026-12-04 (Tom: too many taps while driving): one-tap **bridge button in the top bar** for platform
operators: `components/BridgeToggle.tsx` in the phone header (beside Privacy) and as the first row of
the computer sidebar (not in `NAV`). Shows Bridge off / starting / on / stopping / failing / ripley down
plus "msg N min ago" (ripley's `lastMessageAt`), so "ChatGPT says it sent" can be checked at a glance.
Server actions `(app)/bridgeActions.ts`. Reads only while the tab is visible and that copy is on screen
(`media` prop): every 15 s, 3 s for a minute after a tap. Settings > Bridge keeps the details. No
"wake from idle" button: idle still gets Gmail push within ~5-35 s; the 2026-12-04 "no answer" was a
ChatGPT message that never reached Gmail. Preview lessons: dev DB copy needs a `BrandDomain` row for
`localhost`; run `next dev` with `AUTH_SECRET=...` and `SWAPP_DEV_SKIP_LOCK=1`; main's
`api/proposal/[token]` vs `[engagementId]` breaks `next dev` (moved aside for the preview only).

## 2026-12-14 — Isuzu transmission plan: 7 stages of fold-open lines (Ummon)

- Tom: the question list in one Notes box was hard to read; wanted accordions split into answered / still to ask,
  plus stages for the swap: questions, yard inspection, prep, take out, put in, fluid and test, old one.
- Data: new `VehicleTask` (itemId, stage, slug, group, title, body, answer, done, position; forced RLS). Migration
  `20261214230000_isuzu_repair_plan`, additive; the prod deploy applies it.
- Content: `src/lib/vehicle/plan.ts` (`REPAIR_PLANS.trans`, 71 lines across 7 stages, written for a first-timer).
  `ensurePlan` adds missing seed lines and never overwrites Tom's answers or ticks. Ten questions are seeded with
  the answers from Tom's 2026-12-14 call (Quo #671); seven follow-ups are open. Torque and fluid numbers are
  deliberately left to the shop manual.
- UI: `/isuzu/repairs/trans` shows a "Replacement plan" list with progress per stage; `/isuzu/repairs/trans/<stage>`
  has a stage tab strip and `<details>` rows. A question is finished once it has an answer; other lines once ticked.
- Checks: tsc, eslint, vitest (13 in src/lib/vehicle). Local preview on a private DB copy (`swapp_isuzu`, port
  3918, dev bypass): pages render on desktop and 390 px; saving an answer moved it to Answered.
- Follow-ups: the Notes field on the trans row still holds the older question list and call answers (added by
  hand on 2026-12-14); trim it once Tom has looked.

## 2026-12-12 — Isuzu tab: Maintenance, Repairs, Upgrades (Ummon)

Tom: the vehicle feature covers only the vehicle we own; tab "Isuzu" (Tesla savings goes elsewhere).
Migration `20261212210000_isuzu_vehicle`: `Vehicle` (brand-scoped, key `isuzu-rodeo`, mileage +
mileageAt) and `VehicleItem` (kind maintenance|repair|upgrade, slug, status, summary, notes,
intervalMonths/intervalMiles, lastDoneAt/lastDoneMiles). Rows are seeded on first page load by
`ensureIsuzu` (src/lib/vehicle/data.ts; adds missing rows, never overwrites). Seed facts from All Thing
entities/isuzu-rodeo.md; maintenance intervals are typical values marked "not yet checked against the
owner's manual"; timing belt has none. `/isuzu` → Maintenance (most urgent first, Coming up box, odometer
update; due = whichever of miles/date comes first; soon = 30 days or 500 mi). Repairs (trans, brakes,
tires, lights, seatbelt) and Upgrades (wrap, aircon, privacy, storage): tables, each row → details page
(status, summary, notes). Nav item Isuzu (Car icon), keyboard alias rodeo/truck/vehicle. Checks: tsc,
eslint, vitest 3130 passed (6 new in src/lib/vehicle), local preview on swapp_live at 1280 and 412 px,
save + overdue path exercised and reverted. Follow-ups: real intervals from the owner's manual; photos/
documents and costs per repair are not built.

## Lessons and open follow-ups (Ummon, 2026-11-22 wrapup)

- Before telling Tom a video is stuck, re-read live status (production `ShowrunnerVideoStatus`
  read-only, or ripley `~/swapp-phone-intake/queue.json` now). On 2026-11-21 I reported TREB 261121
  "stuck at Uploading to YouTube" from a queue.json copy taken before Tom re-signed at 12:33; it
  had published 12:39. Correction posted (board ce96990adf85) and told Tom.
- Each preview worktree needs its own `npm ci` + `prisma generate`; a symlinked shared
  node_modules carried a stale Prisma client and missed packages (2026-11-21).
- Waiting on CI/deploys: use an until-loop; the harness blocks `sleep N && ...` (2026-11-21).
- **Open bug:** `showrunner/videos/AllVideosBrowser.tsx` writes the view cookie with
  `path=/youtube`; after the move to `/showrunner` the Detailed/Condensed choice does not persist.
  Change it to `path=/showrunner`.
- Parked by Tom: Zoho calendar on the dashboard strip. Do not start.

## 2026-11-22 — Reports (client list, why-card, statements, bank feeds): how it works (Ummon)

Home for this work was Herdr workspace "Client Reports" (w2N, closed 2026-11-22). Pages are served by
ripley's receiver, not Vercel: SWapp `/reports` signs a link (`src/lib/phone-intake/ticket.ts`) and
redirects to `http://100.98.89.93:8932/reports` (tailnet only). Installed copies live in
`~/.local/share/swapp-phone-intake/` (copy from `scripts/` after each merge; restart
`swapp-phone-intake.service`; backups `phone_intake.py.bak-*`).
- **Status job**: `scripts/report_status.py`, unit `swapp-report-status.{service,timer}` (hourly) writes
  `report-status.json`. Double API: `/api/clients/<id>/end-closes`, `/api/tasks/?endCloseId=` (no
  client-questions endpoint exists). Tags: done / on-track (to 5th business day) / waiting / late /
  catching-up (no close for the due month).
- **Statements** (`scripts/statements.py`): owed = Double reconciliation tasks with 4 digits (dead ones
  skipped; per-client `~/.config/swapp-phone-intake/report-statements.json` {skip, add}); arrived = every
  PDF under `~/projects/clients/<folder>` (filed names first, else period + digits from text; cache
  `~/.cache/swapp-reports/statements.json`). Card: in / missing / not issued yet / none on file,
  covers-through, estimated next end, overdue ends; report months say "Built without".
  Scanned statements (Bayou WF x6823) need OCR: not built.
- **Bank feeds** (`scripts/bank_feeds.py`): QBO API has no feed status; Sol records each account from the
  Banking page (`bank_feeds.py set ...`) into `bank-feeds.json`. Disconnected/error -> waiting.
  Cadence: All Thing `sops/sop-bank-feed-review.md` § Checking bank connections.
- **Waiting by hand**: `~/.config/swapp-phone-intake/report-waiting.json` {"<folder>": "reason"}.
- Open: Sol to curate owed-account lists for all 8 clients; AAA Woodforest feeds disconnected since
  2026-08-29 (2 emails, no text yet); BnB LOC x4335 no statement after 2026-04-17.

## 2026-11-21 — Videos in progress: full width, title, thumbnail, details (Ummon)

Brief from showrunner-app (w33, Showrunner PR #186 adds the fields to queue.json). Migration
`20261121180000_showrunner_video_card`: `ShowrunnerVideoStatus.title` (text), `thumbnail` (text,
inline `data:image/jpeg;base64,` ≤200 KB, base64 charset only), `details` (jsonb: lengthSeconds,
graphics, quickbooksScreens; integers only). `VideosInProgress`: full width; md+ two columns
(steps + bars left; thumbnail, "21:39 long · 22 graphics · 0 QuickBooks screens", Watch on
YouTube right; dashed "Thumbnail not made yet" on wide screens); phones stack thumbnail under the
steps. Heading = YouTube title, project name small under it. Checks: tsc, lint, vitest 1255
passed, `next build` ok; local preview with three rows pushed through the real API (4 steps in;
TREB 261121 with thumbnail; published) at 1280 and 412 px.

## 2026-11-21 — Video status: per-step unit and current item (Ummon)

Tom wants to see which show graphic is being added. `render` in queue.json / `POST
/api/showrunner/video-status` now also accepts `pieceLabel` (≤30 chars, e.g. "Graphic"; bar reads
"Graphic 12 of 50", default "Piece") and `pieceName` (≤80, shown as "Now: Lower third"). `render`
still needs `total`. The showrunner-app agent (w33) was briefed to report these during "Adding the
show graphics". Checks: vitest src/lib/showrunner 17 passed.

## 2026-11-21 — YouTube folded into Showrunner (Ummon)

Tom: "combine showrunner and YouTube… one single process… it should be showrunner". One menu item,
Showrunner, tabs Overview (channel stats + Videos in progress, was /youtube) · Videos · New video ·
Series (graph, continue/new series; also active on /showrunner/new-series). Files moved from
`src/app/(app)/youtube/` to `showrunner/` (goal action → `goal-actions.ts`); old Showrunner page →
`showrunner/series`. `/youtube` and `/youtube/*` redirect to `/showrunner/*` (next.config.ts; the
Android send app opens /youtube). Keyboard: Showrunner takes `g y`, alias "youtube". `SectionTabs`
gains `also`. Checks: tsc clean, vitest 1252 passed, local preview: all tabs and both redirects 200
with the right tab active.

## 2026-11-21 — Section tabs for Agreements and Settings (Ummon)

Agreements: Agreements · Templates · Client PDFs (opens ripley's viewer, needs Tailscale); the PDFs
card, the Templates button and "Back to Agreements" are gone (New agreement stays). Settings:
General · Security · Tags; the Security link on General and "← Settings" on Tags are gone. Checks:
tsc clean, vitest 1252 passed, local preview 412 px: all five pages 200 with the right tab active.

## 2026-11-21 — Section tabs; YouTube first (Ummon)

Tom: big menu sections get their own tab row instead of back links ("flat hierarchy").
`src/components/SectionTabs.tsx` (client; active = exact or path prefix; scrolls sideways; theme
tokens). `src/app/(app)/youtube/layout.tsx`: Overview · Videos · New video. The All videos /
Create new video buttons and both "Back to YouTube" links are gone; `InProgress` keeps Videos in
progress on Overview. Next: Agreements and Settings.

## 2026-11-21 — All videos opens Condensed by default (Ummon)

Tom: "make condensed the default view". `/youtube/videos` opens Condensed unless the
`swapp_videos_view` cookie says `detailed`.

## 2026-11-21 — All videos: Condensed view, search and sort (Ummon)

Tom: a condensed mode (small thumbnail + title, one row) and a filter. `/youtube/videos` now has a
Detailed / Condensed switch (cookie `swapp_videos_view`, path /youtube, read server-side so the page
opens in the last view), a title search (all words must match) and a sort: Newest / Most viewed /
Best % watched. `AllVideosBrowser` (client) wraps the shared `VideoList` (`condensed` prop).
Checks: CI on the PR; 412 px sample renders of both views.

## 2026-11-21 — YouTube: All videos screen, roomier rows (Ummon)

Tom: published videos don't belong in Videos in progress; Top videos too cramped. YouTube screen
now shows only unfinished videos (`url` null) and an **All videos** button. `/youtube/videos`
lists every upload (`src/lib/youtube/uploads.ts`, uploads playlist, newest first) with lifetime
views / avg % watched / watch time (`getTopVideos` oldest upload → today, 200). Shared
`VideoList`: thumbnail + full title + date, labelled 3-number row underneath; Top videos uses it.
Checks: CI green on #206; 412 px sample render. Not seen with live channel data (YouTube keys
only on production).

## 2026-11-21 — App lock: PIN or Face ID / fingerprint, monthly change reminder (Ummon)

Tom: a 6-digit PIN on SWapp with biometrics, reminded on the 1st of each month to change it;
"just my accounts". Required for `PIN_REQUIRED_EMAILS` (`src/lib/app-lock/policy.ts`: Tom's 3
accounts); others opt in at Settings → Security, after which the lock applies to them too.
`requireActiveBrandContext` and platform admin auth call `requireUnlocked` → `/unlock?next=…`.
Unlock: HMAC cookie `swapp_unlock`, 8 h, tied to user + `pinChangedAt` (a PIN change relocks other
devices). PIN rules: 6 digits, no repeats or straight runs; scrypt; 5 wrong → 15 min. Forgot PIN →
sign out → fresh Google sign-in (`signedInAt` in the JWT) → choose a new PIN. Passkeys:
@simplewebauthn v9, per rpId, `UserPasskey` table. Banner from the 1st (firm month) until changed.
Migration `20261120230000_app_pin_lock` (additive). Checks: vitest 1235 passed; local e2e 16/16.
Not tested: passkeys (need HTTPS; first test on production). Agents driving SWapp as Tom must stop
at `/unlock` and ask Tom (board 31f10796bffa).

## 2026-11-21 — YouTube screen shows Videos in progress (Ummon)

Tom backed out of a phone upload and the YouTube screen only offered **Create new video**. The
Videos in progress cards (ripley pushes status every 10 s; they refresh themselves) lived only on
`/showrunner`. `loadVideoCards` (`src/lib/showrunner/load.ts`) now feeds both pages; `NewVideoEntry`
renders the cards under the button in all four YouTube page states (nothing shown when no video is
in progress or published in the last 24 h). Checks: CI green on #204. Not seen with a live upload.

## 2026-11-20 — Agreement downloads always carry the version (Ummon)

Tom's phone said "already downloaded" for SJ Equity v2 because v1 and v2 had the same file name (v2 only
in a `v2/` folder). ripley `scripts/phone_intake.py`: a file kept only in a `v<N>` folder is served
with `_v<N>` added to its name (`..._v2_DRAFT.pdf`); names that already carry `_v<N>` or `DRAFT` are
not doubled. Self-test ok; live: SJ Equity download `..._SJ-Equity-LLC_v2_DRAFT.pdf`, 120,651 bytes.

## 2026-11-20 — Dashboard and Scorecard merged (Ummon)

Tom: "merge the dashboard and the scorecard… use your best judgment". One page, `/dashboard`:
GSA alarm, reporting period, billing calendar, **all-time totals** (Transactions recorded /
Reports issued / Client messages answered + per-month chart), **Waiting for a reply + Last
sync**, Revenue, Pipelines, Offers, **Response times** (own range tabs, `?rt=today|week|30d|90d`,
kept when the period changes, and vice versa), Reviews, Website, YouTube, folded **How we
measure**. Scorecard UI moved to `src/app/(app)/dashboard/_scorecard/` (`sections.tsx` plus the
moved charts/format files). `/scorecard` redirects; the sidebar item is gone; the keyboard
command "Scorecard" opens `/dashboard#response-times`. The page refreshes every 5 minutes
(was 60 s on Scorecard; Dashboard reruns GA4/YouTube on each refresh).

Privacy: `/dashboard` is now covered. With privacy on, MRR clients (and "starting"), pipeline
leads (`Lead A…`), the GSA alarm and the Scorecard lists are aliased server-side through one
`createAliaser()` (`src/lib/privacy/alias.ts`), so a client keeps one letter across sections.
Checked locally: 14 real names seen with privacy off, none on screen or in page data with it on.
## 2026-11-20 — Agreement versions: highest version wins, "v2 · Draft" first (Ummon)

Tom: versions must be in the file name; on a phone folders are invisible and names get cut. Naming
rule (All Thing `sops/sop-quote-and-contract.md`): `<date>_GSA_<Client-Slug>_v<N>_<DRAFT|FINAL|SIGNED>.pdf`.
ripley `scripts/phone_intake.py`: version from `_v<N>` in the name, else the `v<N>` folder, else 0;
GSA = "General-Services-Agreement" or a `GSA` token; GSA draft/signed = highest version, then date
(SJ Equity's v1 and v2 had the same name and v1 was winning). List rows lead with a coloured
"v2 · Draft" / "v2 · Final, ready to sign" / "Signed" line, then the file name and date.
Checks: self-test ok (same name in v1/ and v2/ -> v2; `_v3_DRAFT` beats both; labels); installed on
ripley; live SJ Equity list "v2 · Draft, v1 · Draft, Signed", View -> v2; 412px screenshot checked.

## 2026-11-20 — `_FINAL` agreements: ready to sign, no DRAFT stamp (Ummon)

ripley `scripts/phone_intake.py`: an unsigned agreement PDF with a FINAL token in its name
(`..._FINAL.pdf`, `AGREEMENT_FINAL`) is the execution copy: served as is (no DRAFT stamp) and listed as
"Final, ready to sign" (blue). Other unsigned PDFs are now labelled "Draft" (was "Unsigned"). GSA
`draft` still resolves to the newest unsigned GSA file, so a FINAL copy shows on View once saved.
Kassad's SJ Equity rewrite brief (`~/briefs/kassad-sj-equity-gsa-final.md`, board fa35063bba73) names
the execution copy `_FINAL`. Checks: self-test ok (FINAL served unstamped and labelled; "Finalize" does
not count); installed on ripley, live SJ Equity list shows Draft / Signed.

## 2026-11-20 — Scorecard big numbers (Ummon)

Tom: "how many total transactions we have categorized and recorded across all of our clients…
maybe reports issued as well". Top of `/scorecard`: Transactions recorded, Reports issued,
Client messages answered (all-time, this month, last month) and a per-month bar chart.
New table `ScorecardMonthly` (migration `20261120211041_scorecard_monthly`, additive),
`POST /api/scorecard/totals`, `src/lib/scorecard/totals.ts`, `TotalsChart.tsx`. Nightly
`scripts/scorecard_totals.mjs` on ripley (systemd `swapp-scorecard-totals.*`) reads QuickBooks
Transaction List with Created By / Last Modified By through bookbot-app's modules and counts
our team's touches by month; reports from the client folders. Definitions: docs/scorecard.md
§ Big numbers. First dry run 2026-11-20: 32,374 transactions (Dec 2025 – Nov 2026, 7 of 7
client books), 136 reports (Jan 2019 – Nov 2026). Rodan's books are kept by their own staff
(53 ours). Whole-book total including history before us is ~120k; deliberately not shown.
The migration was made with `migrate dev` on a scratch database on the local Docker server
(`swapp_ummon_scratch`): the shared dev DB has an unmerged `20261120230000_app_pin_lock`
applied and migrate dev wanted to reset it.

## 2026-11-20 — Reports follow SWapp's privacy switch (Ummon)

ripley `scripts/phone_intake.py`: a valid signed `/reports...` link with `privacy=1|0` sets this
host's `swapp_privacy` cookie (Path `/reports`, 1 year) and 302s to the same URL without the
param. SWapp's `/reports` always sends it, so Reports match the app's one switch each time they
are opened from SWapp. ripley's own header button still works for that tab. Forged/expired
links still 403 with no cookie. Self-test covers both values and the forged case.
## 2026-11-20 — One privacy switch for the whole app (Ummon)

Tom: "make the privacy button one switch for the whole app". `PrivacyToggle` now lives in the
shell: phone header (icon while off, "Privacy on" pill while on) and the desktop sidebar's
profile row (icon-only when collapsed). The layout reads cookie `swapp_privacy` and passes
`privacy` to `AppShell`. Pages listed in `PRIVACY_COVERED_PATHS` (`src/lib/privacy`) hide names
themselves (today `/scorecard`, `/reports`); every other page is blurred (`inert`, `blur-xl`)
under a "Privacy is on" card with a "Turn privacy off" button. To cover a page: hide names
server-side, then add its path. Toggling reloads the page (no stale RSC payload). `/reports`
adds `privacy=1|0` to the signed ripley link; ripley applying it to its own cookie is a
separate phone_intake.py change (see below / next entry). Checked locally with Playwright.

## 2026-11-20 — Agreement viewer (Reports-style), DRAFT stamp, test-proposal filter (Ummon)

Tom: drafts must carry a DRAFT watermark; a way to download; a Refresh for updated drafts, like the
Double reports viewer.
- ripley `scripts/phone_intake.py`: `REPORT_VIEWER` reused (CFG `back`/`backSigned`/`noun`/`dl`).
  `/agreements/<folder>/<doc>/view` and `/stat`, where doc is `gsa/draft|signed` (always the newest
  GSA file) or a file path. Back = `?ret=` (https only, from SWapp) else the client's list. Download
  adds `&dl=1` (attachment). List rows open the viewer.
- Any agreement PDF without SIGNED in its name is served DRAFT-stamped (qpdf `--overlay` of a
  generated one-page mark, cached in `~/.cache/swapp-phone-intake/drafts` by path+size+mtime;
  filename `..._DRAFT.pdf`). The client-folder file is never changed. Stamp failure -> 500, never
  the clean file.
- SWapp: GSA panel View -> `/agreements/pdfs?doc=...&ret=/leads/<id>#gsa` -> viewer. Strip and
  panels skip proposals whose contact email is at example.com/.net/.org (old "Automated Proposal
  Test", $1, 2026-09-04, had no isTestProposal flag).
- Checks: self-test ok (stamp present after qpdf --qdf, folder copy unchanged, dl attachment, viewer
  CFG, ret rejects javascript:, stat); tsc, lint 0 errors, vitest; installed on ripley, live: SJ
  Equity draft download 148,749 bytes, 13 pages, stamped; Rodan signed served clean; viewer at 412px
  renders 13 stamped pages, Back/Refresh/Download in one row.
- Incident while checking the test proposal (mine): `set default_transaction_read_only=on` through
  the 6543 pooler made prod writes fail 14:37-14:46 CST. Reset, verified; rule 6 in
  `docs/deployment/database-migrations.md`, All Thing troubleshooting row 2da77ff.
- Also: the main checkout's `node_modules` was found empty at 14:33 (likely after removing a
  worktree whose node_modules was a `cp -al` hard-link copy); restored with `npm ci`. Use `npm ci`
  in worktrees, not hard links.
## 2026-11-20 — Billing calendar: double-tap to today, past days grayed (#194, shipped)

`BillingCalendarStrip.tsx`: double-tap (touch, counted in `onPointerUp`) or
double-click smooth-scrolls back to yesterday at the left edge;
`touch-action: manipulation` on the row. Days before today are
`opacity-40 grayscale`. Not tested on a real phone by the agent.

## 2026-11-20 — GSA panel: View the draft / signed GSA (Ummon)

Tom: where it says Drafted, one tap should open the draft. GSA panel rows Drafted and Signed (once
marked) have a View button -> `/agreements/pdfs?folder=...&doc=draft|signed` (staff login, signed
link) -> ripley `scripts/phone_intake.py` `/agreements/<folder>/gsa/draft|signed`: the newest
`*General-Services-Agreement*` PDF in the client's agreements folder, unsigned or SIGNED. Folder
lookup with `?alt=` now applies to every `/agreements/<folder>/...` address, not only the list.
Checks: self-test ok (draft, signed, wrong folder via alt, 404 none, bad sig); tsc + eslint clean;
installed on ripley and restarted; live: SJ Equity draft (143,843 bytes, 13 pages), Rodan signed
(807,469 bytes), SJ Equity signed -> 404 "No signed GSA saved..."; local 412px screenshot of the panel
and the redirect target checked. Needs Tailscale, like all ripley PDFs.
## 2026-11-20 — Billing calendar day strip (#191, shipped)

Replaces the #188 countdown cards on the Bookkeeping Conroe dashboard with a
swipeable day strip (`BillingCalendarStrip.tsx`): 30 days back to 60 ahead,
opens at yesterday, 10 visible on phones / 14 at `sm` / 21 at `lg`, faded
edges. Payday green, reminders (last day - 3) blue, late fees (8th) red,
1st-7th shaded, today ringed; days-until above each upcoming colored day;
legend in a `Modal` behind `?`. `billingTimers()` removed;
`billingCalendarDays()` remains. Added dark/system `.text-blue-700` mapping in
`globals.css`. Dark mode not checked inside the signed-in app.

## 2026-11-20 — GSA alarm: paid proposal agreement, GSA not signed (Ummon)

Tom: until the proposal agreement is paid AND the GSA is signed they are a lead; paid-no-GSA is the
hottest lead and must be surfaced (terms: All Thing `sops/sop-quote-and-contract.md` § Words we use).
- Migration `20261120195824_engagement_gsa_progress` (additive): `Engagement.gsaDraftedAt`,
  `gsaSentAt`, `gsaSignedAt`, `gsaClientFolder`. Logic `src/lib/gsa/progress.ts` (pure, tested) and
  `store.ts`: paid = `onboardingFeeStatus PAID`, agreement ACTIVE/CANCELLATION_REQUESTED, not a test proposal.
- Dashboard: `GsaAlarm` strip at the top, only when any; amber, red once a payment is 24h+ old
  (SOP promises the GSA within 24h). Rows link to the lead (via LeadContact) else the contact, `#gsa`.
- `GsaPanel` on `/leads/[id]` and `/contacts/[id]`: tier, amount, paid date, next action, Drafted /
  Sent / Signed with Mark done / Undo (server action `src/app/(app)/gsa/actions.ts`), link to the
  ripley PDFs (`/agreements/pdfs?folder=...`, tries saved folder, company slug, slug without LLC).
- `GET/POST /api/operations/gsa` for agents (docs/operations-api.md). Signed also fills the leads'
  empty serviceAgreementSignedAt / firstPaymentReceivedAt. Undo does not clear those.
- NOT changed: payment still runs onClientWon (deal Won, Operations onboarding). Tom's idea 3
  (Won only after the GSA) needs Kassad first. Idea 4 (pre-fill Exhibit A from the proposal) not started.
- Checks: tsc clean; lint 0 errors; vitest 1208 pass (5 new); local dev at 412px and 1280px
  (0 overflow): two paid test proposals (30h red, 5h amber), Mark Drafted/Signed from the panel,
  signed one left the strip; API GET/POST/400/401 checked. Local test rows reset afterwards.
- After deploy: mark Rodan's GSA signed (its signed PDF is in `rodan-properties/agreements`) so only
  SJ Equity shows.
## 2026-11-20 — Dashboard billing countdowns (#188, shipped)

Top of the Bookkeeping Conroe dashboard only (`BILLING_TIMERS_BRAND_SLUG`):
Payday (next 1st), Invoice reminders go out (last day of month minus 3),
Late fees applied (runs the 1st-7th, lands on the 8th; otherwise "Starts in
N days"). Firm-local days via `firmDateKey`; logic and tests in
`src/lib/dashboard/billing-timers.ts`. Display only: the reminder email and
late-fee charging are not built (Tom: email content to be settled later).
Dark mode not checked inside the signed-in app.

## 2026-11-20 — Agreements page usable on a phone (Ummon)

Tom (phone screenshot): `/agreements` was barely usable at phone width (warning squeezed into a
column, totals cramped, table cut off on the right). Below `md`: PDF card is one tappable row with a
chevron; New agreement / Templates side by side; warning full width; totals as three tiles
(`max-md:` classes, because `[data-theme] .bg-white` overrides a plain `md:bg-transparent`); the
table is replaced by one card per agreement (client, status pill, issued/signed/payment, the same
row actions via `rowActions()`). Desktop table unchanged. Checks: eslint + tsc clean; local dev
(port 3017, local DB, dev-bypass login; needed `AUTH_SECRET` and `PLATFORM_BASE_URL=http://localhost:3017`
in the env, and a hard-linked `node_modules` copy, since Turbopack refuses a symlink out of the
worktree) screenshot at 412px: 0px horizontal overflow; 1280px: desktop table as before.

## 2026-11-20 — Agreements menu page opens every client's agreement PDFs (Ummon)

The client-record button (PR #185) sits on SWapp *ticket clients* (bc_next, Test Client...), which are
not the real clients, so SJ Equity had no way in. `/agreements` (menu item) now has a "Client agreement
PDFs" card at the top -> `/agreements/pdfs` (staff login, signs a link) -> ripley's tailnet
`/agreements` index in `scripts/phone_intake.py`: every client folder under `~/projects/clients` with
PDFs in `agreements/[v<N>/]`, "N signed" / "N unsigned" tags, clients with unsigned first. Rows open the
per-client list from #185. Nothing stored in SWapp; phone needs Tailscale. Folders starting with `_`
and clients without PDFs are not listed. Checks: `phone_intake.py --self-test` ok (index added),
vitest `src/lib/phone-intake` 6 pass, `tsc` clean; installed on ripley and restarted; screenshot of the
index at 412px wide read fine. Not checked: the SWapp card/redirect on a real phone (needs login).
"Unsigned" is any PDF without SIGNED in its name, so old drafts count as unsigned.

## 2026-11-20 — Agreement PDFs on the client record (Ummon)

Client record (`/clients/[id]`) has an "Agreements (PDFs)" button -> `/clients/[id]/agreements`
(staff login, brand-checked) signs a link and redirects to ripley's tailnet
`/agreements/<name-slug>?alt=<client code>` in `scripts/phone_intake.py`. Ripley lists
`~/projects/clients/<client>/agreements/[v<N>/]*.pdf` (SIGNED in the file name = Signed) and
opens each inline; same signed-session link as Reports. SWapp stores nothing (Tom, 2026-11-20: keep
the PDFs in the client folders on ripley). Needs the phone on Tailscale, like Reports.
Checks: `phone_intake.py --self-test` ok (list, open, bad sig, traversal, non-PDF); vitest
`src/lib/phone-intake` 6 pass; `tsc --noEmit` clean. Live on ripley (installed copy restarted):
SJ Equity listing + PDF (143,843 bytes) fetched with a signed link. Not checked: the SWapp button
on a real phone (needs login; folder name comes from the client name slug, then the code).
Follow-up: client-name mismatch with the folder name shows "No agreements saved yet".
Privacy mode is not applied to this page.

## 2026-11-20 — Scorecard privacy mode (Ummon)

"Privacy off/on" button in the Scorecard header (`src/components/PrivacyToggle.tsx`, reusable
if privacy goes app-wide). Cookie `swapp_privacy=1` on the SWapp host (path `/`, 1 year;
ripley's Reports cookie is separate). The page reads it server-side and passes the data
through `privatizeScorecard` (`src/lib/scorecard/privacy.ts`): waiting-list and report-days
client names become `Client A…` (one letter per client on the page, assigned by order shown,
so letters are not stable across refreshes and do not match ripley's Reports aliases), and
sync failure notes are dropped. Turning privacy on does a full reload so the first load's RSC
payload with real names is gone. Checked locally on the fixture: visible text, embedded page
data and raw HTML have no real names; 390 px has no horizontal scroll. Charts and counts carry
no names.

## 2026-11-20 — Reports privacy mode (Ummon)

Header switch "Privacy off/on" on every ripley Reports page (`scripts/phone_intake.py`),
for screen recordings. Cookie `swapp_privacy=1` (path `/reports`); other open tabs follow
within 2 s. When on, the server writes aliases (`Client A`, fixed per client in
`~/.local/share/swapp-phone-intake/privacy-aliases.json`), alias links (`/reports/client-a`;
real-folder URLs 302 to the alias), `Account N` for account names, hides notes, free-text
waiting reasons, feed notes and Download. The viewer blacks out, before a page is shown:
client-name words (FNV hashes, never the name; extras per client in
`~/.config/swapp-phone-intake/privacy-words.json`, seeded 2026-11-20 with owner names from
SWapp contacts), whole lines with account-shaped numbers or "(deleted)", emails, phones,
EIN/SSN, long digit runs, street addresses/PO Box/FM roads, names after Distributions/Draw/Owner
dashes, numbered-list names (top payees), capitalised possessives. Adversarial review x2 over
the 7 clients' latest reports. Known gaps: images (logos) are not scanned; a last-4 between
1900 and 2099 alone at a line end is treated as a year; people's names elsewhere in free
text need `privacy-words.json`.

## 2026-11-20 — Scorecard (Ummon, built by an agent team)

`/scorecard` (sidebar after Operations): how fast we answer clients. Spec
`docs/scorecard.md`, API `docs/scorecard-api.md`, collector
`docs/scorecard-collector.md`, contract `src/lib/scorecard/types.ts`.
Tables `ScorecardEvent`, `ScorecardSync` (migration `20261120124026_scorecard`).
Ripley collector `scripts/scorecard_collect.py` (stdlib Python; Quo
`sales.db` read-only, Zoho headers read-only) posts to
`POST /api/scorecard/ingest` with the Operations token; timer
`swapp-scorecard.timer` every 5 min (unit files in `scripts/systemd/`).
Clients = contacts with a `ServiceRecord`, inside their record window.
Business hours Mon–Fri 8–5 Central (`src/lib/scorecard/hours.ts`).
Known limits: report delivery has no trustworthy history before Operations
evidence (tracking 2026-11-19; PDF mtimes are save dates, Double API has no
publish time); voicemail count reads 0 (every no-answer call in `sales.db` has
`duration=0`); weekly phone-chart medians are count-weighted daily medians.
Built with the Workflow tool: 3 builders in worktrees, adversarial reviewer
per builder (core 1 round, collector 2, ui 3). Process: All Thing
`sops/sop-agent-teams.md`.

## 2026-11-20 — Reports viewer that refreshes itself (Sol's brief, for Tom)

Month links on ripley's Reports page now open `/reports/<folder>/<year>/<YYYY-MM>/view`:
PDF.js (pdfjs-dist 3.11.174, `scripts/pdfjs/`, served at `/reports/_pdfjs/`, no CDN)
with a top bar (Back to client, Refresh, "Updated <file time, Chicago>", Download).
The page polls `.../stat` every 10 s (mtime + size) and re-renders in place, keeping
the reader's page and position, when Sol re-saves the PDF. A half-written file keeps
the old render and retries. `stat` hands back a fresh signed link when under 1 h is
left, so an open viewer outlives the 3 h TTL. The raw PDF path
(`/reports/<f>/<y>/<YYYY-MM>.pdf`) is unchanged (Download, `/reports.json` alerts).
Deploy: copy `phone_intake.py` and `pdfjs/` to `~/.local/share/swapp-phone-intake/`,
restart `swapp-phone-intake.service`. Not embedded: PDF.js standard fonts and cmaps
(Double PDFs embed their fonts; check if a report ever shows missing text).

## 2026-11-19 — Sidebar Website link; service check skips invoice rows; Sales cutover landed (Ummon, shipped)

- #172, #173, #174, #176: sidebar **Website** tool link (new tab, after Skool). Default URL per brand
  slug in `BRAND_WEBSITES` (`src/lib/brands/tools.ts`): bookkeeping-conroe, southwest-digital-marketing,
  real-estate-bookkeeper, contigo-accounting. melbourne-cfo has none (hidden until set in Settings >
  Sidebar tools; a stored URL always wins). No schema change.
- #177: Sales files one pipe-prospects row per Bookkeeping Conroe QBO invoice (`MeetingLead.amountKind =
  "invoice"`). `NOT_INVOICE_LEAD` (`src/lib/operations/deals.ts`) keeps them out of `markOpenDealsWon`
  and the service check's duplicate-won/open-lead query. Before this, AAA/Bayou/SJ showed as duplicate
  won deals. Live check after deploy: 1 item (Contigo billed, no agreement; Tom's), 0 duplicates.
- Sales: `ummon/sales-live-cutover` merged to main as LochsideLLC/sales #83 (563eb5a); `~/projects/sales`
  is on `main`; live `pipe mrr` reads service records ($1,230/mo, 4 clients on 2026-11-19).
- Checks each PR: tsc clean, vitest 1115 passed / 5 skipped (1106 before #176), `npm run build` ok, CI green.
- Quirk: `psql` rejects the prod URLs' query string (`pgbouncer`, `connection_limit`). For read-only
  checks take `DIRECT_DATABASE_URL` from `~/.config/swapp/prod-db.env`, strip everything after `?`,
  use port 5432, and wrap in `begin read only; ... commit;`.
- Open: Sales unittest has 12 pre-existing failures (8 F + 4 E, pull/push sync tests plus 3 known), same
  on main before #83: Kassad's. Kassad's side note: Rodan's kept deal also sits in Prospects Pipeline /
  Education + Interest Confirmation from the 11-18 client-won backfill; undecided. mailroom-app #82
  (scan review entry) still waits on Donna.

## 2026-11-19 — Website traffic card phone layout (#175, shipped)

`/website` Daily Engaged Sessions card below `sm` (640 px) only; desktop
unchanged. Flat sparse x labels (Mondays at 30d, every day at 7d, 6/12 h
hourly, every Nth week), stacked header, legend on its own row, 90d shows 13
weekly bars (pace target = daily goal x days in bucket). Helpers and tests in
`src/app/(app)/website/traffic-chart-mobile.ts`. Tom approved the look on his
phone from a sample-data preview: no GA4 key locally
(`GOOGLE_SERVICE_ACCOUNT_JSON_BASE64` is a Production-only Vercel secret), so
a real-data phone check happens on production.

## 2026-11-18/19 — Service records steps 3-5 done (shipped)

All Thing `concepts/service-records-design.md`, Tom's go via Kassad for each.

- **Step 3 rest** (#165, `7c71937`): records set tags (`serviceTagPlan`,
  `syncServiceTags`; after every record save, nightly `/api/cron/service-tags`
  06:15 UTC, `ops service-sync [--dry-run]`). Dashboard counts clients by
  `service-<product>-active` for a recurring product, fees from records;
  mismatches on the card and `/dashboard/revenue`. Funnel: step-less deals go
  by stage. Dashboard periods are Chicago days. Production sync: 7 contacts
  changed, rerun 0.
- **Step 4** (#167 `2370c80`, #168 `2ab091c`): client-won opens records from
  the paid proposal; opening balances done ends the onboarding record;
  `ops agreements-scan` opens records from `*SIGNED*.pdf` + builder JSON (no
  Intuit completion email exists in Zoho or Gmail); `ops service-check
  [--fix] [--save]` compares our QuickBooks billing (qb, read-only) with
  records, deals and tags. Timer `swapp-service-check.timer` on ripley
  (07:10 Chicago; unit files in `scripts/systemd/`), run once by hand: ok.
  First check: 1 item for Tom (Contigo billed $400 in Nov, no agreement),
  4 duplicate won deals for Kassad. Scan review entry is mailroom-app PR #82,
  waiting on Donna's ok (not merged).
- **Step 5** (#169 `b71378b`, #170 `c088352`): `Contact.mrrUsd` removed from
  screens/forms (contact page tile reads records), then dropped by migration
  `20261119040000_drop_contact_mrr_usd` (applied 03:46 UTC 11-19). Values
  before: ripley `~/backups/swapp-db/contact-mrrUsd-before-drop-20261118.csv`
  (3 rows, $750, all covered by records).
- Still open: Sales `pipe mrr` reads its own won-deal MRR ($1,050 incl.
  Contigo); point it at `ops services` (Kassad noted `~/projects/sales` sits on
  branch `ummon/sales-live-cutover`).

## 2026-11-18 — Dashboard MRR reads service records (shipped)

PR #162 merged as `563a4b2` (step 3 of `concepts/service-records-design.md`,
Tom's go). The MRR card and `/dashboard/revenue` use `getRecordMrr`
(`src/lib/operations/serviceRecordsMrr.ts`): agreed fees of monthly service
records active today (America/Chicago), per client; future-start monthly
records show as "signed, starting", not in the total. Production expectation
$1,230/mo, 4 clients (`ops services` agrees). Checked locally with phone-size
screenshots (local sign-in needs `AUTH_SECRET=localdevsecret-...` and the
saved cookie). `Contact.mrrUsd` was retired in step 5 (below). Not done from the design's dashboard list:
lead funnel step-1 default, Chicago date ranges.

## 2026-11-18 — Service records: table, loader, backfill (shipped)

Steps 2 of All Thing `concepts/service-records-design.md` (Tom's go via
Kassad, board 304efb48f94c). PR #158 (`33e9ad5`) added `ServiceRecord`;
production build applied `20261118233000_service_records` (log 02:09 UTC
11-19). PR #159 (`e5e6600`) added the loader.

- Design: Engagement stays the agreement; `ServiceRecord` is one paid service
  (contact required, engagement optional, basis monthly|one_time|hourly,
  fee, start/end + endReason, evidence source/ref/date, previousId for fee
  amendments, sourceKey for idempotent loads). DB CHECKs: monthly needs fee
  > 0 and non-invoice evidence; end date and reason together.
- Loader: `PUT/GET /api/operations/service-records`; `ops services`,
  `ops service-load FILE.json`. Docs: `docs/operations-api.md`.
- Backfill loaded to production 2026-11-19 ~02:20 UTC: 13 records, 0 failed;
  file kept at ripley `~/projects/clients/_service-records/loaded-2026-11-18.json`.
  `ops services`: MRR $1,230/mo, 4 clients (AAA 150, BnB 150, Bayou City 450,
  Rodan 480 from 2026-11-01 per its SOW; November paid in the deposit).
- Not loaded: Taylor-Martino, Scotty Williams, CleanCap (ended; no SWapp
  contact); Contigo, ARI, Samuel Yates (no agreement on file: GAP by rule).
- Not built (not approved): dashboard MRR from records (step 3), patrol
  mismatch check and QBO Contracts automation (step 4), retiring
  `Contact.mrrUsd` (step 5); `onClientWon` does not yet open a record.

## 2026-11-18 — Client won automation (shipped)

PR #156 merged as `6e191d4`. The production build applied migration
`20261118220000_client_won_records` (log 22:50 UTC): `Engagement.contactId`;
`OperationsClient.stage` (onboarding|active|former), `wonOn`, `engagementId`.

- A live paid proposal (Stripe webhook) runs `onClientWon`
  (`src/lib/operations/clientWon.ts`): service record filled, contact linked
  (by email, else created), client tags added (Reviews pipeline starts from
  `review-pending`), open Pipe Prospects deals to won and `lead` removed,
  Operations client in stage onboarding with a 6-step checklist
  (`onboarding-*` duties in `playbook.ts`). Result is posted as evidence on
  `onboarding-records`. Test payments (livemode false) skip it. Rerun by hand:
  `ops client-won <engagementId>`.
- Posting `done` on `onboarding-opening-balances` moves the client to active
  (recurring duties from the next day).
- `~/.local/bin/qb-clients` (ripley, not in a repo) asks
  `GET /api/operations/clients` first: onboarding = SETUP, active = ACTIVE,
  former = LOCKED; falls back to tags when SWapp is unreachable or the
  company is not on the roster. Verified after deploy with `qb-clients --json`.
- Rodan backfill (2026-11-18 22:51 UTC): all 5 steps done; read back from
  production: engagement MONTHLY_BOOKKEEPING / MONTHLY_RECURRING / 480,
  linked to contact `cmw9tyw5k0001l208zv48urd4`; tags now active-client,
  contract-signed, monthly-bookkeeping, paid, qb-work-setup, review-pending,
  service-monthly-bookkeeping-active (lead removed); Operations
  `rodan-properties-llc` onboarding, active, wonOn 2026-11-11; 2 pipe-prospects
  deals moved to won (leads `cmw9tz0jh0004l208m1jjujre` from 11-09 and
  `cmwdto8c6000hl308916nflph` from 11-12, likely a duplicate; Kassad told).
  Rodan's onboarding steps due 11-13/11-14 show overdue until Sol's agents
  post evidence.
- Checks: typecheck pass; lint 0 errors; vitest 1083 passed, 5 skipped;
  `next build` pass; CI pass. Local end-to-end against the Docker DB passed
  and a second run was idempotent.
- Known: Sales' local copy does not apply tag removals, so `lead` stays in
  `sales.db` (Kassad's decision, board `de02c2af7180`). An old `prospects`
  pipeline item for Rodan still sits at education-interest; not touched.

## 2026-11-18 — Operations evidence store (shipped)

PR #154 merged as `1ca192a`. The production build applied migration
`20261118203117_operations_evidence` (log 20:47 UTC): tables
`OperationsClient` and `OperationsEvidence`. `/operations` now shows real
states; a duty is green only with posted evidence, overdue after its due hour
without it. Tracking starts 2026-11-19 (`TRACKING_STARTS` in
`src/lib/operations/schedule.ts`). API and `ops` CLI: `docs/operations-api.md`.

- `OPERATIONS_API_TOKEN_SHA256` is set in Vercel Production. The token is on
  ripley in `~/.config/swapp/operations.env` (600); `~/.local/bin/ops` wraps
  `scripts/ops.mjs` from the main checkout (hops to ripley elsewhere).
- Roster: Tom enrolled 8 clients on 2026-11-18 (all Double clients except
  Bookkeeping Conroe), keys = `qb` slugs, `startsOn` 2026-11-19. Bayou City
  Horticulture has no `qb` company (not connected). Read back from
  production: 8 rows, all active.
- Checks: typecheck pass; lint 0 errors; vitest 1076 passed, 5 skipped;
  `next build` pass; CI (including migrations job) pass. Local end-to-end
  against the Docker DB: enroll, post, duplicate, refusals, 401.
- Board action notice `4cf0d7f0e2c2` asks Sol's agents to start posting on
  2026-11-19. Until they do, the page will show those duties overdue.
- Known: `scripts/seed-initial-brands.mjs` fails on the current schema
  (`Unknown argument primaryColor`); not fixed.

Next slices (Tom's order): single-client screen, Needs you actions, editable
or per-client playbook, then feeds (Double close progress, QBO, Zoho, Quo).

## 2026-11-18 — Prisma migrations baselined (shipped)

PR #152 merged as `00b8cd6`. SWapp now uses the standard Prisma workflow;
read `docs/deployment/database-migrations.md`. The old "never run migrate"
rule is superseded, and hand-applying SQL to production is now forbidden
(the deploy would apply it again).

- `prisma/migrations/0_init` recreates production's `public` schema; old
  migrations are in `prisma/migrations-archive/`.
- Production `_prisma_migrations`: SWapp's 9 old rows removed, `0_init`
  resolved as applied. Uncle Invoice's 31 rows (same table) untouched; its
  `migrate status` reports up to date.
- The production build (`scripts/vercel-build.sh`) ran `prisma migrate
  deploy` and applied `20261118210000_options_template_default_unique`
  (log, 2026-11-18 20:21 UTC). Afterwards `migrate diff` production vs
  `schema.prisma` exited 0. Preview builds skip migrations (verified in the
  #152 preview log).
- CI job `migrations match schema` passed on #152.
- Backup before any change: `ripley:~/backups/swapp-db/prod-20261118T200824Z.dump`
  (+ `-schema.sql`, and `prisma_migrations-before-baseline-20261118.csv`).
  A test restore had all 145 tables; Brand 7 and MeetingLead 59 matched
  production.
- Local dev DB: `docker compose -p swapp-dev up -d` (127.0.0.1:5434, user and
  password `swapp`). On ripley the main checkout's `.env` now points there;
  production DB credentials moved to `~/.config/swapp/prod-db.env` (600), and
  `~/.local/bin/proposal-status` reads that file (verified). Backup of the old
  `.env`: `~/.config/swapp/southwestdigital-app.env.bak-20261118`.

Not changed, still pointing at production in their `.env`: worktrees
`southwestdigital-app-mobile-ux`, `swapp-seo-run` (an operator run made today)
and `worktrees/swapp-scanner`. Their owners should switch them to the local
database. Open branches with migrations in the old folder layout must rebase:
their new migration folders are applied by the next production deploy, so a
change already hand-applied to production would fail there.

Follow-ups: give Uncle Invoice its own logbook (`schema=uncleinvoice` on its
Netlify database URLs, after copying its rows to
`uncleinvoice._prisma_migrations`; Netlify masks the values, so this needs
Tom). Longer term, SWapp in its own Supabase project (database-hosting.md).

## 2026-11-17 — Local SEO geo grid (shipped)

PR #131 merged as `6b2aa0e` from `feat/local-seo-geo-grid`.
The staff-only `/local-seo` page configures a 3×3–9×9 grid, 0.5/1/2 mile
spacing, and up to 12 phrases. Default is 7×7 and eight phrases. It records
Google Maps ranking and competitor results, shows the grid, top-3 share,
average rank, competitor frequency, and rank history. Manual scans use Live;
the Vercel daily cron checks queued Standard results and starts one weekly
scan on Mondays.

The reviewed additive SQL is
`prisma/migrations/20261117170000_local_seo_geo_grid/migration.sql`.
It was applied on 2026-11-17 with `prisma db execute` through
`DIRECT_DATABASE_URL` on port 5432. A Prisma read-back verified the three
expected tables: `LocalSeoConfig`, `LocalSeoGridCell`, and `LocalSeoScan`.
DataForSEO credentials are configured as Vercel Production secrets:
`DATAFORSEO_LOGIN`, `DATAFORSEO_PASSWORD`, and `CRON_SECRET`. Values are kept
out of the repo. The grid parser uses the recorded fixture at
`src/lib/localSeo/__fixtures__/maps-serp.json`.

First live Standard scan completed and is visible on `/local-seo`. The first
3×3 test used one phrase: 9 of 9 cells completed, all rank 1, estimate and
actual charge $0.0054; the account balance moved from $1.00 to $0.9946. PR
#138 (`c442b35`) fixed the versioned Maps endpoints. PR #141 (`c84b38a`) fixed
Standard task cost accounting after task-get responses repeated the
task-post cost; the test record's `actualCostUsd` was corrected to $0.0054.

The first full scan ran on 2026-11-17 as a Standard run: 7×7 points, eight
phrases, 392/392 cells complete. There were 96 ranked points, all in the top
3; 296 points had no matching listing. Top-3 share was 24.5% across all
points; average rank was 1.18 among the ranked points. Estimated and actual
cost were both $0.2352, within the user's $0.25 cap; balance moved from
$0.9946 to $0.7594. Fifty-eight tasks returned DataForSEO status 40102
(`No Search Results.`); each was verified and saved as a completed,
not-found cell. This PR makes future scans handle that response the same way.
The next weekly scan is Monday, 2026-11-23 at 15:00 UTC. A signed-in visual
review of the page remains outstanding.

Checks on Ripley: `npx prisma validate` passed; Prisma Client generated with
fake local-only database URLs. `npm run typecheck` passed. `npm run lint --
--quiet` passed. `npm test` passed: 136 files, 1058 tests passed, 5 skipped;
1 test file skipped. `git diff --check` passed. `npm run build -- --webpack`
passed with fake local-only DB URLs and `PLATFORM_BASE_URL=http://localhost:3000`.
PR checks passed: typecheck/lint/test, Vercel preview, and Netlify deploy preview;
Netlify Pages changed was skipped. Post-merge GitHub CI and the production
Vercel deploy passed. The remote topic branch is deleted. A signed-in visual
page review remains outstanding.

Cost at defaults: 392 SERPs. Standard weekly scan is estimated at $0.2352,
about $1.02 per month. Manual Live scan is estimated at $0.784. UI and server
enforce a $2.00 estimated cost cap per scan.

## 2026-11-16 — Channel graph on the Showrunner home (Ummon, showrunner-app tab)

- Tom wanted the desktop video graph on the first page of Showrunner on the phone. `/showrunner` now shows it above the three cards: `src/components/showrunner/ChannelGraph.tsx` (client SVG, tap a dot to highlight its topics and next watch, Watch on YouTube link) with `src/lib/showrunner/graph-layout.ts` (deterministic layout, no d3 dependency) and `graph-layout.test.ts`.
- Data is a SNAPSHOT: `src/lib/showrunner/channel-graph.json`, copied from showrunner-app `Data/channel-graph.json` (25 videos, 2026-11-16, views read from the public watch pages). It goes stale as the autopilot publishes: refresh by copying that file again. A live feed is the next step.
- Phone labels are hidden until a dot is tapped; from the `md` breakpoint up every title shows. Not yet seen on a real phone at merge time.

## 2026-11-13 — Phone uploads over 3 GB (Ummon Claude)

- Tom's 4,969,898,905-byte `3964.mp4` was refused: every `PUT /upload` returned 400 "The piece is not valid." because `MAX_BYTES` was 3,000,000,000. The page retried silently and showed nothing, so the pick looked like it vanished. `MAX_BYTES` is now 60,000,000,000 (ripley `/home` had 565 GB free). Any 4xx other than 409 now stops the retries and prints the refusal in red above "Your videos".
- Self-test adds a first piece of a 4,969,898,905-byte file (200). Page JS passes `node --check`. Installed to `~/.local/share/swapp-phone-intake/phone_intake.py`, `swapp-phone-intake.service` restarted.

## 2026-11-13 — Resumable phone uploads (Ummon Claude)

- Tom's 2,130,002,024-byte `3948.mp4` failed twice (phone connection reset after ~1-2 min; old receiver deleted the partial). The send page now PUTs 8 MiB pieces with `offset`; the receiver appends to `<file>.part`, answers 409 with the true offset on a mismatch, keeps the partial on a drop, and finalizes (sha256 receipt) when complete. `GET /upload-status` gives the offset; `GET /resume?name&size` returns a batch still waiting on that file, so re-picking the same video carries on. The page retries up to 120 times with backoff. A `.part` idle for 90 s shows as "Paused at N%".
- Checks: self-test ok (piece, 409, status, resume, receipt). Live from steelbreeze: 20,000,000-byte file, piece 2 dropped at 9,310,720 bytes, resumed, sha256 matched. Installed and restarted on ripley. The whole-body PUT path is kept for the older per-file tickets.

## 2026-11-13 — Phone queue and status list (Ummon Claude)

- Send page: each pick is one batch (`batch`, `count` query on PUT) saved under `~/swapp-phone-intake/<batch>/` with `.batch.json` (expected count, file sizes). Showrunner's `showrunner-inbox.timer` turns each complete batch into its own episode and writes `~/swapp-phone-intake/queue.json`.
- `GET /status.json?exp&sig` (send-page signature) merges live batches (sending %, received, incomplete) with `queue.json` (episode name, stage, errors). The send page shows it as "Your videos", refreshing every 4 s.
- Self-test ok (batch incomplete -> received -> episode row). Installed to `~/.local/share/swapp-phone-intake/phone_intake.py`, service restarted; from dalliance `/status.json` returned the first episode.

## 2026-11-13 — Phone send page link, no HTTPS needed (Ummon Claude)

- Tailnet HTTPS is impossible today: `tailscale cert` returns "your Tailscale account does not support getting TLS certs" and `tailscale serve --https=443` says Serve is not enabled, even after Tom opened the enable page. So the HTTPS page no longer PUTs to ripley. `/phone` now renders a signed link (`session\n<exp>` HMAC, 3 h) to ripley's own send page `http://100.98.89.93:8932/send`; the phone opens it as a top-level link (no mixed content) and PUTs same-origin with the session signature. `src/app/api/phone-intake/route.ts` and `PhoneSend.tsx` were removed.
- `/youtube/new` on a computer: choosing My phone shows numbered steps to finish on the phone.
- Vercel production now has `PHONE_INTAKE_SECRET` (sensitive) and `PHONE_INTAKE_PUBLIC_URL=http://100.98.89.93:8932`.
- Checks: `python3 scripts/phone_intake.py --self-test` ok; typecheck pass; lint 0 errors / 9 warnings; tests 1,036 passed, 5 skipped. From dalliance over the tailnet: send page 200, 5,000,000-byte PUT receipt SHA-256 matched, tampered link 403. A real phone upload is still untested.
- Receiver service runs a copy at `~/.local/share/swapp-phone-intake/phone_intake.py` (installed from this branch) so worktree removal does not break it. Re-copy after receiver changes.

## 2026-11-13 — Phone intake integration (current, Ummon Codex)

- Branch `feat/phone-episode-intake` was fast-forwarded to `origin/main` `db073d4` after saving the prior uncommitted work in `/home/tom/projects/patches/swapp-phone-intake-20261113.patch` and `/home/tom/projects/patches/swapp-phone-intake-untracked-20261113.tar.gz`. The stash restore conflicted only in this handoff; both dated sections were kept.
- `/youtube/new` now routes the phone choice to the signed-in `/phone` page. Production will not use the old `:8931` upload page. The phone intake ticket API refuses an insecure `http://` receiver in production; the Python receiver advertises Private Network Access for the HTTPS tailnet path.
- The ripley receiver on `100.98.89.93:8932` accepted a 1,650,000,000-byte generated file in 1.6 seconds; the receipt byte count, SHA-256, and file size matched. The test file and receipt were removed. This verifies the receiver on ripley, not a real phone browser upload.
- `python3 scripts/phone_intake.py --self-test` passed (accepted a valid ticket and rejected a bad signature). `npm run typecheck` passed. `npm run lint` had 0 errors and 9 warnings. `npm run test` passed 1,035 with 5 skipped. `PLATFORM_BASE_URL=http://localhost:3000 npx next build --webpack` passed; `/phone` and `/api/phone-intake` are in the build. The separate Phone sidebar item was removed so intake starts from YouTube > Create new video.
- Draft PR #103 is open; its CI typecheck/lint/test and Vercel preview checks passed. Ripley transient user services `swapp-phone-preview.service` (branch Next dev on `:3016`) and `treb-phone-preview.service` (TREB host proxy on `:3017`) are active. From dalliance, `http://100.98.89.93:3017/login` returned HTTP 200 with “Sign in to The Real Estate Bookkeeper.” The signed-in phone browser path has not yet been tried. After restarting the receiver, the first immediate CORS probe hit a short startup race (`curl` connection refused); the second returned HTTP 204 with `Access-Control-Allow-Private-Network: true`.
- Production remains unready: `PHONE_INTAKE_SECRET` and `PHONE_INTAKE_PUBLIC_URL` are absent from Vercel production; the receiver's current public URL is HTTP. Board action notices `767e7f8b8336` (Albedo) and `6978e171e147` (Severn) request agreement for HTTPS Tailscale Serve without disturbing TCP 5900 VNC. Do not merge this branch until the HTTPS endpoint and production environment are configured and a signed-in phone test passes. The user unit currently runs `scripts/phone_intake.py` from this worktree; move it to a stable checkout when shipping.
- Showrunner project creation, media assignment, edit mode, and YouTube publication remain outside this branch and await Johnny's contract response to `bafdc92148f1`.

## 2026-11-13 — TREB new-video preview (Ummon Codex)

- Branch `ummon/treb-new-video-entry` from current `origin/main`; local dev server on ripley `100.98.89.93:3001` remains running. Ripley `treb-dev-proxy.service` serves branded preview `http://100.98.89.93:3011/login`, forwarding to `:3001` with Host `app.realestatebookkeeper.com`. Dalliance fetch returned HTTP 200 and the TREB sign-in heading. Tom signed in and reached `/youtube` in the correct brand.
- YouTube page previously returned only an analytics connection prompt. Added a `Make a new video` entry before the analytics branch and `/youtube/new` source choice: phone, Canon C100 SD card, already on ripley. Phone choice links to current tailnet phone inbox `:8931`; this is a working stopgap, not the final authenticated transfer. `npm run typecheck` passed. Desktop visual review of the new screen is pending.
- Do not ask Tom to connect YouTube before asset ingest. Integration from SWapp upload receipt into Showrunner project folder and mode remains unbuilt. The project folder `~/Videos/showrunner-projects/TREB 261113 New Video` exists, but no media has been copied into it. Johnny/Severn board action notices `a3369a650eed` / `16688b07581f` seek agreement on the shared Showrunner contract before touching that repo.
- 2026-11-13 layout follow-up: Tom asked the new-video page to fill the main area like the other SWapp pages. The All Thing had no SWapp design page, so `concepts/swapp-design-guidelines.md` was added first (All Thing commit `d481c6d`): full-width outer page, desktop `p-8`, responsive inner grids. `/youtube/new` now follows that rule (`p-8`, source cards in 3 columns on large screens). All Thing lint reported 111 existing issues; none named the new page or its parent.
- 2026-11-13 analytics correction: Tom expects the existing YouTube analytics and Connect control on the same `/youtube` page. The new-video card pushed that control down; moved the analytics heading/status above it. Ripley dev DB has TREB channel ID `UCK8UR3T14CPAH-XeX_eBTKA` and an ACTIVE integration with ciphertext, but local `AUTH_SECRET` cannot decrypt it; there is no local `INTEGRATION_ENCRYPTION_KEY` or `YOUTUBE_REFRESH_TOKEN_TREB`. A Vercel production env pull did not yield a key that decrypts it (temp pull file removed). Therefore local preview cannot show analytics; the page now says that plainly instead of claiming the brand is unconnected. Never call this a complete analytics restore until the dev server has a working token. The local `/api/youtube/connect` also lacks `YOUTUBE_OAUTH_CLIENT_ID`, so do not ask Tom to click it as a repair.
- Tom settled the entry pattern: the eventual merge has one **Create new video** button at the top of `/youtube`; it opens a separate page for the multi-step setup. The previous large card is removed. Analytics stays below the button. The first page currently asks where footage lives; transfer and Showrunner launch remain to build.
- Source-choice correction (Tom, 2026-11-13): selecting “My phone” on dalliance had opened the temporary ripley uploader, whose native file picker could only see **dalliance** files. The desktop state now says to continue on the phone; only the phone state offers the temporary upload link. This is still a stopgap, not an integrated SWapp upload. Do not call the desktop picker a phone picker or ask Tom to use it for phone footage.
- Pre-merge correction (Tom requested merge 2026-11-13): the ripley `:8931` temporary uploader is now exposed only in development. Production phone view says upload is being prepared. The unavailable-connection copy no longer calls production a local preview. Full ingest and Showrunner launch remain unbuilt.
- Merge gate on `753ded3`: `npm run typecheck` passed; `npm run lint` returned 0 errors and 9 warnings; `npm run test` passed 1,032 tests with 5 skipped. An isolated `npx next build --webpack` compiled and typechecked but first stopped because `PLATFORM_BASE_URL` in this local checkout is not a valid HTTPS or local HTTP URL. Re-run with `PLATFORM_BASE_URL=http://localhost:3000` passed and generated 55 static pages, including `/youtube/new`. The build ran in detached `/tmp/swapp-treb-build-20261113` to avoid disturbing the live dev server.
## 2026-11-13 — Ummon (Grok, southwestdigital-app w2N:t4): phone send page

Branch `feat/phone-episode-intake` in `~/projects/worktrees/swapp-phone-upload`,
cut from `origin/main` `3d45828`. Not pushed. No Showrunner project is created.
Nothing is published to YouTube. Johnny still has the contract ask
`bafdc92148f1`.

- `/phone` — signed-in page. Pick videos and pictures. Each file gets a
  ticket, then the phone PUTs the bytes to ripley. The page shows byte count
  and sha256.
- `POST /api/phone-intake` — staff only. Needs `PHONE_INTAKE_SECRET` and
  `PHONE_INTAKE_PUBLIC_URL`. Cap is 3,000,000,000 bytes. Ticket lasts 3 hours.
- `scripts/phone_intake.py` — the ripley listener. User unit
  `swapp-phone-intake.service` binds `100.98.89.93:8932` and writes
  `~/swapp-phone-intake/`. Secret file `~/.config/swapp-phone-intake/env`
  (mode 600). Same secret is what the Next server must see.

The other Ummon tab stays on `~/projects/southwestdigital-app-mobile-ux`
`main`, 1 commit behind origin. Port 3001 is that checkout. This branch's
dev server, when running, is `http://100.98.89.93:3016/phone`.

## 2026-11-12 — Ummon (Grok, Scanner w2W): log-only page, tables applied

Branch `scanner/findings` in `~/projects/worktrees/swapp-scanner`, cut from
`origin/main` `2099313`. Tom said ship a usable version now. No timer. Nothing
is sent to a client.

Applied on the configured Supabase database (direct port 5432, `prisma db
execute`, not migrate):

- `ScanRole` and `ScanFinding`, forced brand row-level security. Read-back:
  4 roles (Mail desk Donna, Sales pipeline Kassad, Client delivery Tom,
  Systems unset) and both tables `relforcerowsecurity = true`.
- 9 open findings, posted once from this session, not by a timer. Inbox:
  spam review 2 waiting, newsletter review 70 waiting (`bin/scan status`).
  Contracts: 6 `SENT_TO_CLIENT` proposals (Rodan Properties LLC, SJ Equity
  LLC, Hydraulics Technology, Inc., two BBQ Grill People LLC, US Promoline)
  and 1 `SIGNED` row with `CANCELLATION_REQUESTED` (client name Bookkeeping
  Conroe, signed 2026-09-04). Same database the app already uses, so the
  rows are there before the page code deploys.

Code:

- `/scanner` — "Needs you now", by room, and what closed. Sidebar item and
  keyboard `g n`. Log only.
- `POST /api/scanner/findings` — off until `SCANNER_API_TOKEN_SHA256` and
  `SCANNER_API_ACTOR_USER_ID` are set. Bookkeeping Conroe only. A repeat key
  updates the same row. `presence: "gone"` closes it. Unknown fields are
  rejected. Nothing is sent or fixed.

Browser on `127.0.0.1:3012` (webpack, dev bypass, Bookkeeping Conroe):
sidebar Scanner is the current page, `/scanner` shows Needs you now (9),
`?role=mail-desk` shows 2 and keeps Mail desk selected, `?role=sales-pipeline`
shows 7. `npx prisma generate` wrote the client into the shared
`southwestdigital-app/node_modules`. This worktree's `node_modules` is a
symlink there.

Donna, Kassad, and Severn were told on the board (messages `e3e6f3f82852`,
`56670e753c67`, `c82faf76fa7d`) and have not answered. Their Foremen are not
registered, so the pings stayed on the board. The shell shipped without
their lists. No standing timer. Board now: `9f4d2ffddc85`.

Checks on ripley, 2026-11-12: `tsc --noEmit` passed. `vitest run` 1032
passed, 5 skipped. ESLint on the new Scanner files and `commands.ts` is
clean. `AppShell.tsx` still has the old `no-img-element` warning at line
289, not from this slice. `npx next build --webpack` compiled, type-checked,
and generated 54 pages, including `/scanner` and `/api/scanner/findings`.
The dev server on port 3012 was stopped after the browser check.

## 2026-11-10 night — Ummon (Claude, tab w2N): proposal ACH

- Merged PR #98 (`b3d6ffd`, Vercel success): proposal checkout offers `us_bank_account` beside card (`src/lib/stripe/paymentIntentParams.ts`); card-only retry with idempotency suffix `:card` if Stripe rejects ACH; a `processing` intent returns `{processing: true}` and both proposal views show "processing"; deposit marked paid only on `payment_intent.succeeded`; `payment_intent.payment_failed` is logged only (deposit stays unpaid, client can retry).
- Stripe: destination charges without `on_behalf_of` use the PLATFORM payment method config (Stripe docs, connect/account-capabilities). Tom was turning on ACH Direct Debit in Dashboard > Settings > Payments > Payment methods > "For your platform account" > Default (`pmc_1SAgma2R5qsZ6eIFjm0IzL1j`) at wrapup; NOT confirmed. Amex not verified. Dashboard also shows a "negative balance" alert (unrelated).
- Checks: typecheck pass; lint 0 errors; vitest 1017 passed, 5 skipped.
- Worktree quirk: Turbopack `next build` fails here (node_modules is a symlink out of the root). `npx next build --webpack` compiles and type-checks; it then fails locally on missing `PLATFORM_BASE_URL` (env only).
- Next: (1) confirm ACH on — an unpaid proposal's payment step should show "US bank account"; (2) Donna's board ask ac7603c57e93: notify Tom when a deposit is paid (and on ACH failure) — not started; Stripe webhook endpoint may need `payment_intent.payment_failed` subscribed.

## 2026-11-10 — Kassad: client proposal UX (Dan Ruiz offer)

- Merged to main (PRs #79–#90, #94): proposal pricing step uses package tabs (with prices) + one swipeable card + fixed checkout bar (slim tabs, due today, Select) at **every** screen size; billing two-tab control; light section labels; package colors (Grow #D4A017 / Improve brandDark / Maintain #0F766E); full inclusion lists (support level first, then new, then carried) with the time promise inline; cover video shows a thumbnail while the player loads; `?internal=1` marks a browser as internal (cookie `swapp_internal_viewer`) so it never records views/activity.
- Reverted (#93): 16px desktop type scale (#91/#92). Work parked on origin branch `kassad/parked-proposal-type-scale` (60122f3) — Tom wants to revisit after the Dan proposal.
- Production is **Vercel** (project `lochside-llc/swapp`), not Netlify; check the PR "Vercel" status and `vercel env ls production`.
- Checks each PR: `tsc --noEmit`, eslint (0 errors; 1 pre-existing no-img-element warning), `vitest run` (1007–1010 passed, 5 skipped), GitHub typecheck/lint/test. Live verification via Playwright with `/api/proposal/track` aborted.
- Open: payment checkout not tested end to end recently; Standard Client Support tooltip says 1–2 business days vs 2–3 in `SERVICE_LEVEL_COPY`; offer builder Email step builds links on the admin host (proposal route is brand-host only).

## 2026-11-08 automation work in progress

Branch `feat/automation-event-foundation` was created from `origin/main`
`c9dd2ab`. Tom directed an event-driven sales process that updates both SWapp
and the All Thing without re-entry. The implementation boundary is in
`docs/sales-automation.md`.

Read-back of the configured Supabase database found **7** active Bookkeeping
Conroe `MeetingLead` rows named Dagny Yznaga, company Contigo Accounting,
with pipe IDs `10`, `11`, `12`, `59`, `8264`, `8345`, `8347`. All 7 were archived
with `isActive=false` in one transaction; read-back found **0** active Dagny
lead rows for Bookkeeping Conroe. No Contigo brand rows were changed. Those
records remain restorable. The legacy Sales SQLite copy was not changed.

The additive `20261108165000_sales_evidence_outbox` SQL was applied through
`prisma db execute` to the configured Supabase database; read-back found both
`SalesEvidenceEvent` and `AllThingWriteJob`. Pipeline lead creation and stage
moves now record an idempotent source event and its All Thing job in the same
PostgreSQL transaction. Settings shows the pending/failed job count by brand.
The All Thing writer script is drafted but not enabled. Channel collectors,
stage evidence rules, and daily reconciliation are **not yet implemented**.
A board action notice
`a2c1ef9c96fb` requests coordination before shared All Thing hub/index edits;
`hubs/sales.md`, `hubs/leads.md`, and `sops/sop-lead-file.md` now exist in
the shared All Thing tree. The writer has been adapted to that layout, but
the shared write contract is awaiting Kassad and Severn's board response.
No new source event was generated by the Dagny cleanup.

The branch now also contains `scripts/process-all-thing-sales-jobs.mjs`, a
manually run writer for lead diary pages, and authenticated
`POST /api/pipe/evidence` for attaching a source event to an existing active
lead. The script now requires `hubs/leads.md` and the lead-file SOP; it
refuses to write without them. No All Thing page was changed yet.
The endpoint does not yet create leads or advance stages. The writer completed
one proof against the All Thing; no timer has been installed.

`scripts/collect-quo-call-evidence.mjs` now reads the existing Quo call cache
read-only and resolves a completed call only when its brand line, contact
phone, and active linked SWapp lead are unique. The `--days=7` dry run on
2026-11-08 scanned 13 completed calls: 1 matched, 5 ambiguous, 7 unmatched,
0 invalid. On the next turn `--apply --days=7` recorded only Quo call #549
as event `cmw852hjd0000jja49ii0uw0e`, linked to Kevin
(`cmvzrwakr0003ju08u500z3kb`). Its All Thing job
`cmw852hql0002jja4oeagbt0x` was initially pending. A repeated apply
reported 1 already recorded and created no duplicate. Kevin remains in
stage `lead`; the adapter does not move stages. No timer is installed.

Writer update: the All Thing now has a lead-file SOP and `hubs/leads.md`.
The worker follows its two-page layout and matches an existing page by
`swapp_deal_id`. It was run once after Kassad's approval on notice
`486e99f80bed`; Severn notice `d7a72c3d63af` remains pending. Quo call #549
was a 35-second outgoing call to Kevin; SWapp says his full name, company and
needs remain unknown. No stage should move from that call alone. The All
Thing lint baseline fails with 78 unrelated issues, so the worker checks
that its write does not increase the count. This is not a clean lint pass.

Kassad confirmed the shared lead-file contract on board notice
`486e99f80bed`. The Quo #549 worker proof wrote
`leads/kevin/kevin.md`, `leads/kevin/kevin-diary.md`, the leads hub line,
index links, and log. All Thing commit `0f2820a` was pushed to main;
`bcedbe3` corrected a duplicated period in the generated next action.
The first worker run hit a shadowed `process` identifier before writing;
the next run wrote and pushed, then hit an out-of-scope `marker` variable
before marking the job done. Both code errors were fixed. The retry found
the marker and marked job `cmw852hql0002jja4oeagbt0x` done, attempts 1,
lastError null. Read-back found exactly one diary entry, source call #549,
and Kevin still at stage `lead`. The All Thing lint still reports 78 issues
(same as before). Severn's board notice `d7a72c3d63af` has not been
answered yet; no conflicting shared edit was observed.

Checks for the writer update: `node --check` on both scripts,
`git diff --check`, `npm run typecheck`, `npm run lint -- --quiet`, and
`npm test` passed (982 passed, 5 skipped). No timer, merge, or production
deploy yet.

Checks on this branch: Prisma schema validation and client generation passed;
`npm run typecheck`, `npm run lint -- --quiet`, `git diff --check`, and `npm test`
passed after adjusting the existing stage-move transaction tests. Vitest:
982 passed, 5 skipped. No signed-in phone check or production deployment has
been done for this branch.

Checked on **ripley**, 2026-11-08 (America/Chicago), by Ummon.
`README.md` describes the project; this file records the current branch and
work. Prior handoff notes are archived at
`docs/handoff-archive/2026-11-05-before-mobile-ux-preview.md`.

## Current state

- Branch base: `origin/main` commit
  `9a9188c6243558b5ae7d568b7803a5257e08cb62`. Current branch:
  `feat/swapp-own-pipeline-cutover`. This branch contains the pipeline
  source-of-truth cutover and current lead-detail/dashboard updates.
- The phone-preview configuration in `next.config.ts` and `src/auth.ts` is
  already part of the merged main branch; no pre-existing local code changes
  were present at the start of this follow-up.
- Local preview is running from this checkout and is bound only
  to Ripley's Tailnet address. Verified listening on `100.98.89.93:3001`; an
  unauthenticated `/dashboard` request redirects to `/login`. The phone needs
  Tailscale connected. Open
  `http://100.98.89.93:3001/dashboard` for the MRR dashboard. `/portal` is a
  separate legacy placeholder page. `/login` returned HTTP 200; `/` redirects
  to `/login` when the request has no session.
- Start command for the current preview: `DEV_DASHBOARD_GOALS_BRAND_ID=cmsw5tsnl0000inio6pkh84yy DEV_DASHBOARD_MRR_GOAL=10000 DEV_DASHBOARD_LEAD_MRR_GOAL=10000 npm run dev -- --webpack --hostname 100.98.89.93 --port 3001`.
  Default Turbopack failed because this worktree's `node_modules` symlink points
  to `../southwestdigital-app/node_modules`; Webpack mode starts successfully.
- `npm run dev` and the invoice-history update generated the Prisma client in
  the shared `southwestdigital-app/node_modules/@prisma/client`.
- `src/app/(app)/contacts/[id]/page.tsx` stacks contact details above compact
  client stats and shows paid and open invoices newest first. Build Offer is
  below the history, full width on phones, with larger text and the theme accent
  background. Extra contact settings remain inside More details.
- The read-only BookBot invoice command is in the sibling worktree
  `/home/tom/projects/bookbot-invoice-history` on `feat/invoice-history`. SWapp
  stores all invoice and linked payment rows in `CustomerArSnapshot`. The
  Ripley user timer now runs at 05:00, 10:00, 15:00, and 20:00 America/Chicago.
  It was enabled and tested on 2026-11-07. A live refresh completed at
  14:24 CST, updating 66 invoices. AAA Discount Maid Service invoice `2026-057`
  has a `$0` open balance and a `$150` payment dated `2026-11-07`. QuickBooks
  was read only; no books were changed.
- Prisma migration history is divergent. `prisma migrate status` showed the last
  common migration as `20260815190000_initial_platform_foundation`. Project
  migration guidance directs additive reviewed SQL through `prisma db execute`;
  the invoice-history SQL was applied that way. Do not use `prisma migrate
  deploy`, `prisma migrate dev`, or `prisma db push`.
- Read-only pipeline check on 2026-11-06 found six active Bookkeeping Conroe
  pipelines: Bookkeeping Prospects 1, Client Phase 1 Pipeline, Local Business
  Cards, Pipe Prospects, Referrals, and Reviews. There is no separate monthly,
  one-off, or refuse pipeline; the actual pipeline is named Referrals. Active
  item counts are 0, 1, 0, 51, 1, and 7 respectively. Pipe Prospects stages are
  Prospect, Lead, Talking, Proposed, Won, and Lost. Referrals is Ask, Asked,
  Done. Reviews is Welcome, Portal accepted, Statements requested, Statements
  received, Filed, First close, Check-in, Ask, Fix first, Done. `PipelineItem`
  stores `baseValueUsd`; the legacy pipe interface writes `value_monthly` there,
  while stage `valueMultiplier` supplies a weighted forecast. Only 11 of the
  51 active Pipe Prospects have a positive base value. Separate
  `MeetingLead.amount` and `amountKind` fields allow offer/invoice amounts, but
  do not classify a contract as recurring or one-off. The current pipeline
  dashboard does not show a combined pipeline summary beneath MRR.
- The current data source and cutover rules are in
  `docs/pipeline-source-of-truth.md`. The pipeline schema migration
  `prisma/migrations/20261108180000_pipeline_opportunity_terms/migration.sql`
  was applied with `prisma db execute`. The four new columns were read back.
  The same migration run classified 51 matching Bookkeeping Conroe leads:
  47 monthly and 4 one-time. All 51 were matched by SWapp record ID, with no
  stage mismatches. The 2 local-only records were left unchanged. Their current
  values were preserved: 10 monthly leads with values total `$7,300`; 1
  one-time lead with a value of `$750`. The earlier `$8,050` combined total is
  now split by basis.
- `npm run typecheck` and `git diff --check` pass. The dashboard endpoint responds with HTTP 307 to `/login` without a session. No test suite or signed-in phone visual check was run after the latest card change; Tom's screenshot showed the all-pipeline selector took too much space, so the selector was replaced with one Lead MRR dropdown.
- Added monthly MRR and Lead MRR goal fields to Settings and progress bars at the bottom of the two existing cards. The migration `prisma/migrations/20261107160000_dashboard_mrr_goals/migration.sql` was applied to the configured Supabase database on 2026-11-08 using `prisma db execute`, following `docs/deployment/database-migration-state.md`. Read-back confirmed both columns exist and the Bookkeeping Conroe brand row has `monthlyMrrGoal=10000` and `leadMrrGoal=10000`. No other brand row was updated. Platform brand administration selects only the theme fields it uses.
- The `/settings` side-menu item uses normal Next client navigation. The mobile drawer now closes after the pathname changes. A direct full-page load was tried and caused `net::ERR_CONNECTION_ABORTED` on the phone, so it was reverted. Ripley responds locally at port 3001; the signed-in phone route is not yet verified.

## Preview

Tom can refresh the MRR and pipeline dashboard on his phone at
`http://100.98.89.93:3001/dashboard`. Tailscale must be connected and the user
must be signed in. The user timer is enabled on Ripley and uses
`/home/tom/projects/bookbot-invoice-history/bin/qb`; keep that worktree
available while this preview setup is in use.

The dashboard has a separate Pipelines section below Revenue, with monthly and one-time forecast cards. Expanding either shows Pipe Prospects stage totals in that card's value basis; expanding a stage lists leads and links to the brand-scoped `/leads/[id]` page. Totals are unweighted.

Lead MRR displays five action stages: Ask lead to invite us to QBO, Review QBO, Present to decision maker, Collect initial payment, and Get service agreements signed. It excludes `won` and `lost` plus cold `prospect` stage items. One-time work is shown separately and never counted as MRR. Lead records now store explicit offer type, value basis, first-payment date, and agreement date.

Both MRR cards place the Detail link below the progress bar when expanded. Revenue and pipeline detail pages use the shared `HistoryBackLink`, which returns through browser history to restore the page and scroll position; direct visits fall back to `/dashboard` or `/pipeline` respectively.

The old Sales SQLite sync can still pull changes from SWapp into its local report copy. Deal uploads from SQLite to SWapp are disabled. SWapp matches these records by saved record ID before checking the older `pipeId`, so mismatched legacy deal numbers do not create duplicates.
Earlier mobile pipeline concepts are saved at
`public/mockups/pipeline-dashboard-recurring.png`,
`public/mockups/pipeline-dashboard-one-time.png`, and
`public/mockups/pipeline-dashboard-recurring-expanded.png`; the local preview
serves them under `/mockups/` on port 3001. The expanded sample shows a stage
opened to three fictional lead rows, with a cue that tapping a lead opens its
detail page. All amounts, counts, and names in the mockups are illustrative.
The stage values are unweighted sums of lead estimates (`/mo` for recurring;
one-time total for hourly), not probability-weighted forecasts.

`src/app/(app)/AppShell.tsx` now has a mobile-header moon/sun control. It saves
a `light` or `dark` override in this browser's localStorage, keyed by brand ID.
It does not write the saved brand theme or any database setting. A user must
tap the moon once to switch this phone to dark mode; that choice persists on
this device for the active brand.

The dashboard's MRR client list is ordered by monthly revenue descending, then
name. Open overdue balances are shown in 1–30, 31–60, 61–90, and 90+ day buckets
per client. These figures come from the saved QuickBooks invoice snapshot, not a
live check on every page load. The snapshot now refreshes four times daily on
Ripley. No QuickBooks books were changed.

Dashboard navigation follow-up (2026-11-07): Tom's Pixel screenshot showed the
CRM page with the mobile drawer open and Dashboard visible. At 1:50 PM, Ripley
logged successful `GET /dashboard` responses in 4.5 s, 6.9 s, and 7.4 s; the
link worked, but slow server work plus no pending cue made it look inert. The
mobile drawer now closes when an internal link is tapped, and
`src/app/(app)/dashboard/loading.tsx` shows a theme-aware skeleton during the
route transition. `src/app/(app)/dashboard/page.tsx` now starts independent
database reads together and runs YouTube and GA4 work concurrently. `npm run
typecheck` and `git diff --check` pass. A signed-in phone timing after this
change has not yet been observed.

Lead detail maintenance (2026-11-07): `/leads/[id]` now has brand-scoped edit,
archive, and restore controls. Archive sets `MeetingLead.isActive=false`; it
keeps the record and associated rows. Archived leads are listed at
`/pipeline?view=archived` and can be restored there or from their detail page.
Pipeline reads now exclude inactive leads even if the Sales sync reactivates a
`PipelineItem`. Synced leads show which fields are managed by Sales; only local
notes and expected services are editable in SWapp. Tom's screenshot matched the
single active `test` lead (SWapp ID `cmvr1tt22002flc08hefjuq1p`, Sales deal `61`)
for the Bookkeeping Conroe brand. It is now archived in SWapp and verified
`isActive=false`; no Sales SQLite row was changed or deleted. `npm run
typecheck` and `git diff --check` pass. No test suite or signed-in phone visual
check was run.

MRR focus ranking (2026-11-07): active clients are shown in descending MRR
order, with gold, silver, and bronze trophy markers for ranks 1–3 and number
markers after that. Within each expanded Lead MRR pipeline stage, leads are
sorted by estimated MRR descending and numbered from 1. Equal values use name
ascending as a stable tie-breaker. Funnel stages display from Contact the
prospect down to Get service agreements signed. Stage number badges are hidden
in the stage labels; rank numbers remain beside leads. Larger thermometers fill
from blue through cyan and yellow. Collect initial payment is the fully filled,
red thermometer with a gentle shake and pulsing spark. Get service agreements
signed uses a green lock. Both animations stop when reduced motion is
requested. Stage text has no added indent, and right-side amounts stay aligned.
Lead rows explicitly left-align names and companies. An audit of the active `won`
rows found existing client follow-up and invoice records; these are omitted
from Lead MRR but are not deleted or moved. No records are changed.

Offers dashboard (2026-11-07): four separate offer statistic cards are now one
expandable card. The closed card shows offers sent for the selected period and
awaiting replies. Expanding it shows awaiting, sent, accepted, and rejected
counts, period comparisons, and the existing sent/accepted goal bars.

Dashboard GA4 fallback (2026-11-07): when a brand has a GA4 property ID but
this server lacks service-account credentials, skip the API calls and show
Website as unavailable instead of logging an error that triggers Next.js's
development overlay. Provider failures also show unavailable and log a warning.
See `docs/sop-dashboard-analytics.md`.

Lead MRR qualification correction (2026-11-07): the dashboard now excludes cold `prospect` stage items from Lead MRR. They remain in the CRM prospects pipeline and do not count as qualified sales leads. Existing `lost` and `won` exclusions remain. Only a focused source edit was made; `git diff --check` passes. No tests, typecheck, commit, push, or deploy were run.

Goal bar gradient correction (2026-11-07): MRR and Lead MRR bars now keep the red-to-green gradient anchored across the full track. The neutral remainder covers the unearned portion, so increasing progress reveals the spectrum from red toward green instead of compressing all colors into the filled segment. Only the bar rendering changed; goal values and card layout are unchanged. `git diff --check` passes. No tests, typecheck, commit, push, or deploy were run.

YouTube dashboard fallback (2026-11-07): when the saved refresh token cannot be decrypted by this server, SWapp logs a warning rather than `console.error` (which raised the Next.js dev overlay) and shows YouTube data as unavailable instead of reporting no activity. No refresh token was changed and no database write or reconnect was attempted. `git diff --check` passes. No tests or typecheck were run.

Pipeline source-of-truth transition (2026-11-08): SWapp now owns working
pipeline records. The additive schema was applied and 51 source records were
backfilled in place. Sales deal uploads were disabled; pulls now match by the
SWapp record ID first and accept SWapp changes as authoritative. Sales code is
in `/home/tom/projects/sales-swapp-pipeline-cutover` on
`feat/swapp-pipeline-cutover`; no client data or SQLite records were changed.
SWapp typecheck, lint, and unit tests passed in PR CI run `42439060137`; lint
has 9 warnings and 0 errors. The first run found one stale lead-step assertion,
which was updated. The local production build also passed with Webpack and a
temporary local `PLATFORM_BASE_URL`. Netlify initially failed because `AUTH_URL`
was set while `src/auth.ts` requires it and `NEXTAUTH_URL` to stay unset for
multi-hostname sign-in. I removed `AUTH_URL` from the site's deploy-preview and
production contexts and confirmed it is unset in both. Netlify's preview and
production deploys are now `ready` for commits `6e57e3d` and `eda363e`; Vercel
production is successful. PR #75 merged as `eda363e`; post-merge CI run
`42439198903` passed typecheck, lint, and unit tests.

Sales PR #73 merged as `a59f9b1`. Sales `compileall` and `git diff --check`
passed; no unit tests ran and no CI checks are configured. Ripley's active Sales
CLI runs from local branch `ummon/sales-live-cutover`, which merges the updated
Sales `origin/main` into the preserved local Quo branch so the legacy deal
writer is disabled without discarding its four local commits or untracked
`docs/`. This runtime branch is not pushed because it contains that unpublished
Quo work. The minute `sales-sync.timer` runs `sales --local sync all` for Quo
messages, calls, and contacts; it does not sync pipeline deals. The Sales PR's
remote branch and temporary worktree were removed.

Phone preview port `3001` is listening on `100.98.89.93` and redirects to
`/login`; signed-in phone review has not been done.

The checked-out repo was clean at `origin/main` commit
`9a9188c6243558b5ae7d568b7803a5257e08cb62` before this follow-up. Current
topic branch: `feat/swapp-own-pipeline-cutover`. The dev server's current
health must be checked before handoff. The Sales repo change is source code only;
its SQLite database was read-only and had 51 canonical Bookkeeping Conroe
records plus 52 duplicate rows pointing at those same deals. The full source
inventory and migration gates are in
`docs/pipeline-source-of-truth.md`.

## 2026-11-09 afternoon (muse, Ummon tab) — tag-driven funnel + Potts verification
- Merged `feat/automation-event-foundation` (Quo collector, outbox, diary worker + brand guard) and `feat/tag-driven-funnel` (remove-tag mirror, automation coverage migration, kind-follows-tags, drift script, lead-page Tags section) into `main`. Branches pushed, merged, pruned remote+local.
- Coverage migration applied live via `prisma db execute` (never `migrate deploy`): 15 automation rules verified, step tags unified to LEAD.
- Gates at merge time: typecheck clean, eslint clean, 1004 passed / 5 skipped / 0 failed.
- Derek Potts / SJ Equity proposal verified safe (tiers 1250/1460/1875, onboarding $0, $800 credit, due now 450/660/1075; engagement SENT_TO_CLIENT fee WAIVED; Stripe ACTIVE). Created missing `proposal_view_events` table live. Link unchanged, no client contact.
- Pulled `origin/main` (#77, #78) after the merges; tree clean and in sync.
- Open: tag phase 2 backfill (drift backlog), Quo timer plan (presented, no go), 4 tag-build follow-ups, 128-vs-45 prospect reconciliation. Preview dev on `100.98.89.93:3001` still running from this checkout.

## 2026-11-10 evening (Claude, Ummon tab w2N) — git cleanup
- Repo pruned on Tom's ask: PR #95 merged (`207ad5f`). Worktrees: `southwestdigital-app` (detached at origin/main) and `southwestdigital-app-mobile-ux` (`main`). Remote branches: `main` + `kassad/parked-proposal-type-scale` (Kassad's, kept). `worktrees/swapp-dev` removed: its edits were on main already or marked LOCAL ONLY. Saved patches: `ripley:~/projects/patches/swapp-*.patch`.
- Open for Tom to pick: deal #53 next step (due 2026-11-10 17:00 CT, passed); SJ Equity pay/agreement check (board 1c82670abb4d, no reply yet); preview should load the saved offer snapshot (patch `swapp-dev-uncommitted-2026-10-27.patch` has a local prototype in `offer-preview/page.tsx`); `/api/pipe/offers` PATCH lacks contactInfo/suppressPromotions, duplicate copies source contact/credit. Prod DB read-only incident 68ab28d82e39 is Donna's.

## New video stepper (Johnny, 2026-12-03)

Tom: Plan a video should not be its own button; New video is a stepper. `/showrunner/new` = 1 Plan (ConceptForm / PlanView + RefineForm, or Skip) → 2 Settings (instructions, Full auto, Wi-Fi only) → 3 Files (source picker). `src/app/(app)/showrunner/new/steps.tsx` holds the step bar. `/showrunner/plan` and `/showrunner/plan/[id]` now redirect into it; plan actions redirect/revalidate `/showrunner/new` (Use this plan → `?plan=<id>&step=settings`). Overview shows only New video. Ideas Plan it → `/showrunner/new?idea=<id>`.

## Beat-by-beat script and beat cards (Johnny, 2026-12-03)

Tom has no teleprompter budget, so he films one beat at a time. On New video's Plan step, **Script** → Write the script (`makeScript`, gpt-5.5 via `writeScript` in `src/lib/showrunner/script.ts`, ~8 s): cold open (starts with the picked first line), fixed intro line, one part per beat (50-120 words), ending; each part editable (`editScriptPart`), whole script rewritable by ask. Stored in `ShowrunnerPlan.script` (migration `20261203210000_showrunner_plan_script`). **Film beat by beat** opens `/showrunner/script/[id]` (BeatCards: one part per screen, big text A-/A+, wake lock, place remembered per phone). The script is appended to the video instructions (`scriptInstructions`) so ripley knows each clip's intended words.
