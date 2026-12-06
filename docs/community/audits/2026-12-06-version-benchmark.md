# Version benchmark: the last five releases against the trunk, RELEASE builds (2026-12-06)

The owner (2026-12-06): "I need a BEFORE and AFTER stats for the last 5 versions of the app. Do we
have a full UI tester that can go to each page after loading and click to see how long it takes to
load etc? I'm worried that all the log/engine changes have slowed things down. We need to compare
RELEASE mode performance on each."

## Answer

Measured 2026-12-06, 10:32 to 11:57, on copies of the owner's data (the live log, 104.8 MB, 1,210,787
events, and its archive). Three launches of each version, interleaved.

- **The log and engine changes did not slow the app down.** The engine's fold of the whole log is the
  same in all six (best of three 9.0 to 9.8 s), launch to the engine serving is the same (10.6 to
  11.6 s best of three), and idle costs nothing in any of them (under 1.2% of one core for every app
  process together, no file written in two idle minutes).
- **Since 0.1.64 the app is faster where the owner waits most**: the Overview shows its data about 11 s
  after the engine serves, where 0.1.60 to 0.1.63 took 22 to 27 s (median launch to Overview ready
  45.9 s in 0.1.60, 22.1 s in 0.1.64, 21.6 s after). The main window is up sooner too (bridge 1.7 s
  in 0.1.60, 0.7 s since 0.1.64: the boot bundle no longer carries every tab). The engine's peak memory
  fell from 579 MB to 454 MB in 0.1.64 and 428 MB after; main's from 410 MB to 313 MB.
- **One real regression, since 0.1.64: the FIRST visit to most tabs costs about 300 ms more** (Combat
  52 to 355 ms, Skills 20 to 333 ms, Alerts 45 to 353 ms). Cause: 0.1.64 loads each tab on first use
  (`6d1d6f18f`, React.lazy behind one Suspense boundary, from the 2026-12-03 efficiency review), and React
  19 keeps a Suspense fallback on screen for at least 300 ms once it has shown it
  (`globalMostRecentFallbackTime + 300` in react-dom 19.3.1), however fast the chunk loads. Every SECOND
  visit is as fast as before or faster (the 52 stops every version has: 3.1 s in 0.1.60, 2.5 s after).
  Likely fix, not built: switch views inside `startTransition` (React keeps the old tab on screen while the
  chunk loads, so no fallback and no 300 ms hold), or load the tab chunks at idle after the Overview is ready.
- **After against 0.1.64**, above 10%: the Maps first visit +76 ms (831 against 755) and its second visit
  +38 ms; the Pets first visit +64 ms (671 against 607, while its Gear section switch fell from 207 to
  34 ms with the Pets speed fix); renderer memory after the tour +75 MB (756 against 681). Each is small;
  causes below.
- **Totals are not like for like**: after has 26 left-nav tabs and 135 measured stops, 0.1.60 has 23 and
  105 (Collections, Quests with its Plan and quest pages, Pets, the World map and more sub-tabs since).
  The whole tour took 61.6 s after against 42.8 s in 0.1.60; over the stops every version has it is the
  300 ms first-visit hold (12.8 s against 6.4 s first visits, 2.5 s against 3.1 s second visits). Every
  version had the same three windows open (main, the toast strip, the con card).

## Regressions over 10%, after against 0.1.64 and 0.1.60, with causes

| What | 0.1.60 | 0.1.64 | after | Likely cause |
|---|---|---|---|---|
| First visit of a tab (20 of the 23 old tabs, most sub-tabs of the Gear area) | 20-200 ms | +300 ms | same as 0.1.64 | Tabs load on first use since 0.1.64 (`6d1d6f18f`); React 19 holds a shown Suspense fallback for 300 ms. Second visits unchanged or faster. |
| Maps, first visit | 159 ms | 755 ms | 831 ms | 0.1.64: the World map became the landing view, its own lazy chunk (`3e8a42ed0`), plus the 300 ms hold. After: +76 ms first and +38 ms second visit, likely the tab state kept per tab (`f9d7009ff` Back puts each tab back as it was left, `d28909bcc` every tab keeps its searches and filters); not isolated. |
| Pets, first visit | (no tab) | 607 ms | 671 ms | Likely the pet read from your own summon cast and Pet facts measured from casts (`997562c6f`, `bdac42ade`, `66baf0de9`): more work when the tab mounts; not isolated. Its Gear section switch got 6 times faster (`2345a794e`). |
| Spell sets, first visit | 380 ms | 486 ms | 479 ms | 0.1.61 turned Lines into Spell sets with the suggested set on top (more content, `dd8d7549c`); not a slowdown of the same screen. Its second visit fell from 79 to 24 ms. |
| Renderer memory after the tour | 657 MB | 681 MB | 756 MB | More tabs visited and kept (26 against 23 nav tabs, each lazy chunk stays loaded); the after +75 MB over 0.1.64 is not isolated. All processes together: 1,853 MB in 0.1.60, 1,707 in 0.1.64, 1,717 after (main and engine fell more than the renderers rose). |

Not regressions, though asked about: the **engine state journal** (after) adds nothing measurable at launch
(serving 11.0 s against 11.4 s) and writes nothing while the log is quiet; its cost is in play, which this
benchmark does not replay (the 2026-12-05 resource diet measured it). The **no-rewrite-at-launch** change
cannot show here: every launch starts from a fresh userData, so there are no state files to rewrite. The
**reading-log bar from the first second** (`c8556170d`) costs nothing visible (main window bridge 0.71 s in
both 0.1.64 and after).

## Other things the run found

- **Every version freezes the main window's renderer for 6.5 to 7 s after the engine serves**, part of the
  wait for the Overview. Profiled (renderer CPU profile from the bridge to Overview ready, 0.1.63 and
  after): `countTurnIns` (`features/posky/turnInCelebration.ts`), called from `progressFolds.ts` line 249 via
  `useTurnInLedger` / `useQuestTurnInWatch` in `AppCelebrations`, which is always mounted. It walks every
  turn-in of the whole history (the archive included) against every Sky quest, lower-casing names and
  building item keys inside the inner loop. Its memo is keyed on `[trades, rejected]`, and `rejected` is
  rebuilt whenever the progress object changes, so each quest turn-in the hook persists (one
  `setQuestTurnIns` IPC per quest, each answered with a new progress) likely re-runs the whole walk.
  On the main side the same persisting costs about 2.8 s at launch (main CPU profile): each
  `setQuestTurnIns` makes three `structuredClone`s of the whole progress store (`storeCache.ts` `copy`,
  through `getProgress` and `setProgress`). Part of that is first-launch work (a fresh userData has
  no turn-ins stored yet), but any new turn-in in play re-runs the walk. A giver-keyed index of the Sky
  quests, and a memo on `trades` alone with `rejected` applied after, would remove most of it. Not built.
