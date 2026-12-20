---
name: start-companion
description: Start the EQ Companion dev app from this clone for the owner to test. Use when asked to start, launch, run, or restart the app, or to bring it up after a merge.
---

# Start the dev app

`scripts/start_companion.ps1` does the whole launch, at the repo root (one folder up from the
script) whatever folder it is started from: finds Node 24, refuses if this clone's Electron is
already running, installs missing `node_modules`, rebuilds the release engine when `engine/`
sources are newer than `engined.exe`, clears `ELECTRON_RUN_AS_NODE`, clears the vite pre-bundle
and the dev Electron caches, backs up the game client's data files when a patch changed them
(`docs/community/agent/CLIENT_FILES.md`), then runs `npm run dev`. A person runs it from the repo root with
`powershell -ExecutionPolicy Bypass -File .\scripts\start_companion.ps1`.

## The procedure

0. **The installed build is not running.** The dev app is not run beside it (owner, 2026-11-17:
   "my installed version was running silly you can't run dev when its up"). Check for `EQ Legends Companion
   TEST.exe` first; if it is up, do not launch and never close it: say so and ask the owner to quit
   it (tray Quit) or to say when. The settings copy in step 2 can still be done while it runs.

0b. **Loot to the wiki is OFF in dev before every launch** (owner, 2026-11-28: "we need to always
   disable the WIKI upload in dev first before I can let you run the dev app version"). Uploads
   happen only from the installed build, so the wiki gets one correct stream. Before launching,
   read `%APPDATA%\everquest-companion-dev\wiki-observations.json` and check that `enabled` is
   `false`. If it is `true`, set `enabled` to `false` with the dev app closed. Change nothing else
   in that file. Never print `passwordEnc`. If the file is missing, nothing is sent. Never copy
   `wiki-observations.json` from prod to dev: step 2's list leaves it out on purpose. Tell the
   owner it was checked ("Loot to the wiki is off in dev") when you say the app is up. If the dev
   app is ever switched to "Send in the background" while it runs, stop and tell the owner.

1. **Nothing is mid-merge in this clone.** `npm run dev` is `--watch`: a change under `src/main`
   relaunches Electron, so a merge or checkout here while it runs crashes the app on the owner.
   Finish merges first. `-NoWatch` does NOT make merges safe: it stops main relaunching, but the
   renderer still hot-reloads against the old main (2026-12-08: an alias merge hung the Quests overlay
   and crashed the Gaps overlay publisher). While others keep merging, launch with `-Prod` (built once,
   nothing reloads); rebuild and relaunch after the merge the owner wants. WORKFLOW.md has the trap.

2. **NOT ON A RELAUNCH** (owner, 2026-12-08, after a relaunch's copy wiped the Warrior epic quest he had
   just set up in the dev app: "stop re-copying settings"). A relaunch of a dev app he has been using
   copies nothing. Copy only when he asks, or ask first when the dev copy is clearly stale (he played on the
   installed build since). The copy itself, when it is wanted:

   **Copy the owner's settings down from the installed build** (owner, 2026-11-12:
   "always copy my settings down from prod to the dev"). Prod is `%APPDATA%\everquest-companion-test`
   (the installed TEST build the owner plays on), dev is `%APPDATA%\everquest-companion-dev`. With
   the dev app closed (the installed one may stay open; never close it), copy prod over dev with no
   backup of dev (owner, 2026-11-21: "i don't need the dev settings always copy down prod settings"):
   the files `everquest-companion-progress.json`, `message-overlay.json`, `resist-ledger.json`,
   `shot-settings.json`, `item-knowledge-cache.json`, `mob-knowledge-cache.json`,
   `spell-resist-cache.json`, and the folders `gaps-characters`, `picture-inbox`, `image-cache`,
   `soundpacks` (`robocopy <prod>\<dir> <dev>\<dir> /E`). Leave `Local Storage` and every other
   Chromium folder alone: prod holds a live lock on its own, and the dev server's remembered view
   choices live under a different page origin (the trap below). One-way only, never dev to prod.
   **The two engine files go with their journals** (since 2026-12-05): copy
   `message-overlay.json.journal` and `resist-ledger.json.journal` too when prod has them, and
   delete dev's when prod has none, so a copied file is never paired with dev's old journal. (A
   journal that does not match its file is ignored, so this is tidiness, not safety; BRANCH_NOTES,
   "Engine state files: a journal beside each".)

3. **Launch it in the background** (PowerShell tool, `run_in_background: true`), sending the
   output to a log in the session scratchpad:

   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File C:\git\everquest-companion\scripts\start_companion.ps1 *> "<scratchpad>\dev.log"
   ```

4. **Wait for the engine**, not just the window: poll the log until a line matches
   `connected to the engine` or `engine attached` (a cold engine rebuild takes minutes, a warm
   launch about 20 s). Also stop on `already running`, `not found`, `npm ERR!` or the background
   task exiting, and report what the log says.

5. **Tell the owner it is up**, with the branch (`git branch --show-current`) and the short HEAD.

## When the owner is playing on it: `-Prod`

`-Prod` builds once and runs the build (`electron-vite preview`) instead of the dev server. It is
about twice as fast on every tab switch (measured 2.2x, 2026-10-20), uses the same userData files,
and nothing a merge does in this clone reaches it until the next launch, so no hot reload lands on
the owner mid-play. The build adds a minute or so to the launch.

TRAP (2026-11-01): the renderer's localStorage is keyed by page origin. The dev server serves
`http://localhost:5173`, the build serves `file://`, so `-Prod` sees a separate, nearly empty store:
the Gaps tab's Done marks, kept pictures, filters and every other remembered view choice look gone
(the owner: "why are all my dones gone?"). Nothing is lost; a dev launch shows them again. Launch
the dev server unless the owner asks for `-Prod`, and say this when they do.

## If it is already running

The script exits with `already running from this clone (pid N)`. Do not kill Electron or
`engined`: ask the owner to close the window, then launch again. A dev task this session
started can be stopped with TaskStop, which ends the watcher; the window may still need the
owner to close it.

## If clicks do nothing in the app

Suspect a stale vite pre-bundle before the code. The script already clears it at launch, so a
relaunch is the fix.
