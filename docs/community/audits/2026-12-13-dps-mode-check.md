# DPS mode check on the owner's log, against EQLogParser's rules (2026-12-13)

Status: one bug found and fixed (a fight's length left out damage its rows count; branch
`dps-check-1213`, engine commit "a fight's length covers the damage its rows count"). Every other
difference over 3% is a definition difference, sized below. Re-run after any meter change: "How to
re-run" at the bottom; `agent/INDEX.md` has the row.

## What was compared

- Log: a copy of the owner's live `eqlog_Drywrought_oggok.txt` (Dec 6 01:26 to Dec 13 02:26), read
  only. Main run: fold from Dec 10 00:00, fights whose first damage is Dec 11 00:00 or later: 437
  fights, 1,160 rows, 171 fights with "You + pet". Second run: Dec 6 (377 fights), for the only fight
  in the live log with two pets of yours in it.
- Ours: this branch's release `parity --snapshots` (every fight's `SegmentView`), then the meter's own
  code loaded from `src`: `petRows.meterPanel` with `dpsClock(mode, seg, 'out')`, `groupedPanel`,
  `meterScope.scopeModeRate`; Everyone scope; layouts nested (default), separate, grouped. Fight DPS
  and Active DPS are what the Combat tab and the overlay print.
- Reference: `scripts/community/dpsCheckRef.mts`, written for this check from EQLogParser's source
  (github.com/kauffman12/EQLogParser at 4da0c2ca, 2026-12-08; cloned into a scratch folder, read as
  data, nothing of it run). Its own line patterns read 277,835 damage and miss lines; the only
  damage-shaped lines it leaves are `X tries to cast a spell on you, but you are protected.` (no
  damage). 367 DoT ticks name no caster (`X has taken N damage by Spell.`): nobody's damage on either
  side. Rules taken from the source:
  - A fight row is one NPC name's engagement: a new row after a gap over 30 s
    (`FightProjection.EngagementGapS`) or after a strictly later line follows its slain line. Facts are
    hits AND misses aimed at the NPC (`FightSummarySource.AddDamage`).
  - A player's span in a row is its first to last fact on it (`StatsUtil.UpdateTimeSegments`).
  - Spans add through `TimeRange`: spans 6 s or less apart merge; each run counts `end - begin + 1`
    (`TimeRange.cs`, `Offset = 6`, `TimeSegment.Total`).
  - DPS = total / the player's own TimeRange; SDPS = total / the TimeRange of the selected rows' spans
    (`StatsUtil.CalculateRates`, `DamageStatsBuilder`). "+Pets" uses the union of the player's and the
    pets' spans.
  - Limit: which names are players and whose pet a pet is comes from the engine's rows (EQLogParser
    learns it from /who, group lines and its own pet rules, which EQ Legends' log does not support the
    same way). Damage on the fights' NPCs by names on no meter row: none.
- Pairing: "same window" = the reference's facts inside our fight's first to last damage second, in
  EQLogParser's rows clipped to it (isolates the time rules). "Whole rows" = EQLogParser's own rows,
  each given to the fight holding most of its facts (fight grouping).

## Headline result (after the fix, Dec 11 to Dec 13)

| Comparison | n | Raw within 1% | 3% | 10% | Over 10% | After B, C, A: within 1% | Damage totals within 1% |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Fight headline vs raid SDPS | 437 | 49 | 212 | 411 | 26 | 422 | 433 |
| Fight DPS per row vs SDPS | 1,160 | 109 | 514 | 1,091 | 69 | 1,120 | 1,151 |
| Fight "You + pet" vs +Pets SDPS | 171 | 13 | 70 | 162 | 9 | 164 | 168 |
| Active DPS per row vs DPS | 1,160 | 86 | 410 | 927 | 233 | 1,135 | 1,151 |
| Active "You + pet" vs +Pets DPS | 171 | 4 | 37 | 121 | 50 | 163 | 163 |

