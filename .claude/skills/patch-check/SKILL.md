---
name: patch-check
description: Check what a game patch changed in the EverQuest Legends client files (spells_us.txt, eqstr_us.txt, dbstr_us.txt, Resources) against the last local backup, and what the app must change, with scripts/community/client-files-snapshot.mjs and client-files-diff.mts. Use when the game patched, when the owner asks what changed in the EQL files or spells, or before the release after a patch.
---

# The patch check

The procedure and its traps are in `docs/community/agent/CLIENT_FILES.md`; read it first. The files
are Daybreak's: never commit, ship or paste whole files. Everything below is read only on the
owner's install.

0. **First session of the day, and whenever a patch is mentioned: the official notes.**
   `node scripts/community/patch-notes-check.mjs` prints the entries on
   https://www.everquestlegends.com/patch-notes newer than `docs/community/agent/patch-notes-checked.json`
   (exit 2 when there is one; `--text` prints their words). Nothing newer: one line to the owner, done. A newer
   entry: this whole check, its bullets against the code in the write-up (step 5), and `--record` on the work
   branch once the write-up is there. Notes can be posted before the client patches: the snapshot then prints
   "unchanged" (the launcher's `.DownloadInfo.txt` says "All files are up to date"); build what the notes alone
   settle and leave the client rows for the next launch (2026-12-15 write-up).
1. **Snapshot** (from the repo root, Node 24):
   `node scripts/community/client-files-snapshot.mjs`. It prints "unchanged" when no file moved
   since the last backup; then there is nothing to check unless the owner says the game patched (the
   dev launch may already have taken the snapshot: `--list`).
2. **Diff**: `node --import tsx scripts/community/client-files-diff.mts` (newest two snapshots).
   No earlier snapshot: `--old-cache <a spell-resist-cache.json written before the patch>` for the
   spells only. Read the full report it names.
3. **Read it as the doc's steps 3-5 say**: layout line first (both readers), then the spells data
   (removed keys are often the app's own key change), then each new or changed message id against the
   engine's parsers. A line the app should read gets a parser built from the client text with tests,
   marked unconfirmed by a log line (owner, 2026-12-08: "if we can get real data from eqstr_us.txt
   why not?").
4. **Build** what the findings call for on a work branch off `main_community` (RULES.md), scoped
   tests, merge.
5. **Write up** in `docs/community/plans/<date>-patch-check.md` (a row per finding: the game change,
   what the app does, the action), and give the owner wiki edits as their own list.

Answer the owner in short labeled items: what changed, what the app changes, what waits for a log.