- **Updating to a version whose engine captures a new module refolds the whole archive once** (after
  captures `questReads` and `npcTalk`, which the owner's segments lack): about 2 minutes of a second engine
  on the first launch after the update, every later launch none. The run measured after from an archive
  that one warm-up launch had refreshed (method, step 3).
- **The owner's live log is 8.5 KB over the 100 MiB auto-archive limit** (104.87 MB at 01:00): his next
  launch with Keep log history on will archive it (about 105 MB read and gzipped, once).

## Noise

EverQuest was running only during the first launch (0.1.60, round 1); the owner stopped playing at about
10:36. Other helpers' builds and tests ran on the machine through the run (three to four `engined.exe`
were seen besides ours), which is what the slow outliers are (engine scans of 13.5 to 19.7 s against
about 9.5 s). The rounds were interleaved, so each version met that load about equally; the medians
carry it, and the best of three shows the versions without it:

| Best of 3 | 0.1.60 | 0.1.61 | 0.1.62 | 0.1.63 | 0.1.64 | after |
|---|---|---|---|---|---|---|
| Engine scan (ms) | 9471 | 9755 | 9579 | 8959 | 9514 | 9623 |
| Launch to serving (ms) | 11182 | 11601 | 11147 | 10801 | 10598 | 10609 |
| Launch to Overview ready (ms) | 34047 | 33552 | 35374 | 33969 | 21245 | 13014 |
| Overview ready after serving (ms) | 22865 | 21951 | 22956 | 23144 | 10647 | 2020 |
| Tour, whole walk (ms) | 41763 | 41034 | 41084 | 48045 | 61659 | 61409 |

(After's 2.0 s best Overview gap is one run; its other two were 11.0 and 11.5 s, like 0.1.64's.)

## The tables

Generated by `perfTour.mts report --after after --base 0.1.64,0.1.60`, unedited. "Visit 1" of a tab is the
first click on it in the launch; Overview's first visit is the launch itself (its row is the second visit).
A sub-tab's visit 1 is its first click; the tab it lands on is counted once by the nav click, so its own
row starts at the click back to it, so a landing sub-tab shows in the second-visit table only (Maps landed
on Zone, then labelled Map, in 0.1.60 to 0.1.63, and on World since 0.1.64). Clicks that changed nothing
(the Raid Targets era tabs, Kunark not open yet) are left out. Moved or renamed: Spells' Loadout sub-tab
(0.1.60 only) folded into Spell sets in 0.1.61; Maps' Map sub-tab is Zone since 0.1.64 (same testid); the
Pets tab is the Pet Den, its sub-tabs Pet facts, Exaltations and Gear.

Runs per version: 0.1.60 3 (58867d998), 0.1.61 3 (a2c2da876), 0.1.62 3 (eee5c1ea9), 0.1.63 3 (645e9aecc), 0.1.64 3 (fd807cbd1), after 3 (a9f9f4cc1).
Cells: median ±half the range over the runs. Times in ms from just before the launch unless named otherwise.

#### Launch, fold and idle totals