- Fight matches the reference's SDPS within 1% on 49 of 437 fights, within 3% on 212, within 10% on
  411. The gap is EQLogParser's +1 s (C): it alone is the cause of 207 of the 225 fights over 3%.
  With B and C taken out, 422 of 437 fights are within 1%; what is left is clock edges (E, below).
- The damage counted is the same: 420 of 437 fights and 1,142 of 1,160 rows have identical totals in
  the window, 433 and 1,151 within 1%; the rest are the opening-second rows below.
- No difference over 3% is unexplained (`UNEXPLAINED` 0): every one is a definition below, or the
  bug, now fixed.
- Dec 6 run (377 fights, mostly short solo fights): totals 377 of 377 within 1%; after B, C, A 360
  of 377 fights within 1%, the other 17 all E (the span counting hits on you); the +1 s weighs more
  (-50% on the many 1 s fights).

## Invariants (every fight)

| Invariant | Result |
| --- | --- |
| Fight rows sum to the fight's headline (`outDps`), nested and separate | 437 of 437 (and 377 of 377 on Dec 6), to 1e-9 |
| Fight "You + pet" = (your total + your pets' totals) / fight length = sum of the separate rows | 171 of 171 |
| Active = the meter before the DPS mode (`fb1d7fb9e`), deep-equal panels, three layouts plus your drill | 437 of 437 |
| Both: each row's `activeDps` = the old meter's `dps` | 437 of 437 |
| Live at the end second = the closed fight (headline and every row's Fight DPS, by log name) | 27 fights folded again cut mid-fight (41 cuts), 0 breaches; 4 breaches in 2 fights before the fix |
| A pet that died mid-fight keeps its total, its Fight DPS falls, its Active DPS stays | 8 pets in 7 fights, all held (table below) |
| Two of your pets in one fight | One fight in the whole live log (Dec 6 17:24:51, a giant polar bear: Kibtik died, Goner summoned): rows sum, You + pet exact, live = closed |

A pet that died mid-fight, cut at its death, halfway to the fight's end, and at the end:

| Fight | Pet | At | Fight clock s | Pet total | Fight DPS | Active DPS |
| --- | --- | --- | --- | --- | --- | --- |
| e63 Skeletal soldier (Dec 11) | Kaseker (yours) | 00:17:21 | 4 | 4,315 | 1,079 | 1,438 |
| | | 00:17:51 | 34 | 4,315 | 127 | 1,438 |
| | | 00:18:21 | 64 | 4,315 | 67 | 1,438 |
| e63 | Jebobn (Malkil's) | 00:18:05 | 48 | 25,188 | 525 | 614 |
| | | 00:18:21 | 64 | 25,188 | 394 | 614 |
| e77 Nexona | Geker | 00:42:35 / 00:43:00 / 00:43:25 | 26 / 51 / 76 | 3,270 | 126 / 64 / 43 | 136 |
| e132 a drolvarg sentry | Gober | 21:24:13 / 21:24:26 / 21:24:39 | 233 / 246 / 259 | 23,518 | 101 / 96 / 91 | 104 |
| e136 a drolvarg sentry | Janer (Revilus's) | 21:36:53 / 21:37:19 / 21:37:44 | 21 / 47 / 72 | 6,358 | 303 / 135 / 88 | 318 |
| e208 a racnar (Dec 12) | Labann | 00:39:00 / 00:39:25 / 00:39:49 | 8 / 33 / 57 | 1,356 | 170 / 41 / 24 | 170 |
| e488 Nexona (Dec 13) | Jenarer | 01:58:48 / 01:59:54 / 02:01:00 | 16 / 82 / 148 | 1,403 | 88 / 17 / 9 | 100 |
| e163 a giant polar bear (Dec 6) | Kibtik | 17:25:15 / 17:25:43 / 17:26:10 | 24 / 52 / 79 | 1,915 | 80 / 37 / 24 | 83 |

Active is the tester's "died at 258 DPS and remained there"; Fight is the falling figure.

Rows whose id changes after the fight (5): a pet named later moves to its owner's row
(`member:vonarn` became `allypet:malkil:vonarn`, `allypet:malkil:labann` became `pet:labann#6`). Same
name, same damage, same rate: the live check compares by log name.

## Bug found and fixed: a fight's length left out damage its rows count

- Proof (Dec 11 22:54:47, a chromadrac): Revilus's pet Jibaner hit for 629 from :48 to :50, all counted
  in the fight, but the fight was 1 s long (its last attributed line at :47). Fight DPS put it at 629,
  twice its own clock's 315 (impossible when one divisor covers the whole fight). e392 a revenant: a
  stranger at 431 Fight DPS against 258 Active. Before the fix, 9 rows in 7 fights had an own clock
  longer than their fight; the live check at the end second disagreed with the closed fight in 2 (e165,
  e207: the headline 3% low live, then raised by lines booked after the last attributed one).
- Cause: damage booked aggregate-only (a group mate's pet, a stranger: `routing.rs route_other_damage`,
  `route_ally_pet_damage`) went into the open fight's totals but never moved `enc.last_ts`, which is
  both the closure clock and what `durationSec` was measured to.
- Fix (`engine/crates/fold`): `Encounter::span_end_ts`, the last damage line booked into the fight at
  all, and `span_ms()`; `durationSec` (summary, selected view, live rows) and the stay clocks run to it.
  `last_ts` is unchanged, so such a line still cannot hold a fight open. Test:
  `engine/crates/fold/tests/fight_span_booked.rs`.
- Effect on Dec 11 to 13 (engine before against after): 15 of 437 fights 1 to 4 s longer; no total,
  row, own clock or row id moved. Headlines (every mode, the fight's own `outDps`): e180 755 to 252,
  e392 1,732 to 1,039, e391 1,236 to 883, e381 888 to 752, e165 2,828 to 2,514, e205 2,308 to 2,098,
  e69 1,834 to 1,692, the other 8 1% to 7% lower. Rows with an own clock past their fight: 9 to 2; live end breaches: 4 to 0.
  The Active rows are untouched; the Active Everyone headline is `outDps`, so it follows the fight's
  corrected length in those 15 fights.

## Definition differences and their sizes (none changed)

| Letter | What | Fights or rows over 3% it causes (Dec 11 to 13) | Size |
| --- | --- | --- | --- |
| C | EQLogParser counts each run `end - begin + 1`; ours is last minus first, floored at 1 s (the owner's ruling for Fight) | headline 207, rows 583, You + pet 92, Active rows 619 | median -3.0% on the fight (p10 -7.7%); -50% on a 1 s fight, -25% on 3 s (e180) |
| B | EQLogParser drops silences over 6 s between rows; ours keeps the fight's whole span (Fight) and own first-to-last (Active) | headline 14, rows 49, You + pet 8, Active rows 114 | usually 0; up to +700% (e142, two 1 s runs 24 s apart), +120% (e444), +31% (e197) |
| A | Active "You + pet" adds two rates on two clocks; EQLogParser's +Pets divides the sum by one union clock. Fight never adds rates | 44 of 171 | median -2.2%, p10 -12%; worst e62 Packleader Tomar 560 against 151 (-67% from A) |
| E | Clock edges. Fight: our span runs first to last damage line of anyone, hits on you included; EQLogParser's raid time is damage AT the NPCs. Active: a row's misses before the fight's first damage line are outside its own clock; EQLogParser counts misses | headline 4, rows 9, Active rows 13 | e396 a spectre: 7 damage, 13 s of the spectre hitting you, ours 1 against 7; e322 +35%; e82 Gober's 4 misses at the pull: own clock 1 s against 5 s |
| Opening second | Lines in a fight's first second before the line that opened it, by an attacker not yet attributed (a mate's pet; a pet not yet known as yours, re-keyed to you later), are in no fight | 5 rows, 4 Active rows | e75 Kartik 1,595 of 6,910 (30%); e185 Labann 287 (27%); e186 Labann 16%; e495 Jabeker 21%; e468 Jarober 13% |
| Grouping | EQLogParser keys a row by mob NAME: same-named mobs within 30 s of each other are one row, given to one of our fights | whole rows against same window: 409 of 437 within 1%, 13 over 10% (Dec 6, solo pulls of same-named mobs: 199 of 377 within 1%, 170 over 10%, 73 fights get none of a row) | e417, e381, e392 (a stranger's long revenant fight spanning our fights) |
| Own clock past the fight | Your misses or resists after the fight's last damage line are in your own clock, not the fight's span (Fight is over damage lines) | 2 rows | e175 You 32 s own, 28 s fight; e216 245 against 244 |

Opening second and Grouping decide which lines a fight holds (requirements `meter-dps-clock.md`, the
2026-11-23 rows, and `pet-rules.md`), so they are for the owner to rule on, not fixed here.

## The ten furthest apart (after the fix; cause as the check assigns it)

Fight headline against SDPS (ours, reference, difference):

| Fight | Name | Ours | Ref | Diff | Cause |
| --- | --- | --- | --- | --- | --- |
| e396 | A spectre | 1 | 7 | +1200% | E: 13 s of the spectre hitting you, 7 damage on it |
| e142 | A Chokidai Watchdog +2 | 32 | 84 | +167% | B |
| e444 | a worry wraith (29) +2 | 414 | 758 | +83% | B |
| e442 | a turmoil toad (23) +3 | 520 | 698 | +34% | B |
| e322 | Cauldronboil (8) +1 | 250 | 329 | +32% | E |
| e180 | A chromadrac | 252 | 189 | -25% | C (a 3 s fight) |
| e197 | A racnar (14) +3 | 2,200 | 2,735 | +24% | B |
| e184 | Talendor (2) +2 | 2,071 | 2,506 | +21% | B |
| e86 | A drolvarg rager | 327 | 262 | -20% | C |
| e483 | Guardian wurm (41) +4 | 1,729 | 2,061 | +19% | B |

Fight DPS per row: the same fights' rows lead (every row of a fight shares the divisor): e396 You,
e142 Revilus, e444 You, e442 You, e322 You, e180 Jibaner and Revilus (C), e197 You, Malkil and Lonn
(B). Fight "You + pet": e197 +24% (B), e184 +21% (B), e483 +19% (B), e82 -17% (C), e132 +15% (B),
e137 +13% (B), e100, e117 -12.5% (C), e493 -11% (C), e176 -10% (C).

Active DPS per row against DPS (all B, EQLogParser dropping the silence between two rows of one
player): e95 Malkil 1,081 against 4,863 (+350%), e96 Jabn +250%, e164 Keker +250%, e142 Revilus
+167%, e124 Revilus +148%, e208 Lonn +143%, e167 Gabab +125%, e113 Kartik +107%, e152 Gabab and Keker
+100%.

Active "You + pet" against +Pets DPS: e62 -73% (A), e63 -53% (A), e60 -45% (A), e82 -43% (E in
Gober's own clock), e129 +41% (B and C in the parts), e183 -40% (A), e87 -36% (B and C in the parts),
e473 -32% (A), e461 -31% (A), e75 -31% (A).

## Re-run after D: the Fight clock at the mob (2026-12-13)

Owner, answering difference E ("yes like EQL Parser"): the Fight clock starts at the first attack on
the mob, not at the first damage line of anyone. Built on branch `fight-clock-at-mob-1213`
(`Agg::out_span`, `Encounter::fight_clock_ms`; `requirements/meter-dps-clock.md`, BRANCH_NOTES "The
Fight divisor"). The rule: first to last attack aimed AT the fight's mobs by anyone the rows count,
hits, misses and resists, floored at 1 s, no +1 s, no gap dropping. The end follows the same rule
(the mob's hits on you after the last attack on it do not run the clock on), as EQLogParser's raid
time does. The fight's length (`durationSec`) is unchanged; the zone stay's divisor is its fights'
Fight clocks plus the loose time. A fight where nobody attacked the mob has clock 0 and headline 0.

Same log cut as above (the live log copied, cut at Dec 13 02:26:43), same fights; the engine before
(main_community e8262e71d) and after, both checked here:

| Figure | Before | After |
| --- | --- | --- |
| E (clock edges) over 3%: Fight headline | 4 | 1 |
| E: Fight rows | 9 | 6 |
| E: Fight "You + pet" | 1 | 1 |
| E: Active rows (own clocks, untouched) | 13 | 13 |
| Fight headline within 1% after B, C, A | 422 of 437 | 431 |
| Fight rows within 1% after B, C, A | 1,120 of 1,160 | 1,140 |
| Fight headline raw within 1% / 3% / 10% | 49 / 212 / 411 | 46 / 215 / 412 |
| Damage totals within 1% (every comparison) | 433, 1,151, 168, 1,151, 163 | the same |
| Rows whose own clock is longer than the Fight clock | 2 (against the length) | 0 |
| Invariants (rows sum, You + pet, Active = old meter, Both), live end = closed | no breach | no breach |

- 13 of 437 fight headlines moved, and with them 33 Fight rows and 4 Fight "You + pet" rows; no
  total, own clock or Active figure moved. Raw within 1% fell 3 because a shorter clock makes
  EQLogParser's +1 s (C) weigh more; with C taken out it rose 9.
- e396 A spectre (13 s of the spectre hitting you, 7 damage on it): 0.5 to 7.0, reference 7.0.
- e322 Cauldronboil: 249.5 to 336.9, reference 328.6 (the clock was 35% longer than the attacks).
- e183 Gorenaire: 2,577 to 2,823, reference 2,695 (what is left is C); e438 a tentacle tormentor 602
  to 649, reference 633.
- The one headline E left, e175 a Di`Zok royal guard: 2,798 to 2,448, reference 2,703. Your parried
  swing at the next mob (judicator of Di`Zok, 22:47:11) was booked into the still-open fight 4 s after
  its last damage line, so the clock runs 28 to 32 s, your own clock's length. The check clips the
  reference to the fight's length, so it reads that swing as an edge. This is the "Own clock past the
  fight" row above, now inside the Fight clock instead of past it.
- Landed damage alone (misses left out) was measured first: E headline 3, rows 9, and 5 rows with a
  Fight DPS above their Active DPS (e491 Hoshkar: a runed mob absorbed the opening swings for 17 s, so
  the clock started 17 s after the attacks did). Counting misses, as EQLogParser does, is what makes
  the clock the union of the rows' own clocks.
- `dps-check.mts`'s "own clock longer than the fight" now compares against the Fight clock (the
  divisor), not the fight's length.

## How to re-run

```
cd engine && cargo build --release -p parity && cd ..
node --import tsx scripts/community/dps-check.mts --out <scratch dir> <copy of eqlog_<Name>_<server>.txt>
```

- Node 24 (`C:/Users/<user>/AppData/Roaming/nvm/v24.19.0/node.exe`). About 1.5 minutes for three days
  with the default 20 live folds (`--live 0` skips them). Defaults: fights of the log's last three days,
  fold from a day before; `--from`, `--to`, `--fold-from` take `YYYY-MM-DD`; `--baseline <ref>` is the
  meter Active must equal (default `fb1d7fb9e`, the last commit before the DPS mode); `--parity <exe>`
  another engine build (to compare before and after an engine change). `.log.gz` archives are read too.
- Writes only into `--out`: the fold slice and cut files (copies of the log: keep them out of the repo),
  `results.json` and `report.md`. Exit 1 on a broken invariant or an `UNEXPLAINED` difference.
- Compare `report.md` with the tables above: a new cause, a drop in "After B, C, A" or "Damage totals",
  or any breach is what to look at.
- Files: `dps-check.mts` (CLI), `dpsCheckRef.mts` (reference), `dpsCheckOurs.mts` (fold and meter,
  invariants), `dpsCheckCompare.mts` (factors and causes), `dpsCheckLive.mts` (cut folds),
  `dpsCheckReport.mts`.
