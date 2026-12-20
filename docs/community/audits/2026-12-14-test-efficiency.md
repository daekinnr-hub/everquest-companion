# Test and release efficiency audit, 2026-12-14

Read-only audit of `C:/git/everquest-companion` (tree `82ddb5b47`, merged the same hour as
`c62a4d839`; six cited lines were re-checked on `main_community` after the merge and had not moved).
No repo file was changed. Nothing was run except: six single unit files, alone, at low priority
(part C), and one cargo A/B of five engine test binaries in a scratch target folder (section 5).
Every "measured" figure is from today's four gate runs (`/tmp/release-gate-{KYAhn1,v0Kypt,MCO4Iz,HswAUb}`),
the last e2e `summary.json`, `eqc-unit-times.json`, git history, or the four quest-review transcripts.
Estimates are marked; where a figure could not be derived it says unknown.

## 1. The answer in short

1. **You are not over-testing, and almost nothing is a test for the test's sake.** A check costs 0.05
   to 0.1 s; 4,900 e2e checks and 11,730 unit tests are not where the time is. One unit file is worth
   deleting (`agentsDoc`); value checks in e2e are an upkeep matter worth under 5 s.
2. **The time is in five places, none of which is a check:**
   - waits that can never come true and fixed sleeps in e2e (about 85 s of certain dead waiting in
     four specs, about 80 s more of sleeps that can be conditions);
   - specs that fail under load and are run again alone, serially (9 to 124 s per gate today, mean 56 s);
   - one 65 s product wait inside `chat-archive`;
   - the cargo lane, which is test RUN time, not compile (237 s of running against 5 to 86 s of
     compiling), and runs its 104 test binaries one after another;
   - tests pinned to live wiki data: 12 of the 24 test commits on delta branches in six weeks only
     re-typed a number or a name.
3. **What it is worth.** The release gate is the e2e lane: 515 to 648 s today. The safe e2e fixes take
   about 2.3 minutes off a typical run and about 4 off a run where `gear` and the storm spec flake.
   At that point the unit-then-cargo lane (299 to 544 s today) is the longer one, so the cargo fix
   has to land with them. The red-delta rounds and the quest review's second pass are worth more
   minutes per release than the whole gate trim, but are less exactly measurable.

## 2. How the gate's wall is made (measured, three full runs today)

`wall = (sum of the 110 specs' seconds) / 3 + (alone-retries) + about 1 s`: predicted 600.1 / 514.6 /
646.9 s, measured 601.3 / 515.4 / 647.7 s. So:

- a second cut from a spec saves 0.33 s of wall; a second of retry saved is a full second;
- packing and longest-first are already as good as they get (the last 11 specs to finish were 3.3 to 5.1 s);
- the 13 slowest specs are 41% of the summed time; launches (about 3 s each, 142 of them) are about
  a quarter.

Lane ends in the same runs (seconds after start): typecheck+lint 28 to 87; unit 108 to 171; cargo
299 to 544 (it starts when unit ends); e2e 605 to 753.

## 3. Ranked findings

Minutes are per release gate unless the row says otherwise. "Certain" = the wait is provably waited
out on every run; "measured" = from a log; "est." = derived from counts.