| Metric | 0.1.60 | 0.1.61 | 0.1.62 | 0.1.63 | 0.1.64 | after | after vs 0.1.64 | after vs 0.1.60 |
|---|---|---|---|---|---|---|---|---|
| Launch: first window (ms) | 1653 ±525 | 1204 ±76 | 1933 ±461 | 1144 ±462 | 546 ±342 | 549 ±99 | +1% | -67% |
| Launch: main window bridge (ms) | 1666 ±837 | 1216 ±108 | 1941 ±473 | 1287 ±449 | 710 ±354 | 712 ±119 | +0% | -57% |
| Startup profile: window created (main ms) | 749 ±193 | 542 ±21 | 526 ±221 | 525 ±32 | 199 ±7 | 212 ±35 | +7% | -72% |
| Startup profile: renderer hydrated (main ms) | 1796 ±517 | 1286 ±56 | 2012 ±519 | 1220 ±449 | 570 ±340 | 581 ±95 | +2% | -68% |
| Launch: engine process started (ms) | 932 ±289 | 697 ±44 | 1247 ±420 | 634 ±454 | 326 ±341 | 331 ±64 | both negligible | -64% |
| Launch: fold landed (ms) | 18433 ±5881 | 11754 ±1955 | 12106 ±4666 | 10484 ±618 | 11019 ±609 | 10669 ±2890 | -3% | -42% |
| Launch: serving (ms) | 18706 ±5936 | 12076 ±1895 | 12418 ±4752 | 10807 ±459 | 11402 ±742 | 10994 ±2932 | -4% | -41% |
| Launch: Overview ready (ms) | 45906 ±11692 | 35085 ±5820 | 36145 ±7298 | 34862 ±812 | 22108 ±845 | 21637 ±7471 | -2% | -53% |
| Overview ready after serving (ms) | 27200 ±5756 | 23009 ±3925 | 24998 ±3182 | 23162 ±824 | 10706 ±103 | 11028 ±4732 | +3% | -59% |
| Engine scan, its own clock (ms) | 16168 ±5136 | 10127 ±1889 | 9779 ±4063 | 8971 ±164 | 9922 ±280 | 9707 ±2618 | -2% | -40% |
| Engine spell DB (ms) | 26 ±15 | 23 ±4 | 22 ±7 | 20 ±5 | 21 ±1 | 22 ±4 | both negligible | both negligible |
| Engine peak working set (MB) | 579 ±1 | 579 ±0 | 581 ±1 | 580 ±1 | 454 ±1 | 428 ±0 | -6% | -26% |
| Tour, whole walk (ms) | 42815 ±2759 | 41134 ±1387 | 41287 ±192 | 48085 ±349 | 61787 ±144 | 61572 ±170 | -0% | +44% **REGRESSION** |
| Idle CPU, all app processes (% of a core) | 0.92 ±0.44 | 0.76 ±0.36 | 0.95 ±0.14 | 1.18 ±0.05 | 0.76 ±0.04 | 1.04 ±0.33 | both negligible | both negligible |
| Idle CPU, main (%) | 0.36 ±0.15 | 0.34 ±0.16 | 0.33 ±0.08 | 0.39 ±0.02 | 0.04 ±0.01 | 0.04 ±0.02 | both negligible | both negligible |
| Idle CPU, renderers (%) | 0.46 ±0.18 | 0.26 ±0.20 | 0.38 ±0.04 | 0.68 ±0.07 | 0.62 ±0.05 | 0.64 ±0.29 | both negligible | both negligible |
| Idle CPU, GPU process (%) | 0.12 ±0.14 | 0.13 ±0.07 | 0.31 ±0.16 | 0.05 ±0.01 | 0.07 ±0.02 | 0.09 ±0.11 | both negligible | both negligible |
| Idle CPU, engine (%) | 0.08 ±0.02 | 0.05 ±0.03 | 0.04 ±0.01 | 0.08 ±0.02 | 0.03 ±0.01 | 0.05 ±0.03 | both negligible | both negligible |
| Memory after idle, all processes (MB) | 1853 ±113 | 1812 ±112 | 1996 ±115 | 1843 ±65 | 1707 ±98 | 1717 ±29 | +1% | -7% |
| Memory after idle, main (MB) | 410 ±20 | 408 ±16 | 444 ±20 | 413 ±11 | 347 ±19 | 313 ±1 | -10% | -24% |
| Memory after idle, renderers (MB) | 657 ±49 | 608 ±58 | 674 ±43 | 638 ±16 | 681 ±26 | 756 ±30 | +11% **REGRESSION** | +15% **REGRESSION** |
| Memory after idle, engine (MB) | 573 ±1 | 572 ±0 | 574 ±1 | 573 ±1 | 447 ±1 | 421 ±0 | -6% | -26% |
| Idle I/O written, engine (MB) | 0.00 ±0.00 | 0.00 ±0.00 | 0.00 ±0.00 | 0.00 ±0.00 | 0.00 ±0.00 | 0.00 ±0.00 | both negligible | both negligible |
| Idle I/O written, main (MB, pipes included) | 0.00 ±0.00 | 0.00 ±0.00 | 0.00 ±0.00 | 0.00 ±0.00 | 0.00 ±0.00 | 0.00 ±0.00 | both negligible | both negligible |
| Idle userData writes (file write moments) | 0 ±0 | 0 ±0 | 0 ±0 | 0 ±0 | 0 ±0 | 0 ±0 | both negligible | both negligible |
| Idle userData writes (MB at those moments) | 0.00 ±0.00 | 0.00 ±0.00 | 0.00 ±0.00 | 0.00 ±0.00 | 0.00 ±0.00 | 0.00 ±0.00 | both negligible | both negligible |
| Tour, the 44 stops every version has, visit 1 (sum ms) | 6374 ±1274 | 6205 ±964 | 6268 ±134 | 6248 ±241 | 12707 ±52 | 12820 ±63 | +1% | +101% **REGRESSION** |
| Tour, the 52 stops every version has, visit 2 (sum ms) | 3066 ±1242 | 2576 ±403 | 2723 ±50 | 2727 ±119 | 2445 ±64 | 2455 ±41 | +0% | -20% |
| Left-nav tabs | 23 | 23 | 23 | 25 | 26 | 26 |  |  |
| Stops measured in the tour | 105 | 103 | 103 | 121 | 135 | 135 |  |  |
| Windows open (main + overlays + cursor ring) | 3 | 3 | 3 | 3 | 3 | 3 |  |  |
| Fold events (engine) | 1210787 | 1210787 | 1210787 | 1210787 | 1210787 | 1210787 |  |  |
| Blocked network attempts | 0 | 0 | 0 | 0 | 0 | 0 |  |  |
| Runs where the archive refresh still ran | 0 | 0 | 0 | 0 | 0 | 0 |  |  |
| Runs with EverQuest running | 0-1 | 0 | 0 | 0 | 0 | 0 |  |  |

#### Tabs, first visit (click to ready, ms)

