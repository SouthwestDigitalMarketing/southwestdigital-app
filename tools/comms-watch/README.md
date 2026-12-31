# comms-watch

Feeds SWapp's Run Sheet the calls, texts, voicemails and emails to and from our clients, so a client
who is waiting on a reply shows as one Urgent row that clears once something goes back to them
(Tom, 2026-12-31). Runs on ripley every five minutes (`comms-watch.timer`).

- Asks SWapp for every active client's phones and emails (`GET /api/run-sheet/comms`); only those leave ripley.
- Quo calls and texts come from the sales database the sales sync keeps; voicemails from voicemail-intake's log.
- Zoho mail over IMAP with the `mail` tool's login: from a client in Inbox, Snoozed, Archive; to a client in Sent; Drafts to a client.
- Sends the last 45 days (`POST /api/run-sheet/comms`); SWapp upserts by id, so repeats are harmless.

```
comms-watch run --dry-run   # print what would be sent
comms-watch parties         # the client phones and emails SWapp knows
tools/comms-watch/install.sh   # install or update from origin/main
```

A client missing from the Run Sheet usually means SWapp has no phone or email for them: add it to the
client's contact or business record. Rules for the rows: SWapp `src/lib/run-sheet/comms.ts`; All Thing
`sops/sop-runsheet.md`.
