# Brief: Scanner learns "client request", Scorecard on top, the month in three periods

From Johnny (Showrunner workspace), 2026-11-25, with Tom. You are **Ummon**, building the Scanner in this
workspace (Tom named the tab Ummon). Johnny keeps the video side in the Showrunner workspace. This file is
untracked; delete it when the work is merged.

## Why

Tom wants the videos to show proof: a daily and weekly scorecard of how the firm serves clients ("14 requests,
all answered, typical reply 12 min, 13 done"). The Thanksgiving video (zHlqWkbTiqc, private) needs exactly
that as its reveal, and SWapp cannot say it today:

- The Scorecard (`docs/scorecard.md`, `scripts/scorecard_collect.py`, `src/lib/scorecard/`, `ScorecardEvent`)
  only records when a client texted/called/emailed and when we first replied. It never reads content (by
  design), so it cannot say what was asked or whether it got done. Nov 23–25 held 2 events (1 call answered,
  1 email with no reply recorded).
- The **Scanner** is the place that already reads every channel (All Thing `concepts/scan.md`: rooms 01 phone,
  02 inbox, 03 payments, 04 contracts, 05 non-inbox; findings with what/state/role/firstSeen/closedAt;
  "nothing slips through the cracks"). Tom (2026-11-25): this all hinges on the Scanner.

## The picture (agreed with Tom)

1. **Scanner = the eyes.** A client asking for something becomes a finding of kind *client request*, owned by
   client delivery (Sol's role): open -> answered -> done, with a one-line summary of what was asked. Reading
   content is already the Scanner's job, so this adds no new privacy step. Fold the Scorecard's response timing
   in rather than run two trackers.
2. **Scorecard = the report card,** rebuilt to count Scanner findings plus closes, money, leads and reviews.
   Views: Today, This week, This period. Targets. An **on-camera mode** with counts only (no client names, no
   summaries), safe to film.
3. **The month = the rhythm.** All Thing `sops/sop-the-month.md`: Period 1 Close (1st–10th), Period 2 Serve
   (11th–20th), Period 3 Grow and get ready to collect (21st–end: collect on the 1st, reviews and
   testimonials, month review and push the lagging department, sales). Shade the periods on the calendar strip
   (`ReleaseCalendar`, dashboard and Showrunner) with each period's deadlines.
4. **Showrunner = the show** (Johnny builds this part in the Showrunner workspace): the scorecard card in videos,
   the Thanksgiving rework, a monthly wrap-up series. It reads the Scorecard's on-camera numbers.

## Build order here

1. Scanner: client-request findings from Quo texts/calls/voicemail and Zoho mail, with summary, answered and
   done; a Done tap in SWapp; thank-yous marked "not a request".
2. Scorecard on top of the Scanner: Today / This week / This period, targets, on-camera mode (and an API the
   Showrunner side can read the on-camera numbers from).
3. The three periods on the calendar strip.

## Where things are

- SWapp repo, this worktree: `~/projects/worktrees/swapp-scanner` (branch `johnny/scanner-requests`, off
  origin/main). Scanner page `src/app/(app)/scanner/`, `src/lib/scanner/`, `src/lib/scan/`, models
  `ScanFinding`, `ScanRole`, `ScanRun`, `ScanRule`; ripley workers `scripts/swapp_scan*.py`; per-room rules
  `docs/scan-sops/`. Scorecard: `docs/scorecard*.md`, `scripts/scorecard_collect.py`, `src/lib/scorecard/`.
- Mail tools: `~/projects/mailroom-app` (spam/newsletter reviews, `mail`).
- Quo data: `~/.local/share/lochside-sales/sales.db` (read-only), commands `quo`, `sms`, `calls`.
- All Thing pages: `concepts/scan.md`, `sops/scan-rulebook.md`, `sops/sop-the-month.md`,
  `sops/sop-video-scorecard.md`.

## Rules that apply

- Iterate on a dev server (`swapp-live serve <worktree> <port>`; Showrunner uses 3110, so pick another, e.g.
  3120) and merge only when Tom says "merge".
- Never send anything to a client; Scanner findings never trigger outbound messages without Tom.
- The docket is retired; never use or suggest it.
- Plain language to Tom; board `now` when starting, `done` with evidence when finished.