| Tab (testid, label) | 0.1.60 | 0.1.61 | 0.1.62 | 0.1.63 | 0.1.64 | after | after vs 0.1.64 | after vs 0.1.60 |
|---|---|---|---|---|---|---|---|---|
| `nav-combat` Combat | 52 ±12 | 46 ±18 | 47 ±1 | 54 ±3 | 356 ±2 | 355 ±5 | -0% | +583% **REGRESSION** |
| `nav-loot` Loot | 197 ±51 | 172 ±55 | 193 ±32 | 195 ±11 | 378 ±2 | 379 ±8 | +0% | +92% **REGRESSION** |
| `nav-bazaar` Bazaar | 436 ±30 | 424 ±34 | 426 ±5 | 420 ±23 | 419 ±7 | 422 ±5 | +1% | -3% |
| `nav-gaps` Wiki Gaps | 784 ±182 | 775 ±184 | 769 ±32 | 774 ±83 | 815 ±15 | 802 ±14 | -2% | +2% |
| `nav-buffs` Buffs | 67 ±15 | 53 ±19 | 58 ±4 | 63 ±4 | 375 ±9 | 372 ±1 | -1% | +455% **REGRESSION** |
| `nav-leveling` Leveling | 201 ±30 | 173 ±67 | 171 ±4 | 162 ±26 | 426 ±2 | 428 ±2 | +0% | +113% **REGRESSION** |
| `nav-leveling > leveling-tab-guide` Guide | 196 ±19 | 181 ±14 | 172 ±4 | 172 ±24 | 177 ±1 | 189 ±3 | +7% | -4% |
| `nav-skills` Skills | 20 ±7 | 19 ±4 | 18 ±1 | 22 ±6 | 333 ±1 | 333 ±0 | +0% | +1565% **REGRESSION** |
| `nav-aa` Alt. Adv. | 48 ±23 | 48 ±16 | 47 ±2 | 51 ±6 | 345 ±1 | 346 ±2 | +0% | +621% **REGRESSION** |
| `nav-aa > aa-tab-general` General 32/32 | 27 ±6 | 23 ±6 | 24 ±1 | 23 ±6 | 23 ±1 | 23 ±1 | both negligible | both negligible |
| `nav-aa > aa-tab-archetype` Archetype 24/26 | 23 ±3 | 20 ±7 | 20 ±0 | 20 ±2 | 19 ±1 | 20 ±2 | both negligible | both negligible |
| `nav-aa > aa-tab-class` Class 8/16 | 16 ±5 | 15 ±4 | 15 ±1 | 15 ±1 | 15 ±1 | 15 ±0 | both negligible | both negligible |
| `nav-aa > aa-tab-special` Special | 31 ±6 | 21 ±5 | 20 ±0 | 20 ±1 | 19 ±1 | 20 ±2 | both negligible | both negligible |
| `nav-mobs` Mobs | 51 ±8 | 42 ±14 | 41 ±2 | 44 ±1 | 336 ±1 | 337 ±1 | +0% | +561% **REGRESSION** |
| `nav-gear` Gear | 342 ±101 | 314 ±124 | 315 ±15 | 318 ±4 | 597 ±7 | 621 ±24 | +4% | +82% **REGRESSION** |
| `nav-gear > tab-bis` Best in slot | 195 ±82 | 182 ±44 | 185 ±26 | 183 ±3 | 358 ±1 | 358 ±1 | +0% | +84% **REGRESSION** |
| `nav-gear > tab-plan` Recommended | 64 ±30 | 65 ±27 | 65 ±2 | 69 ±3 | 335 ±7 | 336 ±1 | +0% | +425% **REGRESSION** |
| `nav-gear > tab-planner` Exaltations | 108 ±50 | 103 ±14 | 101 ±2 | 115 ±3 | 411 ±3 | 408 ±3 | -1% | +278% **REGRESSION** |
| `nav-gear > tab-voidMotes` Void motes | 23 ±13 | 24 ±1 | 23 ±0 | 29 ±2 | 330 ±1 | 332 ±1 | +1% | +1343% **REGRESSION** |
| `nav-gear > tab-character` Character | 102 ±45 | 84 ±24 | 88 ±4 | 89 ±2 | 390 ±16 | 399 ±8 | +2% | +291% **REGRESSION** |
| `nav-gear > tab-wishlist` Wish list | 72 ±29 | 65 ±6 | 64 ±1 | 73 ±4 | 334 ±1 | 335 ±1 | +0% | +365% **REGRESSION** |
| `nav-maps` Maps | 159 ±48 | 155 ±13 | 143 ±4 | 143 ±5 | 755 ±18 | 831 ±3 | +10% **REGRESSION** | +423% **REGRESSION** |
| `nav-maps > maps-tab-map` Zone | n/a (not in this version) | n/a (not in this version) | n/a (not in this version) | n/a (not in this version) | 128 ±9 | 132 ±5 | +3% |  |
| `nav-maps > maps-tab-advice` Where to level | 45 ±16 | 40 ±0 | 40 ±4 | 40 ±2 | 40 ±1 | 40 ±2 | both negligible | both negligible |
| `nav-maps > maps-tab-guide` Leveling guide | 6 ±1 | 6 ±2 | 6 ±0 | 7 ±1 | 7 ±0 | 7 ±1 | both negligible | both negligible |
| `nav-tradeskills` Tradeskills | 130 ±46 | 116 ±24 | 114 ±16 | 119 ±22 | 431 ±2 | 433 ±3 | +0% | +233% **REGRESSION** |
| `nav-collections` Collections(beta) | n/a (not in this version) | n/a (not in this version) | n/a (not in this version) | 124 ±24 | 425 ±9 | 411 ±12 | -3% |  |
| `nav-collections > collections-chapter:The Plane of Sky` The Plane of Sky72/96 | n/a (not in this version) | n/a (not in this version) | n/a (not in this version) | 58 ±2 | 55 ±1 | 55 ±1 | +0% |  |
| `nav-collections > collections-chapter:The Planes of Hate and Fear: Iksar` The Planes of Hate and Fear: | n/a (not in this version) | n/a (not in this version) | n/a (not in this version) | 10 ±2 | 8 ±1 | 8 ±0 | both negligible |  |
| `nav-collections > collections-chapter:Kunark Class Armor` Kunark Class Armor0/77 | n/a (not in this version) | n/a (not in this version) | n/a (not in this version) | 17 ±2 | 15 ±1 | 14 ±1 | both negligible |  |
| `nav-collections > collections-chapter:Class Epic Weapons` Class Epic Weapons0/20 | n/a (not in this version) | n/a (not in this version) | n/a (not in this version) | 11 ±4 | 9 ±1 | 8 ±1 | both negligible |  |
| `nav-pets` Pets(beta) | n/a (not in this version) | n/a (not in this version) | n/a (not in this version) | n/a (not in this version) | 607 ±11 | 671 ±7 | +11% **REGRESSION** |  |
| `nav-pets > pets-section-facts` Pet facts | n/a (not in this version) | n/a (not in this version) | n/a (not in this version) | n/a (not in this version) | 29 ±1 | 22 ±1 | both negligible |  |
| `nav-pets > pets-section-exalt` Exaltations | n/a (not in this version) | n/a (not in this version) | n/a (not in this version) | n/a (not in this version) | 47 ±1 | 45 ±2 | both negligible |  |
| `nav-bosses` Raid Targets | 77 ±20 | 58 ±14 | 53 ±2 | 56 ±11 | 355 ±1 | 359 ±1 | +1% | +366% **REGRESSION** |
| `nav-slayer` Achievements | 366 ±18 | 363 ±14 | 363 ±1 | 363 ±3 | 363 ±2 | 365 ±2 | +1% | -0% |
| `nav-unlocks` Unlocks | 522 ±83 | 503 ±35 | 539 ±22 | 512 ±14 | 400 ±4 | 400 ±5 | +0% | -23% |
| `nav-posky` Plane of Sky | 168 ±56 | 153 ±46 | 153 ±9 | 149 ±10 | 413 ±4 | 413 ±3 | +0% | +146% **REGRESSION** |
| `nav-posky > posky-tab-ready` Ready | 17 ±5 | 15 ±2 | 15 ±1 | 14 ±2 | 18 ±3 | 15 ±0 | both negligible | both negligible |
| `nav-posky > posky-tab-targets` Targets (16) | 22 ±10 | 15 ±11 | 20 ±1 | 21 ±2 | 20 ±1 | 23 ±1 | both negligible | both negligible |
| `nav-posky > posky-tab-cleanup` Cleanup (9) | 55 ±24 | 51 ±19 | 44 ±1 | 23 ±9 | 23 ±1 | 22 ±1 | both negligible | -60% |
| `nav-posky > posky-tab-classes` Classes | 17 ±10 | 18 ±6 | 17 ±1 | 16 ±1 | 17 ±2 | 15 ±1 | both negligible | both negligible |
| `nav-posky > posky-tab-ignored` Ignored | 3 ±2 | 3 ±1 | 3 ±0 | 3 ±0 | 3 ±0 | 3 ±0 | both negligible | both negligible |
| `nav-quests` Quests(beta) | n/a (not in this version) | n/a (not in this version) | n/a (not in this version) | 472 ±23 | 389 ±2 | 414 ±8 | +6% |  |
| `nav-quests > plan` Plan | n/a (not in this version) | n/a (not in this version) | n/a (not in this version) | n/a (not in this version) | 20 ±1 | 21 ±1 | both negligible |  |
| `nav-quests > back to list` Back | n/a (not in this version) | n/a (not in this version) | n/a (not in this version) | 43 ±2 | 30 ±1 | 31 ±1 | both negligible |  |
| `nav-quests > quest page` first quest | n/a (not in this version) | n/a (not in this version) | n/a (not in this version) | 52 ±15 | 43 ±2 | 49 ±0 | both negligible |  |
| `nav-spells` Spells | 392 ±37 | 387 ±18 | 381 ±2 | 384 ±4 | 391 ±6 | 387 ±3 | -1% | -1% |
| `nav-spells > tab-spellUpgrades` Upgrades | 331 ±5 | 331 ±5 | 332 ±1 | 332 ±1 | 333 ±1 | 333 ±1 | +0% | +1% |
| `nav-spells > tab-spellLines` Spell sets | 380 ±25 | 610 ±44 | 493 ±26 | 496 ±5 | 486 ±8 | 479 ±5 | -1% | +26% **REGRESSION** |
| `nav-factions` Factions | 418 ±45 | 406 ±18 | 410 ±12 | 420 ±4 | 391 ±2 | 388 ±1 | -1% | -7% |
| `nav-alerts` Alerts | 45 ±21 | 39 ±12 | 37 ±4 | 48 ±1 | 353 ±1 | 353 ±5 | +0% | +684% **REGRESSION** |
| `nav-macros` Macros | 51 ±31 | 43 ±11 | 45 ±1 | 51 ±2 | 362 ±1 | 361 ±3 | -0% | +608% **REGRESSION** |
| `nav-macros > macros-tab-library` Library | 14 ±6 | 12 ±2 | 12 ±2 | 13 ±1 | 13 ±1 | 12 ±0 | both negligible | both negligible |
| `nav-macros > macros-tab-reference` Reference | 23 ±14 | 25 ±10 | 23 ±1 | 24 ±1 | 24 ±1 | 23 ±1 | both negligible | both negligible |
| `nav-overlays` Overlays | 52 ±26 | 47 ±8 | 43 ±2 | 51 ±1 | 359 ±2 | 359 ±1 | +0% | +590% **REGRESSION** |
| `nav-timers` Timers | 21 ±11 | 21 ±2 | 21 ±1 | 27 ±2 | 333 ±1 | 332 ±1 | -0% | +1481% **REGRESSION** |
| `nav-spells > tab-spellLoadout` Loadout | 364 ±24 | n/a (not in this version) | n/a (not in this version) | n/a (not in this version) | n/a (not in this version) | n/a (not in this version) |  |  |

