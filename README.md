# Crux: a bouldering session timer

A Hevy-style workout tracker for bouldering, built as a web app you install on
your phone's home screen. No App Store or Xcode needed.

- **Warm-up checklist.** Every session starts with your warm-up exercises
  to tick off (scapular pulls, cat-cow, cobra, wrist and hamstring stretches,
  finger curls, side-to-side squats, arm circles). Edit it under Routines.
- **Routines made of blocks.** A boulder block has a number of boulders, a rest
  time and an optional target grade. The starter template is **hangboard
  (4 sets on 15 mm, then 4 on 20 mm, 1:00 rest), campus, then 5 warm-up
  boulders (1:00 rest), then 10 limit boulders (5:00 rest)**.
- **Hangboard.** Each block is one edge (in mm) and a number of sets. Tap
  **Done** or **Fail** after each set to start the rest.
- **Campus.** Ladders 1-3-5, 1-4-6 and 1-3-6, each done leading left then
  right, with 3:00 rest once both sides of a ladder are done. Each side shows
  rungs 1–6 and half rungs up to 8 (6.5, 7, 7.5, 8), with the target ladder
  outlined; tap every rung you hit (tap again to undo). Reaching the ladder's
  top rung counts as the full ladder ("✓ Hit 1-3-5"); stopping short shows
  "Fail 1-3-6" and marks the rung you came off on. Type half rungs in the
  editor as "136.5". History shows the result for each side.
- **Rest timers between boulders.** Tap **Sent** (twice for a flash) or **Fell** on a boulder and
  that block's rest timer starts. Use −15s, +15s or Skip, or tap the time for a
  full-screen countdown you can read from the mat.
- **The alarm rings your phone when the rest is up.** There's a heads-up beep
  10 seconds before (configurable), then a full-screen "Rest's up" with the
  next boulder.
- **Auto-close.** A session with no activity for 2 hours (configurable) is saved
  and closed on its own, with its end time set to your last activity.
- **Logging and history.** Each boulder records a grade (V-scale or Font) and
  Sent or Fell. Tap Sent twice to mark a flash. History shows time, sends,
  top send and a grade pyramid per session and for the last 30 days.
- Works offline and stores everything on the phone. Settings has export and import for backups.

## Getting it on your phone

The app is static files, so any HTTPS host works. HTTPS is required for offline
mode, keeping the screen awake and notifications.

**GitHub Pages:** the included workflow (`.github/workflows/deploy.yml`) builds
and deploys on every push to the repo's default branch. In the repo, go to
**Settings → Pages → Source: GitHub Actions**. The app is then at `https://<user>.github.io/<repo>/`.
Pages on a *private* repo needs a paid GitHub plan; otherwise make the repo
public or use the next option.

**Netlify, Vercel or Cloudflare Pages (free, private repos OK):** import the
repo with build command `npm run build` and output directory `dist`.

**Then on an iPhone:** open the URL in Safari, tap **Share → Add to Home
Screen**, and always launch Crux from that icon. (On Android, use Chrome's
**Install app**.)

## How the alarm works (read this once)

Web apps can't schedule real system alarms the way native apps do, and on iPhone
a web page's code is paused while the screen is locked. Crux works around that
in two ways:

| Setting | With the screen locked | Silent switch | Your music |
| --- | --- | --- | --- |
| **Lock-screen alarm on** (default) | Rings | Still rings | Paused while a rest runs |
| **Lock-screen alarm off** | Silent until you open the app | Can mute it | Keeps playing; the alarm mixes in |

With the lock-screen alarm on, starting a rest plays a generated audio track
that is silent for the length of the rest and then beeps for 3 seconds. The
phone's media player keeps playing it with the screen locked, so the alarm is
on time. You'll see it as "Now Playing" on the lock screen. It follows your
**media volume**.

The alarm only beeps for 3 seconds, so it doesn't bother the whole gym, but
the full-screen "Rest's up" stays until you tap it. If you open the app after
the beeps (up to a minute later), it's waiting for you, without beeping again.

**Keep screen on during rests** (off by default, to save battery) keeps the
phone awake while a rest counts down, so "Rest's up" takes over the screen the
moment it rings; the phone can lock again while you climb. A web app can't wake
a locked phone, so without it you hear the beeps and see the takeover when you
unlock.

👉 Use **Settings → Test alarm** once on your phone. Tap it, lock the phone, and
check that it rings after 10 seconds.

Limits: iPhone web apps can't vibrate, so vibration only works on Android.
Notifications are optional and only help when the rest ends while you're in
another app (mainly on Android).

## Development

```bash
npm install
npm run dev        # http://localhost:5173 (also on your LAN; open it on your phone)
npm test           # unit tests (session logic, timers, auto-close, alarm audio)
npm run build      # type-check and build to dist/
npm run preview    # serve the production build
```

Over plain `http://` on your LAN, the service worker, wake lock and
notifications are disabled. Everything else works for quick testing.

### Layout

```
src/
  lib/
    session.ts    pure session logic: logging, rest timers, auto-close, stats
    tones.ts      alarm beeps + WAV generation for the lock-screen alarm
    alarm.ts      audio / vibration / notifications / Now Playing
    engine.ts     the clock: fires alarms, heads-up beeps, auto-close
    actions.ts    all state changes (re-arms the alarm inside the tap)
    store.ts      tiny persisted store (localStorage)
  components/     screens: Climb, Routines, History, Settings
sw-template.js    service worker (offline cache), built into dist/sw.js
```

## Ideas for later

- Background push via Web Push and a small server, for an alarm that doesn't
  need the media track (and keeps music playing).
- Per-boulder notes and photos, gym colour circuits as a grade system.
- A native wrapper (Capacitor) if you ever get a Mac with Xcode, for real
  system alarms.