| # | Finding | Evidence | Saved | What would no longer be caught | Do |
|---|---|---|---|---|---|
| 1 | Tests pinned to live wiki data go red on a delta for no bug | 13 of 43 delta merges since 11-01 needed test edits, 9 of the last 10; 12 of 24 such commits changed tests only (27 file edits). `wikiTextGroups.test.mts:106-128` re-typed 4 times, `crawlMark.test.mts:72` 3, `spellEra.test.mts:71` 3. 25 pins still exact today (part D, A2) | A red delta merged 3 to 47 min after its data commit against 1 to 4 clean (median 32 for the last 9, quest review included; the pin-only share is unknown). One engine pin found by the release gate cost a 15 min second gate on 12-14 | Nothing, if each becomes the invariant listed in D-A2. The other 12 commits fixed real reader bugs (thousands comma, "Reduces Hit Points"): the property-over-every-row censuses are KEPT | Convert: freeze the 17 named wiki pages into `tests/fixtures`, inline three-row corpora for rule tests, 8 one-line rewrites. Find the full list with one unit run against yesterday's data files (about 95 s) |
| 2 | Quest review: one thinking block for 8 pages, then a second pass | Transcripts: 408.8 of 519.2 s was one thinking turn (106,884 tokens); it hit the 128,000-token output cap and lost a Write; the re-read and re-judge were 495 of the run's 1,172 agent-seconds | Reader 8.7 to about 3.2 min with one page per agent (done in `853c30ceb`; est.). The second pass, 8.25 min, when the reader brief is complete. 12 s and a 259k-token re-send per oversized batch | Nothing found for these three. Lower effort or dropping `rules` from the work file are unmeasured: A/B first | Keep one page per agent; put the re-read's three sentences into READER.md; lower the reader `maxBytes` from 120,000 to about 45,000 to 50,000. Then measure `low` effort on the same 8 pages (part E) |
| 3 | Specs that fail under load and re-run alone | `engine-absent` failed in parallel 3 of 3 runs, `engine-boots` 2 of 3: no `wmic` on this PC, so `engineSteps.mts:107-122` falls back to `tasklist` and counts other specs' engines. `gear` (stale count accepted, `gear.e2e.mts:245-259`) and `character-switch-storm` flaked in 1 of 3 | 0.15 to 0.6 min every gate (engine pair); 1.5 min more on a gear+storm run. Mean over today's runs 56 s | Nothing: today the parallel verdict of the two engine specs is noise | Fix: attribute engines by parent pid (the app's own child pid, or a `Get-CimInstance` fallback in the harness); make `typeAndSettle` wait for the count to leave its old value (4 copies) |
| 4 | Four waits that can never succeed, waited out on every run | `character-switch-storm.e2e.mts:466-470` 30 s and `character-switch.e2e.mts:403-407` 20 s (need `fires` to rise; the specs' own comments say it cannot); `quests-crosslinks.e2e.mts:107` 20 s (no map packs staged, so the guarded check never runs); `combatSteps.mts:569` 15 s (options passed as `min`, `settle.mts:65`) | 85 spec-s certain = 0.5 min, plus 30 s on any run the storm is retried | Nothing. One dead check (the giver's pin ringed) starts running | Fix: four one-line changes |
| 5 | The cargo lane is run time, not compile, and runs 104 binaries in a row | Warm run KYAhn1: compile 5.15 s, lane 291 s, test time 236.9 s. Largest: engined unit tests 57 s, `pets_several_fixtures` 31 s, `module_snapshot` 25 s, `checkpoint_resume` 21 s, `perf_snapshot` 17 s | A/B today on the 7 heaviest binaries, idle PC: 107.1 s of test time at the present profile, 28.9 s at `opt-level = 1` (same tests, all green), for 48 s more compile on that subset. Est. 1 to 2 min off a warm cargo lane; about break-even on a cold one. It decides the gate's wall once e2e is under about 7.5 min, and it is the wall of a `--rerun` that carries e2e | Nothing (same tests). Risk: engined's timing tests (`combat`, `budget`, `perf_snapshot`) under more load | Speed up: section 5 |
| 6 | `chat-archive`: 65 s inside the app's own archive wait | `src/main/logArchive/engineBuckets.ts:132` (65 s limit), engine writes every 60th beat (`state.rs:77`); the run's own files show 68.9 s of a 72.8 s spec, for 8 checks | 60 spec-s = 0.33 min | The real 60 s cadence end to end (the wait rule is unit-tested in `logArchiveBuckets.test.mts`, the beat in `foldsink_tests.rs`) | Speed up: a duration read only under `EQ_E2E=1`. A product-code seam, so the owner decides |
| 7 | Fixed sleeps that can be conditions | bis-sheet 12.5 s (15 x 600 ms + 7 x 500 ms), table-fit 15.4 s, quests 5.5 s, overlay-sync about 10 s, and about 40 s in the other 97 specs (con-card 8.5, engine-absent 8, epic-keep 6, spell-sets 10.5, others) | about 80 spec-s = 0.45 min | Nothing if each waits on the condition named in parts A and B; the risk is judging a layout mid-move | Speed up |
| 8 | Unit suite: repeated OCR and repeated heavy builds; the times file misleads | `pasteRoute` 96.8 s alone, 55.0 s of it re-reading pictures already read; `shotScreenshots` 105.8 s in three independent groups; `buildQuestPack` (8 to 11 s) runs 8 times; `gearEraKunarkLift` builds the gear index 14 times for 2 states. `dataServerEngineLink` is recorded at 67.8 s and takes 0.05 s alone: the four pools (about 132 s each recorded) are now as long as the OCR pole | `npm test` 95 s to about 55 to 65 s (est., unmeasured). It runs up to 5 times per release (delta, delta gate, after the review, release gate, CI), 2 or 3 of them on the critical path | Nothing: no assertion changes | Speed up: memoize the read in `pasteRoute` and `questPopup`, split `shotScreenshots` in three, one `loadCorpus` per file, memoize `rowsOn`; first time each import in the pool wrapper so the pools can be re-cut |
| 9 | Work repeated per spec that no check reads | every spec re-runs `buildIfStale()` (0.27 s x 110, measured); 6 passing specs waited out the 3 s `dumpArtifacts` screenshot timeout (`appHarness.mts:609`); 49 PNGs per run, 14 of them at 750 ms fixed in `spellSetsSteps.mts`; con-card, leveling, toast, alert-banner call `showInactive()` unguarded | about 60 to 75 spec-s = 0.35 to 0.4 min, and no app window is drawn on the desktop during a gate (16 today) | Nothing: none of the pictures is asserted on; a spec run by hand still checks the build | Speed up: an env flag from the runner; pictures only with `EQ_E2E_SHOTS`; no PNG on a pass |
| 10 | `bosses-week` folds the owner's real log twice; `sky-filters` also launches on the real install | The spec prints 17.1 s + 10.8 s of 35.2 s; two of its checks printed "not separable on this run" | about 25 spec-s = 0.14 min (bosses-week); sky-filters unknown | Nothing: two skipped checks become real ones; the specs stop depending on the size of the live log | Convert to a staged fixture (medium work) |
| 11 | `bis-sheet` repeats one geometry property 69 times | 23 cards opened and closed at 3 widths (`bis-sheet.e2e.mts:243-262, 301`) where only the narrowest card (428 px at 1600) can fail; Hit my targets solved at all 7 widths for a bug reported at 1000 to 1100 px | 25 to 40 spec-s est. = 0.15 to 0.2 min | A name that fits a 428 px card but not a wider one; a sideways scroll in Hit my targets at 1600 px and up. The widths that caught bugs (2228, 1746, 2110, 2560) all stay | Speed up, after rows 3 to 7 |
| 12 | `tests/e2e` is in neither tsconfig | `eslint.config.mjs:36-39`; row 4's `settleCount` bug is a compile error `tsc` never saw; 278 `await settle...()` discard the result, so a timed-out wait is silent; `check()` prints no clock | 0 now; it is what found 15 s here and would turn every later trim from a guess into a list | - | Add elapsed seconds to each `check` line and a note when a settle times out; a `tsc --noEmit` over `tests/e2e` (whether it passes today is unknown) |
| 13 | Release flow: the gate waits for the bump | The stamp is by tree and `--rerun` treats `package.json` as "run every spec", so the 10 minute gate cannot start until the notes and bump are merged (SKILL.md 1.5) | up to the time the notes take to write (unknown; minutes) per release | A spec other than `whats-new` that depends on the version or the notes; mitigated by running those specs and all of unit after the bump | Consider: a `--carry-from <green tree>` when the only changes are the version line and `communityReleaseNotes.ts`. Owner's call |
| 14 | Twelve tiny same-fixture specs are mostly launch | 24 single-launch specs under 6 s sum to 113 s; floor 3.8 s (part B, table c) | 46 spec-s = 0.25 min | Per-feature isolation; a merged spec re-runs whole when it flakes, and retries are the dear seconds | Optional. Merge only the six listed clusters |
| 15 | Value checks through the UI that a unit test already pins | about 40 in `quests`, about 15 in `chat-tab`, a few in respawn-timers, character-sheet, mob-resists, loot-sort; `mob-drops-era.e2e.mts:73-75` pins wiki counts 18 and 7; nav-rail's "(beta)" count re-typed 2, 3, 4 | under 5 s of wall. The gain is upkeep: 66 of 124 tests-only commits since 11-01 touch only `tests/e2e` | Nothing where the named unit test stays (listed in parts A and B; one has none: write first) | Trim for upkeep when the spec is next touched; convert `mob-drops-era` to an invariant now |
| 16 | Tests for the test's sake | `agentsDoc.test.mts` (AGENTS.md is frozen by rule 14, so its word ceiling cannot be crossed); about 90 `assert.equal(CONSTANT, literal)` lines on defaults nobody else reads | 0 s | Nothing | Delete `agentsDoc`; stop adding the constant lines. Keep the 262 source-text tests (under 1 s; each was written with the fix it pins) and the storage-key pins |

Totals, e2e lane only (rows 3, 4, 6, 7, 9, 10): about 2.3 minutes of a typical 10 (to about 7.5 to
8), about 4 on a run where gear and the storm flake. Rows 11 and 14 add about 0.4. Below about 7.5
minutes the gate is bound by the unit-then-cargo lane unless row 5 lands.

## 4. The six questions, answered

1. **Useless tests.** None that cost time. 262 of 11,502 unit tests assert on source text; they sum to
   under a second and each of the 11 checked was written with the fix it pins: kept. No duplicate
   family was found (17 shared titles in 11,478; twins over different subjects). Delete
   `agentsDoc.test.mts`; stop adding constant restatements. One e2e check cannot fail
   (`quests.e2e.mts:233-249`, `hoverCard` with `opens = false` returns before the card's open delay)
   and one never runs (row 4, crosslinks): both are fixes, not cuts. Part D, section B.
2. **Over-testing.** Value checks exist in e2e (row 15) but cost seconds; the rule of 2026-11-27 is
   mostly kept. The ten slowest specs and why are part A; the waste in them is waiting, not checking:
   chat-archive (a 65 s product wait), bis-sheet (sleeps and 69 repeats), gear (a flake's timeouts),
   quests (162 checks, one 5.5 s sleep), character-switch and the storm (20 and 30 s dead waits),
   combat-dashboard (15 s dead wait), quests-crosslinks (20 s dead wait), bosses-week (the real log,
   twice), overlay-sync (20 s for a nudge to time out).
3. **Test-code efficiency.** Unit: part C (row 8). Engine: section 5 (row 5). Unit tests that start
   processes cost 25 recorded seconds in all and are by design; catalogs are not a cost (items.json
   parses in 65 ms).
4. **Live-data coupling.** Part D, section A: the 25 pins that remain, each with file:line, how many
   times a delta already re-typed it, and the invariant to assert instead.
5. **Release steps.** Section 6.
6. **Quest review speed.** Part E.

## 5. The engine tests (question 3, engine side)

### 5.1 The lane is test run time, not compile

`cargo test --workspace` builds 104 test binaries (fold 59 integration files + its lib, engined 14 +
its unit binary, eqlog 13 + lib, protocol-codegen 8, knowledge 3, protocol 3, parity 1; 1,783 tests)
and runs them one after another. From today's four cargo logs:

| Gate run | Compile (`Finished ... in`) | Summed test time | Cargo lane, unit end to cargo end |
|---|---|---|---|
| KYAhn1 (warm) | 5.15 s | 236.9 s | 291 s |
| MCO4Iz (fold, knowledge, engined, parity rebuilt) | 23.13 s | 196.3 s | 253 s |
| HswAUb (cold, 112 crates) | 86 s | 242.3 s | 373 s |
| v0Kypt (red: it stopped at the fold lib's failing data pin, 30 binaries in) | 26.97 s | 134.6 s | 170 s |

So 65 to 81% of the lane is tests running in an unoptimised build, plus about half a second of
process start for each of 104 binaries. By crate in the warm run: engined 129.1 s (its unit binary
54.1 s, 14 integration binaries 75.0 s), fold 91.6 s (59 integration binaries 86.0 s), eqlog 12.6 s,
the rest 3.7 s.

What the big ones do (per-test times from one run of the engined binaries today, idle PC):

- engined unit binary, 40.0 s idle, 54 to 57 s in a gate: its wall is its longest test. Three
  property loops over JSON in a debug build:
  `state_track::ledger_tests::the_ledger_read_back_is_the_whole_write_after_every_record_and_every_cut`
  37.8 s (`state_track_ledger_tests.rs:17`, 2 seeds x 120 rounds, each replaying and re-parsing the
  journal), `foldsink::tests::checkpoint::a_production_sink_resumes_exactly_with_knowledge_defines_and_seeds`
  31.9 s, `ingest::kept::tests::a_kept_key_never_holds_while_the_state_moves` 21.1 s. The other 250
  tests run on other threads and finish inside those.
- `fold/tests/pets_several_fixtures.rs`, 23.0 s idle, 31 s in a gate, 3 tests: folds every log under
  `tests/fixtures` three times (as written, moved to the eve of the Kunark launch, moved to the day
  after). A real property; it is slow only because the fold and the regex crate are unoptimised.
- `engined/tests/module_snapshot.rs` 11.7 s, `fold/tests/checkpoint_resume.rs` 13.2 s,
  `engined/tests/perf_snapshot.rs` 13.1 s (one test that fills a live ring; real time, not CPU).

### 5.2 Measured: the same binaries at three profile settings

One A/B today on an idle PC (the game and every test process closed), in a scratch target folder,
nothing in the repo changed: `cargo test --config ...` for the seven heaviest binaries. All tests
passed in all three. Script and logs: `scratchpad/cargo-ab.sh`, `cargo-ab.log`,
`cargo-ab-{base,depsopt,opt1}-engined.log`.

| Binary (tests) | Today's profile | Dependencies at `opt-level = 2` | `[profile.dev] opt-level = 1` |
|---|---|---|---|
| fold lib (927) | 2.53 s | 1.72 | 0.70 |
| fold `checkpoint_resume` (15) | 13.16 | 10.25 | 2.93 |
| fold `pets_several_fixtures` (3) | 22.96 | 8.51 | 5.09 |
| fold `stack_bounds` (2) | 3.62 | 2.27 | 0.67 |
| engined unit (253) | 40.02 | 31.63 | 6.82 |
| engined `module_snapshot` (5) | 11.71 | 6.36 | 1.75 |
| engined `perf_snapshot` (13) | 13.13 | 12.12 | 10.98 |
| Sum | 107.1 s | 72.9 s (-32%) | 28.9 s (-73%) |
| Build of this subset (fold, eqlog, knowledge, engined, 7 binaries) | 43 s | 51 s | 91 s |

Reading it:

- `opt-level = 1` keeps what a debug test build is for: `debug-assertions` and `overflow-checks`
  belong to the profile, not to the optimisation level, and `debug = "line-tables-only"` stays.
- The cost is compile time: 48 s more on this subset, cold. For the whole workspace the cold build
  (86 s today) would be roughly double (est.; not measured), which eats the saving on a cold run.
  The warm case is the common one: the delta gate keeps a persistent target folder, and a data
  change rebuilds only fold, knowledge, engined and parity (23 to 27 s today).
- Optimising only the dependencies costs nothing after the first build (sccache keeps them) and
  takes a third off. It is the no-regret half.
- Estimate for a warm gate: the seven binaries are about two thirds of the 237 s; at the measured
  ratios the summed test time falls to roughly 100 s, against 30 to 60 s more compile: 1 to 2
  minutes off the lane. Unknown until one full `cargo test --workspace` is timed both ways.

### 5.3 Recommendations, in order

1. **Dependencies optimised in the dev profile** (`[profile.dev.package."*"] opt-level = 2`):
   measured -32% test time on the heavy binaries, +8 s once. No test changes. Bug class lost: none.
2. **`[profile.dev] opt-level = 1`** as well, if one timed full run confirms the net gain:
   measured -73% on the heavy binaries. The `cargo clean --profile dev` after each release then
   costs more to rebuild (est. 1.5 minutes more, once per release, off the critical path when the
   delta gate's target is warm). Risk: a test whose assertion depends on debug-build timing; none
   among the 1,218 tests in the seven binaries run.
3. **Run the crates side by side** after one `cargo test --workspace --no-run`: engined (129 s) and
   fold (92 s) have no shared state, so the run would take the longer of the two instead of their
   sum, about 100 s less at today's profile. Risk: engined's live-meter and budget tests already
   fail when the machine is loaded (WORKFLOW.md, "Known engine flake"); try it after 1 and 2, when
   each crate is short, and only if the lane is still the pole.
4. **Not recommended: merging the 59 fold test files into one binary for speed.** Linking is not
   the cost (23 s rebuilds four crates and re-links all 104). It would cut disk (the 56 GB that the
   post-release clean exists for) and about 30 s of process starts, at the price of touching 59
   files. Worth it only for the disk.
5. **Nothing to cut.** No engine test was found that restates another; the three slow property
   loops are the kind of test the owner wants, and they take 6 s, 7 s and 4 s once optimised.

No dev-dependency or feature was found that slows the build: the only dev-dependency in the
workspace is `protocol` for `protocol-codegen`, there is no `build.rs`, and the heavy crates in the
tree (`typify`, `syn`, `schemars`) belong to `protocol-codegen` alone and come from sccache.

## 6. The release steps (question 5)

How many times each suite runs for one release that follows a delta whose quest overrides moved
(the case `wiki-delta.sh` stops for; 9 of the last 10 deltas needed test edits):

| Step | typecheck+lint | unit | cargo | e2e |
|---|---|---|---|---|
| `delta-gate.sh` on the data commit (background, beside the review) | 1 | 1 | 1 | 1 |
| `known-reds.sh` on the delta branch after the reds are cleared | | 1 | | |
| `release-gate.sh` on the trunk | 1 | 1 | 1 | 1 |
| `--rerun` after any red | 1 | 1 | if needed | all, unless only tests changed |
| CI on the tag | 1 | 1 | | |

Findings:

1. **Nothing in the list is a pure duplicate that sits on the critical path.** The delta gate runs
   beside the half-hour review; CI's checks run beside the build since today. Each repeats a check on
   a different tree or a clean machine. Keep them.
2. **The gate cannot start before the bump** (row 13). The notes and the version line change the
   tree, the stamp is by tree, and `--rerun` only carries e2e across docs and release tooling. A
   carry rule for "only `package.json`'s version and `src/shared/communityReleaseNotes.ts` changed"
   (run unit, typecheck, lint and the specs that read the version or the notes; carry the rest)
   would let the 10 minute gate run while the notes are written. Saving: unknown, bounded by the
   time the notes take. Risk: a version-dependent path no named spec covers.
3. **`delta-gate.sh` runs all 110 specs to find data reds.** It costs no wall, but it is 10 to 15
   minutes of three Electron apps, a debug cargo run and ten node processes on the PC during the
   review (a gate's own load produced the one unit flake of 12-14, `jsonChunkRead`'s 60 ms budget). The
   specs that pin live data are few (`quests`, `quests-crosslinks`, `mob-drops-era`, `nav-rail`,
   `loot-currencies`). Once row 1 and row 15's `mob-drops-era` are done, the delta gate's e2e lane
   has little left to find; whether to narrow it then is the owner's call. No change recommended now.
4. **Three small post-delta steps each take a worktree, a commit and a merge** (guides pull, the
   developer's route, the bump and notes). They are independent of each other and of the review;
   one work branch could carry all three and merge once. Saving: unknown, a few minutes of agent
   time per release; no check is lost.
5. **The procedure is written in three places** (RELEASING.md step 1, the release skill's 1.5,
   WORKFLOW.md "Gate") and they have drifted from the code: WORKFLOW.md says 723 unit files and
   7,877 tests (1,185 and 11,730 today), "the floor is OCR ... the run ends when `pasteRoute` does"
   (the pools are as long now, part C), and "about 70 ms per spec" for the freshness check (0.27 s
   measured). The brief for this audit also took the cargo lane to be "mostly the debug compile";
   it is about 80% test run time (section 5). Not a time cost by itself, but it points work at the
   wrong pole.
6. **Two standing instructions disagree on the delta before a release**: the release skill says once
   a day is enough (owner, 2026-11-29); a later standing note for release prep says to re-run it
   when the day's last delta is hours old (it is not in the repo docs). For the owner to settle; each extra delta is 2 to 10 minutes plus, 9 times in 10
   lately, a red-clearing round.
7. **`cargo clean --profile dev` after every release** (56 GB on 2026-11-27) makes the next cargo
   run compile cold: 86 s measured today against 5 to 27 s warm. The size comes from 104 statically
   linked test binaries per tree; merging the fold crate's 59 test files into one binary (section 5)
   shrinks both the disk and the reason for the clean. Unknown by how much.

## 7. Suggested order

1. Row 4 (four one-line fixes), row 3 (the engine attribution and `typeAndSettle`), row 9 (the env
   flag, no PNG on a pass): small, no check lost, about 1.5 minutes of a typical gate and up to 3.5
   of a bad one.
2. Row 12's timestamps on `check` lines, then one gate run: it turns rows 7, 10 and 11 from code
   reading into a measured list.
3. Row 5 (cargo), so the unit lane does not become the pole.
4. Row 1 (the pins), starting with the one unit run against yesterday's data to get the exact list.
5. Row 2's READER.md sentences and `maxBytes`; then the `low` effort A/B.
6. Rows 6, 7, 8, 10, 11 as time allows; rows 13 to 16 on the owner's word.

## 8. What this audit could not determine

- Per-step seconds inside a spec wherever the wait is a condition (the logs carry no clock).
- The `npm test` wall after the unit fixes (each pool's wall on an idle PC was not measured).
- How much of a red delta's roughly 30 minutes is pin-moving and how much is the quest review.
- The complete list of tests the next delta will break (a static grep gives only an upper bound of
  198 files; one run gives the list).
- What `low` reader effort does to accuracy; whether thinking falls when `rules` leaves the work file.
- Why `character-switch-storm` sees 4 module deltas under load, and why `sky-quests-min-window`
  takes 13 to 16.5 s for 4 checks.
- The CI runner's core count and its unit wall.

The five parts follow, as their authors wrote them (A: the 13 slowest specs; B: the e2e suite as a
whole; C: the unit suite; D: live-data coupling and useless tests; E: the quest review).


---

# PART A

# Part: the 13 slowest e2e specs, and exactly why each is slow

Source of the times: `C:/git/everquest-companion/tests/e2e/artifacts/2026-12-14T20-49-10-376Z/summary.json`
(110 specs, 3-wide, inside a `release-gate.sh` run, wall 647.7 s). Code read in the worktree
`c:/git/everquest-companion/.claude/worktrees/faster-release-1214` (line numbers are that tree's).
No test, build or app was run for this part.

**Limit of the evidence.** The spec output logs carry no per-step timestamps, so a per-step cost
is only "measured" where the wait is a fixed sleep, a timeout that is provably waited out to its
end, or a duration the spec prints itself (bosses-week prints its fold times; chat-archive's kept
file carries two clock readings). Everything else is marked "estimate" or "unknown".

**Wall saving** = spec seconds / 3 (3-wide), except the alone-retry of a flaky spec, which is
serial and costs its full time.

## Summary table

| # | Spec (s under load) | Why it is slow (the part that buys nothing) | Proposed change | Spec s saved | Wall s saved | What would no longer be caught |
|---|---|---|---|---|---|---|
| 1 | chat-archive (72.8) | ~65 s is the app's own `waitForEngineWrite` (up to 65 s for the engine's 60-beat write) inside `logArchiveRotate`; the spec has 8 checks | A seam read under `EQ_E2E=1` that shortens the settle (or lowers the engine's write beat) for this launch | ~60 (measured 68.9 s from dump write to archive kept) | ~20 | The real 60 s cadence end to end. The wait rule itself is unit-tested (`tests/logArchiveBuckets.test.mts`); the engine's beat is in `foldsink_tests.rs` |
| 2 | character-switch-storm (41.7; alone 40.7) | A `settle` whose predicate can never be true waits out its full 30 s on every run (line 468) | Predicate `t.toasts > base.toasts`, as its own `live2` (line 585) already does | 30 (certain) | 10, plus 30 on every run it is retried alone | Nothing: the check after it already counts toasts only |
| 3 | character-switch (42.1) | Same bug, mirrored: `live2` (line 405) waits out 20 s | Predicate `t.toasts > last.toasts`, as its own `live1` (line 334) | 20 (certain) | ~7 | Nothing |
| 4 | quests-crosslinks (39.3) | Waits out 20 s for `maps-surface`, which never draws because the launch stages no map packs (line 107); the guarded "pin ringed" check never runs | Launch with `{ maps: true }` (as world-map, table-fit do), or read the zone picker as the positive signal | ~20 (certain while no packs are staged) | ~6 | Nothing lost; one dead check starts running |
| 5 | combat-dashboard (41.1) | `settleCount(page, OFFER, { timeoutMs: 5_000 })` passes the options as `min`; `n >= {}` is never true and `opts` is empty, so it waits the default 15 s (combatSteps.mts:569) | Read the count once (the line above already did `settleStable`) | 15 (certain) | 5 | Nothing: the check is "count is 0" after a settled reading |
| 6 | gear (81.7 failing; 49.0 alone) | Flake: `typeAndSettle` accepts the previous search's count (two equal readings 120 ms apart), then two 15 s timeouts are waited out; the rest is 168 real checks over 2 launches, no sleeps | Fix `typeAndSettle` to wait for the count to leave the old value; (optional) drop card-content checks unit tests pin | ~30 in a failing pass; 0 to few in a green one | 49 (the alone retry) + ~10 on each run it flakes (1 of 3 full gates on 2026-12-14) | Nothing from the fix |
| 7 | bis-sheet (115.7) | `stepPacked`: 69 card open/close cycles (23 cards x 3 widths) for one property; 7 widths x (RANGE open + Hit my targets + clear); 15 x 600 ms + 7 x 500 ms fixed sleeps = 12.5 s | Names loop at the narrowest card only; Hit my targets at the narrow widths only; sleeps to conditions | 12.5 certain from sleeps; 25 to 40 estimated in all | 8 to 13 | A name that fits a 428 px card but not a wider one (not possible in the same layout); a sideways scroll in Hit my targets at 1600 px and wider |
| 8 | bosses-week (35.2) | 27.9 s is the engine folding the owner's REAL log twice (the spec prints 17.1 s and 10.8 s); two of its checks print "not separable on this run" | Stage a fixture log and junction only the game UI files the portraits need | ~25 (measured) | ~8 | Nothing by design; today's run already skips two assertions because the real log lacks the case |
| 9 | quests (62.9) | 32 steps, 162 checks, 2 launches; a fixed 5.5 s sleep for a rule a unit test pins; ~40 checks read quest content (values) | Drop the 5.5 s negative; move the content checks to the unit tests that already pin them | 5.5 certain; rest unknown | ~2 certain | The hook failing to drop a pending hide on untick (the rule is `tests/questsHide.test.mts:52`) |
| 10 | table-fit (29.2) | 15.4 s of fixed sleeps (22 x 500 ms, 4 x 800 ms, 2 x 600 ms); 3 s screenshot timeout on a passing dump | Settle on the root's box instead of sleeping; no PNG on pass | ~10 to 13 | ~4 | Nothing if the settle reads the drawn box; risk is judging a layout mid-move |
| 11 | overlay-sync (34.1) | ~20 s waiting for the pet nudge to time out (55 s window, line stamped 35 s back); 3 launches | Stamp the summon 45 s back | ~10 | ~3 | Nothing; a little less margin for the "shown" read under load |
| 12 | leveling (26.2) | 7 unconditional pictures (two of them SHOW the app window on the desktop), a 3 s screenshot timeout on the passing dump, a 1.5 s profiler settle | Pictures only with `EQ_E2E_SHOTS`; no PNG on pass | ~5 to 8 estimated (3 certain) | ~2 | Nothing asserted reads the pictures |
| 13 | world-map (28.8) | Nothing wasted found: 52 wiring checks, 2 launches, 4 map underlays, one 300 ms sleep | Keep | 0 | 0 | n/a |

Certain or measured: about 210 spec-seconds (rows 1 to 5, 8, the fixed sleeps of 7, 9, 10), which
is about 70 s of wall at 3-wide. With the estimates: about 240 to 270 spec-seconds, 80 to 90 s of
wall. On a run where gear and the storm flake, their alone-retries add 49.0 + 40.7 s of serial
wall today; fixing rows 2 and 6 removes that (the storm's retry would cost ~11 s, gear's none).

## Two findings that reach past these specs

- **tests/e2e is not type-checked.** `tsconfig.node.json` includes `src/main`, `src/preload`,
  `src/shared`, `scripts` and the vite config; `eslint.config.mjs:36` says tests are in neither
  tsconfig. Row 5's bug (`{ timeoutMs }` passed where `min: number` is declared,
  `settle.mts:65`) is a compile error the gate never sees. A `tsc --noEmit` over `tests/e2e`
  would have caught it; whether the tree passes one today is unknown (not run).
- **A passing spec still pays for a failure picture.** `dumpArtifacts` (appHarness.mts:589-612)
  ends with `page.screenshot(..., timeout: 3_000)`. 19 specs call it on a PASS; in this run 6
  passing specs waited the full 3 s and printed "screenshot unavailable" (leveling, loot-window,
  mob-drops-era, pets-tab, plan, table-fit): 18 spec-seconds, about 6 s of wall, for a file
  nobody reads on a pass. WORKFLOW.md already says `page.screenshot` "is never used".

## Per-spec details

### 1. chat-archive, 72.8 s for 8 checks

- Two launches on `e2e-copy.log` (97,824 bytes): the fold is not the cost.
- The first launch calls `eq.logArchiveRotate()` (chat-archive.e2e.mts:41). In the app that is
  `rotateAttachedLog` (src/main/logArchive/actions.ts:437-441): `await buckets.settle()` before
  the capture. `settle` is `waitForEngineWrite(userData, WAIT)` with `limitMs = 65_000`
  (engineBuckets.ts:132, 175-178): it polls once a second for a write of `resist-ledger.json` or
  `message-overlay.json` newer than the click. The engine writes them every 60th one-second beat
  (`WRITE_EVERY_BEATS = 60`, engine/crates/engined/src/state.rs:77; `TICK_EVERY` 1 s,
  ingest.rs:70). So the spec sits through most of a minute.
- Measured in the run's own output: the kept `storages.json` has `inventoryFile.mtimeMs`
  1797281455196 (the dump the spec writes before launch 1) and `keptAt` 1797281524048 (written
  as the archive finishes): 68.9 s apart, of a 72.8 s spec. Everything after the archive (second
  launch, three picker reads, three file checks) took about 4 s.
- Change: a duration the test harness can shorten, read only under `EQ_E2E=1` like the other
  seams in src/main (`EQ_ENGINE_BIN`, e2e.ts). The rule ("wait for this attach's write, at most
  65 s; none means the files already hold it") stays unit-tested with injected clocks in
  `tests/logArchiveBuckets.test.mts`.
- Not a cut of any check. History: two commits, both 2026-12-06 (the feature); no fix commit.
- Also: line 91 `await page.screenshot({ path: 'test-results/chat-archive.png' })` is unbounded
  (Playwright's default 30 s), writes into the working directory and nothing reads it. Its cost
  in this run is unknown (under 4 s by the arithmetic above). Remove it.
- Aside for the owner, not a test matter: a player's own Archive click waits the same way, up to
  65 s.

### 2. character-switch-storm, 41.7 s (alone 40.7 s), flaky under load

- One launch, `e2e-toast.log` (489 bytes), both logs padded with 250,000 lines (line 94).
- **30 s waited out, every run** (lines 466-470):
  `settle(() => tally(...), (t) => t.fires > base.fires && t.toasts > base.toasts, { timeoutMs: 30_000 })`.
  `fires` cannot rise: the comment right under it (lines 471-475) says the engine's ring cannot
  record this alert, and every output line reads "0 alert fire(s) {} · 1 card(s)". The check that
  follows counts toasts only. The same spec's `live2` (line 585) already uses the toast-only
  predicate; this one was missed.
- Other fixed waits: `sleep(ALERT_COOLDOWN_MS + 500)` = 2.5 s (line 478), a stated product
  cooldown; three `settleStable(stable: 4, pollMs: 200)` at about 0.6 s each.
- The storm itself is 1.66 s ("settled in 1662ms"). The log says "no pick was preempted in this
  run - nothing to measure" and the spec's own comments (lines 508-524) say preemption can no
  longer be observed from here since the fold moved to the engine.
- **Why it fails under load:** "ZERO module deltas reached the renderer across the whole storm -
  4 at the last reply · peak 4 while folding" (first attempt), 0 alone. The check asserts that no
  engine push lands in a 1.6 s window while eight attaches re-fold 250,000-line logs. WORKFLOW.md
  already records it as open: "fails about 3 runs in 5 even alone ... a flake of the spec or a
  standing defect, not a regression". What produces the 4 deltas could not be determined from
  the artifacts (the dump has no timestamps).
- Keep the spec: its header ties it to a real owner report (rapid switching played random alerts,
  2026-08-23) and the celebration checks still guard that.
- Saving: 30 s per run (10 s wall); when it is retried alone, another 30 s of serial wall.

### 3. character-switch, 42.1 s for 13 checks

- One launch, `e2e-toast.log`, Primitive's log padded with 400,000 lines (line 89).
- **20 s waited out, every run** (lines 403-407):
  `(t) => t.fires > last.fires && t.toasts > last.toasts`, `timeoutMs: 20_000`. The spec's own
  block comment "THE FIRE COUNT IS NOT ASSERTABLE ANY MORE" (lines 108-124) explains why `fires`
  stays 0, and `live1` (line 334) was changed to toasts only. `live2` was missed. Output: "a live
  kill AFTER four character switches still celebrates exactly once - 0 alert fire(s) {} · 1 toast
  card(s)".
- The rest: 2.5 s stated cooldown (line 348), five `settleStable` readings, two re-attaches of a
  400,000-line log (each waits for a non-null `kills` snapshot). How long those folds take is
  unknown; the padding's stated purpose (outlive the in-process heartbeat) is gone by the spec's
  own note at lines 91-95, which keeps it "so the engine's attach takes real time".
- This spec and the storm share fixture, staging, the control kill and the toast counter. One
  launch could run both; saving one boot plus one control kill and cooldown, roughly 6 to 8 s
  (estimate).

### 4. quests-crosslinks, 39.3 s for 55 checks

- One launch (`launchOnFixture(log, { userData })`, line 299): no `maps: true`.
- `stepNpcMap` (lines 98-112): after Show on map,
  `settle(() => countOf(page, '[data-testid="maps-surface"]'), (n) => n === 1, { timeoutMs: 20_000 })`.
  With no map packs staged the surface never draws, the settle runs its 20 s, and the spec prints
  "note no map is installed for the giver's zone: the ring was not checked". That note is in this
  run's output. So 20 s buys a check that does not run.
- `logFixture.mts:83-94` junctions the real install's `maps` folder when `{ maps: true }` is
  passed (world-map and table-fit use it). With it, the surface draws and the "giver's pin
  ringed" check runs. On a machine with no install the note branch remains; make that branch read
  the zone picker (a positive signal) instead of waiting 20 s.
- The other 54 checks are tab-to-tab doors (Factions, Maps, Mobs, Loot, history keys): wiring,
  no sleeps. Keep.

### 5. combat-dashboard, 41.1 s for 269 checks

- One launch, `e2e-combat.log` (233 KB). No fixed sleeps. Trimmed once already (2026-11-27,
  39.6 s alone then).
- **15 s waited out, every run:** combatSteps.mts:567-570,
  `(await settleCount(page, OFFER, { timeoutMs: 5_000 })) === 0`. The signature is
  `settleCount(page, sel, min = 1, opts = {})` (settle.mts:65). The options object lands in
  `min`; `n >= {}` is always false; `opts` is `{}`, so the default 15,000 ms runs out and the
  count (0) is returned. The author meant at most 5 s; the line above it has already waited for a
  stable reading, so a plain `countOf` is enough.
- `stepScriptedPull` first waits for the fixture's open fight to close (`timeoutMs: 90_000`,
  `pollMs: 500`, combatSteps.mts:331-334). How long that takes in a passing run is unknown.
- 65 of the 269 checks are `checkHeader`/`checkGrid` geometry in 5 states (13 checks x 5): they
  are `evaluate` reads, cheap, and they are real-window properties. Keep.

### 6. gear, 81.7 s failing in parallel, 49.0 s alone, 168 checks

- Two launches on `e2e-planner.log` (489 bytes) with the inventory dump. No `sleep` or
  `waitForTimeout` in the spec or its nine step files. The table is 7,048 rows (windowed).
- **Why it fails under load.** First attempt: "FAIL Owned or looted narrows the corpus ... - 1
  in era -> 75 owned or looted"; alone: "7048 in era -> 75". `stepOwnedFilter` (gear.e2e.mts:388)
  starts with `const all = await typeAndSettle(page, SEARCH, '')`. `typeAndSettle` (lines
  245-259) returns as soon as two readings 120 ms apart are equal. The previous step left the
  search on one looted item (1 row); under load the deferred filter had not re-run within 120 ms,
  so it accepted the stale 1. Then `shown < all` can never hold (15 s waited out, line 390) and
  the closing `until(... shown === all, 15_000)` (line 419) holds at once or waits again. This is
  the trap WORKFLOW.md names ("wait on the condition, never on the action"; the same fix was made
  in `character-sheet` on 2026-11-27).
- The helper exists four times (gear.e2e.mts, gearColumnSteps.mts, gearEffectiveHpSteps.mts,
  gearReviewSteps.mts; 18 call sites), so the same race can surface in any of them.
- Fix: make `typeAndSettle` wait for the count to differ from the count before the fill when the
  value changed (or expose the applied query on the count element and wait for that).
- The 81.7 s is not a load penalty: 81.7 - 30 s of timeouts waited out in the failing path is
  about the 49.0 s it takes alone.
- Value checks unit tests already pin (candidates, small saving, each still needs its hover for
  the "card is inside the window" geometry, which stays): the card's composition for a
  two-hander, a ring, an either-hand item ("ONE table against both hands", "a caption per place",
  "Both hands row right under Ratio", "(amplified)") are `tests/gearCompareText.test.mts` lines
  62, 90, 147, 195, 214, 222. Saving unknown and small; not worth doing before the flake fix.

### 7. bis-sheet, 115.7 s for 289 checks (40.8 s on 2026-11-27, before 2026-12-12)

- Two launches on `e2e-planner.log` with the inventory dump, plus one `page.reload()`.
- The growth is `stepPacked` and its neighbours, added 2026-12-12 to 2026-12-14 for layout bugs
  the owner reported (commits c8f371134, 98b4618fa, 33807ea97, 2289ed0ce). These are geometry
  checks that need a real window; the question is only repetition.
- **Fixed sleeps, certain 12.5 s:** `resize()` ends with `waitForTimeout(600)` (line 205) and is
  called 15 times (4 + 7 widths, 2560, 1280, 1000, restore); `waitForTimeout(500)` after each
  mode switch back (line 332), 7 times. `gearCompareSteps.resizeTo` already waits on the
  viewport instead; the 500 ms can wait on `picks === byTier`.
- **69 open/close cycles for one property.** `expectNamesInEveryCard` (lines 243-262) opens and
  closes each of 23 cards at 1280, 1600 and 2228 px (line 301). The log shows the card is 544,
  428 and 492 px wide at those widths, the least card width 370 px, the widest name 216 px. The
  property ("every item name sits on one line beside its buttons") can only fail at the narrowest
  card; 1600 px (428 px cards) is the binding case. Dropping the other two widths removes 46
  cycles. Each cycle is a scroll, two clicks, two settles and one measure: about 0.3 to 0.5 s
  (estimate from the documented 45 ms click and the 120 ms settle poll), so 14 to 23 s.
- **Hit my targets at every width.** The second loop (lines 303-333) runs at 7 widths; at each it
  switches to Hit my targets, picks Max everything, waits for the solve, checks sideways scroll,
  clears and switches back. The comment gives the bug as "shifted the whole page at 1000-1100
  px". Keeping that leg at 1000 and 1280 px and the plain and RANGE-open scroll checks at all 7
  (the 1746, 1920, 2110 and 2228 px entries each answer a reported window) drops 5 solves. Cost
  per solve unknown.
- Value checks: few. "Max everything says how many of the 8 it reaches" and "a target no gear
  reaches says the most possible" read the aims summary; `tests/bisAims.test.mts` pins the
  numbers. They are one check each and prove the switch reaches the sheet; keep.
- Nothing proposed here removes a check that caught a bug: the widths that did (2228, 1746,
  2110, the 2560 shrink) all stay.

### 8. bosses-week, 35.2 s for 55 checks

- Two launches with `launchOnRealInstall` (lines 662, 684): the machine's real EQ install and the
  owner's real log, no fixture. The spec prints "launch 1: the engine folded the real log and is
  serving - 17.1s" and "launch 2: ... 10.8s": 27.9 of 35.2 s.
- The stated reason is the portrait check, which needs the game's UI files (lines 59-60, 474-520).
- Costs beyond time: the duration follows the size of the owner's live log (it was 52.5 s a fold,
  145.5 s in all, in the spec's own header); two checks in this run print notes instead of
  asserting ("this week's locks and the whole kill history are the same size (16), so the
  all-time/this-week split is not separable on this run"; "by-loadout: nothing on this log is
  currently gated"); it cannot run on a machine without the game.
- Change: stage a fixture log with known kills and junction the install's UI folder the way
  `{ maps: true }` junctions maps. Both notes become real checks. Medium work.

### 9. quests, 62.9 s for 162 checks

- Two launches on `e2e-copy.log`; 32 step functions in the first launch across 12 helper files.
  No `waitForTimeout`; settles throughout.
- **Fixed 5.5 s sleep** (line 293) for "unticked within the wait, the step stays". The rule is
  `tests/questsHide.test.mts:52` ('unticked within the wait it stays; a wait already over does
  not hold back steps that left'). The check before it (lines 284-287) already waits the app's
  4 s `QUEST_HIDE_DELAY_MS` and proves the hook's timer fires. Added with the feature
  (cc3f1fe56, 2026-12-02); no later commit shows it catching a bug.
- **A check that cannot fail:** `hoverCard(page, gate, false)` (lines 233-238, used at 249).
  With `opens = false` the settle's predicate is "no card", which is true at the first read, so
  it returns before the card's 250 ms open delay. "a node naming no item ... opens no item card"
  passes whether or not a card would open. Not a time cost; it needs a wait for a stable reading
  to mean anything.
- **Value checks under a "WIRING ONLY" header.** About 40 of the 162 read quest content from the
  committed wiki data. Each already has a unit test over the function:
  - Level header order "1,1,1.. / 55,51,.." and "Monk Epic Quest row names ... Celestial Fists":
    `tests/questsBrowseSort.test.mts`.
  - "one Deepwater Knights gate", gate hover and panel: `tests/questGateFaction.test.mts`.
  - Miragul kill, Robe and Head, "Spawn first", "Spawns: Miragul": `tests/questsMultiYield.test.mts`,
    `tests/questsFocus.test.mts`, `tests/questsSpawn.test.mts`.
  - "misspelt item's node keeps its key" (Scouts Cape): `tests/questPackSpelling.test.mts`.
  - "Spell: True North": `tests/scrollSpell.test.mts`.
  - "a long receipt shows the first 10, then Show all N": `tests/questsPlanFold.test.mts`.
  - "{{Delete}} page hidden / shown": `tests/questsWikiDeleted.test.mts`.
  - "at most five droppers, then N more sources": no unit test found by that wording: write
    first.
  These also name live wiki pages (The Fiery Avenger, Zimel's Blades, Scouts Cape Quest, Sentry
  Xyrin Quest, Magician Epic Quest), so a wiki delta can turn them red with no app bug. Seconds
  saved by moving them: unknown (each is a quest-page open plus reads).

### 10. table-fit, 29.2 s for 54 checks

- One launch (`e2e-planner.log`, maps, inventory), 7 screens at 2 widths.
- All fixed: `resize` sleeps 600 ms (line 34) x 2; `judge` starts with `sleep(500)` (line 55) and
  runs 11 times per width (gear 2, loot 1, aa 1, gaps 2, pets 2, maps 1, bosses 2) = 22 x 0.5 =
  11 s; `gaps` sleeps 800 ms per domain (line 135) x 4 = 3.2 s. Total 15.4 s.
- Its passing dump then waits the 3 s screenshot timeout ("screenshot unavailable" in this run).
- Change: `settleStable` on the judged root's bounding box (two or three 120 ms polls) in place
  of each sleep. Estimated saving 10 to 13 s plus the 3 s.
- The spec exists because of a visual review that found cut text at 1000 px (owner, 2026-12-12);
  both widths stay.

### 11. overlay-sync, 34.1 s for 126 checks

- Three launches on `e2e-overlay.log` (129 KB): one to leave an overlay open, the main one, and a
  third with `EQ_DISABLE_GPU=1` to prove the switch reaches Chromium.
- `stepPetNudge` (overlayPetNudgeSteps.mts:83-106) appends a summon stamped 35 s back
  (`BACKDATE_MS = 35_000`, line 48) into the engine's 55 s nudge window, then waits for the nudge
  to leave by itself (`settleGone(..., 45_000)`, line 104): about 20 s by the spec's own comment
  ("gone about twenty seconds from now", line 46).
- Change: stamp it 45 s back (still past the 10 s grace): about 10 s saved. Less margin for the
  "nudge is shown" read (its settle allows 20 s but the nudge would live only ~10 s); under heavy
  load that could flake, so 45 s rather than 50.
- The safe-mode launch is its own subject and costs one boot; keep.

### 12. leveling, 26.2 s for 200 checks

- One launch on `e2e-leveling.log` (50 KB). About 0.13 s a check; no single large wait.
- Pictures taken on every run, none asserted on: `stepChartShots` (leveling.e2e.mts:664;
  curveSteps.mts:484-497 waits 300 + 200 ms and captures twice per shot, 3 shots, and all 3 fell
  back to HTML in this run), `shootUnlockPanel` (line 715) and `shootBestSpells` (line 718), two
  element screenshots each with a 20 s timeout. The last two call `w.showInactive()`
  (unlockRowSteps.mts:167, bestSpellsSteps.mts:518): **the test shows the app's main window on
  the owner's desktop** while it takes them. bis-sheet and quests gate the same kind of picture
  behind `EQ_E2E_SHOTS`.
- The passing dump waits the 3 s screenshot timeout (in this run's output).
- `dragPerfSteps.mts:148` sleeps 1.5 s inside a profiler window for a cost it only notes.
- Saving: 3 s certain (the dump), 5 to 8 s estimated with the pictures behind `EQ_E2E_SHOTS`.

### 13. world-map, 28.8 s for 52 checks

- Two launches (`maps: true`, a staged spellbook and bind line). One 300 ms sleep. Every wait is
  a positive condition. The four underlay styles are four different image files, so they are not
  the same state repeated. Nothing to cut was found; per-step time unknown.

## What could not be determined

- Per-step seconds anywhere the wait is a condition (no timestamps in the logs, and no test was
  run): the split of gear's 49 s, quests' 57 s, bis-sheet's remaining ~100 s, the cost of one
  Hit my targets solve, and how long the 400,000 and 250,000-line re-folds take in the two switch
  specs.
- What pushes the 4 module deltas that fail the storm's "ZERO module deltas" check under load.
- How long `stepScriptedPull`'s wait for the fixture's open fight (cap 90 s) takes in a pass.
- Whether `tests/e2e` passes `tsc` today.
- Whether the longest specs carry a first-wave penalty from the gate's unit, cargo and lint lanes
  starting beside them: gear's numbers show none once its failure timeouts are subtracted;
  bis-sheet and chat-archive have no alone time to compare.


---

# PART B

# E2E suite as a whole (breadth part)

Scope: the harness, the runner and the 97 specs outside the 13 slowest (those 13 are another part).
Nothing was run. Evidence is code in `tests/e2e/` (worktree `faster-release-1214`), the last full
run's `summary.json` and per-spec `output.log`
(`C:/git/everquest-companion/tests/e2e/artifacts/2026-12-14T20-49-10-376Z/`), and the e2e logs of
today's three full gate runs (`/tmp/release-gate-{KYAhn1,v0Kypt,MCO4Iz}/e2e.log`).

## The one formula that explains the e2e wall

In all three full runs today: **wall = (sum of spec seconds) / 3 + (alone-retries) + about 1 s**.

| Run | Sum of 110 specs | Sum / 3 | Alone-retries | Predicted | Measured wall |
|---|---|---|---|---|---|
| KYAhn1 (11:08) | 1695.3 s | 565.1 | 35.0 (engine-boots 25.7, engine-absent 9.3) | 600.1 | 601.3 |
| v0Kypt (11:47) | 1515.6 s | 505.2 | 9.4 (engine-absent) | 514.6 | 515.4 |
| MCO4Iz (12:01) | 1568.6 s | 522.9 | 124.0 (gear 49.0, storm 40.7, engine-boots 24.9, engine-absent 9.4) | 646.9 | 647.7 |

So: the packing is already perfect (no idle worker, no long spec left running alone at the end),
the build step costs about 1 s, and there are only two ways to cut the wall: lower the summed spec
seconds (each second saved = 0.33 s of wall) or remove retries (each second saved = 1 s of wall).
**Retries are worth three times as much per second as anything else.**

Where the summed 1568.6 s is (last run):

| Part | Seconds | Share |
|---|---|---|
| The 13 slowest specs (other part) | 650.8 | 41% |
| The other 97 specs | 917.8 | 59% |
| ...of which launching and closing the app (122 launches x about 3 s, plus 97 node processes x about 0.8 s) | about 440 | about 48% of the 97 |

The 97 specs hold about 3,900 of the run's 4,900 checks. A check costs 0.05 to 0.1 s
(tradeskills-log: 150 checks in 16.3 s; respawn-timers: 132 in 11.0 s; loot-append: 165 in 14.7 s).
**Checks are cheap; launches, fixed waits and retries are what cost.**

## Ranked findings (this part only)

Wall saving = summed seconds / 3, except retries (1:1). "Typical" = a run where only the two
engine specs flake (2 of 3 runs today).

| # | Finding | Evidence | Wall saved per gate | What would no longer be caught | Recommendation |
|---|---|---|---|---|---|
| 1 | `engine-absent` and `engine-boots` fail in parallel almost every run and are re-run alone | 3 of 3 and 2 of 3 runs today; `engineSteps.mts:107-122` falls back to `tasklist` (no `wmic` on this PC), so every other spec's `engined.exe` counts as "ours" | 9 to 35 s (retries 9.4 + 25) | Nothing. Today the parallel result is noise; the fix makes it real | Speed up: fix the process attribution (below) |
| 2 | `engine-boots` repeats `engine-absent`'s whole claim with a second launch and 9.5 s of sleep | `engine-boots.e2e.mts:398-427` (`stepAbsence`) vs `engine-absent.e2e.mts:172-192`, same fixture, same cwd trick, same check | 4 s, plus 13 s more whenever engine-boots is retried | Nothing: the duplicate goes, `engine-absent` keeps the claim (add its "silent on the way out" line there) | Delete the duplicate step |
| 3 | Per-spec build freshness check, 110 times | every spec calls `buildIfStale()` after the runner already did: about 0.27 s each (measured here: 85 ms to hash 56 MB of engine inputs + binary, 185 to 280 ms to stat 2,713 entries under `src/`) | about 10 s | Nothing inside one runner invocation (a spec run by hand still checks) | Speed up: runner sets an env flag, specs skip |
| 4 | Fixed sleeps that could be conditions | table below: about 40 s summed in the 97 specs | about 13 s | Nothing if each is replaced by the condition named below | Speed up |
| 5 | Pictures nobody asserts on, taken on every run, some by SHOWING a window | 49 PNGs per run; `spellSetsSteps.mts:31-52` (14 shots x 750 ms fixed); `con-card`, `leveling`, `toast`, `alert-banner` call `showInactive()` unguarded | 4 to 8 s, and no window flashes over the game during a gate | Nothing (each says "best effort, never a check") | Gate behind `EQ_E2E_SHOTS`, as 20 other specs already do |
| 6 | 12 tiny specs that are mostly launch | 24 single-launch specs under 6 s sum to 113 s; floor is about 3.8 s each | about 15 s for the 12 merges listed | Per-feature isolation and a small spec name on a failure; "fresh install" checks must run first | Merge only the listed clusters; optional |
| 7 | `sky-quests-min-window`: 13 to 16.5 s for 4 checks | consistent across 3 runs; the floor is 3.8 s; `resizeTo` (`:79-91`) discards a 10 s settle on `window.outerWidth` | about 3 s (suspected, not proven) | Nothing | Speed up; needs one timed run to confirm |
| 8 | No timestamps on check lines; a timed-out `settle` is silent | `appHarness.mts:60-67`; 278 `await settle...(` statements discard the result | 0 directly; makes every later trim measurable | - | Add elapsed seconds to `check()` and a note when a settle times out |
| 9 | 16+ specs each pay a second launch to prove one preference survives a restart | list below | up to 16 s | Feature-by-feature isolation of the restart check | Keep (legitimate wiring by the 2026-11-27 rule); consolidate only if wall matters more than isolation |
| 10 | Value checks through the UI that unit tests already pin | table below (chat-tab, respawn-timers, character-sheet, mob-resists, loot-sort) | under 5 s in total | Nothing where the named unit test stays | Trim for upkeep, not for speed |
| 11 | `mob-drops-era` pins wiki counts (`LISTED = 18`, `OUT_OF_ERA = 7`) | `mob-drops-era.e2e.mts:73-75`; the same split is pinned by `tests/mobDropEra.test.mts` | 0 per run; avoids a red 10-minute lane after a wiki edit to Cazic Thule | Nothing (assert shown + folded = total, folded > 0) | Convert to an invariant |
| 12 | `sky-filters` launches on the PC's real EQ install, not a fixture | `sky-filters.e2e.mts:180, 616, 654` (`launchApp({ userData })`, no `installDir`) | unknown (each launch starts an engine fold of the owner's whole log beside the other specs) | Nothing: the Sky list comes from committed data | Use `launchOnFixture('e2e-copy.log', { userData })` |

Realistic total for this part: about 45 to 60 s of wall on a typical run (items 1 to 5, 7), up to
about 75 s with the merges; and it removes 34 of the 124 retry seconds of the worst run.

## (a) What one launch costs

Read: `appWindow.mts launchApp` (326-409), `logFixture.mts launchOnFixture` (412-471),
`engineSteps.mts settleServing` (363-377), `appWindow.mts removeUserData` (150-164), `build.mts`.

- Derived floor, from the last run: the leanest one-launch specs take 3.3 to 4.5 s
  (`settings-recovery-notice` 3.3, `copy` 3.4, `loot-zone` 3.9, `stat-line-overlay` 4.0); the
  leanest two-launch specs take 5.9 to 6.8 s (`default-sound-pack` 5.9, `loadout-override` 6.3,
  `colorblind` 6.4, `combat-drill` 6.5, `self-meter-name` 6.6, `bosses-hide` 6.8). So one extra
  launch is about 2.5 to 3 s under 3-wide load, and the node process itself (tsx start 0.3 s
  measured, build check 0.27 s, imports) is about 0.8 to 1 s.
- The app's own share is small: the `perf` spec's output reads "Last startup: 976 ms" and
  "read spell db 44 ms" (release engine). The rest is Electron starting, Playwright attaching, the
  engine going live, the quit and the temp-dir delete. Nothing in it is a fixed sleep.
- Fixed delays in the shared harness (all are poll intervals, none is a flat wait on the launch
  path):

| Where | ms | Kind | How often |
|---|---|---|---|
| `engineSteps.mts:375` `settleServing` | 250 per poll | poll for the go-live line | every fixture launch (about 135); average overshoot about 125 ms |
| `appWindow.mts:48` `mainWindow` | 200 per poll | poll for the main window | every launch; usually first try |
| `appWindow.mts:89` `overlayWindow` | 400 per poll | poll for an overlay window | per overlay opened |
| `appWindow.mts:161` `removeUserData` | 250 per retry | only when the delete fails | rare |
| `engineSteps.mts:159` `settleTable` | 300 per poll | process table | the two engine specs |
| `appHarness.mts:157` `waitHydrated` | 60 per poll | poll | per hydration wait |
| `settle.mts:53,93` | 120 per poll (default) | poll | 1,650 call sites |
| `build.mts:241` | 500 | only while another process holds the build lock | never in a runner pass |

  Dropping the go-live poll from 250 to 50 ms would save about 0.1 s x 135 launches = 14 s summed,
  about 4 s of wall. Small, free, no risk.
- Per-spec build check (finding 3): `build.mts:260-262` runs `buildEngineIfStale()` (sha256 of 303
  input files, 23.9 MB, plus the 32 MB binary: 85 ms measured) and `isFresh()` (`:75-86`, a
  recursive stat of `src/`: 185 to 280 ms measured for 2,713 entries) in each of 109 specs, after
  `run-all.mts` already did both. WORKFLOW.md's "about 70 ms per spec" (2026-11-27) is the hash
  alone.

## (b) Fixed sleeps and waited-out timers in the 97 specs

Polling loops are not listed (they return when the condition holds). These wait a fixed time:

| Spec : line | ms | Times | Summed | What it waits for | Condition to wait on instead |
|---|---|---|---|---|---|
| `engine-boots.e2e.mts:404` + `:417` | 8,000 + 1,500 | 1 | 9.5 s | absence of an engine (duplicate of engine-absent) | delete the step (finding 2) |
| `con-card.e2e.mts:591-603` | about 8,500 | 1 | 8.5 s | the shipped 8 s auto-hide running out | set a 2 s hold: the spec's own comment (`:169-188`) says it cannot tell 3 s from 5 s and that `tests/conCard.test.mts` pins the default; what it proves is that a stored number reaches the timer |
| `engine-absent.e2e.mts:179` | 8,000 | 1 | 8.0 s | "nothing was spawned" | the failure card it already reads (`:101`, `engine-launch-failure`): the card appearing IS the resolver's answer |
| `epic-keep.e2e.mts:85` | 6,000 | 1 | 6.0 s | "no warning fires" | append a second line that does fire something, wait for that, then assert the first raised nothing |
| `spellSetsSteps.mts:38-44` | 750 | 14 | 10.5 s | pictures (finding 5) | gate behind the env var |
| `engine-alert-fires.e2e.mts:224` | 3,000 | 1 | 3.0 s | "exactly one sound" | same sentinel technique: a second matching line, wait for utterance 2, assert count is 2 |
| `factions-log-evidence.e2e.mts:90,94` | 1,500 | 2 | 3.0 s | the log second to move on | compute the stamp with `appendAt(future)` instead of waiting for the clock |
| `quest-overlay-next.e2e.mts:106,122,125,144` | 800, 800, 500, 800 | 1 each | 2.9 s | settling before a picture that is not taken (`shoot` returns at once when `EQ_E2E_SHOTS` is unset, `:40-41`) | move the waits inside `shoot` |
| `bosses-board.e2e.mts:63,85,138,154` | 500, 400, 500, 1,200 | about 5 | about 3.1 s | hover panel, note autosave | `settle` on the panel's name / on `data-has-note` (it already settles on that at `:157`) |
| `pets-tab.e2e.mts:233,238` | 600 | 5 | 3.0 s | layout after a resize | `settleStable` on the measured box, as `text-size` does |
| `log-switch-nudge.e2e.mts:171` | 2,500 (10 x 250) | about 4 | about 10 s | "no second card ever" | keep: a stated dwell for a negative, tied to the 1.2 s quiet threshold. Could drop to 6 samples (1.5 s) |
| `loot-append.e2e.mts:260` | 1,100 | 3 | 3.3 s | the next log second | keep (the product keys on the log second) |
| `timeline.e2e.mts:129` | 160 | 24 | 3.8 s | six geometry samples per window size | keep (the claim is "never moves") |

Total fixed waiting in the 97 specs: about 75 s summed. About 40 s of it can become a condition with
no loss (rows 1 to 10), about 13 s of wall; the two engine rows also shorten the retries.

Related, and not measurable today: 278 statements of the form `await settle...(...)` throw the
result away, so a wait that never comes true burns its whole timeout (10 to 60 s) and prints
nothing. `sky-quests-min-window` is the likely live case: 13.1, 13.8 and 16.5 s in today's three
runs for four checks, where `settings-recovery-notice` does the same resize and two more text
sizes in 3.3 to 4.6 s; the difference is one discarded `settle` on `window.outerWidth` with a 10 s
cap (`sky-quests-min-window.e2e.mts:86-90`). Unproven without a timestamp. Finding 8 (elapsed
seconds on each check line, a note when a settle times out) would turn this from a guess into a
list.

## (c) Launch counts and merge candidates

Static count of launch call sites: 142 for 110 specs; 122 in the 97. 22 of the 97 launch twice or
more (47 launches, 228.7 s). 75 launch once (689.1 s); 24 of those finish in under 6 s (113 s
summed), so they are 65 to 100% launch.

Merge candidates: same fixture, no launch options, no `userData`, one launch, a `main()` that is
a flat list of `stepX()` calls (checked for the first cluster: `stat-line-overlay`,
`sky-quest-overlay`, `zone-loot-overlay`, `xp-overlay`, `overlays-page`, `aa-cap-warn` all have that
shape).

| Cluster (fixture) | Specs (s) | Summed | Launches saved | Summed saved (x 3.8 s) | Isolation lost |
|---|---|---|---|---|---|
| Overlays on `e2e-leveling.log` | stat-line-overlay 4.0, sky-quest-overlay 4.6, xp-overlay 5.0, zone-loot-overlay 5.3, overlays-page 4.9, aa-cap-warn 4.4 | 28.2 | 5 | 19 s | xp-overlay's "off on a fresh install" step must run first; aa-cap-warn appends a log line the others would see |
| Sky/copy on `e2e-copy.log` | copy 3.4, sky-currency-ledger 4.5, sky-item-override 5.0, sky-recent-sort 6.2 | 19.1 | 3 | 11 s | sky-recent-sort's first check is "a fresh install opens sorted by most recent"; sky-item-override stores an override the others would read |
| `e2e-deep-link.log` | loot-zone 3.9, deep-link-back 6.0 | 9.9 | 1 | 3.8 s | a zone filter left on |
| `e2e-planner.log` | spellbook-ownership 4.4, spells-area 4.7 | 9.1 | 1 | 3.8 s | little: both read the Spells area |
| `e2e-overview.log` | eq-folder 4.1, whats-new 5.8 | 9.9 | 1 | 3.8 s | whats-new is about first-run state: it must run first |
| `e2e-voice.log` | alert-loot-regex 4.6 into alert-dialog-focus 11.9 | 16.5 | 1 | 3.8 s | alert definitions created by one visible to the other |
| Total | 17 specs | 92.7 | 12 | about 46 s summed = about 15 s wall | |

Not recommended to merge further. The larger sky specs (`sky-filters`, `sky-cleanup`,
`sky-dropdowns`, `sky-turnin`, `sky-achievements`, `sky-inventory-autoload`, `sky-targets`) each stage
different dumps or own a `userData` across a restart, and each already does 25 to 68 checks per
launch. `tradeskills` and `tradeskills-log` were one spec and were split on purpose (the 279 s run
of 2026-11-20, `run-all.mts:186-188`). A merged spec also re-runs whole when it flakes, and retries
are the expensive seconds.

The second launch (finding 9). These specs relaunch only to prove one stored choice survives:
`colorblind`, `combat-drill`, `default-sound-pack`, `self-meter-name`, `loadout-override`,
`bosses-hide`, `cursor-ring-color`, `perf`, `maps-loc`, `maps-pin`, `gaps-mob-fields`, `text-size`,
`window-bounds` (3 launches), `sky-turnin`, `sky-filters`, `bosses-board`, and `drop-obs-card` (4
launches). WORKFLOW.md lists "state survives a remount and a relaunch" as wiring, so each is
legitimate. One shared "set everything, restart once, read everything" spec would save about 16
launches (48 s summed, 16 s wall) and would make 16 features share one failure. Keep as is unless
the wall matters more.

## (d) Value checks through the UI (the 2026-11-27 rule)

Sampled by reading every check line of 27 specs' `output.log` (tradeskills-log, respawn-timers,
loot-sort, sky-filters, sky-dropdowns, sky-recent-sort, loot-currencies, mob-resists, mob-drops-era,
era-filter, character-sheet, timeline, spell-card, chat-tab, sky-cleanup, log-switch-nudge,
sky-quests-min-window, settings-recovery-notice, loot-zone, epic-keep, engine-absent, engine-boots,
con-card, spell-sets, bosses-board, pets-tab, quest-overlay-next) and the code where a line looked
like a value.

Most of the sampled checks are wiring by the rule's own list: a control reaches the list, a choice
is stored, state survives leaving the tab, geometry at a window size, a log line reaching a
surface. The value checks found:

| Spec | Checks that assert a computed value | Unit test that pins it |
|---|---|---|
| `chat-tab` (50 checks, 7.3 s) | about 15: noise rules hide trade spam and repeats; profanity masks "first letter kept"; "a one-word zone short form needs its capital"; grouping of one person's run; "a divider ... after the 25 minute pause"; band at the gap | `tests/chatNoise.test.mts`, `tests/chatMentions.test.mts`, `tests/chatGroups.test.mts` |
| `respawn-timers` (132, 11.0 s) | "typing junk says so ... Try 2640, 44m, or 44m 30s"; "for the duration the shorthand means — 44m 30s"; "the gap it learned is the one that was played" | `tests/respawnEdit.test.mts`, `tests/respawnLearn.test.mts` |
| `character-sheet` (44, 6.9 s) | `searching "moonstone" narrows the ledger to 4`; "the Key rings chip filters the ledger to its own 37"; "every worn item is either summed or counted" | `tests/carryAll.test.mts`, `tests/characterSheet.test.mts` |
| `mob-resists` (43, 6.3 s) | "magic prints its number WITH its interval — R 16 (12-22)"; "the informative half is the smaller one (615 of 1304)"; "the cold number is re-derived (R 24 -> R 28)" | `tests/resistModel.test.mts`, `tests/resistRow.test.mts` |
| `loot-sort` (43, 11.7 s) | "loot per hour ... over BOTH denominators"; "the two sessions tile the record — 6 + 1 vs 7" | `tests/lootRates.test.mts`, `tests/lootRateText.test.mts`; session tiling: none found by name |
| `spell-card` (40, 10.2 s) | five lines "its type/cast/recast/mana/duration is the committed DB's own value" (one would prove the card reads the DB) | reads `spells.json` at run time, so it does not break on data; duplicates only |
| `loot-currencies` (26, 11.5 s) | "every window row and token is listed (37 + 7)" = 44, hard-coded (`:185`) | `tests/currencyWindow.test.mts` holds the same counts |
| `mob-drops-era` (17, 9.4 s) | `LISTED = 18`, `OUT_OF_ERA = 7` for Cazic Thule in the committed wiki catalog (`:73-75`) | `tests/mobDropEra.test.mts` (the spec's own header says so) |

Time these cost: a few seconds in total; none needs its own launch. Cutting them is upkeep (fewer
places to edit when wording or data moves), not speed. The one that can turn a release red for no
bug is `mob-drops-era`: a wiki edit to one page changes 18 or 7.

Duplicates between specs: `engine-boots stepAbsence` and `engine-absent` (finding 2). No other
whole-step duplicate was found in the sample.

History check for the proposed cuts: `engine-boots stepAbsence` dates from the spec's first commit
(0a45dd01b, 2026-08-24) and `engine-absent` was added the next day as the home of that contract
(b5c7416fa); no commit names a bug the duplicate step caught. The con card spec did catch two real
bugs (29715ef3c): it stays, only its 8 s wait shortens. `sky-quests-min-window` guards a real
layout fix (9c948b628): it stays, only its wait changes.

## (e) The standing flakes: engine-absent and engine-boots

Failing steps, from the logs:

- MCO4Iz, engine-boots: `FAIL with no engine BINARY reachable, no engine is spawned at all — 22608, 23396`.
- KYAhn1, engine-boots: `FAIL launching with EQC_ENGINE=1 spawns exactly one engined.exe under this launch — 2 engine(s): 23364, 18476`
  and `FAIL with no engine BINARY reachable, no engine is spawned at all — 9356, 13888, 22504, 22240, 27092, 10472, 8184, 26584`.
- Every run prints `note this machine has no wmic — the engine is identified as "the one that appeared during this launch" rather than by descent`.

Root cause: `engineSteps.mts engineTable()` (`:107-122`) asks `wmic` for the parent of every
process; this PC has no `wmic` (confirmed: not on PATH; Windows 11 has removed it), so it falls back
to `tasklist`, which gives pids only, and `parents` is null. Both specs then use
`table.pids.filter((pid) => !before.includes(pid))` (`engine-absent.e2e.mts:185-186`,
`engine-boots.e2e.mts:126-131, 407`): every engine that any OTHER spec started during the 8 s window
counts as this spec's. With three specs running, that is nearly always at least one. Alone, there
are none, so the retry passes.

Smallest fix, one function: in `engineTable()`, when `wmic` is missing, ask PowerShell for the same
three columns before falling back to `tasklist`:
`powershell -NoProfile -Command "Get-CimInstance Win32_Process | ForEach-Object { '{0},{1},{2}' -f $_.Name,$_.ParentProcessId,$_.ProcessId }"`
and build the same `parents` map. `engineDescendantsOf()` (`:132-144`) then works as written and
both specs take their attributed branch. Cost: one PowerShell start per table read (a few hundred
ms; `settleTable` reads a handful of times). No spec text changes.

With that fix plus findings 2 and the 8 s sleep: `engine-absent` about 10.8 -> 3.5 s, `engine-boots`
about 28 -> 15 s, and no retry: about 9 to 35 s of wall per gate from the retries and about 7 s
from the shorter specs.

`gear` and `character-switch-storm` (flaky in 1 of 3 runs, 90 s of retry) are in the other part.

## (f) The runner

- Width. Keep 3. The evidence does not support more: `gear` took 81.7 s in the parallel pass and
  49.0 s alone (1.67x), and it and `character-switch-storm` already failed under 3-wide load in one
  of three runs; each such failure costs its full time again, alone. The other retried specs ran
  at 1.0 to 1.15x their alone time, so the machine is not saturated by e2e itself. What varies is
  the summed time between runs (1515 to 1695 s, 12%) while the release gate's unit lane (10 node
  processes, OCR) and cargo run beside the first minutes of e2e, which is exactly when
  longest-first starts the five heaviest specs. Untested idea, for the gate script rather than the
  runner: the unit+cargo lane finishes minutes before e2e, so running the unit suite at a lower
  concurrency inside `release-gate.sh` would cost no wall and may lower both the heavy specs' times
  and the gear/storm flakes. Unknown until measured.
- Longest-first works. The last 11 specs to finish in the last run were all 3.3 to 5.1 s, and wall
  equals sum/3 to within a second in all three runs.
- `buildIfStale` in the runner costs about 1 s when fresh; the per-spec repeat is finding 3.
- The alone-retry is serial by design; the saving is in not needing it.

## Not in the numbers, worth knowing

- Windows shown during a gate. `con-card.e2e.mts:441-459` (8 pictures per run),
  `stripScaleSteps.mts:91-108` (used by `toast` and `alert-banner`, 2 each) and
  `bestSpellsSteps.mts:514-520` / `unlockRowSteps.mts:167` (leveling, 4) call
  `BrowserWindow.showInactive()` from the test, with no env guard, to take a picture that no check
  reads. The 16 PNGs are in the last run's artifacts, so the windows were shown. They do not take
  focus, but they are drawn over whatever is on screen. `sky-cleanup.e2e.mts:181` shows the right
  pattern (`EQ_E2E_SHOT=1` or nothing).
- `sky-filters` and `bosses-week` are the two specs that read the PC's real EQ install; on a
  machine without one they prove something different.

## Could not determine

- Per-step time inside any spec: `check()` prints no clock, so the fixed-sleep totals are from
  code, not from measurement, and the `sky-quests-min-window` cause is a strong guess.
- What the `showInactive` pictures cost in seconds (`page.screenshot` time is not logged).
- Whether a lower unit concurrency in the gate reduces e2e flakes: needs one gate run to measure.
- Session-tiling in `loot-sort`: no unit test found by name; not searched exhaustively.


---

# PART C

# Unit suite: where the time goes and how to cut it (question 3, unit side)

Read-only audit, 2026-12-14. Paths are relative to `C:/git/everquest-companion` (the work tree
`faster-release-1214` was merged and removed while this ran; the files cited were not changed by it).

## How the numbers were taken

- `node_modules/.cache/eqc-unit-times.json`: last full run, written 13:33 by the gate run in
  `/tmp/release-gate-HswAUb` (unit lane 171 s wall, beside e2e and cargo). "Recorded" below means this file.
- Six single-process runs today, one at a time, `nice -n 10`, Node 24.19, with another gate running on the PC
  ("alone" below): `pasteRoute`, `shotScreenshots`, `gearEraKunarkLift`, `questPackSpelling`,
  `dataServerEngineLink`, and one timing probe of the shared builders (scratchpad `time-heavy.mts`).
- Unit lane wall in the last gates, from the log file times: 156 s, 129 s, 108 s, 171 s beside e2e;
  95 s in the `--rerun` with e2e carried (`/tmp/release-gate-zpavGh`).

## Ranked findings

| # | Finding | Evidence | Saving (CPU s; wall effect) | Validation lost | Do |
|---|---|---|---|---|---|
| 1 | The recorded per-file times are wrong for pooled files, so the "floor is OCR" picture is stale. The four pools are now at least as long as the OCR pole. | `dataServerEngineLink` recorded 67.8 s; alone its 11 tests take 0.05 s (process 1.4 s). `characterMarks` recorded 31.7 s for three `setImmediate` tests. `--list` prints each pool at ~132 s against `pasteRoute` 104 s in the same run. | None by itself. It decides which of the fixes below shortens the wall. | None | Speed up: time each import in the pool wrapper, print each pool's wall, then re-pick `POOLS` |
| 2 | `pasteRoute` OCRs the same 20 pictures 39 times (two OCR passes each). | Alone: 96.8 s. The five tests that only re-read pictures already read: 22.9 + 13.1 + 11.9 + 6.4 + 0.7 = 55.0 s. | 55 s CPU; the file goes 97 s to about 41 s | None (same reads, same assertions) | Speed up: memoize the read per file, as `rowPaste` already does |
| 3 | `shotScreenshots` is three independent groups in one process. | Alone 105.8 s: icon tests 50.0 s (27 tests), nameplates 27.2 s (4), text reads 27.3 s (26). | 0 CPU; its pole goes 106 s to about 50 s | None | Speed up: split into three files |
| 4 | `buildQuestPack` on the real data costs 8 to 11 s a call and runs 8 times in the suite. | Probe: 11.4 s and 7.9 s. `questPackData.test.mts:30,34` (two, at import), `questPackSpelling.test.mts:216-218,224` (two; that one test is 25.4 s alone), `questReviewRun.test.mts:26,55,70,92` (four `loadCorpus`). | 3 to 4 builds, about 25 to 40 s CPU alone-scale (upper part unknown: the `loadCorpus` variant was not timed) | None | Speed up: one `loadCorpus` per file; one shared default pack |
| 5 | `gearEraKunarkLift` builds the whole gear index 14 times for 2 distinct states. | Alone 27.3 s (tests 23.8 s); probe: one `buildGearIndex` 1.5 to 1.8 s. `gearEraKunarkLift.test.mts:22-45`. | about 20 s CPU alone (about 42 of the recorded 49 s) | None | Speed up: memoize `rowsOn` by day and excluded list |
| 6 | 26 call sites in 22 files build the full gear index, 12 of them at import time. | grep `buildGearIndex(` in `tests/*.test.mts`; 1.5 to 1.8 s each. | about 25 to 30 s CPU alone-scale if shared per process (unknown until each file is checked for mutation) | None if rows are treated read-only | Speed up: one memoized helper for the default era state |
| 7 | `questPopup` reads 6 popups 13 times. | `questPopup.test.mts:21` (`popupOf`, no cache), 13 call sites; popups cost 2.5 to 3.2 s each in the `pasteRoute` run. | about 20 s CPU of the recorded 41 s (estimated, not run) | None | Speed up: memoize |
| 8 | `shotFontReader` runs the identical OCR pass twice per picture (with and without the font). | `shotFontReader.test.mts:206-211` caches by file and font; `readItemShot.ts:157` runs `readLines(img)` in both. 30 pictures, 60 OCR passes. | up to about 20 to 25 s CPU of the recorded 65 s (unknown: not run) | None | Speed up: needs a small product seam (an `ocr` reader in `ShotReaders`), or split the file in two |
| 9 | `noChildProcess` parses every file under `src/` twice with the TypeScript compiler. | `noChildProcess.test.mts:99-116,124,179,199`; recorded 10.1 s. | about 9 s CPU | None | Speed up: test the raw text with the same regex first, parse only the hits |
| 10 | Re-parsing the catalogs is not a cost. | Probe: `JSON.parse` of items.json (10 MB) 65 ms, mobs.json 29 ms. About 20 pooled files re-parse instead of importing. | about 2 s in all | n/a | Keep; drop the "half the catalog loads" reason for 4 pools |

Nothing here is a deletion. Every item keeps the assertions it has.

## 1. The times file misleads, and the pools are a pole too

`scripts/unitTests.mts:192-197` sums each top-level test's `duration_ms` per file. In a pool, the generated
wrapper (`unitTests.mts:128-143`) imports the files one after another, and node starts a file's tests as soon
as they are registered. A test that awaits anything is still "running" while the wrapper imports the next
files, so their import-time work lands in its duration.

- `dataServerEngineLink.test.mts`: recorded 67.8 s. Alone: 11 tests, 51 ms of test time, 1.4 s for the
  process. It uses a fake channel and `tick()`; there is no real timer in it.
- `characterMarks.test.mts`: recorded 31.7 s; three tests whose only waits are `setImmediate` (line 13).
- `combatPoll.test.mts`: recorded 24.5 s; a fake clock and `setImmediate` (lines 21-40).
- Likely the same for the early-alphabet files `aaPointsWarn` (10.1 s, 11 sync tests on small functions),
  `aaList` (9.6), `achievementBook` (12.6), `combatFeed` (10.3). Not run alone, so not proven for the sync ones.
- The reverse: `questPackData.test.mts` is recorded at 0.5 s, but its lines 30 and 34 run two real pack
  builds while the file is imported, about 19 s alone by the probe. The runner cannot see that cost.

What follows from it:

- The sum over a pool is still roughly its wall, so the pools' size is real: `--list` prints
  `pool 1..4 (268-270 files, ~132 s)` against `pasteRoute` 104 s and `shotScreenshots` 103 s from the same
  run, and that run's unit lane took 171 s. In that run the pools ended the suite, not `pasteRoute`.
- WORKFLOW.md's "THE FLOOR IS OCR ... the run ends when `pasteRoute` does" was measured at 7,877 tests and
  723 files. Today there are 11,730 tests in 1,185 files (1,076 pooled, 109 isolated), and the quest-pack and
  gear-index builds (items 4 to 6) arrived since. The doc's count is stale and so is its conclusion.
- `deal()` (`unitTests.mts:113-124`) balances pools on these wrong numbers and on none of the import cost.
- The reason given for 4 pools over 8 (`unitTests.mts:54-58`, "half the catalog loads") does not hold:
  a catalog parse is 65 ms + 29 ms. Pools should be re-counted once the wall of each is known.
- CI: `testGate.mts` resolves concurrency to min(10, cores). On a 4-core runner the four pools take every
  slot first and the 109 isolated files wait behind them, so there only less total work helps (items 2, 4-9),
  not more pools. The runner's core count was not checked here.

Fix (runner only, no test changes): wrap each `await import(url)` in the pool wrapper with a timer and write
the per-file import time beside the test time; print each pool's start-to-end wall. Then raise `POOLS` to 6 or
8 if the pools still lead. Saving: unknown until measured; with 6 pools the recorded 132 s per pool would be
about 88 s at the same load.

Could not determine: each pool's wall on an idle machine (it needs a full-pool run, outside this audit's
limit of single files).

## 2. The OCR files

One tesseract.js WASM worker per process (`src/main/shot/ocr.ts:52,134-146`), reads strictly one after
another, about 3 megapixels after upscaling (`ocrScale`, `ocr.ts:113-115`). So a file's time is its number of
OCR passes. `readPopupLines` makes two passes per picture, the body and the title strip
(`src/main/shot/popupLines.ts:156,164`). All seven files are isolated by the `after(() => stopOcr())` hook,
which is right: they must not share a process if they are to run side by side.

| File | Recorded | Alone today | Pictures (distinct) | Reads made | Cache in file |
|---|---|---|---|---|---|
| `pasteRoute` | 104 s | 96.8 s | 20 | 39 popup reads = 78 passes | no |
| `shotScreenshots` | 103 s | 105.8 s | 43 | about 70 | no |
| `shotFontReader` | 65 s | not run | 30 | 60 `readItemShot` + about 13 extra `readFont` | yes, by file and font |
| `questPopup` | 41 s | not run | 6 | 13 popup reads = 26 passes | no |
| `rowPaste` | 22 s | not run | 18 | 18 | yes (`rowPaste.test.mts:16-21`) |
| `currencyShot` | 16 s | not run | 8 | 10 | no (2 repeats) |
| `shotCapture` | 16 s | not run | 5 (two are 2559x1439) | about 8 | no |

Fixtures: 73 PNGs, 24 MB, most 200 to 800 px wide. Cropping would not help: the reader upscales small
pictures to about 3 MP anyway, and the two full-screen captures are the test's subject (every window on a
whole screen).

### pasteRoute (the pole): memoize `read`

`tests/pasteRoute.test.mts:17-20` reads and OCRs on every call. Per test, alone:

| Test (line) | Time | Reads | New pictures |
|---|---|---|---|
| what a pasted picture is (34) | 41.2 s | 20 | 20 |
| the tutorial popups go where they belong (87) | 22.9 s | 9 | 0 |
| a window named by the one before it (112) | 13.1 s | 4 | 0 |
| reward windows on chains with no reward line (160) | 11.9 s | 3 | 0 |
| chains that open on the same greeting (172) | 6.4 s | 2 | 0 |
| a Lore tab's name cut short (184) | 0.7 s | 1 | 0 |

55.0 of 96.2 s re-reads pictures the first test already read. A `Map<string, Promise<...>>` over
`readPopupLines(readPng(file))`, with `read` and `viaApp` both built on it, removes them: about 41 s left.
If 41 s is still the longest isolated file, move the first test's 20-picture loop to a second file
(about 20 s each); that costs 9 popup re-reads (about 23 s CPU), so do it only if the pole matters then.

### questPopup: the same memo

`tests/questPopup.test.mts:21` `popupOf` is called 13 times for 6 pictures (navigation 4, first-quest-reward
3, combat 2, item-merging 2, skills 1, your-first-quest 1). Seven repeats at 2.5 to 3.2 s a popup is about
20 s of the recorded 41 s.

`pasteRoute` and `questPopup` read the same six popups through the same `readPopupLines`, for different
assertions (where a popup is filed; what a popup says). Merging the two files would save six more reads
(about 17 s CPU) but makes one longer process. Not worth it once both are memoized.

### shotScreenshots: split in three

Alone, 57 tests, 105.8 s:

- Icon tests, 50.0 s: `ICON:` 13 pictures 25.7 s, `ICON WITH THE FONT:` 13 pictures 20.5 s, as-the-app 3.8 s
  (lines 177-205). They need the game's icon sheets, so they run only on a PC with the game installed
  (lines 30-33) and skip on CI.
- Nameplates, 27.2 s (lines 278-325). One test is 16.5 s: the negative check
  `showsName(img, 'a gnoll pup')` walks every colour view until the 15 s budget
  (`src/main/shot/nameplate.ts:58,84-96`). It guards false positives; keep it.
- Text reads, 27.3 s: 26 tests, 0.3 to 2 s each.

Three files (`shotIcons`, `shotNameplate`, `shotScreenshots`) make the longest about 50 s on the owner's PC
and about 27 s on CI. The shared setup (lines 29-70) moves to a helper module. No assertion changes.

### shotFontReader and the duplicate OCR pass

The file's cache key is `file|font` (`shotFontReader.test.mts:206-211`), and both variants call
`readItemShot`, which always runs `readLines(img)` (`src/main/shot/readItemShot.ts:154-159`). The OCR pass is
identical in both, so 30 of the 60 passes are repeats. The same repeat is in `shotScreenshots`: a picture read
by its text test is OCR'd again by `ICON:` and again by `ICON WITH THE FONT:` (13 pictures).

A test cannot remove this without restating product code. The clean way is a small product seam: an optional
`ocr?: (img) => Promise<OcrLine[]>` in `ShotReaders` (default `readLines`), as `font` already is; the tests
pass a memoizing one. Estimated 20 to 25 s in `shotFontReader` and 15 to 20 s in `shotScreenshots`; unknown
until run. Without the seam, splitting `shotFontReader`'s `ITEM_FIXTURES` loop (lines 306-329) across two
files halves its pole and adds about 20 repeat reads.

### Near-duplicates among the OCR files

- `pasteRoute` test 1 and `rowPaste` test 1 both classify nearly the same pictures, and `pastedKind` calls
  `pictureKind` (`src/shared/rowPaste.ts:27-31`, `src/shared/pasteRoute.ts:41-51`). They are not duplicates:
  one feeds the classifier the popup read, the other the plain read, and the app uses both paths. Keep both.
- `shotFontReader`'s 27 `ITEM_FIXTURES` tests and `shotScreenshots`' text tests read 24 of the same pictures.
  The first asserts "with the font the page is OCR's or better", the second pins each page's lines. Different
  checks; the duplicate cost is only the OCR pass (the seam above).
- `currencyShot` reads `currency-window-6` and `-1` twice each (lines 55-57, 66-67, 98-99): two repeats,
  about 3 s.

### A disk cache of OCR output (considered, not recommended first)

Keying OCR lines by the picture's hash plus the tesseract.js version, the language data and the hash of
`src/main/shot/ocr.ts`, `pixels.ts` and the prep code would take the seven files to near zero on a PC that has
run them once (about 367 recorded seconds, 37% of all unit time). CI would still run the real OCR. The risk is
a stale read when an input is missing from the key, which is exactly the kind of quiet gap the owner does not
want. Do items 2, 3, 7 and 8 first; they remove about half the OCR time with no such risk.

## 3. Shared heavy builds repeated in the pools

Probe, one process, alone:

| Step | Time |
|---|---|
| `JSON.parse` items.json (10 MB) | 65 ms |
| read and parse mobs.json (6 MB) | 29 ms |
| `readQuestPackInputs` | 177 ms |
| `buildQuestPack` with reviews | 11.4 s |
| `buildQuestPack` rules only | 7.9 s |
| `buildGearIndex` | 1.8 s, then 1.5 s |

### The real quest pack: 8 builds

- `tests/questPackData.test.mts:27-34`: two builds at import time, in every pool run, charged to other files.
- `tests/questPackSpelling.test.mts:211-225`: a lazy `realPack()` (one build) plus an `asPage` build. Alone
  the test at line 222 takes 25.4 s; the other 19 tests take under 0.4 s together.
- `tests/questReviewRun.test.mts:26,55,70,92`: `loadCorpus(ROOT)` four times; each is
  `readQuestPackInputs` + `buildQuestPack` (`scripts/sources/questReviewWork.ts:173-183`). The tests at 26 and
  92 copy it (`{ ...corpus, work }`), and 55 and 70 only read it.

Fixes, none of which changes an assertion:

1. `questReviewRun`: one `loadCorpus` for the file (a lazy module-level value). Three builds saved. The
   recorded 27.4 s for the whole file says this variant (name gates, spelling fixes and spawn notes off) is
   cheaper than 8 s; the saving is at most about three quarters of the file, exact figure unknown.
2. `questPackData` and `questPackSpelling` both need the default pack (inputs, where, reviews). A shared
   test helper that builds it once per process saves one build (about 10 s) when the two files share a pool.
   Moving `questPackSpelling`'s three "real files" tests (lines 222, 305, 313) into `questPackData` guarantees it.
3. `questPackData`: build inside a lazy function, not at import, so the cost shows on the file that owns it.

Also worth a look outside this part: `buildQuestPack` at 8 to 11 s is paid by the delta flow too; why one
pack takes that long was not profiled here.

### The gear index: about 39 builds

- `tests/gearEraKunarkLift.test.mts:22-45`: `rowsOn()` builds on every call and `hiddenOn()` calls it again.
  Test 1 makes 3 builds, test 2 makes 2, test 3 makes 9. Alone: 5.3 + 3.5 + 15.0 s. Only two states are ever
  asked for (Dec 8 with nothing excluded, Dec 8 with Kunark excluded). A memo keyed by day and excluded list
  leaves 2 builds: about 3.5 s.
- 25 more call sites in 21 files (`bisAims:164`, `bisSheet:329`, `bisHasteKept:69`, `eraView:120,124`,
  `exaltRecommend:108,254`, `ownedCollection:70,114`, `gearIndex:75`, `petSheet:147`, `planRolePolicy:49`,
  `yieldingSteps:32`, and others), 12 at import time. Most build the default state from the same `items.json`.
  One memoized helper (`tests/realGearIndex.mts`, default era state only) would leave one build per process.
  The files that set the era clock or expansion prefs (`eraView`, `gearEraKunarkLift`, `unknownEraShown`,
  `gearIndexEra`) keep their own. Each file must be checked for writes to the rows first; that check was not
  done here, so the 25 to 30 s is an upper estimate.

### Whole-corpus loops (kept)

`itemDelevelCorpus.test.mts:83-98` round-trips every item with a stats block at four upgrade states
(recorded 22.6 s). It is a property over the live catalog with no pinned counts, the kind the owner wants.
Its second test already samples one in 25 (line 101). Keep as it is.

## 4. Tests that start processes or threads

Nine files match the `child-process` rule; they cost 25 recorded seconds in all.

| File | Recorded | What it starts |
|---|---|---|
| `dataServerEngineChild` | 9.5 s | A real `node fakeEngine.mjs` per test (9 tests), real socket, real timers (lines 43-66). By design: it is the one place the spawn, the pipe and the kill are real. Keep. |
| `presenceWorker` | 3.3 s | Two worker threads on the compiled worker (lines 91, 217). Known flake under load. Keep. |
| `macroGameRunning` | 1.8 s | Worker threads (lines 23, 83). |
| `speechRuntimePack` | 0.5 s | Matched by the rule; small. |
| `eqLogsDirRead` | 0.1 s | `icacls` three times (lines 80-84). |
| `noChildProcess` | 10.1 s | Starts nothing. It is caught because its text names `child_process`. See below. |
| `dataServerSupervisor`, `unitTestsRunner`, `updateCadence`, `updaterSignatureBlocked` | 0.0 to 0.1 s | Start nothing; the rule matched a word in their text. Harmless: about 0.3 s of process start each. |

`noChildProcess.test.mts` walks every `.ts`/`.tsx` under `src/` and parses each with
`ts.createSourceFile`, once per test (lines 99-116 for string literals, 179 and 199-208 for imports). Testing
the raw file text first with the same regex (`/powershell|pwsh/i`, `/child_process/`) and parsing only the
hits gives the same verdict: a literal or an import specifier that matches is also in the raw text. About
9 s CPU. `copyNoEmDash` (3.0 s) and `noMidWordBreaks` (1.0 s) parse the tree the same way.

Real sleeps in unit tests are small: `wikiTraffic:69` 1.8 s, `outputsWatch:274` and `mapPacks:481` 0.5 s,
`moduleStore:497,526` 0.12 s, `dropObsPacing:103` 0.1 s.

## 5. Isolated files, and whether more could be pooled

109 of 1,185 files are isolated: 452 recorded seconds, of which the seven OCR files are 367 s. The other 102
cost about 85 s together, most of it process start (about 0.3 s each, `unitTests.mts:92`). By rule:
`top-level-hook` 36 files, `globalThis` 33, `mock-timers` 11, `child-process` 9, `env-write` 5,
`process-hooks` 4, mixed 11. `scripts/unit-isolated.txt` is empty.

Pooling more of them (for example turning a top-level `afterEach` reset into a per-test `t.after`) would save
about 0.3 s of start each, perhaps 10 s CPU for 30 files, and nothing on the wall. Not worth the risk of a
leak between files. The OCR files must stay isolated so they run side by side.

## 6. Does 1,185 files against the documented 723 matter?

Yes, in two ways. The runner's design numbers are from the smaller suite (pools "84 s in one process",
"the OCR pole" as the floor, `unitTests.mts:54-58` and WORKFLOW.md "How `npm test` runs"), and section 1
shows the pools have since caught up with the OCR files. And the suite is now bound by total work at
10-wide under load: 979 recorded seconds over 10 processes is 98 s, the same as the wall. On an idle PC the
wall (about 95 s) is whichever of a pool or `pasteRoute` is longest. So both kinds of fix are needed: less
total work (items 2, 4 to 9: about 150 to 190 s of the 979, alone-scale figures, upper part unknown) and
shorter poles (items 1 and 3).

A conservative estimate for `npm test` on an idle PC after items 1 to 7: from about 95 s to about 55 to
65 s. It is an estimate; the pool wall has to be measured first (item 1).

## Could not determine

- Each pool's wall on an idle PC, and so the exact wall saving of any single fix.
- The true cost of the sync pooled files recorded at 10 to 13 s (`aaPointsWarn`, `aaList`,
  `achievementBook`, `combatFeed`, `eraView`): probably the same mis-charging as section 1, not run alone.
- `shotFontReader`, `questPopup`, `rowPaste`, `currencyShot`, `shotCapture` per-test times (not run; the
  figures for them are counted reads times the per-read times seen in the two files that were run).
- How much of `questReviewRun`'s time is its four `loadCorpus` calls against its three `prepare`/`compare` runs.
- The CI runner's core count, and the unit job's wall there.


---

# PART D

# Part: live-data coupling (question 4) and useless tests (question 1)

Tree read: the `faster-release-1214` worktree at HEAD 82ddb5b47 (the worktree was removed by another session while this part was being written; line numbers are that commit`s), 1,185 `tests/*.test.mts`,
11,502 `test(` blocks. No test was run; every number below is from git history, the files, or
`node_modules/.cache/eqc-unit-times.json`.

How this was sampled (it is not a full read): diffs of all 24 test-touching commits on the delta branches
(41 test files); about 35 test files read in part; four greps over all 1,185 files (live-data imports,
exact-number assertions, source-text assertions, constant restatements); a duplicate-title and
duplicate-assertion scan over all files; engine `include_str!` and exact-count greps.

---

## A. Live-data coupling

### A1. What history shows

| Measure | Value | Source |
|---|---|---|
| Delta merges into `main_community` since 2026-11-01 | 43 | `git log --merges` on `delta-20*` |
| Of those, merges whose branch edited tests | 13 (one on 11-20, the other 12 from 12-03 to 12-14) | `git log <merge>^1..<merge>^2 -- tests/ engine/` |
| Delta merges 12-09 to 12-14 | 10, and 9 of them needed test edits | same |
| Test-touching commits on those branches | 24 | same |
| ...that changed tests only (the data moved, no code bug) | 12 commits, 27 test-file edits | no `src/ scripts/ engine/` code file in the commit |
| ...that came with a code fix (the red found a real reader bug) | 12 commits, 32 test-file edits | same |
| Distinct test files edited | 41 (plus `engine/crates/eqlog` once, `fold/.../resist/catalog.rs` once) | same |
| Data commit to merge, clean delta | 1 to 4 minutes (one took 17) | commit timestamps, 21 clean deltas since 11-16 |
| Data commit to merge, delta with test edits | 3 to 47 minutes; the 9 from 12-09 to 12-14: median 32 (includes the quest review done on the same branch) | commit timestamps, 13 deltas |

So a delta that turns tests red costs roughly 30 minutes more than one that does not, nine times in the last six
days. That figure includes the AI quest review; the part that is purely "move a pin, rerun" cannot be separated from
the timestamps (unknown).

The reds are not all waste. Half of the commits fixed real reader bugs that only the live-data census found:
a thousands comma read as 1 (`5eec754ec`, spellStats), "Reduces Hit Points" not read as a decrease (`4541a9a83`),
a skill mod written before the colon (`94598b2f5`), the AA cost note (`511d6d964`), quest step rules that broke on a
renamed step (`c0d585b1e`, `0f4fe0bed`). **The census tests that check a property over every row are KEPT.** The
waste is the other half: an exact count, name, level or revision that had to be typed again.

Files edited most often for a delta (all edits, both kinds):

| File | Delta edits | What moved |
|---|---|---|
| `tests/wikiTextGroups.test.mts` | 4 | row counts in the 14-epic table (Ranger 66 to 65; Bard 31 to 30, Necromancer 30 to 29, Warrior 30 to 35; Cleric, Druid earlier) |
| `tests/crawlMark.test.mts` | 3 | `named 15` to 17 to 20 to 22 in the Copy text |
| `tests/spellEra.test.mts` | 3 | `eraRevision` 202116, 202481, 203758; Sloths Healing level 50 to 58 |
| `tests/questGuideChecklist.test.mts` | 3 | Magician Epic tie counts (made an invariant 12-14) |
| `unknownEraShown`, `spellStats`, `spellEffectClass`, `plannerEraCorpus`, `itemsResearchLayer`, `itemWrappedStatKeys`, `gearIndexEra`, `gearIndex`, `aaTable` | 2 each | counts 11 to 12, an unread-noun list, charm roster 21 to 22, floors lowered, a named row leaving a list |
| 28 more files | 1 each | see `git log` per file |

### A2. What is still coupled today (verified by reading the current lines)

"Edits" is the number of delta commits that already re-typed this assertion.

| # | File:line | What it pins against live data | Edits | Kind | Assert this instead |
|---|---|---|---|---|---|
| 1 | `tests/wikiTextGroups.test.mts:106-128` | 14 epics: section titles, heading count and exact row count from `scripts/sources/cache/quests/page-<id>.wikitext` | 4 | accidental | Per epic: a checklist section is found and rows >= 10; exact rows only on 2 pages copied to `tests/fixtures` (one bold-group page, one plain) |
| 2 | `tests/wikiTextGroups.test.mts:103`, `:82` | Wizard checklist 29 lines; Monk 26 rows, first group 8 | 1 | accidental | same fixture copies |
| 3 | `tests/questGuideSteps.test.mts:32`, `:47` | page 15656 has 19 rows; Magician page 15194 has 35 rows | 0 | accidental | `>= 1` on live; exact on a fixture copy. Page 15194 is pinned in 4 files (`questGuideChecklist`, `questGuideSteps`, `wikiTextGroups`, `wikiTextHints`) |
| 4 | `tests/questGuideChecklist.test.mts:49`, `:83`, `:136-139` | Torrid Corruptor `{tied 29, lines 34, byRule...}`, Fiery Avenger tied 12, Monk 26/24/36 | 3 (file) | accidental | what 12-14 did for Magician at `:65-69`: `tied <= lines`, `tied/lines >= share`, rule counts sum to tied |
| 5 | `tests/crawlMark.test.mts:72` | `'Kills at mark: 151 (named 22)'`: the named count comes from the live mob catalog | 3 | accidental | build the Copy text with the fixed `IS_NAMED` of a frozen catalog slice (the run is already a fixture), or match `/named \d+/` and compare with a count computed from the catalog |
| 6 | `tests/crawlMark.test.mts:53` | Tzirathk is named in the live catalog | 1 | accidental | already has the independent route at `:54-56`; drop `:53` |
| 7 | `tests/spellEra.test.mts:71` | `SIDECAR.eraRevision === 203758` | 3 | accidental | the title's own claim: equal to the item and mob tables' `eraRevision` in `pageEra.json`, and a positive integer |
| 8 | `tests/spellEra.test.mts:194`, `:201`; `tests/spellLevels.test.mts:73` | Sloths Healing is SHM 58 (was 50) | 1 each | accidental | `:73` tests the `+` parser: feed it the literal line `* Shaman - Level 58+`. `:194` needs only `outOfEra === true` |
| 9 | `tests/spellEffectClass.test.mts:108-120` | charm roster 22 names, 21 spells, Enchanter 7, Druid 7, Necromancer 5, Shaman's two names | 2 | deliberate (JOS-251 research list) | reason held while the list was frozen research; it no longer holds now that the wiki adds charms. Keep `names('charm')` superset-of `RESEARCH_CHARMS` and "every derived charm states a Charm effect"; drop the counts |
| 10 | `tests/spellSetBuffSide.test.mts:267` | 64 permanent self buffs (61 before) | 1 | accidental | the named seven at `:268` already carry the intent; count `>= 55` |
| 11 | `tests/spellMetrics.test.mts:209-216` | Chloroplast heal 2400, 12 per mana, 2.5 hps from the live page's ramp | 1 | accidental | the arithmetic belongs on an inline entry (as the DoT case at `:201-204` already is) |
| 12 | `tests/unknownEraShown.test.mts:28`, `:30` | 12 Mana Preservation donors, 12 shown | 2 | accidental | `shown.length === family.length` and `family.length >= 11` |
| 13 | `tests/spellStats.test.mts:286-320` | exact list of every unread effect noun in spells.json | 2 | deliberate census ("nothing has quietly joined it") | reason holds as a data alarm, not as a code test: see A4 |
| 14 | `tests/itemsResearchLayer.test.mts:249`, `:272`, `:335`, `:357` | four hand-filed tables equal what the corpus derives, both ways | 2 | deliberate, documented in DATA_REFRESH.md | reason holds (a filed row the wiki dropped is stale data). Belongs in the delta's data step, see A4 |
| 15 | `tests/gearIndex.test.mts:289` (unindexed stat keys "exactly the nine"), token censuses in the same file | exact token sets | 2 (file) | deliberate ("EQUALITY on purpose") | same as 13 |
| 16 | `tests/gearIndex.test.mts:546-550`, `tests/plannerEffectIndex.test.mts:321-331` | named items carry a named era tag (Breastplate of the Righteous is `FearHateRevamp`; Ragebringer is `Kunark`; Jagged Blade of War is `Epics`) | 1 each | accidental | a three-row fixture `ItemDbFile` for the rule; on live data only "no row hidden by the filter is listed" |
| 17 | `tests/gearIndexEra.test.mts:137`, `tests/plannerEraCorpus.test.mts:417`, `:473` | floors (1267, 1610, 1426) | 2 each | floors already | these moved because coverage really fell more than 10% when 111 mobs came into era. Correct behaviour; will move again at the next era flip. Leave |
| 18 | `tests/factionRepeatEffort.test.mts:126` | top three quests for a faction, in order, from the live catalog | 1 | accidental | the relation the test names: Series C Black Boxes ranks above Minotaur Horns |
| 19 | `tests/zoneKeys.test.mts:185-192` | six live items and the keys they are pieces of | 1 | accidental | property: every piece's key is a key of the zone table and no key is a piece of itself; exact rows on a fixture |
| 20 | `tests/dropObsTitles.test.mts:100-108` | live zone and NPC page titles (Chardok) | 1 | accidental | the resolver on a small fixture page list; on live data "every zone the table names resolves or is listed" |
| 21 | `tests/questRepeat.test.mts:229` | 42 quests marked repeatable | 0 | deliberate ("exactly the pages read by hand") | floor `>= 38` plus the named must-not list already at `:230-232` |
| 22 | `tests/bossKunarkRoster.test.mts:50`, `:95` | 35 classic raid targets | 0 | low risk: `bosses.json` is hand-kept, not scraped | leave |
| 23 | `tests/questTalkRun.test.mts:96-140`, `tests/questSayChain.test.mts`, `tests/questShamanEpicWarn.test.mts`, `tests/questPageWarnsPack.test.mts` | whole runs of the live Shaman Epic: step order, NPC list by index, say lines, lead-in sentences | 1 each (12-09/12-11) | accidental | 12-09 moved the step ids to lookups by NPC and item; the index positions (`run[4]`, `run[7]`) and the 9-name list are still exact. Freeze the Test of Patience steps as a fixture (the file already builds one at its last test) |
| 24 | `engine/crates/fold/src/spell_facts_tests.rs:153-165` | the set of duration categories is exact, and `ProcBuff` has 1 row, `Unstated` 4 | 0 | floors, but with single-row categories | a category with under 10 rows cannot use a 90% floor: one wiki edit to that one spell fails "a category appeared or vanished". Check only that each large category keeps its floor |
| 25 | `engine/crates/fold/src/modules/resist/catalog.rs:307` | (fixed 12-14, `21b17ffec`: now a property over every backtick name) | 1 | done | none |

The wider population, from greps (upper bounds, not verified one by one):

- 186 test files import a live data file directly; more reach it through `src/` modules.
- 28 test files read `scripts/sources/cache/**` pages as if they were fixtures. The cache is rewritten by every delta.
- 46 test files name a live epic quest page; the epic pages are the wiki's most edited pages since Kunark
  (DATA_REFRESH.md: 40 of 47 reds on 12-14 were quest tests of moved overrides).
- 145 `tests/quest*.test.mts` files, 96 of them reference the real pack or cache.
- 33 files already use `assertCorpusFloor` (125 calls): the 2026-10-29 rule is applied where counts are obvious.
- The engine is not a problem: two delta edits in six weeks, and its one corpus count test already uses floors (row 24).

Could not determine: the full list of tests that will break on the next delta. A static grep cannot tell a pin on a
fixture from a pin on live data in the 198 files / 509 tests that matched the exact-number pattern. The reliable way
is a run, which this audit was not allowed to make: see A4, first item.

### A3. Why re-pinning keeps happening

Three patterns produce nearly all of the 27 tests-only edits:

1. **The wiki cache used as a fixture store.** A parser test picks a real page because it has the shape it needs
   (bold group headings, a `+` after a level) and then pins that page's row count. The test is about the parser; the
   page is incidental. Rows 1 to 4, 8, 11.
2. **A named live row as the example of a rule.** "Ragebringer is out of era", "Sloths Healing at 58". The rule is
   stable; the row is not. Rows 8, 16, 18, 19, 20.
3. **The same page pinned in several files.** Magician Epic page 15194 in 4 files, Shaman 15208 in 5, Monk 15741
   in 3. One wiki edit, several reds. On 12-12 one data move (111 mobs into era) edited 4 files in one commit
   (`951a10750`).

### A4. Recommendations for A

1. **Find the coupled tests by running, once.** Run the unit suite with the data files of the previous delta
   (check out `src/main/data`, `src/renderer/src/data/eqlegends`, `scripts/sources/cache` from the commit before the
   last "Delta scrape", in a scratch worktree) and with today's tests. Every test that fails is coupled to data that
   moved in one day, and none of them is a code bug. One run of about 95 s gives the complete list that this audit
   could only sample. It can run again after the fixes to prove they hold.
2. **Parser tests take their page from `tests/fixtures`, not from the cache.** Copy the 17 pages the tests name by id
   into `tests/fixtures/wiki/`. Exact pins on a frozen copy are allowed by the 12-14 rule and never move. This
   removes rows 1 to 4 and most of 23.
3. **Rule tests take a three-row inline corpus.** Rows 8, 11, 16, 19, 20.
4. **Deliberate censuses (rows 13, 14, 15, `aaTable.test.mts:28`, `guidesPull.test.mts:316`) are data checks, not
   code tests.** They can only fail when the data changes, so the place for them is the delta's own data step
   (print "new tokens: X, Y; filed rows the wiki dropped: Z" and stop the delta), not the release gate, where a red
   costs a full rerun. Bug class no longer caught at release: none, as long as every data change goes through the
   delta script; a hand edit of a data file would skip them (keep them in `npm test` too if that risk matters, the
   cost there is nothing until they fail).
5. Rows 5, 7, 9, 10, 12, 18, 21, 24 are one-line rewrites to the invariant in the table.

Saving: not seconds of test time (the 41 files total 71 s of summed test time and stay). The saving is the red
rounds: about 30 minutes on 9 of the last 10 deltas, part of which is the quest review. If rows 1 to 23 had been
invariants, 12 of the 24 commits would not have been needed; how many gate reruns that is was not recorded (unknown).

---

## B. Useless or for-the-test's-sake tests

Plain statement first: **nothing found here saves measurable wall time.** The categories below total well under
one second of the 95 s unit run, except the quest-review tooling tests (77 s summed, about 8 s of wall at 10-wide),
which are real tests. The cost of these tests is maintenance churn, and the measured churn is small.

### B1. Tests that assert on source text

Grep: a `test(` block that reads a `.ts/.tsx/.rs/.mts` file and then uses `assert.match`, `includes` or `indexOf`.

| Measure | Value |
|---|---|
| Test blocks that assert on source text | 262 of 11,502 (2.3%), in 125 files |
| Files where every test is a source-text test | 9 files, 30 tests, 15 ms in total |
| Files with no import of `src/` or `scripts/` at all | 24 files, 22 s in total, 20 s of it four tree walkers |

Sorted:

- **Real guards, keep** (a rule over the whole tree that no behaviour test can check): `noChildProcess` (10.1 s),
  `wikiTraffic` (5.1 s), `copyNoEmDash` (3.0 s), `rustFactoring` (1.0 s), `engineStamp` (2.1 s), `noMidWordBreaks`
  (1.0 s), `domainMunging`, `ownedSeam`, `tableSortPolicy`, `viewHistoryTabs`, `mainThreadWrites`,
  `licensesShip`, `startupBundle`. `noChildProcess` at 10 s for 2 tests is the only one worth a look for speed
  (it is another part's subject).
- **Restate one line of the implementation** (a regex that matches the code as written). Read in full:
  `tests/questsRouting.test.mts:9-33`, `tests/searchDeferred.test.mts:8-33`, `tests/overlayWindowErrors.test.mts:8-34`,
  `tests/overlayLaunchRestore.test.mts:6-17`, `tests/shotSettingsWrite.test.mts:6-15`,
  `tests/combatActivityFanout.test.mts:9-20`. Example: `assert.match(aa, /const asked = useDeferredValue\(query\)/)`.
  Such a test fails on a rename and passes on a behaviour bug, so it validates little. Largest groups by count:
  `overlayLockedSelector` 9 of 12 tests, `overlaysPage` 9 of 9, `navRail` 8 of 12, `uiScale` 8 of 17,
  `mainThreadWrites` 7 of 7, `closeToTray` 6 of 15, `overlayIndependent` 6 of 15.
- History check on the six read in full and five more: each was written in the same commit as the fix it pins
  (1 to 5 commits per file, e.g. `0f0e8f1ab` overlay restore, `ac65f304a` durable writer, `9902dbd3e` deferred
  search). None was later edited only to follow a refactor. They are wiring that needs an Electron window to test
  for real, so the text pin is the cheap stand-in. **Verdict: keep. Cutting them saves 15 ms and loses the only
  record of those fixes.** Where an e2e spec already drives the same wiring (`overlays-page`, `nav-rail`,
  `close-to-tray` specs exist), the text test and the spec overlap; the spec is the stronger one and the text test
  is the cheaper one, so if either goes it should be the e2e check (the e2e part's subject).

### B2. Wording pins

- No family of exact-sentence tests was found that changed without a bug. Tests-only commits since 2026-11-01 whose
  subject mentions wording: 7 of 2,662 commits, and each follows a deliberate product change.
- `copyNoEmDash` is a rule, keep.
- The churn that does exist is in e2e, not unit: 66 of the 124 tests-only commits since 11-01 touch only
  `tests/e2e/`, and many say "stale" (`5309ac6a7` "three specs stale since Rulers of Kunark went live", `c60aa35b7`
  "three specs that went stale tonight", `1512b40ac` and `c72a3fc0d` both re-typing the nav rail's count of
  "(beta)" rows, 2 then 3 then 4). That count is a value pinned through the UI. Outside this part; noted for the
  e2e part.

### B3. Tests of the test and release tooling

| Group | Files | Summed time | Caught a regression? |
|---|---|---|---|
| Unit runner (`tests/unitTestsRunner.test.mts`) | 1 file, 3 tests | 21 ms | written with the runner (`6645b618e`), never edited since; pins the isolation rules. Keep |
| Release gate, known-reds, delta scripts | 0 files | 0 | no tests exist |
| e2e harness helpers imported by unit tests | 47 files | 6.2 s | these test pure helper functions that specs share with the app; not harness tests. Keep |
| Quest review tooling (`questReview*`, `questPack*`) | 15 files | 77.3 s | `questPackSpelling` 49.4 s and `questReviewRun` 27.4 s are 99% of it. Both are edited with real fixes (7 and 6 commits). Keep the checks |
| Scrape and delta tooling (`scrape*`, `wikiApi`, `renderCache`...) | 23 files | 7.7 s | `scrapePosky` 5.9 s; keep |

`tests/questReviewRun.test.mts` calls `loadCorpus(ROOT)` inside each test (lines 26, 55 and on) and `prepare(ROOT, ...)`
three times, each over the whole quest corpus; `tests/questPackSpelling.test.mts:215-218` builds the full real pack
(`buildQuestPack`) and line 224 builds it a second time. One shared corpus per file would cut most of the 77 s
without removing a check. These two files are in the unit run's top 10 by time; the saving in wall time depends on
the OCR floor (the other part's subject), so it is stated as "up to 77 s of summed process time", wall unknown.

### B4. Near-duplicates

Scan over all 1,185 files:

- 17 test titles appear in more than one file (of 11,478 distinct titles).
- 31 long assertion lines are shared by two or more files.

Families read: `alertBazaarSeed` / `alertRespawnSeed` (4 shared titles), `overlayBgAlpha` / `overlayTextScale`
(4), `mergeCrafting` / `mergeHails` / `mergeNpcTalk` / `mergeQuestReads` (2), `storeMigrationsPerf` /
`storeMigrationsTelemetry` (2), `gearSetStore` / `plannerStore` / `wishlistStore` (3 shared assertions),
`bestSpells` / `bestSpellsAoe` / `bestSpellsRank` / `bestSpellsSearch` (1 shared assertion each). In every case the
files run the same rule over a different subject (two seeds, two preferences, four merge rules). They are twins,
not duplicates. **No duplicate test worth removing was found.** The duplication that costs time is in the data
pins (A3, item 3): one fact pinned in several files.

### B5. Constant restatements

`assert.equal(SOME_CONSTANT, literal)`: 183 lines across the suite.

- **Keep**: storage keys (`METER_SCOPE_KEY === 'eq.combat.meterScope'`, `COLORBLIND_KEY`), migration versions,
  the IPC scheme, the default sound pack id. A rename there loses a player's saved setting; that is a real bug class.
- **For the test's sake**: default numbers and labels with no reader but the test, for example
  `tests/aaPointsWarn.test.mts:44-45` (`AA_POINT_CAP === 50`, `AA_POINTS_WARN_AT === 45`),
  `tests/dragScroll.test.mts:75`, `tests/fuzzySearch.test.mts:83`, `tests/levelingGuide.test.mts:160`, `:210`,
  `tests/conCard.test.mts:444` (`CON_CARD_OPEN_HINT === 'Open in the app'`),
  `tests/kunarkLaunchInstant.test.mts:36-37` and `tests/itemTierKunark.test.mts:43` (the same `ITEM_TIER_CAP === 11`
  twice). Each forces a second edit when the owner changes a number and catches nothing else. Roughly half of the
  183 by eye; not counted one by one. Saving: zero seconds. Recommendation: stop adding them; remove one when its
  line next goes red, rather than a sweep.

### B6. One test with no subject left

`tests/agentsDoc.test.mts` (2 tests, 36 ms, one commit: `1e0c8b093`, 2026-08-12): AGENTS.md stays under 20,000
words, and `docs/agents-archive.md` exists. RULES.md rule 14 freezes AGENTS.md as the original author wrote it, so
the ceiling cannot be crossed, and the test is the one exception written into rule 11's "no test may read docs".
It has never failed in history. **Delete**: saves nothing in time, removes the exception from the rule. Bug class
lost: none while rule 14 stands.

### B7. Summary for B

| Finding | Tests | Time saved | Recommendation |
|---|---|---|---|
| Source-text tests that restate a line | about 200 of the 262 | under 1 s | keep; do not write new ones where an e2e spec covers the wiring |
| Wording pins | none found as a class | 0 | none |
| Test-tooling tests | 3 | 0 | keep |
| Quest-review tooling tests | 15 files | up to 77 s summed, wall unknown | keep the checks; load the corpus once per file |
| Near-duplicates | none found | 0 | none |
| Constant restatements | about 90 lines | 0 | stop adding; remove as they go red |
| `agentsDoc.test.mts` | 2 | 0 | delete |

Could not determine: whether any single unit test has never failed since it was written (no failure history is
kept; only `known-reds.txt` and commit messages). The "caught a regression" answers above come from commit
messages of the commits that touched each file.


---

# PART E

# Question 6: the AI quest review's speed

Source: the four agent transcripts of the 2026-12-14 delta's review (parsed with the scripts named at the end; nothing was run again, no reader or judge was spawned). All times are from the transcripts' own timestamps, all token counts from the API `usage` fields.

## The answer in four lines

1. The reader did not spend a minute per quest reading or writing. **79% of the 519 s was ONE hidden thinking block: 407.7 s, 106,884 thinking tokens**, in a single turn that covered all 8 pages. Reading the files took 5 s; writing the 8 outputs took 76 s.
2. That turn ran into the **128,000-token output cap** (`stop_reason: max_tokens`) while writing the sixth output. The cut Write was lost and written again (12 s), and because the turn lasted longer than the 5-minute prompt-cache lifetime, the whole 258,607-token context was sent again uncached.
3. Thinking grew with the input: 0.553 thinking tokens per work-file character on the 8-page read, 0.573 on the 4-page re-read. So a page's time is set by its size, and the work file carries about 30% more than the reader's instructions use.
4. One page per agent (commit 853c30ceb) is the right first fix for the clock: this run would take about 3.2 minutes instead of 8.7 (estimate, bound by the largest page). It does not cut tokens. The per-page work is also bloated; the fixes below cut both.

## Haiku reader, 8 pages (agent-afc902fc360eb6505): where 519.2 s went

7 API calls, 13 tool calls (1 Read of READER.md, 8 Reads of work files, 8 Writes, 1 Read + 1 Edit of its own output, 1 handback). Model `claude-haiku-5-5`, `effort: medium`, `thinking: adaptive`, `max_tokens: 128000`.

| Seconds | Share | What | Evidence |
|---:|---:|---|---|
| 5.1 | 1% | Start: turn 1 reads READER.md (13,927 chars), turn 2 reads all 8 work files in one turn (8 parallel Reads, each whole, 193,106 chars) | t=0 to 5.1 |
| 408.8 | 79% | One thinking block before any output | `thinkingDurationMs` 407,733; `thinking_tokens` 106,884 (262 tokens/s) |
| 49.7 | 10% | Writes 1 to 5 stream out (38,221 chars of Write input) | t=413.9 to 463.6 |
| 12.3 | 2% | A sixth Write was being generated when the 128,000-token cap ended the turn; lost | `stop_reason: max_tokens`; `output_tokens` 128,000; about 4,800 tokens not in any block |
| 1.9 | 0% | The 5 Write tools run | t=475.9 to 477.8 |
| 4.9 | 1% | Next turn's wait on a 258,607-token context with no cache hit | `cache_creation` 258,607, `cache_read` 0 (472 s since the last request; the cache lives 5 minutes) |
| 26.0 | 5% | Writes 6 to 8 stream out (20,284 chars) | t=482.7 to 508.7 |
| 0.3 | 0% | The 3 Write tools run | |
| 5.4 | 1% | Self-check: Read its own `out/15137.json`, Edit it (removes a guessed `giverLoc`) | 2 turns |
| 4.8 | 1% | Handback | |
| **519.2** | | | |

Per page: 1.6 tool calls of its own (1 Read, 1 Write), and no turn of its own: all 8 pages were thought through in one turn. No failed tool call, no permission denial, no ToolSearch, no re-read of READER.md or of a work file, no paged Read (the largest file came back whole: 74,557 chars in one Read).

### Where the "271k tokens" went

271k is the context size at the last turn (269,183 cached + 503 + 885 output + 2), not the billed total.

| Tokens | Share | Part of the final context |
|---:|---:|---|
| 34,779 | 13% | Fixed harness prefix before any file: system prompt, 22 tool definitions (53,339 chars of JSON: PowerShell, Bash, Agent, artifact tools, ...), CLAUDE.md and memory (8,615 chars), the skills and environment text (26,207 chars) |
| 9,582 | 4% | READER.md plus the first turn |
| ~89,000 | 33% | The 8 work files as Read returns them (193,106 chars: 2.2 chars a token) |
| 106,884 | 39% | The one thinking block (kept in context) |
| ~16,300 + 9,152 | 9% | The 8 written outputs (58,505 chars of Write input, 2.34 chars a token) |
| ~4,000 | 2% | Tool results, the self-check, the handback |

Billed over the 7 calls: cache-write 404,063 (258,607 of it the uncached re-send after the long turn), cache-read 875,019, output 139,965 (thinking 107,888 = 77%), plain input 14. Prices were not looked up; the token classes are what the API reported.

### The work file versus what the reader needs

Bytes per key over the 8 work files (`questReviewRun.ts` `readerTodo`, written by `questReviewWork.ts` `workFileText` as `JSON.stringify(v, null, 1)`, 4,054 lines):

| Key | Chars | Lines | Share | Used by READER.md? |
|---|---:|---:|---:|---|
| `wikitext` | 117,337 (110,973 as plain text) | 1,578 | 66% | Yes: "Your only source" |
| `rules` (the parser's reading) | 38,180 (30,459 compact) | 1,716 | 22% | "For reference only: do NOT copy it; read the page yourself" |
| `links` | 6,783 | 340 | 4% | Named, but no instruction uses it; every target is already in `wikitext` |
| `catalog` | 4,382 | 222 | 2% | Named ("the quest's infobox data"); the infobox is also in `wikitext` |
| `why`, `signals`, `near`, `outPath`, `page`, `pageRev` | 4,287 | ~110 | 2% | Yes |
| `task`, `brief`, `pageid`, `era`, `wikitextBytes` | 758 | ~64 | 0% | No |

Each line Read returns also carries a line-number prefix (about 7 chars), so the 1,716 `rules` lines (22 chars each on average) cost more than their bytes. With prefixes, `rules` + `links` are about 59,000 of the 193,106 result chars (31%).

`questReviewSelect.ts` `BYTES_PER_TOKEN = 4` under-counts: the ledger line for this run says 177,181 file bytes = 44,296 tokens; the API counted about 89,000 for the same files (2.0 bytes a token), and the ledger counts no thinking, output or fixed prefix at all.

## The re-read, 4 pages (agent-a78640981a49d990f): 364.1 s

Same shape. 4 API calls: start 3.1 s; thinking 305.2 s (78,917 tokens, 84% of the wall); 4 Writes 50.3 s; then a handback turn that again found no cache (`cache_creation` 204,618, `cache_read` 0). It did not hit the output cap (96,367 of 128,000).

What the second pass changed, same pages: Crusader's Tests `say` on 0 talk steps then 11; Cleric Epic Quest 7 kills then 9; Regal Band 0 kills then 1. The first pass dropped those with 107k thinking tokens spent; the second pass got them from three extra sentences in the spawn prompt ("Keep every act the page states as a step: each kill ..., each hand-in ..., each combine, and the words to say on a talk step"). READER.md itself has not changed since 2026-12-05 and does not carry those sentences.

## Sonnet judge, 3 pages (agent-aa693916548449b08): where 157.7 s went

3 API calls, 8 tool calls (JUDGE.md and the 3 judge files read in ONE turn, 3 Writes, handback). `claude-sonnet-5-5`, effort medium.

| Seconds | Share | What |
|---:|---:|---|
| 2.3 | 1% | One turn: 4 parallel Reads (JUDGE.md 7,998 chars; files 54,882 + 106,274 + 20,457 chars) |
| 80.8 | 51% | Thinking: 11,442 tokens (142 tokens/s) |
| 70.8 | 45% | 3 Writes stream out: 15,311 tokens, 34,756 chars (216 tokens/s); Crusader's Tests alone 41.4 s |
| 0.3 | 0% | Write tools |
| 3.5 | 2% | Handback |
| **157.7** | | |

Context at the end 153.5k: fixed prefix 34,447; JUDGE.md + 3 files 91,415 (60%); thinking 11,442; output 15,867. Billed: cache-write 152,921, cache-read 160,309, output 27,697.

Judge file by key (181,613 result chars, 4,105 lines): `wikitext` 49%, `reading` 23% (1,581 lines), `rules` 16% (1,211 lines), `differences` 7%. All four are the judge's job; the cost that buys nothing is the layout: `reading` and `rules` are 64,519 chars pretty-printed on 2,792 lines against 51,761 compact.

**The judge retypes the reader.** Of its 94 final steps, 77 are identical, key for key, to a step of the reader's `reading` in the same work file (19,409 of 23,570 step chars = 82%; Crusader's Tests 53 of 58). The re-judge: 72 of 96 identical to a reading step, 3 to a rules step. Writing is 45% of the judge's wall, and about 60% of what it writes is a copy.

The re-judge (agent-a3d3f6af541e3d908, 130.7 s): thinking 53.4 s (7,353 tokens), Writes 29.7 s + 41.8 s (the third Write in its own turn), handback 2.9 s. It existed because the first judge's spawn prompt said to write empty lists, which wiped 59 say lines; JUDGE.md and the skill were fixed for that in 82ddb5b47.

## The run as a whole

519 + 158 + 364 + 131 = 1,172 s of agent time for 8 pages. The second pass (495 s, 42%) was rework, not review.

## The lower bound

The 8 readings are 51,975 chars of JSON; as Write input that is about 25,000 output tokens. Haiku wrote at about 330 tokens/s here. So with no thinking at all: one agent, 76 s of writing + about 10 s of start and handback = **about 1.4 minutes**; eight agents at once, the largest page (Crusader's Tests, 8,900 tokens) = **about 37 s**. Everything above that is thinking. With thinking as measured (0.553 tokens per work-file char at 262 tokens/s), one page per agent:

| Page | Work file chars | Thinking (est.) | Writing | With ~10 s start + handback |
|---|---:|---:|---:|---:|
| Crusader's Tests | 74,557 | 157 s | 27 s | ~194 s |
| Magician Epic Quest | 40,143 | 85 s | 17 s | ~112 s |
| Cleric Epic Quest | 39,939 | 84 s | 14 s | ~108 s |
| Regal Band of Bathezid Quest | 13,557 | 29 s | 6 s | ~45 s |
| Di'Zok Signet of Service Quest | 10,181 | 21 s | 4 s | ~35 s |
| Spirit Wracked Cord Quest | 5,432 | 11 s | 3 s | ~24 s |
| Keeper Rott's Pages | 5,310 | 11 s | 3 s | ~24 s |
| Magician Spells (Good) | 3,987 | 8 s | 2 s | ~20 s |

Wall about 194 s (3.2 min) against 519 s. The per-page split is an estimate: the transcript holds one thinking block for all 8 pages, and the linear rate rests on two runs.

## Fixes, ranked

| # | Fix | Time saved | Tokens | Accuracy risk |
|---|---|---|---|---|
| 1 | **One page per agent, all at once** (done: 853c30ceb, `READER_CAPS.spread` 8, `JUDGE_CAPS.spread` 6) | Reader 519 s to ~194 s (est.); judge 158 s to ~95 s (est.: largest page's share of thinking + its 41 s Write) | Not fewer. Each extra agent pays the fixed prefix and brief again: 7 x ~44,400 = ~311k more cache-write tokens, ~200k more cache-read; it removes the 258,607-token uncached re-send. Output tokens unchanged | None found: READER.md rule 1 makes each page independent. A fresh context per page removes cross-page mix-ups |
| 2 | **Lower the reader's `maxBytes`** (120,000 wikitext bytes a batch). This batch was 111,005 bytes, inside the cap, and hit the 128,000 output cap; thinking + output ran about 1.2 tokens per wikitext byte. About 45,000 to 50,000 keeps a batch near 60k output tokens and its long turn under the 5-minute cache life. Matters for big runs, where `spread` still packs several pages to a batch | 12 s per oversized batch, plus the re-send wait | ~4,800 output tokens and one full uncached re-send (258,607 here, 204,618 on the re-read) per oversized batch | Lowers risk: a cap that lands inside the LAST Write of a batch loses that page's output |
| 3 | **Reader thinking effort: measure `low`.** Readers ran at `effort: medium`; thinking is 79% of the reader's wall and 77% of its output tokens. Pin it in an agent definition (`.claude/agents/`, with `model: haiku`) or name the Agent tool's `effort` in the skill | Unknown until measured. Ceiling: 408 of 519 s serial, ~157 of ~194 s on the largest page | Ceiling: 106,884 of 139,965 output tokens, and the same again as cached input on later turns | Unknown. The scripts catch invented names, not dropped acts. Test before adopting: read these same 8 pages at `low`, run `compare`, accept only with no new SERIOUS or FACT difference against the stored readings. Today's first pass dropped 11 say lines and 3 kills at medium, so thinking volume alone did not buy completeness |
| 4 | **Slim the reader work file.** (a) No risk: write one step per line instead of one key per line, drop `links`, `task`, `brief`, `era`, `wikitextBytes`. (b) Needs an A/B: drop `rules`, which READER.md calls reference only | (a) unknown, small. (b) if thinking keeps scaling with input, up to ~30% of thinking (largest page ~194 s to ~145 s) | (a) about 12% of the 89k file tokens. (b) about 31% (27k tokens for this run), and a like share of thinking | (a) none; keep long values one per line (the 2026-12-02 trap: a one-line file cannot be read in parts). (b) unknown in both directions: less anchoring on the parser, but the reader may shape steps less like the parser and raise the difference count. Compare difference and CONTRADICTS counts on the audit sample |
| 5 | **Judge names reader steps instead of retyping them** (a step id in `final.steps` stands for that reading step; the script expands it). 82% of final step chars were copies | About 44 s of the 158 s batch; about 30 s on the largest page when judges run one per page | About 60% of the judge's visible output (~9k of 15.3k tokens for 3 pages) | Medium. A wrong id is a silently wrong step, where retyping is at worst a typo. Needs ids printed in the work file, expansion in `questReviewCollect.ts` that rejects an unknown or repeated id, and tests. A contract change to JUDGE.md |
| 6 | **Judge file layout**: `reading` and `rules` one step per line | Unknown, small | About 17% of the judge's input (~15k of 91k tokens for 3 pages) | None |
| 7 | **Put the re-read's three sentences into READER.md** (a `say` on every talk step whose words the page gives; a mob a hand-in spawns that the page says to kill is a kill step; each hand-in and combine kept) | Avoids a second pass when it is the reader that was short: 364 s + 131 s today (today's second pass was forced by the judge prompt, already fixed) | The second pass billed 312k cache-write, 79k cache-read, 98k output on the reader alone | Improves accuracy: it is what the first pass lacked |
| 8 | **A reader/judge agent definition with only Read and Write** | About 0 s | The fixed prefix is 34,779 tokens per agent, of it 22 tool definitions (53,339 chars). Saving per agent unknown (roughly a third of the prefix); it is paid 8 times now | None. Also the place to pin fix 3's effort, and it removes Bash/Edit from a reader that should only write its output |
| 9 | Correct the token estimate: `BYTES_PER_TOKEN` 4 measured as 2.0 for work files, and the ledger's `tokens` leaves out thinking, output and the prefix | None | None (reporting) | None. The figure told to the owner before a big run is under by half on input alone |

Not worth doing, with the measurement:

- **Inlining READER.md and the work file into the spawn prompt** (zero Reads): the two read turns cost 5.1 s of 519 (1%). The coordinator would have to load 193k chars into its own context to paste them.
- **One Write per batch, or a structured final message**: the Writes already go out as parallel calls in one turn and each tool run takes 0.1 s. The tokens are the same either way.
- **A script deriving `handIns`**: it is 6% of the reader's output (about 4 s of 519), and in 1 of 12 readings it was not the union of the steps' `gives` (Magician Spells: any one of four scrolls). `page` and `pageRev` are trivial. `steps` (75%) and `problems` (13%, used for the override's reason and note in `questReviewDecide.ts`) are the reading itself.
- **A shorter READER.md**: read once per agent (1.5 s, about 4k tokens), never re-read. It is the accuracy contract.

## Verdict on one page per agent

Right, and worth keeping: it turns a serial 8.7 minutes into about 3.2 (estimate), it ends the output-cap truncation and the cache expiry for small runs, and it carries no accuracy risk. It is not the whole fix: the time is thinking that scales with the work file, so the largest page still takes about 3 minutes, total tokens go up, and a big run (more than 8 pages a reader pass) still packs pages into batches under a byte cap that today's batch showed is too high. Fix 2 closes that; fixes 3 and 4 are what shorten a page.

## How this was measured

Scripts in `C:/Users/jerem/AppData/Local/Temp/claude/s/108010611320/scratchpad/`: `tl2.cjs` (event timeline with deltas, tool names, input and result sizes, usage), `tl3.cjs` (per API message: stop reason, thinking tokens, usage), `tl4.cjs` (effort, thinking duration, request parameters), `wf.cjs` (work file composition by key, from the Read results), `ow.cjs` (output composition), `js.cjs` (judge steps against reader and parser steps), `cmp.cjs` (first read against re-read), `hi.cjs` (`handIns` against `gives`), `sh.cjs` (fixed prefix). Each takes a transcript path.

Not measured: the per-page split of the thinking block; what `low` effort does to time or accuracy; whether thinking falls when `rules` is dropped; token prices.
