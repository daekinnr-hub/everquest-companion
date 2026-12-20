# WORKFLOW.md history

Dated record moved out of docs/community/agent/WORKFLOW.md on 2026-12-15 (owner: history is not for agents to read in normal work). The rules these produced stay in WORKFLOW.md.

## Environment: optimised test builds measured (2026-12-14)

- Measured 2026-12-14, A/B interleaved on one PC state (16 cores, BelowNormal, mostly idle,
  `cargo test --workspace --no-fail-fast` as `release-gate.sh` runs it; before -> after):
  warm 169-180 s -> 49 s; after an mtime touch of `mobs.json` 212-220 s -> 77-79 s (compile 21 ->
  18-20 s); empty target, warm sccache, 263-265 s -> 211 s (compile 65-72 -> 147 s; the very first
  build, every dependency an sccache miss, 186 s). Summed test time 163-175 s -> 42-44 s: engined
  99 -> 29 s, fold 55 -> 13 s; the longest binary is now `perf_snapshot` (11 s of real waits). The
  same 104 binaries and 1,799 tests (1,784 ok, 15 ignored), by name and outcome, in all 13 runs.

## Environment: shared build cache measured (2026-11-27)

- What it saves, measured 2026-11-27 (fresh worktree, BelowNormal, 16 cores, toolchain 1.100.1):
  debug `cargo test --workspace --no-run` 85 s cold, 69 to 75 s from a warm cache; release
  `cargo build --release -p engined` 47 s cold, 37 s warm. About 77% of cacheable compiles hit
  in a new tree (110 of 142); the misses are path-bound (crates.io crates whose build script
  writes into the tree's `OUT_DIR`, and the release builds of our own crates). Not cacheable at
  all: our crates in debug (incremental), build scripts (`bin`), proc-macros.
- Where the time really goes: our own crates are ~75% of a debug build's unit time (530 of 706
  s; `fold`'s test target alone 37 s; ~60 test binaries each linked separately). The cache cannot
  touch that.
- Disk, measured before the lean debug info: 8.1 GB per tree (debug 7.8, release 0.35); 4 GB of
  debug was `.pdb` debuginfo of 84 exes, 1.9 GB incremental. `line-tables-only` gave debug
  4.5 GB and 59 s, even with every dependency recompiled; adopted 2026-11-27 on the owner's word
  (the "Lean debug info" bullet above).

## Branch work: one copy of each file (before 2026-10-26)

Before 2026-10-26 a file two branches needed was kept byte-identical on both. (Source comments that
say "Kept byte-identical on every branch that reads it" date from then.)

## Gate: the merge-time hook (2026-12-14)

A merge hook that ran eslint and the engine factoring test on every merge was built and removed the
same day.

## Gate: older cargo test durations (before 2026-12-14)

`cargo test --workspace` was 3 to 4.5 minutes on an idle PC, 4 to 6 in a gate, before the optimised
test profile.

## Gate: the older-bullets note (2026-11-26)

The older bullets below that quote earlier rulings are history; where they say "full gate", read the
scoped gate, except for a release.

## Gate: how npm test runs, timings and checks (2026-11-27 to 2026-12-14)

- Pooled times before 2026-12-14: before, the wrapper imported the next files while a test awaited,
  and their import time was charged to that test (`dataServerEngineLink` recorded 67.8 s for 0.05 s
  of tests; `questPackData`'s two pack builds at import were charged elsewhere), so the order and the
  pool cut ran on wrong numbers.
- Isolated files: 68 of 723 files, 2026-11-27.
- Checked 2026-11-27: every pooled file in ONE process (reverse order), in 3 pools and in 4: all
  green, the same counts as isolated.
- Measured 2026-11-27 (16 logical cores, BelowNormal, the owner using the PC, so noisy): at
  10-wide 113/110/139 s before, 80/94/93 s after (`known-reds.sh`, 8 pools), 96 s with the
  4 pools kept; at 4-wide 181 s before, 132 s after (4 pools). Counts identical: tests 7877,
  pass 7873, fail 0, skipped 4.
- Measured 2026-12-14 (`known-reds.sh`, 10-wide, two other helpers' runs on the PC, CPU load
  noted before/after each run): before 195.9 s (32%/94%) and 142.6 s (99%/74%); after 78.5 s
  (15%/54%) and 118.6 s (8%/91%). The test list, every `✔`/`✖`/`﹣`/`▶` line by name, was
  identical in all runs: tests 11730, suites 3, pass 11725, fail 0, skipped 5. What changed:
  `pasteRoute` and `questPopup` read each picture once (`tests/popupLinesOnce.mts`): 104 to ~40 s
  and 41 to ~19 s; `shotScreenshots` split in three (`shotIcons`, `shotNameplate`, the text):
  103 s to ~48 + ~27 + ~26 s side by side; `gearEraKunarkLift` builds its 2 gear indexes once
  (49 to ~9 s); `questReviewRun` loads the corpus once (27 to ~13 s, import included); 6 pools.

## Gate: engine binary reuse measured (2026-11-27)

Measured 2026-11-27 (`engine-boots` alone, 16 cores, BelowNormal, warm sccache): a fresh tree that
copies 37 s wall (the copy and checks 0.4 s; 28 MB of `engine/target`); a fresh tree that builds 75 s
(cargo 41 s; 322 MB); a `.rs` comment edit in the copying tree rebuilt (cargo 37 s), and after the
revert the next run copied again. The fresh check costs about 70 ms per spec.

## Gate: make all the changes, then gate once (2026-10-21 to 2026-11-20)

- The owner's words: 2026-10-21: "why run it on every change, make all the changes, run it once";
  2026-10-23: "test at the end so we don't waste time waiting for agents to test"; said a third time
  2026-11-20: "don't waste time building and testing so often ... find a way to do that less often,
  perhaps at the end of a feature or multiple features".
- What went wrong on 2026-11-20: three helper briefs each told the helper to run the full gate, and
  a trunk whose tree was identical to the gated branch tree was run through the full suite twice
  more.
- **How the scoped gate began** (owner, 2026-11-20, for the feedback and analytics removal, with the
  game running: "lets skip a full test suite ... specialized testing for areas that these changes
  would actually affect ... sky quest calculations has nothing to do with removing analytics and
  feedback"). Said then for that one change; it became the standing rule on 2026-11-26 (first
  bullet of this section, RULES.md rule 11). `--test-concurrency=4` leaves cores for the game.

## Gate: why the workspace cargo run is kept for releases (2026-10-13)

Why the workspace run is kept for releases: 2026-10-13 it found two reds the npm gate had passed for
days, the module snapshot test (gaps-tab) and the pinned spell-category counts (catch_all x
local-data-refresh).

## Gate: known engine flake under the optimised profile (2026-12-14)

With the optimised test profile (2026-12-14) `combat`, `budget`, `perf_snapshot` and `live_surfaces`
passed 5 of 5 alone and 3 of 3 beside 16 BelowNormal busy loops (the old profile also 3 of 3 there);
under that load each ran faster than before (combat 6.6-8.4 -> 2.1-2.3 s, budget 14-15 -> 3.1 s,
live_surfaces 6-7.5 -> 1.8-2.6 s, perf_snapshot 16 -> 12 s).

## Gate: what belongs in e2e, the first pass (2026-11-27)

First pass 2026-11-27 (`e2e-trim`, 10 specs): BRANCH_NOTES.md, "Test hygiene: what e2e checks".

## Gate: the hidden-window frame trap measured (2026-11-27)

- Input call sites per spec tracked wall time at r=0.84, ~2.3 s each.
- Measured in the hidden main window: rAF 3 frames in 2 s before, 116 after; 10 `mouse.move`s
  10.0 s before, 25 ms after; a `hover` 3.0 s before, 12 ms after; a `click` 2.0 s before, 45 ms
  after; key presses and `evaluate` were always fast; idle CPU unchanged.
- Fixed that day in `character-sheet` (accepted the previous search's count), `sky-targets`
  (clicked another quest's Ignore before the search narrowed the list), `overlay-sync` (read a
  rebuilt overlay once).

## Gate: e2e times (2026-11-27)

- **e2e times, measured 2026-11-27** (73 specs, the frame fix, 3 at a time, longest first,
  16 logical cores, BelowNormal, the owner using the PC): 581.6 s wall (9.7 min), against 59 min `--serial`
  and about 14 min 4-wide before. Longest: gear 122.6 s (285.9 serial before), combat-dashboard
  101.9 (264.6), planner 66.4 (129.9), sky-recent-sort 49.5, overlay-sync 45.5, character-switch-storm
  43.1, tradeskills-log 41.1 (238.1), bis-sheet 40.8, text-size 37.8, character-switch 37.8,
  spell-card 36.2, sky-filters 34.5, respawn-timers 29.5, sky-targets 29.5, voice-alerts 28.4;
  leveling 25.9 (209.5). Times under load run up to 4x a spec's time alone (planner 14.9 s alone).
  68/73 green first time; flaky under load: overlay-sync, sky-targets (both fixed after),
  engine-boots (counts other specs' engines, below); red: sky-recent-sort (red on `main_community`
  too), character-sheet (fixed after). No engine missed its port announce at 3-wide. After the
  e2e trim the same day: 73 specs in 728.6 s with the game and the dev app open (BRANCH_NOTES.md,
  "Test hygiene: what e2e checks").

## Gate: reading an e2e run, the roster popover (2026-12-14)

Product note, fixed 2026-12-14: Escape now closes the roster popover, and the e2e closes it that way
(BRANCH_NOTES, "Damage meters: whose scope").

## Gate: known e2e reds and flakes, spec history (2026-08-17 to 2026-11-28)

- Everything else in this bullet is the history of each spec.
  `respawn-timers.e2e.mts` failed one step ("never claims the mob is standing there") on plain
  upstream main from 2026-08-17; green in both 2026-11-27 runs.
- History: `sky-recent-sort` was red on `main_community` and on the e2e-speed branch alike
  (2026-11-27: "a fresh install opens the Sky tab sorted by most recently looted — shown , stored
  null", a timeout); fixed 2026-11-28 (above).
- The `feedback` and `telemetry` specs, the runner's skip list and the first-run notice were removed
  2026-11-20; the measurements below that name them are history.
- Measured 2026-10-18 (full run on main_community, then serial, then the same specs on test.26):
  58/68 green; the 10 reds were identical on test.26. By design on the TEST build: `feedback`,
  `telemetry` (no analytics compiled in), `spells-gate` (the old gate forced open; since 2026-10-29
  the spec is `spells-area`, a presence spec, and is not skipped). Fixed that night
  (stale specs): `default-sound-pack`, `sky-recent-sort`, `plan`. Since 2026-10-18 the
  TEST-build three are skipped by the TEST build's e2e runner with the reason, and `overview`,
  `whats-new` (TEST build) and `voice-alerts` pass. `maps` was red until 2026-10-27: a real
  layout shift (the travel card above the row arriving late), fixed in the app, not the spec.
- Measured 2026-10-21 (main_community 4f9062d8 vs test.29, 4 in parallel): 61/65 green on both, no
  new reds. `voice-alerts` is red again on both (the telemetry notice covers the "custom" menu item
  in `customPhraseSteps.mts` `rewordFromTheRow`; the spec never dismisses it, as alert-dialog-focus
  does). `alert-dialog-focus`, `engine-boots` and `engine-absent` flake in parallel and pass alone
  (no `wmic` on this machine: `engineTable()` falls back to `tasklist`, and engines from specs
  running alongside count as new).
- Measured 2026-11-19 (main_community after the issue sweep, 4 in parallel; the reds again one at a
  time; then the same specs on that morning's trunk in a detached worktree): 61/66 green and no new
  red. `engine-boots` flaked in parallel and passed alone; `voice-alerts` is red as before.
  `combat-dashboard`, `copy` and `default-sound-pack` were red on both trees, each diagnosed and
  fixed the same day: four checks had gone stale after deliberate app changes (MUI 7 icons carry no
  `data-testid` in a production build; a spoken alert needs no sound pack, stale since the Bazaar
  alert; a pet's swings before its claim move to its row since 2026-10-28) and one was a real bug
  (the Combat header's second row was cut off at 125% text size in a narrow window, since the scope
  buttons of 2026-11-17).
- Measured 2026-11-19, evening (the trunk with the whole-app hunt's fixes and Reading log R1, run in
  the candidate branch's own worktree before the merge, 4 in parallel; the reds again one at a
  time): 62/66 green and no new red. `alert-dialog-focus`, `engine-boots` and `engine-absent` failed
  in parallel and passed alone (the two engine specs counted other specs' engines;
  alert-dialog-focus measured 1 suggestion row at 1280 px in parallel and 200 alone, so its
  "heaviest row" check read the wrong row). `voice-alerts` red as before. `copy` skipped its
  clipboard round trip again (locked workstation). `voice-alerts` was then fixed the same evening,
  in the spec: `customPhraseSteps.mts` answers the first-run notice before it opens the say picker
  (green alone, 118 s).

## Owner rulings: scraper code and data branches (until 2026-10-26)

(Until 2026-10-26 the code lived on `wiki-scraper-fixes` and the data on `local-data-refresh`.)

## Agent tooling traps: the scratch Playwright probe (2026-10-26 and 2026-11-27)

- Until 2026-11-27 the hidden probe window drew about one frame a second, so
  `requestAnimationFrame` barely fired and scroll events landed late.
- TRAP (2026-10-26, gone the same day): on a real log the app ran its own eqlwiki mob-lookup
  searches (7 in one probe). Since the owner's ruling (Owner rulings, "Wiki and network"), the app
  reads the wiki only on a Copy click.

## Agent tooling traps: NoWatch, new renderer against old main (2026-12-04 and 2026-12-08)

- 2026-12-04: the World map's new Consumables chip drew nothing for the owner: main (started 21:22,
  before the merge at 22:39) still served the old port table, with no potions and no `consumable`
  flag.
- Again 2026-12-08: an alias merge under `-NoWatch` hung the Quests overlay and crashed the Gaps
  overlay publisher (new renderer, old main).
