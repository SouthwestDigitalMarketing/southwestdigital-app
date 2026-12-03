#!/usr/bin/env python3
"""Push ripley's phone-batch status to SWapp, so the Showrunner page shows every video.

Reads what the send page shows (phone_intake.queue_status: sending batches plus
Showrunner's queue.json with steps, render bars and YouTube links) and POSTs it to
SWapp's /api/showrunner/video-status every 10 seconds when it changed, and at
least every 5 minutes. SWapp on Vercel cannot reach ripley, so ripley reports.

Config, ~/.config/swapp-video-status/env (mode 600):
  SWAPP_URL=https://app.bookkeepingconroe.com
  SHOWRUNNER_STATUS_TOKEN=<same value as SWapp's env>
  SHOWRUNNER_BRAND=<brand slug>
"""

import json
import os
import sys
import time
import urllib.error
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import phone_intake  # noqa: E402  (same folder: the receiver's own status merge)


def sending_stage(row):
    """'Sending 3 of 8 — 42%' for a batch still coming from the phone."""
    if row.get("state") not in ("sending", "paused", "received", "incomplete"):
        return None
    pct = int(100 * row.get("done", 0) / row["bytes"]) if row.get("bytes") else 0
    words = {"sending": "Sending", "paused": "Paused", "received": "All arrived. Making the episode", "incomplete": "Some files did not arrive"}
    base = words[row["state"]]
    if row["state"] in ("sending", "paused"):
        return "%s %d of %d — %d%%" % (base, min(row.get("received", 0) + 1, row.get("expected", 1)), row.get("expected", 1), pct)
    return base


def fold_added(rows):
    """Add clips batches show on the video they join, not as videos of their own (Tom, 2026-12-02: clips added to
    a video still sending were nowhere on its page). Their files follow the video's own; a target ripley does not
    list keeps the batch as its own row so nothing goes missing."""
    by_batch = {row["batch"]: row for row in rows}
    kept = []
    for row in rows:
        target = by_batch.get(row.get("addTo") or "")
        if target is None or target is row:
            kept.append(row)
            continue
        target["files"] = list(target.get("files") or []) + list(row.get("files") or [])
        # An episode row carries no send counts; its own clips are already on ripley.
        target["expected"] = (target.get("expected") or len(target["files"]) - len(row.get("files") or [])) + (row.get("expected") or 0)
        for key in ("bytes", "done", "received"):
            target[key] = (target.get(key) or 0) + (row.get(key) or 0)
        if row.get("state") in ("sending", "paused") and target.get("state") in (None, "received", "incomplete", "sending", "paused"):
            target["state"] = "sending" if "sending" in (row.get("state"), target.get("state")) else "paused"
    return kept


def send_settings(row, inbox):
    """A video still sending: the instructions and Full auto it was created with, from its .batch.json
    (Tom, 2026-12-02: the episode page shows and edits them). Episodes get theirs from Showrunner's queue.json."""
    if row.get("state") == "episode" or row.get("addTo"):
        return row
    folder = os.path.join(inbox, str(row.get("batch") or ""))
    if not phone_intake.BATCH.match(str(row.get("batch") or "")) or not os.path.isdir(folder):
        return row
    meta = phone_intake.read_json(os.path.join(folder, ".batch.json"), None) or {}
    words = meta.get("instructions")
    if not isinstance(words, str):
        try:
            with open(os.path.join(folder, ".instructions.txt"), encoding="utf-8", errors="replace") as handle:
                words = handle.read()
        except OSError:
            words = None
    if isinstance(words, str):
        row["instructions"] = words.strip()[:50000]
    if isinstance(meta.get("auto"), bool):
        row["fullAuto"] = meta["auto"]
    if isinstance(meta.get("originalAudio"), bool):
        # The episode page's Original audio switch, saved while the video was still sending (Tom, 2026-12-02).
        row["originalAudio"] = meta["originalAudio"]
    row["phoneBlocked"] = meta.get("phoneBlocked") is True
    return row


def payload(brand):
    rows = []
    # Every video, not the phone list's newest 6 (Tom, 2026-11-25: older videos had no title or thumbnail in
    # SWapp). The route takes 50.
    for row in phone_intake.queue_status(phone_intake.INBOX, limit=50)["videos"]:
        rows.append(dict(row))
    videos = [send_settings(row, phone_intake.INBOX) for row in fold_added(rows)]
    for row in videos:
        if not row.get("stage"):
            row["stage"] = sending_stage(row)
    return {"brand": brand, "videos": videos}


def push(url, token, body):
    request = urllib.request.Request(url, data=json.dumps(body).encode(), method="POST",
                                     headers={"Authorization": "Bearer " + token, "Content-Type": "application/json",
                                              # Cloudflare bans Python's default User-Agent (error code 1010).
                                              "User-Agent": "swapp-video-status/1"})
    with urllib.request.urlopen(request, timeout=20) as response:
        return response.status


def main():
    url = os.environ["SWAPP_URL"].rstrip("/") + "/api/showrunner/video-status"
    token = os.environ["SHOWRUNNER_STATUS_TOKEN"]
    brand = os.environ["SHOWRUNNER_BRAND"]
    last, last_sent = None, 0.0
    while True:
        try:
            body = payload(brand)
            text = json.dumps(body, sort_keys=True)
            if text != last or time.time() - last_sent > 300:
                status = push(url, token, body)
                last, last_sent = text, time.time()
                print("pushed %d videos (HTTP %d)" % (len(body["videos"]), status), flush=True)
        except urllib.error.HTTPError as error:
            print("SWapp refused the push: HTTP %d %s" % (error.code, error.read()[:200]), flush=True)
        except Exception as error:  # keep going: SWapp or the network may be down for a moment
            print("push failed: %s" % error, flush=True)
        if "--once" in sys.argv:
            return
        time.sleep(10)


if __name__ == "__main__":
    main()
