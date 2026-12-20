# App review, 2026-12-13

Seven read-only reviewers (3 Haiku, 2 Sonnet, 1 Opus, 1 Fable) over the whole app; 25 findings. Each was
checked against the code (and git history for the docs ones) before anything changed. Fixes on branch
`app-review-fixes-1213`, one commit per finding or tight group, each logic fix with a test.

Counts: 18 confirmed and fixed, 2 confirmed and fixed later on branch `arch-3-4-spells-respawn-1213` (architecture-3 and 4), 1 refuted, 1 needs the owner,
3 structural risks (report only).

## Findings

| Id | Verdict | What was done | Commit |
| --- | --- | --- | --- |
| wording-1 | NEEDS OWNER | Both-mode paste header is `DPS \| Active DPS`; the screen says `Fight \| Active`, the rows caption `Rows: Fight · Active DPS`, the Fight paste `Fight DPS`. `meter-dps-clock.md` row of 2026-12-13 (DPS mode) names Both's figures "DPS (fight) and Active DPS", which the paste follows; the later caption and column rows renamed the screen side only. No ruling settles the paste. | none |
| docs-drift-1 | CONFIRMED | `meter-dps-clock.md` rows 15-17: merged 2026-12-13 in 7b7531bdf, ab7f91f73, 5882e0e09; "not seen on screen" kept. | 92ee36a87 |
| docs-drift-2 | CONFIRMED | `healing-meter.md` and `pet-rules.md` 2026-12-13 rows: merged in 25278a816. | 92ee36a87 |
| docs-drift-3 | CONFIRMED | `log-parsing.md` 2026-12-13 row: merged in 25278a816. | 92ee36a87 |
| docs-drift-4 | CONFIRMED | `drop-db-submit.md` 2026-12-07 row: merged 2026-12-07, fast-forward to 77bb1e99d (reflog). | 92ee36a87 |
| docs-drift-5 | CONFIRMED | `faction-tab.md` planner pickers row: merged 2026-12-07, fast-forward to 5927958cc. | 92ee36a87 |
| docs-drift-6 | CONFIRMED | `spell-upgrades.md` rows 36-37: fast-forwards to 5bd184936 and 68a035cd2. | 92ee36a87 |
| docs-drift-7 | CONFIRMED (half) | `gaps-tab.md` row 209: merged 2026-11-29 in 90693250f. The `wiki-traffic.md:12` half is refuted: that row never says "not merged". | 92ee36a87 |
| renderer-perf-1 | CONFIRMED | AA search ran every tab count and the Summary list on each keystroke, unmemoized, against AGENTS.md's search rule. Now `useDeferredValue(query)`; counts, total and search list memoized per deferred query. Not timed. | 9902dbd3e |
| renderer-perf-2 | CONFIRMED | Zone loot overlay: view, list and rows read `useDeferredValue(filter)`; the box keeps the live text. | 9902dbd3e |
| renderer-perf-3 | CONFIRMED | Collections: `searchCollections` reads the deferred query. Maps not hoisted (deferral is enough). | 9902dbd3e |
| main-robustness-1 | REFUTED | `corpusFiles.readCorpus` throwing on a missing bundled corpus is the design: its header says a corpus the bundle forgot fails loudly at first read, "never silently with an empty answer". A try/catch returning empty would hide a broken build. | none |
| main-robustness-2 | CONFIRMED | `shot-settings.json` written through `writeFileDurable` (temp, flush, rename), the repo's helper (`telemetry/durableWrite.ts`). | ac65f304a |
| logic-correctness-1 | CONFIRMED | Under a timeslice the Dropped by chance divided the slice's drops by all-time kills (10 drops in the last hour over 400 kills read 2.5% for 50%). The drill-down now takes the item's whole ledger for the chance (`chanceEvents`); under All nothing extra is filtered. No new ruling-4 exemption (the item cut moved; its slice by the shared `sliceLedger`). | cc4b8ae37, 6c59db599 |
| logic-correctness-2 | CONFIRMED | `dropChance` counted loot lines: 3 two-copy corpses + 2 single over 10 kills read "8 of 10 kills". Now corpses (distinct loot second per mob), Gaps' rule; the same on the mote tier path. | cc4b8ae37 |
| architecture-1 | CONFIRMED | Maps timer toggle wrote `respawn:set` with the snapshot's list plus the mob (empty while the log was read, or an archive capture's batch). Now `watchRespawn(key, name)` like every other surface; `useSetRespawnPrefs` and `withPendingWatches` removed. The `respawn:set` door stays in main, with no renderer caller. | 69e299f08 |
| architecture-2 | CONFIRMED | Overlays share the main window's capture (`captureWindowErrors`): death logged with the kind and reloaded once, a second death closes the window (menu unticks), a failed load retried once. Main window unchanged. | 5949d079d |
| architecture-3 | CONFIRMED, fixed on branch `arch-3-4-spells-respawn-1213` (not merged) | Engine `spells.rs` memoised the client table in a `OnceLock` per attach; main's `spellTableIsStale` compared the path only, so a patch while the app sat in the tray kept the old table in both until restart. Main's memo now keys on the file's stamp (size, mtime) taken as each load begins and reloads when it moves; that load tells `onSpellTableLoaded`, which re-pushes `buffTrust.define`. The engine's table is a stamp-keyed `Mutex` memo re-statted per ask. Tests: `tests/spellTableMemo.test.mts` (patch, new file, rewrite during load, unloadable, wiring pin), `spells.rs a_patch_that_rewrites_the_file_is_read_again`. | 8bd3b820b |
| architecture-4 | CONFIRMED, fixed on branch `arch-3-4-spells-respawn-1213` (not merged) | The archive capture swapped the live engine's `respawn.define` for batches of 40 keys, so windows (Respawn overlay, Timers, alert watcher) could see the batch for those seconds. New read op `respawn.history { keys }` (schema, both generated files, fixture 10, op registry) answered by `RespawnModule::history_rows`, the watch list untouched; the capture and the refresh's second engine both use it and never push `respawn.define`. Tests: `respawn_tests.rs history_rows_*`, `live_surfaces.rs respawn_history_*`, `tests/logArchiveRespawnHistory.test.mts`. | 91e7278fc |
| architecture-5 | CONFIRMED | Buffs/Debuffs and Event log overlays kept the old character's rows on a switch, for good when the log folder went away. The rule `useOverlayModule` keeps inline is a leaf, `overlay/logSwitch.ts`, both hooks use: another log or none drops rows at once (the buffs drop counts as a rebuild, so no drop flash). The newest-ask guard and re-ask after an empty reply are still only in the shared hook (structural risk 2). | 381198cb0 |
| architecture-6 | CONFIRMED | Launch restore called `createOverlayWindow`, which pushes no `onOverlayState`; the main window's one read is answered before those windows exist. Restore now goes through `setOverlayOpen(kind, true)`. | 0f0e8f1ab |
| architecture-7 | CONFIRMED | A settings import that wrote overlay alpha told no window. `announceOverlayBgAlpha` (the slider door's three pushes) now runs after an import that applied scalars. | ec788cf60 |
| architecture-8 | STRUCTURAL | See below. | none |
| architecture-9 | STRUCTURAL | See below. | none |
| architecture-10 | STRUCTURAL | See below. | none |

## Proposed fixes not made

Both built on branch `arch-3-4-spells-respawn-1213` (2026-12-13), as proposed; the proposals stay for
the record.

- **architecture-3 (spell table after a patch).** Key both memos on the file's stamp (path, size, mtime), not
  the path. Main: `spellTableIsStale` takes the stamp, stat at most once per ask window, and a reload re-runs
  `onSpellTableLoaded` so `buffTrust.define` is pushed again. Engine: `ClientSpells.table` becomes a
  `Mutex<Option<(Stamp, Arc<SpellTable>)>>` re-statted on a cheap cadence (or on main's signal after its own
  reload), parsed on the connection thread as now. Test: write a table, read, rewrite with a later mtime, read
  again, assert the new rows; plus the buffTrust re-push pin.
- **architecture-4 (archive capture and the live watch list).** Ask the engine for history rows without
  touching the define: a `respawn.history { keys }` request answered from the fold's learned state, or the
  capture's history read on the second engine the alias archive already uses (`rotateEachLog`). Either keeps
  `respawn.define` the player's list throughout. Needs a protocol field (`npm run gen:protocol`) and an
  engine test.

## Structural risks (report only)

1. **The main window's renderer is a single point of failure for more than its screen** (architecture-8). It
   hosts the only alert audio and speech, the respawn pre-alert watcher and the localStorage publishers of the
   Quests, Wiki Gaps, Slayer, Spell set and Sky overlays; its `render-process-gone` reload is a one-shot latch
   never reset. A second death in a long tray session silences alerts and freezes those overlays with nothing
   on screen saying so. Directions: reset the latch after a healthy interval, or move alert audio to its own
   window or to main.
2. **The hydrate / ride cursors / re-hydrate contract has four hand-kept copies** (architecture-9):
   `lib/moduleStore.ts`, `overlay/useOverlayModule.ts`, BuffsOverlay's `useWholeSnapshot`, EventLogOverlay's
   `useEventFeed`, plus `useOverlayCombat`'s world count, and delivery depends on hand-kept kind lists
   (`MODULE_READING_OVERLAYS`, `CHARACTER_AWARE_OVERLAYS` in `worldRebuilt.ts`, `METER_OVERLAYS` in
   `serveDeltas.ts`). The log-switch rule is now shared (`logSwitch.ts`); the newest-ask guard and re-ask are
   not. Direction: one overlay hook with a whole-snapshot mode, the kind lists derived from what each overlay
   reads.
3. **localStorage is both a cross-window bus and a store of player work** (architecture-10): 95 `setItem`
   call sites and 21 `storage` listeners in the renderer (counted 2026-12-13), outside the settings store's
   migration, backup, salvage and share machinery; several setters unguarded (`useRawPref`, `useMeterScope`),
   publishers swallow refused writes. A refused write or a lost Chromium profile loses Gaps done marks and kept
   readings with no backup. Direction: move durable player work into main's store; keep localStorage for
   view prefs and the bus, with guarded writes that log.

## Not done

- Requirement rows outside the findings: 190 "not merged" mentions remain in 27 requirement files, many
  likely stale. A sweep wants a script that checks each named branch against merge commits and the
  `main_community` reflog's fast-forwards.