#### Tabs, second visit (click to ready, ms)

| Tab (testid, label) | 0.1.60 | 0.1.61 | 0.1.62 | 0.1.63 | 0.1.64 | after | after vs 0.1.64 | after vs 0.1.60 |
|---|---|---|---|---|---|---|---|---|
| `nav-combat` Combat | 24 ±19 | 22 ±6 | 20 ±1 | 25 ±2 | 23 ±1 | 22 ±1 | both negligible | both negligible |
| `nav-loot` Loot | 100 ±58 | 84 ±29 | 88 ±3 | 93 ±2 | 60 ±1 | 57 ±15 | -5% | -43% |
| `nav-bazaar` Bazaar | 83 ±49 | 63 ±24 | 66 ±17 | 64 ±11 | 69 ±8 | 67 ±12 | -3% | -19% |
| `nav-gaps` Wiki Gaps | 130 ±78 | 152 ±66 | 159 ±28 | 167 ±22 | 150 ±3 | 151 ±8 | +1% | +16% (within noise) |
| `nav-buffs` Buffs | 49 ±24 | 40 ±15 | 45 ±17 | 45 ±1 | 47 ±2 | 48 ±3 | both negligible | both negligible |
| `nav-leveling` Leveling | 64 ±25 | 60 ±23 | 60 ±1 | 60 ±5 | 63 ±2 | 64 ±4 | +2% | +0% |
| `nav-leveling > leveling-tab-guide` Guide | 137 ±60 | 134 ±45 | 140 ±9 | 133 ±9 | 131 ±3 | 153 ±5 | +17% (within noise) | +12% (within noise) |
| `nav-leveling > leveling-tab-stats` Stats | 67 ±21 | 57 ±5 | 51 ±1 | 55 ±9 | 52 ±3 | 52 ±1 | +0% | -22% |
| `nav-skills` Skills | 21 ±6 | 14 ±1 | 13 ±1 | 17 ±4 | 17 ±1 | 17 ±1 | both negligible | both negligible |
| `nav-aa` Alt. Adv. | 33 ±14 | 30 ±6 | 30 ±3 | 32 ±2 | 33 ±2 | 34 ±1 | both negligible | both negligible |
| `nav-aa > aa-tab-general` General 32/32 | 19 ±10 | 19 ±9 | 18 ±1 | 19 ±1 | 18 ±1 | 18 ±1 | both negligible | both negligible |
| `nav-aa > aa-tab-archetype` Archetype 24/26 | 17 ±8 | 17 ±1 | 18 ±2 | 17 ±1 | 17 ±1 | 17 ±1 | both negligible | both negligible |
| `nav-aa > aa-tab-class` Class 8/16 | 14 ±7 | 13 ±4 | 13 ±1 | 13 ±1 | 13 ±1 | 14 ±2 | both negligible | both negligible |
| `nav-aa > aa-tab-special` Special | 12 ±4 | 11 ±1 | 11 ±1 | 11 ±1 | 11 ±1 | 11 ±1 | both negligible | both negligible |
| `nav-aa > aa-tab-summary` Summary | 15 ±4 | 14 ±3 | 15 ±0 | 15 ±2 | 16 ±1 | 16 ±1 | both negligible | both negligible |
| `nav-mobs` Mobs | 37 ±44 | 34 ±6 | 35 ±1 | 40 ±2 | 38 ±3 | 37 ±3 | both negligible | both negligible |
| `nav-gear` Gear | 75 ±40 | 72 ±6 | 77 ±7 | 75 ±10 | 72 ±3 | 79 ±5 | +10% | +5% |
| `nav-gear > tab-bis` Best in slot | 151 ±88 | 145 ±21 | 146 ±3 | 152 ±18 | 152 ±3 | 147 ±4 | -3% | -3% |
| `nav-gear > tab-plan` Recommended | 35 ±16 | 33 ±1 | 33 ±5 | 36 ±2 | 37 ±1 | 35 ±4 | both negligible | both negligible |
| `nav-gear > tab-planner` Exaltations | 47 ±25 | 39 ±4 | 39 ±1 | 44 ±3 | 41 ±2 | 43 ±2 | both negligible | both negligible |
| `nav-gear > tab-voidMotes` Void motes | 21 ±12 | 19 ±3 | 20 ±4 | 22 ±2 | 24 ±3 | 23 ±2 | both negligible | both negligible |
| `nav-gear > tab-character` Character | 60 ±23 | 54 ±18 | 57 ±2 | 62 ±7 | 53 ±2 | 54 ±3 | +2% | -10% |
| `nav-gear > tab-wishlist` Wish list | 47 ±21 | 43 ±5 | 47 ±5 | 49 ±7 | 21 ±3 | 19 ±0 | both negligible | both negligible |
| `nav-gear > tab-gear` Gear | 86 ±31 | 75 ±6 | 66 ±0 | 69 ±3 | 68 ±2 | 70 ±1 | +3% | -19% |
| `nav-maps` Maps | 101 ±30 | 79 ±20 | 80 ±7 | 77 ±13 | 97 ±1 | 135 ±6 | +39% (within noise) | +34% (within noise) |
| `nav-maps > maps-tab-map` Zone | 102 ±31 | 69 ±20 | 72 ±15 | 65 ±33 | 84 ±9 | 72 ±3 | -14% | -29% |
| `nav-maps > maps-tab-advice` Where to level | 31 ±21 | 30 ±3 | 29 ±1 | 30 ±5 | 29 ±1 | 28 ±2 | both negligible | both negligible |
| `nav-maps > maps-tab-guide` Leveling guide | 4 ±1 | 3 ±1 | 3 ±0 | 3 ±1 | 3 ±1 | 4 ±1 | both negligible | both negligible |
| `nav-maps > maps-tab-world` World | n/a (not in this version) | n/a (not in this version) | n/a (not in this version) | n/a (not in this version) | 47 ±2 | 48 ±1 | both negligible |  |
| `nav-tradeskills` Tradeskills | 58 ±24 | 44 ±2 | 62 ±16 | 52 ±2 | 47 ±2 | 47 ±2 | both negligible | -19% |
| `nav-collections` Collections(beta) | n/a (not in this version) | n/a (not in this version) | n/a (not in this version) | 101 ±5 | 88 ±5 | 85 ±3 | -3% |  |
| `nav-collections > collections-chapter:The Plane of Sky` The Plane of Sky72/96 | n/a (not in this version) | n/a (not in this version) | n/a (not in this version) | 24 ±1 | 23 ±2 | 21 ±1 | both negligible |  |
| `nav-collections > collections-chapter:The Planes of Hate and Fear: Iksar` The Planes of Hate and Fear: | n/a (not in this version) | n/a (not in this version) | n/a (not in this version) | 9 ±1 | 7 ±1 | 7 ±1 | both negligible |  |
| `nav-collections > collections-chapter:Kunark Class Armor` Kunark Class Armor0/77 | n/a (not in this version) | n/a (not in this version) | n/a (not in this version) | 16 ±1 | 14 ±1 | 14 ±1 | both negligible |  |
| `nav-collections > collections-chapter:Class Epic Weapons` Class Epic Weapons0/20 | n/a (not in this version) | n/a (not in this version) | n/a (not in this version) | 10 ±0 | 9 ±1 | 8 ±0 | both negligible |  |
| `nav-collections > collections-chapter:The Planes of Hate and Fear` The Planes of Hate and Fear4 | n/a (not in this version) | n/a (not in this version) | n/a (not in this version) | 27 ±9 | 24 ±1 | 23 ±1 | both negligible |  |
| `nav-pets` Pets(beta) | n/a (not in this version) | n/a (not in this version) | n/a (not in this version) | n/a (not in this version) | 368 ±19 | 386 ±5 | +5% |  |
| `nav-pets > pets-section-facts` Pet facts | n/a (not in this version) | n/a (not in this version) | n/a (not in this version) | n/a (not in this version) | 27 ±4 | 18 ±1 | both negligible |  |
| `nav-pets > pets-section-exalt` Exaltations | n/a (not in this version) | n/a (not in this version) | n/a (not in this version) | n/a (not in this version) | 27 ±10 | 22 ±1 | both negligible |  |
| `nav-pets > pets-section-gear` Gear | n/a (not in this version) | n/a (not in this version) | n/a (not in this version) | n/a (not in this version) | 207 ±5 | 34 ±1 | -84% |  |
| `nav-bosses` Raid Targets | 20 ±10 | 21 ±2 | 20 ±2 | 25 ±1 | 46 ±6 | 45 ±3 | both negligible | both negligible |
| `nav-slayer` Achievements | 49 ±19 | 44 ±6 | 58 ±9 | 46 ±6 | 44 ±11 | 46 ±1 | both negligible | both negligible |
| `nav-unlocks` Unlocks | 284 ±72 | 222 ±8 | 225 ±49 | 223 ±4 | 107 ±21 | 105 ±0 | -2% | -63% |
| `nav-posky` Plane of Sky | 172 ±73 | 130 ±13 | 131 ±13 | 126 ±4 | 98 ±13 | 99 ±2 | +1% | -42% |
| `nav-posky > posky-tab-ready` Ready | 14 ±7 | 13 ±1 | 13 ±0 | 12 ±1 | 13 ±3 | 15 ±1 | both negligible | both negligible |
| `nav-posky > posky-tab-targets` Targets (16) | 14 ±5 | 14 ±2 | 14 ±2 | 13 ±1 | 13 ±1 | 16 ±1 | both negligible | both negligible |
| `nav-posky > posky-tab-cleanup` Cleanup (9) | 60 ±13 | 40 ±2 | 42 ±1 | 15 ±1 | 16 ±5 | 18 ±1 | both negligible | -70% |
| `nav-posky > posky-tab-classes` Classes | 11 ±2 | 10 ±1 | 10 ±1 | 7 ±1 | 8 ±0 | 8 ±1 | both negligible | both negligible |
| `nav-posky > posky-tab-ignored` Ignored | 3 ±0 | 3 ±1 | 3 ±1 | 3 ±0 | 3 ±1 | 3 ±0 | both negligible | both negligible |
| `nav-posky > posky-tab-quests` Quests | 90 ±43 | 92 ±18 | 84 ±3 | 86 ±10 | 83 ±3 | 82 ±4 | -1% | -9% |
| `nav-quests` Quests(beta) | n/a (not in this version) | n/a (not in this version) | n/a (not in this version) | 211 ±2 | 70 ±20 | 85 ±1 | +21% (within noise) |  |
| `nav-quests > plan` Plan | n/a (not in this version) | n/a (not in this version) | n/a (not in this version) | n/a (not in this version) | 14 ±1 | 14 ±1 | both negligible |  |
| `nav-quests > back to list` Back | n/a (not in this version) | n/a (not in this version) | n/a (not in this version) | 40 ±1 | 31 ±2 | 31 ±2 | both negligible |  |
| `nav-quests > quest page` first quest | n/a (not in this version) | n/a (not in this version) | n/a (not in this version) | 21 ±1 | 20 ±1 | 24 ±1 | both negligible |  |
| `nav-spells` Spells | 115 ±29 | 76 ±8 | 81 ±5 | 82 ±14 | 75 ±8 | 72 ±7 | -4% | -37% |
| `nav-spells > tab-spellUpgrades` Upgrades | 31 ±6 | 24 ±1 | 26 ±1 | 27 ±4 | 28 ±1 | 27 ±1 | both negligible | both negligible |
| `nav-spells > tab-spellLines` Spell sets | 79 ±28 | 74 ±4 | 20 ±5 | 25 ±4 | 25 ±1 | 24 ±2 | both negligible | -70% |
| `nav-spells > tab-spells` Spellbook | 82 ±60 | 71 ±11 | 74 ±28 | 75 ±9 | 75 ±1 | 73 ±2 | -3% | -11% |
| `nav-factions` Factions | 215 ±35 | 126 ±8 | 146 ±28 | 139 ±13 | 95 ±5 | 86 ±4 | -9% | -60% |
| `nav-alerts` Alerts | 35 ±11 | 30 ±1 | 32 ±3 | 37 ±3 | 37 ±2 | 36 ±2 | both negligible | both negligible |
| `nav-macros` Macros | 23 ±8 | 22 ±1 | 24 ±1 | 25 ±8 | 26 ±1 | 26 ±1 | both negligible | both negligible |
| `nav-macros > macros-tab-library` Library | 8 ±1 | 7 ±1 | 7 ±0 | 8 ±1 | 8 ±1 | 8 ±2 | both negligible | both negligible |
| `nav-macros > macros-tab-reference` Reference | 15 ±5 | 15 ±1 | 17 ±2 | 15 ±0 | 15 ±1 | 15 ±1 | both negligible | both negligible |
| `nav-macros > macros-tab-characters` Characters | 24 ±13 | 22 ±7 | 25 ±2 | 25 ±3 | 24 ±0 | 23 ±3 | both negligible | both negligible |
| `nav-overlays` Overlays | 29 ±8 | 29 ±1 | 33 ±6 | 33 ±1 | 36 ±3 | 32 ±1 | both negligible | both negligible |
| `nav-timers` Timers | 16 ±6 | 17 ±4 | 17 ±1 | 20 ±1 | 21 ±5 | 19 ±2 | both negligible | both negligible |
| `nav-overview` Overview | 27 ±14 | 24 ±11 | 25 ±6 | 27 ±1 | 27 ±1 | 26 ±3 | both negligible | both negligible |
| `nav-spells > tab-spellLoadout` Loadout | 52 ±22 | n/a (not in this version) | n/a (not in this version) | n/a (not in this version) | n/a (not in this version) | n/a (not in this version) |  |  |

