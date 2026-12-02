# SWapp (Android)

The SWapp Android app. Opening it shows SWapp itself (`https://app.bookkeepingconroe.com/`) full
screen through Chrome, a Trusted Web Activity, so Google sign-in works and website changes need no
reinstall. `public/.well-known/assetlinks.json` proves the app belongs to the site (package
`com.southwestdigital.send`, signing key SHA-256 `2A:7F:55:...:54:35`); without it Chrome shows an
address bar. SWapp's YouTube > New video > My phone opens the built-in uploader
(`intent://pick#Intent;scheme=swappsend;...` with a fallback to `/phone` when the app is missing).
Long-press the icon for a New video shortcut.

The uploader ("Send to ripley" until 2026-11-15) sends picked videos and pictures to the phone receiver
on ripley (`scripts/phone_intake.py`), in the background. It replaces keeping the
`/send` web page open: phone browsers stop uploads when the screen changes apps,
and the ripley page is plain http, so background web APIs are not available.

- One pick is one batch, and one batch becomes one episode (same as the web page).
- 8 MiB pieces through `/upload-status` and `PUT /upload?offset=`; a stop resumes
  from what ripley already has.
- **3.13 (Tom, 2026-12-02):** the send runs in `UploadService`, a real data-sync foreground service started while
  the app is on screen (the picker hop, the splash), so it keeps going after Tom leaves the app even when Android
  holds WorkManager jobs back (`BACKGROUND_NOT_RESTRICTED` unsatisfied). Dropped connections wait 30 s, not a
  growing backoff; ten minutes waiting for Wi-Fi hands the rest to WorkManager. `Sender` is the shared send loop;
  only one of the service and the worker sends a batch at a time. Every request carries `blocked=1|0`
  (battery Restricted or background data off); ripley keeps it in `.batch.json` `phoneBlocked` and SWapp shows
  "Phone is blocking background uploads — tap to fix", which opens `swappsend://fix` (the app's settings page).
- Fallback: a WorkManager data-sync foreground job with a progress notification
  (tap opens SWapp on that video's page; no buttons). **Stop sending** on SWapp's episode page opens
  `swappsend://cancel?batch=<id>` (3.12+): the app stops the send and calls `POST /cancel`, which deletes the
  half-sent batch on ripley (refused once everything arrived), then returns to SWapp.
- No Pause or Resume (Tom, 2026-11-30: a stray Pause left a send stuck at 73% for a day).
  `ResumeWorker` starts every batch that is not all sent, each time the app opens and
  every 15 minutes, and gives failed files another try. A send already running or
  running is left alone; one waiting out its retry delay starts again at once (3.12). Batches paused by older
  versions resume on the first open of 3.9 (versionCode 12).
- Files ripley already has (same name and byte size) are not sent again.
- **No screen of its own (3.12, Tom 2026-12-02):** status shows only on SWapp's episode page. `MainActivity`
  is a translucent hop, excluded from recents: picker, queue the send, open SWapp on the video's page, finish.
  Opened any other way (recents, a stray link) it goes straight to SWapp. The long-press shortcut opens SWapp's
  New video page.
- `swappsend://pick?auto=1|0&wifi=1|0&instructions=…` opens the playlists question, then the picker. Full auto,
  Wi-Fi only and the instructions are set on SWapp's New video page (remembered there in localStorage).
- **Wi-Fi only** (3.11, on by default, saved in the app too): sends run only on an unmetered network; off, any
  connection. A `wifi` value in a swappsend link that differs from the saved one re-queues unsent batches.
- `swappsend://add?batch=<id>` (3.10+) opens the picker for a video's Add clips; the files join that video.
  SWapp's Add clips buttons use it on Android, falling back to ripley's web send page for older apps.

## Build (on ripley)

Tools: Java 17 (`mise use -g java@temurin-17`), Android SDK in `~/Android/Sdk`
(`platforms;android-35`, `build-tools;35.0.0`).

`ripley.properties` (git-ignored) holds the receiver URL, a long-lived send
signature (`sexp`, `ssig` from `phone_intake.py --sign-session`) and the signing
keystore. The real one lives in `~/.config/swapp-send-app/` (mode 600) and is
symlinked here. Rotating `PHONE_INTAKE_SECRET` revokes the app; rebuild after.

```bash
cd android/phone-send
ANDROID_HOME=~/Android/Sdk ./gradlew assembleRelease
cp app/build/outputs/apk/release/app-release.apk ~/.local/share/swapp-phone-intake/send-to-ripley.apk
# What /app/version reports to the app's splash screen ("Update available" when higher than installed):
~/Android/Sdk/build-tools/35.0.0/aapt2 dump badging app/build/outputs/apk/release/app-release.apk \
  | python3 -c "import re,sys,json;t=sys.stdin.read();print(json.dumps({'versionCode':int(re.search(r\"versionCode='(\\d+)'\",t).group(1)),'versionName':re.search(r\"versionName='([^']*)'\",t).group(1)}))" \
  > ~/.local/share/swapp-phone-intake/send-to-ripley.json
```

Bump `versionCode` and `versionName` in `app/build.gradle.kts` for every build Tom should install.
Short download link for Tom: `http://100.98.89.93:8932/app?k=$(phone_intake.py --app-key "$PHONE_INTAKE_SECRET")`.

The receiver serves it at `/app.apk?exp=..&sig=..` (a signed send-page link with
`/send` replaced by `/app.apk`). Same signing key every build, so updates install
over the old app.

## Tested

2026-11-15 on an Android 15 emulator (Pixel 6 image) against a test receiver:
background send, byte-identical arrival, pause holds, resume continues from the
byte it stopped at, duplicate reused (hard link), cancel removes the batch.
