---
name: community-release
description: Cut and publish a community build of EQ Legends Companion to the fork's GitHub Releases page (kaltinril/everquest-companion). Use when the owner asks to release, publish, ship, cut a build, make a new version, or tag a community build.
---

# Release a community build

The release is built and published by GitHub Actions (`.github/workflows/community-release.yml`)
when a `community-<version>` tag is pushed on a `main_community` commit. Nothing is built on the
owner's machine. This skill is THE procedure, and its step numbers are the ones to cite;
`docs/community/RELEASING.md` holds the reasons, what the workflow does and code signing, and points
here for every step. The script publishes the release NOT marked Latest; every install from test.20
on updates itself from the release marked Latest, so promoting it (step 4) reaches players within
hours and has no undo (`allowDowngrade` is off). Only publish or promote what the owner has asked for.

Players see **EQ Legends Companion CE (Community Edition)**, versions are plain `0.1.N` since 0.1.55,
and the installer is `everquest-companion-ce-Setup-<version>.exe`. The appId, exe name, package
name, folders and `test.yml` keep the word "test" for good (RELEASING.md, "The name changed; the
ids did not"). Never tidy them.

Two scripts do the mechanical steps, each with `--dry-run`: `scripts/community/release-bump.sh`
(steps 1.4 to 1.6) and `scripts/community/release-tag.sh` (steps 1.7 to 3). Every check below is in
them; the by-hand commands stay here as the fallback.

## 0. Two gates before anything (owner, 2026-10-22, after test.31 went out without either)

1. **Only on the owner's explicit word to make a GITHUB RELEASE, and his own request IS that word.**
   When his message asks for a release ("create a release", "cut a release", "release it", a
   multi-step request that ends in a release; and the nightly wrap-up, "get us finalized, so we can
   do a release" with "close the issues ... and shut my computer down": owner, 2026-12-18, after an
   agent read that as prep only, "Why was any of that I said suggesting otherwise? ... We do this every
   night"), run the whole chain through the tag and the watched
   run WITHOUT a confirming question, even when he has gone (owner ruling, 2026-10-24: a release
   that stopped before the tag to ask "Publish GitHub release now?" sat unpublished for hours while
   he slept: "Why, i told you to do this and shut down?"). And never ask him "release now?"
   unprompted: until his own words ask for a release, nothing public is made; wait for him to say
   it. Not the word: "build it", "run it", "load it", a yes to a question about something else, or a
   question about status ("did the release go out?"), which gets an answer and no action. A release
   is public the moment it exists and may be mirrored or indexed. Always say "GitHub release" for
   this (public, every tester's install updates) and "local build" for anything that stays on the
   owner's PC (owner, 2026-10-22: "be specific about releases going forward ... say github
   release"). Promoting it is a separate word from the owner, given the same way (step 4).
2. **The GitHub pack compare and a delta scrape first, always, both** (owner, 2026-10-25).
   Since 2026-11-08: `bash scripts/community/wiki-delta.sh` from the main clone does all of this
   step, merged (the `wiki-delta` skill). By hand it is
   `npx tsx scripts/eoz-compare.mts`, then the delta with `--titles-from-compare` (it also reads the
   pages the compare found our scrape never listed;
   `docs/community/agent/DATA_REFRESH.md`; the
   data committed on a work branch off `main_community`, gated and merged), then `npx tsx scripts/eoz-compare.mts
   --release` (exits 1 while anything is behind). No pack age stands in for the delta.
   **Fresh at release prep, not "once a day"** (owner ruling, 2026-12-09: "yes run it again"; why:
   a skipped 13-hour-old delta, see
   [history](../../../docs/community/history/RELEASING.md#skill-step-02-fresh-at-release-prep-2026-12-09)): look at the last `Delta scrape <date>` commit on `main_community`
   (`release-bump.sh --dry-run` prints its age and warns from 3 hours). When it is hours old, or the
   wiki has been busy, run the delta again as the FIRST prep step, then its quest review and the
   guides. The owner's 2026-11-29 "we don't need to scrape the wiki and all that twice in one day"
   is about not scraping twice within a short span; it is never a reason to ship hours-stale wiki
   data. A release ships the wiki as it stands today, owner's and testers' edits included.
   **One release-prep branch** (since 2026-12-15; DATA_REFRESH.md, "One release-prep branch"): the
   delta with `wiki-delta.sh --no-merge --no-dry-run`, then on `delta-<date>` the quest review,
   the guides (step 0.3) and the developer's route (step 0.4), one commit each, gated ONCE on the
   tip with `delta-gate.sh --final delta-<date>` (`--rerun` after a fix); a `--no-ff` merge into
   a trunk that has not moved since the branch was made has the tip's tree, so its green stamp is
   the trunk's and step 1.3's gate runs nothing. If the trunk moved, merge and gate as step 1.3 says.
   Then the quest review of the delta's new and changed quest pages (the `quest-review` skill, a
   work branch, merged before the tag; owner, 2026-12-05: it runs after every delta). The review of
   the delta that stands counts. Only if it cannot run does the release ship without it: a changed
   page then shows its rule-read version.
3. **The two tradeskill guides, after the delta has merged** (owner, 2026-11-20: "as part of the
   delta refresh we do from the wiki every time we release can we do a fresh pull from the google
   sheets"). `npx tsx scripts/community/guides-pull.mts` in a work tree off `main_community`
   (`docs/community/agent/DATA_REFRESH.md`, "The two tradeskill guides"; the `wiki-delta` skill's
   "After" has the three outcomes). A refused pull does not stop the release: it ships the last
   good copy, and the owner is told what was refused.
4. **The Leveling guide's Developer's route, from the owner's own log** (owner, 2026-11-29: "the
   developers route needs to be updated when we release to match my "my log" since I am the
   developer"). Regenerate `src/renderer/src/data/levelingDevRoute.json` with
   `scripts/community/dev-route.mts` in a work tree off `main_community` (the command, the parity
   build it needs and the archives to skip are in `docs/community/agent/BRANCH_NOTES.md`, "The
   developer's route is GENERATED"): the owner's main character's archives oldest first, then its
   live log, read-only. Never hand-edit rows. Check that the file's `about` span ends today and
   that its rows match the owner's "My log" for the same character, commit, merge. The run is
   incremental (seconds: it reads only the log written since the last run, from its cache under
   `%LOCALAPPDATA%`); it rebuilds everything by itself when the formula changed, and `--full` forces
   that. A failed run does not stop the release: it ships the last file, and the owner is told.

## 1. Before the tag

1. **Read the previous build's notes** (`git log -E --grep="^(Community|Test) build " -2 main_community`):
   they are the release notes players read and the list of what testers caught last time.
2. **No finished work is left unmerged.** `git worktree list`, and the unmerged branches that are
   not retired (a retired one carries `RETIRED.md`; RULES.md rule 9):
   `for b in $(git branch --no-merged main_community --format='%(refname:short)'); do git cat-file -e "$b:RETIRED.md" 2>/dev/null || echo "$b"; done`.
   A finished, gated work branch that is not in yet is merged first, or the owner is told why not.
   (`release-bump.sh` and `release-tag.sh` print the same list.) In `git worktree list`,
   `.claude/worktrees/delta-gate` (detached) is the delta gate's own permanent worktree, reused by
   every `delta-gate.sh` run, not leftover work (DATA_REFRESH.md, "The delta gate's worktree").
   **Open issues too** (owner, 2026-12-16): `gh issue list --repo kaltinril/everquest-companion`;
   tell the owner which issues this release closes and which stay open, so none is dropped
   silently (WORKFLOW.md, Owner rulings, "Review open issues").
3. **Start the gate now, in the background, before the notes and the bump** (owner, 2026-12-15:
   "as long as it doesn't miss something"; RULES.md rule 11): once the trunk holds the release's
   last merge other than the bump (the delta and its quest review, the guides, the developer's
   route), `bash scripts/community/release-gate.sh` on `main_community` (Node 24 first on PATH, /c/
   form). After a release-prep branch gated with `delta-gate.sh --final` and merged into an unmoved
   trunk (step 0.2), it finds that tree green and returns at once. It runs typecheck then lint, `known-reds.sh` then `cargo test --workspace` (only when an
   engine input changed since the previous `community-*` tag), and the whole e2e suite, all at
   once: about the e2e wall, 8 to 10 minutes (602 s for 0.1.76, where the
   delta had made the engine stale so `cargo test` and the e2e engine build both ran, the usual case
   on a release day), stamped by tree. **Each red prints the moment its lane reports it** (`RED so
   far (<lane>): ...`): hand each one to a parallel helper on a work branch as it appears, without
   waiting for the verdict; a unit test that failed under load runs again alone at the end, and an
   e2e spec likewise, so a "so far" red may still end as flaky.
4. **Write the notes, and only once the trunk is FINAL.** Every other change of the release is
   merged before the bump, late fixes included: a fix merged after the bump changes code, the carry
   cannot stand in for it, and the full gate runs again (0.1.76: 602 s instead of the ~2 minute
   carry). Draft them with `bash scripts/community/release-bump.sh --draft-notes --out <scratch
   file>` (every trunk commit subject since the last tag) and rewrite them for players: a `NEW IN
   0.1.<N>` label, then ONLY what changed since the previous version, then the known issues; short.
   Never repeat the cumulative "what this build adds" list: test.20, the first release, carries
   it, and the publish script links to it from every later release (it stops if the heading
   reappears). The title is one line, `<one line>` of `Community build 0.1.<N>: <one line>`.
5. **The bump, in one call: `bash scripts/community/release-bump.sh --title "<one line>" --notes
   <file>`** from the main clone, in the background (`--dry-run` first: every check, nothing
   written). It stops on anything wrong (not the main clone or `main_community`, uncommitted
   tracked changes, not Node 24, a version not newer, an existing tag or notes commit, notes
   without their `NEW IN` line or with the cumulative list, package files changing more than their
   version lines), prints the delta's age, unmerged branches and the gate's state, then:
   - a worktree `git worktree add -b release-0.1.N .claude/worktrees/release-0.1.N main_community`;
   - `package.json` version to the next plain `0.1.N` (`--version` names another),
     `package-lock.json`'s two version lines too, and nothing else in
     either file; one commit `Community build 0.1.<N>: <one line>` with the notes as its body (the
     publish script looks for the `package.json` version and takes the NEWEST notes commit for it,
     so a correction is a new empty commit, `--allow-empty`, never an amend of a pushed one);
   - `node scripts/community/community-release-notes.mjs` and `src/shared/communityReleaseNotes.ts`
     committed as `What's new: 0.1.<N>` (the in-app list is generated from the notes commit;
     `tests/communityReleaseNotes.test.mts` fails without it, and the script runs it); a correction
     to the notes means regenerating again;
   - `release-carry.mts` says whether the carry will stand; then `git merge --no-ff` from the main
     tree, the worktree and the branch removed (RULES.md rule 18);
   - then step 6 (`--no-carry` leaves it to you).
6. **The carry: `bash scripts/community/release-gate.sh` again**, as soon as the bump is merged
   (`release-bump.sh` runs it last). It waits for step 3's gate if that is still running (and stops,
   pointing at `--rerun`, if it ends red), then carries its green result to the bumped tree when every change
   since is the version, the What's new notes or docs (proved from the changed lines by
   `scripts/community/release-carry.mts`; every changed package line a `"version"` line, the files
   otherwise equal as JSON; a version that changes length, 0.1.99 to 0.1.100, does not carry). The
   carry still runs typecheck, lint, the WHOLE unit suite (it reads the notes) and the e2e specs
   that show the version or the notes (9 of 111: whats-new, overview, nav-rail,
   auto-update-switch, text-size and the others the script finds), about 2 minutes; the stamp says
   `mode=carry`, `carry_of=<tree>`. Anything else changed since the green gate runs the full gate,
   and the script names the file. `--plan` prints which it will be; `--status` reads the stamp.
   On a red: fix on a work branch, merge, then `--rerun` (typecheck, lint, unit again, a failing
   unit test alone first; cargo only if it was red or an engine input changed; e2e only the red
   specs plus the specs whose e2e files changed when the fix touched only test files, the bump and
   the notes counting as docs and adding the version specs, else every spec). Never re-run the
   whole gate by hand after a test-only fix. The workflow runs typecheck, lint and unit again in CI
   (its `known-reds.sh` retries a failing unit test alone too).
7. **Push** `main_community` to `origin` (never `upstream`): `release-tag.sh` does it first.
   No cache step is needed before the tag: both caches restore by prefix (`npm-release-<os>-`,
   `cargo-release-<os>-`) from what `community-cache-seed.yml` last saved on `main_community`, so the
   bump's own lockfile change does not make the run cold (RELEASING.md, "What the workflow does").

## 2. The tag

One call, from the main clone on `main_community`: `bash scripts/community/release-tag.sh`
(`--dry-run` first). It stops unless the notes commit is on the trunk, What's new names the version,
`release-gate.sh --status` is green on the trunk's tree (a carried stamp counts) and the tag is new
here and on `origin`; then it pushes `main_community`, tags, pushes the tag and watches the run
(step 3; `--no-watch` returns after the push). By hand:

```
v=$(node -p "require('./package.json').version")
git tag "community-$v" main_community
git push origin "community-$v"
```

The tag must be exactly `community-<package.json version>`; the workflow stops otherwise. Never a
`v*` tag: no workflow on `main_community` runs on one since 2026-12-15, but a `v*` tag on an older
commit (or on `main`) still starts the original's release job from that commit's `build.yml`.

## 3. Watch it

`release-tag.sh` finds the run the tag started and watches it; by hand:

```
gh run list --repo kaltinril/everquest-companion --workflow community-release.yml --limit 1
gh run watch <id> --repo kaltinril/everquest-companion --exit-status
gh release view "community-$v" --repo kaltinril/everquest-companion
```

About 6 to 8 minutes since 2026-12-14: the checks (Typecheck and lint; Unit tests) are their own jobs
beside the build, and the release job's "Wait for the checks" step publishes nothing unless both
succeeded.
The last job, "Verify the published release" (`scripts/community/verify-release.sh`), downloads the
release as GitHub serves it and checks it: exactly the five assets (installer, `test.yml`, the
installer's `.blockmap`, `SHA256SUMS.txt`, the previous release's `.blockmap` under its `-ce-` name),
`SHA256SUMS.txt` against the installer, `test.yml`'s version, sha512 and size against the installer,
not a draft or prerelease, and NOT marked Latest, with Latest still the previous release. Do not
download or check the assets by hand: `gh run watch --exit-status` exiting 0 is the check. On a red,
read that job's log (`gh run view <id> --log-failed`); the release exists but no install has it
(section 5, "After publishing, before promoting").

## 4. Try it, then promote on the owner's word

The test install is CONDITIONAL (owner-approved, 2026-12-15): required only when the release
changes the installer or update path since the previous release. Check:

```
prev=$(git describe --tags --abbrev=0 --match 'community-*' "community-$v^")
git diff --name-only "$prev" "community-$v" -- electron-builder.yml build/ \
  $(git grep -l -e electron-updater -e autoUpdater -- src/main)
git diff "$prev" "community-$v" -- package.json | grep -E '^[-+] *"electron(-builder|-updater)?":'
```

Anything printed (`electron-builder.yml` and its `publish` / app-update config, `build/installer.nsh`
or any NSIS/installer script, the updater code in `src/main`, the `electron`, `electron-builder` or
`electron-updater` version): on a test install (never the owner's own), point
`resources\app-update.yml`'s `url` at
`https://github.com/kaltinril/everquest-companion/releases/download/community-$v/` and let the real
updater take it, and tell the owner the result. Nothing printed: skip the test install and say so in
the release report ("installer and update path unchanged since <prev>; the test install was
skipped"): the CI job "Verify the published release" (section 3) already checks every file the
updater reads (`test.yml`'s sha512 and size against the installer, `SHA256SUMS.txt`, the five
assets). Promote only on his own word to promote, and never ask
for it ("promote now?" is the same unprompted question as "release now?", step 0.1): a request that
says so ("... and mark it latest") is the word, given up front or later; a bare release request is
not, so the release then waits, staged, until he says it. On that word:

```
gh release edit "community-$v" --repo kaltinril/everquest-companion --latest
```

## 5. If it fails

- **Before "Publish the release":** nothing is public. Fix on a work branch, merge, push, then
  move the tag only if it was never published: `git push origin :refs/tags/community-$v`,
  `git tag -d community-$v`, tag again, push again.
- **After publishing, before promoting:** no install has it. Leave it unpromoted and fix it in the
  next version.
- **After promoting:** a mistake is fixed by the next version (`0.1.N+1`), never by replacing an
  asset someone may have downloaded. Deleting a release is the owner's call.
- **`known-reds.sh` stops:** a new failing test that fails again alone is a real regression; a
  known red that now passes means `scripts/community/known-reds.txt` should shrink (a work branch
  off `main_community`).

## 6. After

Tell the owner the release URL (`https://github.com/kaltinril/everquest-companion/releases/latest`
once promoted) and the run URL. The record of releases is GitHub itself (`gh release list --repo
kaltinril/everquest-companion`) and the build commits on `main_community`; nothing goes to an
agent's private memory. The issues this release fixed get their reply and close now, not before
it shipped (owner, 2026-12-17): short, per WORKFLOW.md, Owner's working preferences, "Issue
replies", once the owner gives the word for them.

**Clean up the build and test data** (owner, 2026-11-27: "delete only on a release ... that's when
you clean up the test data"; 2026-12-15: keep the build data when it is used every day). Once the release is out, in
the main clone:

1. `bash scripts/community/target-trim.sh`: the main clone's `engine/target` and the delta gate's
   `.claude/worktrees/.gate-engine-target` are cleaned only when one is over 20 GB (its `debug` test builds first,
   then its stale release builds if still over, the main clone's release engine built again). Under it they stay,
   so the next gate's `cargo test` is warm instead of 2.5 to 4 minutes of compile. Report each target's size it
   prints. Until 2026-12-15 this step was `cargo clean --profile dev` on both at every release; why 20 GB:
   WORKFLOW.md, "Engine target size".
2. Delete `tests/e2e/artifacts/*` older than the release's own gate run.
3. List `.claude/worktrees/*` folders that `git worktree list` does not register, and any
   registered worktree whose branch is merged into `main_community`, with their sizes. Delete only
   what this session made, or what the owner confirms; another session may still be using a
   worktree. Unlink a `node_modules` junction before removing its worktree (WORKFLOW.md).
4. Tell the owner how much space was freed.

## Fallback: publish from the owner's machine

`npm run dist` in the main clone (never a junctioned worktree), then
`bash scripts/community/publish-release.sh` (dry run) and `--publish`, then step 4. Same checks,
same assets; use it only when Actions is unavailable.