#### Tab labels that differ between versions (same testid)

- `nav-maps > maps-tab-map`: 0.1.60 "Map", 0.1.61 "Map", 0.1.62 "Map", 0.1.63 "Map", 0.1.64 "Zone", after "Zone"
- `nav-spells > tab-spellLines`: 0.1.60 "Lines", 0.1.61 "Spell sets", 0.1.62 "Spell sets", 0.1.63 "Spell sets", 0.1.64 "Spell sets", after "Spell sets"


## How it was measured (re-runnable)

**What is compared.** The tags `community-0.1.60` to `community-0.1.64` and `main_community` at
`a9f9f4cc1` (2026-12-06 01:36, "after": with the engine `npcTalk` reader, the Pets speed fix, held counts
from the export, the spell-name and class-evidence changes, the leveling follow-ups and the engine state
journal), checked out and built right before its runs. (0.1.65 was cut after the run, at `9e169d424`:
after plus the quest split drops, the currency ledger, the pet level cap and a delta scrape; not measured.)
Each is built as it ships: `npm run build`
(electron-vite, production main, preload and renderer into the tree's own `out/`) and the release engine
(`cargo build --release -p engined`). Nothing is installed; the owner's installed app and his dev app are not touched.

**The instrument** is `tests/e2e/perfTour.mts` (a diagnostic, not a spec: `run-all.mts` never picks it
up), with `perfTourBuild.mts` (the builds), `perfTourSteps.mts` (the clicks and the ready rule) and
`perfTourReport.mts` (the tables). It reuses the e2e harness: `launchApp` (now able to launch another
checkout's build: `entry`, `engineBin`, `extraArgs`), `treeCounters` and `watchWrites`
(`resourceProbeSignals.mts`, the 2026-12-05 resource probe's).

One launch:

1. A staged install (a scratch folder): copies of the owner's client files the app reads
   (`spells_us.txt`, `spells_us_str.txt`, `dbstr_us.txt`, `Resources/Collection*.txt`, the four
   `Drywrought_oggok-*` `/outputfile` dumps, both `Drywrought_oggok_LO*.ini`, `maps/`), and a `Logs`
   folder replaced before every launch by a fresh copy of a pristine snapshot: the live
   `eqlog_Drywrought_oggok.txt` and its `companion-archive/` (4 archived logs, 4 segments, 13 months of
   history together). The originals were only read.
2. The snapshot's live log is cut to 104,791,969 bytes, just under the 100 MiB auto-archive limit
   (`AUTO_ARCHIVE_BYTES`, the same in every version), by dropping its last 14 minutes (861 lines). At
   104.87 MB the first launch with Keep log history on archives the log (it did in a trial: 105 MB read,
   gzipped and moved, main at 28% of a core during the idle stretch), a one-off that is not daily use.
3. The segments are stamped as written by the version under test (`producedBy`, `extrasTriedBy`,
   `learnedTriedBy`). The owner's carry 0.1.64, and any other version refolds every segment with a second
   engine at launch (`refreshLackingHistories`, once per update). Stamped, every version meets the archive
   as it does from its second launch on. A version that captures a module the segments lack still
   refreshes them (after: `questReads`, `npcTalk`); for it one warm-up launch (`run --warmup after`) keeps
   the refreshed Logs as `pristine-logs-after`, which its measured launches copy instead. The report counts
   launches where a refresh still ran (none).
4. A fresh userData holding one setting, Keep log history on (`logArchive.enabled`), as the owner runs.
   Uploads start off (no `wiki-observations.json`); checked after every launch.
5. The version is launched hidden (`EQ_E2E=1`: no window takes the screen, no single-instance lock, no
   sound-pack download) from its tree ROOT, as `electron-vite preview` and the installed `app.asar` are,
   so `app.getVersion()` answers the tag's version. (A launch of the bare `out-e2e/main/index.js` file,
   the e2e suite's way, answers Electron's own version; with the archive on, that refolded the whole
   archive at every launch.) The updater never runs unpackaged. Network is blocked three ways:
   `--proxy-server` to a dead port for Chromium, the proxy variables for Node, and main's `fetch`
   replaced by a stub that records and refuses (zero attempts recorded in every launch).
6. Timeline on the harness clock from just before the launch: first window, the main window's bridge,
   the engine process start (the engine's own uptime), `fold landed` (engine), `data-server serving`
   (main), and **Overview ready**: the Overview has content, no loading state and no DOM change for
   300 ms. Beside it the engine's own scan time and peak working set, and the startup profile.
7. 10 s to settle, then **the tour**, twice: every row of the version's own left nav (Preferences and the
   GitHub link are not tabs), then for each the first tab bar in the main column (area tabs, Maps, Leveling,
   AA, Pets sections, Collections chapters, Sky, Spells, Macros...), then the Quests pages (Plan and back, a
   quest page and back). A click is timed inside the page from `element.click()` to the last DOM change
   before 300 ms of quiet with no loading state (indeterminate progressbar, skeleton, a `*-loading` or
   `*-hydrating` testid, the engine launch banner, the log-read notes, "Reading log"), capped at 30 s.
   Stops are keyed by testid, so a renamed label still matches; a click that changed nothing (an era tab
   not open yet) is listed as a no-op.
8. **Idle**, 120 s, nothing touched: CPU seconds, working set and I/O bytes written per process (main,
   renderers, GPU, utility, engine; every process descends from this launch's main), files written in
   userData and the install (`fs.watch`).

Versions run interleaved, the order rotated each round (round 1: 0.1.60 first, round 2: 0.1.61 first,
...), three rounds, so drift (the game, other helpers' runs) lands on all of them. A cell is the median
and ± half the range of the three.

Re-run (Node 24 on `PATH`, from a worktree of this repo; the tags in their own worktrees with a
`node_modules` junction):

```sh
W=C:/git/everquest-companion/.claude/worktrees
git worktree add --detach $W/perf-tag-0.1.64 community-0.1.64      # one per tag,
git worktree add --detach $W/perf-after main_community             # one for the trunk; junction each
node --import tsx tests/e2e/perfTour.mts build --target-dir $W/perf-tour-target \
  --trees "$W/perf-after,$W/perf-tag-0.1.64,..."                    # --reuse-engine keeps a built engine
# only for a version whose launch refreshes the archive (the run counts archiveRefresh):
node --import tsx tests/e2e/perfTour.mts run --warmup after --versions "after=$W/perf-after" \
  --install $W/perf-tour-data/install --logs $W/perf-tour-data/pristine-logs --out <scratch> --idle 150
node --import tsx tests/e2e/perfTour.mts run --out $W/perf-tour-data/results --runs 3 --idle 120 \
  --install $W/perf-tour-data/install --logs $W/perf-tour-data/pristine-logs \
  --versions "0.1.64=$W/perf-tag-0.1.64,after=$W/perf-after,..."
node --import tsx tests/e2e/perfTour.mts report --out $W/perf-tour-data/results --after after \
  --base 0.1.64,0.1.60 --md report.md
```

A results folder can be resumed: a launch whose JSON exists is skipped. Afterwards delete the tag
worktrees (junction first, RULES.md rule 18), the staged install and the results.

**What it does not show.** The windows are hidden, so no frame is drawn and the GPU is not measured
("window shown" is the first window and the main window's bridge). Every launch starts from a fresh
userData: no stored state files, turn-ins or settings beyond the one switch, so first-launch work is in
every version's numbers and a change that only touches existing state (no rewrite at launch) cannot show.
No live lines are appended: play costs (the state journal, the meters) are the 2026-12-05 resource diet's.
Only Drywrought's log is staged (the owner's other characters' small logs are not).

**Traps met on the way** (each cost a run):

- One cargo target dir reused by the trees one after another does not work: the older tags linked the
  newer tree's `protocol` and `eqlog` and failed to compile. One fresh target dir per tree, deleted after
  (WORKFLOW.md, "Never share a CARGO_TARGET_DIR").
- The e2e file launch's `app.getVersion()` (Electron's version) made every launch refresh the archive.
- A live log over 100 MiB is archived by the first launch with the archive on.
- An arrow function as an object literal's property inside `page.evaluate` is named through tsx's
  `__name` and throws in the page (the fold-cost probe returned nothing until it was rewritten).
