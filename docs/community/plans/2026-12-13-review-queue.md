# Review queue, 2026-12-13

Decisions waiting on the owner after the 2026-12-12/13 night session: four research reports
(DPS accuracy, resist labels, EQLogParser comparison, Best in slot layout) and the questions
left open. Each item says what was found, what is proposed, and what answer is needed. Evidence
scripts named here lived in the session's scratch folder and may be gone; the numbers are kept
here.

**Owner ruling, 2026-12-13:** "for now how about we document it all and not change anything beyond
proven issues already found". EQLogParser is written for live EverQuest, so it is not a reference
for Legends ("we can't rely on it 1000000%"): only issues proven from the owner's own logs or game
windows are fixed (the riposte tally, owner-named pets, the passive heal line, critical Mend, other
players' interrupts, the "Double Bow Shot" tag; branch `parse-fixes-1213`). Everything else in this
file is documentation until the owner picks it.

## 1. DPS meter: match EQLogParser's time rules? (answer: yes / no per letter)

Damage counting is right: an independent parser matched our meter line for line on 47,021 of
the owner's damage lines (Dec 11 and Dec 12, 248 fights, every melee suffix, spells, procs,
damage shields, DoT ticks, pets, group mates' pets). The drift is in the time divided by.

| | Change | Why | Size |
|---|---|---|---|
| A | "You + pet" rate = combined damage / combined clock, not your rate + pet rate | Rates on different clocks are added (`petRows.ts:153`, `combatPetGroups.ts:107-111,156`) | Gorenaire Dec 11: shown 457, true at most 303 (+58%); about +2% over a night |
| B | Gaps over 6 s with none of your actions do not count as fight time | A fight stays open through quiet stretches, even when only a DoT ticks on you (`lifecycle.rs:171-203`, `ownclock.rs:25-46`) | Ireblind Imp fight 6.6% low; some fights 24-45% low |
| C | Fight time + 1 s (EQLogParser `TimeRange.cs:254`) | Last-minus-first counts n hits over n-1 gaps | +17% on 6 s fights, about +3% typical |
| D | Two small bugs: a miss on the next same-named mob counted in the previous fight's clock; a stranger's pet missing from Everyone | | one fight 12.5% low; Everyone 1.3% short once |

None of A-C is a proven error: they are definitions, and EQLogParser was written for live
EverQuest, not Legends. C is a convention (last-minus-first is as defensible). B matches the
owner's own design intent ("calculate from the first attack so if you aren't attacking it's not
destroying your DPS"). A is the one with a maths argument (two rates over different spans add to
no real span), but it was chosen on purpose. Decide each on its merits, not to match EQLogParser.

The "You + pet" adding was a deliberate choice (BRANCH_NOTES, `requirements/meter-dps-clock.md`
2026-11-23), so it needs the owner's word to change. Over a whole night our number is within
0.2-2.3% of EQLogParser because B and C partly cancel. Option: show several columns side by side
(own-clock DPS, raid-time DPS, rolling 6 s DPS) instead of picking one.

**Owner decided, 2026-12-13** (after tester feedback: a mage's pet died at 258 DPS and the meter
stayed at 258 for the rest of the fight): a DPS mode on every damage meter, **Fight | Active | Both**,
Fight the default, persisted in Preferences > Combat and named on each meter.
- Fight: every row's damage over the whole fight's length, one divisor for everyone, so "You + pet"
  is a true sum (this settles A for Fight) and a dead pet's DPS keeps falling while the fight is open.
  The divisor is the fight headline's own: last damage minus first damage by anyone, floored at 1 s,
  without C's +1 s (the fight's length everywhere else in the app is plain last-minus-first).
- Active: the owner's own-clock view, today's numbers unchanged (A stays a sum of rates there).
- Both: the two figures side by side, DPS (fight) and Active DPS, ranked by the fight figure.
B (dropping quiet gaps) and D are not part of this decision. Built and merged into `main_community`
(merge 6512bc4f0), not yet seen on screen; review fixes on branch `dps-mode-fixes-1213`
(`requirements/meter-dps-clock.md`, the two 2026-12-13 rows).

## 2. Resist labels: faster and clearer? (answer: yes / no per letter)

There is no "N failed casts" threshold: a Bayesian fit runs from cast 1 (`resistFit.ts`,
`resistFormula.ts`, `resistModel.ts`). It feels slow because:

- casts are dropped: a spell that never landed anywhere has its resists ignored; a cast with no
  known mob or caster level is ignored (Lord of Loathing: 19 resists in a row, nothing shown until
  cast 25);
- the label flips around the single 60% line (Cleric of Innoruuk: 8 flips in 14 casts);
- most "resistant" tags come from partial damage and the level gap, not resist messages (29 of
  40 recent tags on mobs that almost never printed "resisted").

| | Change | Tested on the owner's log |
|---|---|---|
| A | Count resists before a spell has landed anywhere; say "level unknown" instead of nothing | |
| B | Show the count: "likely resistant, 5 of 6 resisted", provisional under about 8 casts | found 6/6 resistant mobs at cast 1, about 8-13% false |
| C | "Confirmed" once the whole 95% interval is in the band | 0 false up to 8 casts, shows at about 8 |
| D | Hysteresis: become resistant below 50%, leave above 70% | stops the flapping |
| E | Damage-only cases labelled "reduced damage" with their own count | |

Optional: a tighter prior (sigma 40) cuts false tags to about 2% but labels later.

**Owner decision, 2026-12-13: A, B and D yes; C and E no.** Built on branch `resist-labels-abd-1213`
(requirements/con-card-standing.md, 2026-12-13 row; BRANCH_NOTES "Resist labels: count, likely, level
unknown, hysteresis"). Main process and renderer only; the engine is not touched.

- A: a spell is held out as "landings not observable" only once 3 different mobs have resisted it with
  no landing anywhere (`BLIND_MIN_MOBS`); before that its resists count. Casts with no mob or caster
  level are counted (`ResistEstimate.levelUnknown`, never another player's) and, when nothing reached
  the fit, shown as `level unknown · 19 of 19 resisted` (con card: when at least half were resisted).
- B: every label carries its count, `5 of 6 resisted`; under 8 informative casts the word reads
  `likely resistant` (`PROVISIONAL_BELOW`). This replaces the `low samples` caveat on both surfaces.
- D: the plain line has hysteresis: a mob becomes resistant under 50% landing and stops only over 70%;
  between, it keeps its last word. Main remembers each mob and axis's last word for the session
  (`ipc/resist.ts lastWord`), shared by the mob page and the con card; a new launch starts fresh.

Measured with the review's own replay scripts on a copy of the owner's log (archives + live log to
2026-12-13 22:42), trunk against branch:

| | Trunk | Branch |
|---|---|---|
| Lord of Loathing (levels from /con only): first label | cast 25 | cast 6, `level unknown · 1 of 1 resisted` (cast 2 when slows count as seen landing, as in the app); `level unknown · 12 of 12 resisted` by cast 16 |
| Cleric of Innoruuk magic: on/off changes in its first 14 casts | 5 (`RRRRRR..RR..R.`) | 0 (stays `resistant`: it lands about 60%, inside the 50-70% band) |
| Card on/off changes over the first 30 casts, 93 mobs | 46; 4 mobs change 3+ times | 25; none |
| Found / false tags at cast 1, 2, 5, 8, 20 (11 resistant, 53 not) | 6, 6, 7, 7, 9 / 3, 5, 6, 4, 2 | 6, 6, 7, 7, 8 / 3, 5, 7, 6, 3 |
| Median first label, mobs the trunk ends up flagging (levels from /con only; 63) | 12 casts | 5 casts |

The false tags before 8 casts are the ones B marks `likely`. D costs a few more false tags late (a mob
tagged early that settles between 50% and 70% keeps its word). Measured alternative, not built: no
memory while the label is provisional (under 8 casts): false 4, 3, 2 at casts 2, 8, 12, 32 changes
over 30 casts, Cleric changes once and settles `normal`.

## 3. Features from EQLogParser worth building (answer: which)

Our damage line coverage is essentially complete for Legends. Proven parser bugs from the same
review are being fixed (branch `parse-fixes-1213`): `(Riposte Strikethrough)` counted as a
riposte (riposte count +60%), possessive-named pets dropped, other players' interrupts and
fizzles unread, passive heal misparsed, critical Mend dropped, "Double Bow Shot" split.

Features, ranked by value to a Legends player (effort in brackets):

1. Group healing meter: every healer on anyone, by healer or by healed (medium)
2. Group tanking and a death log for every member (medium)
3. Fix a wrong pet owner or player/NPC by hand, with a "why" column (small to medium)
4. Select any fights and combine or compare them (medium)
5. Timers started by alerts, with a timer-bar overlay (medium to large)
6. Raw log search with filters, time range, archives and context (medium)
7. Spell cast counts and a cast timeline per player (medium)
8. Extra meter columns (raid-time DPS, rolling 6 s DPS, busy seconds) (small)
9. Hit log per player and hit-size histogram (small to medium)
10. Mob statistics: estimated HP, average and max melee (small; already computed for the wiki)
11. Parse-to-chat formatting options (small)
12. GINA trigger import (medium)

Already ours: own death recap, swing timer, procs, resist profiles, buff timers, chat archive,
log archive, DPS chart, crit and multi-attack stats, alert sharing, TTS, loot and XP rates,
tradeskills, meter overlays, group roster edits.

## 4. Best in slot card width (answer: 3 wide columns or about 5)

Cards are now in aligned rows and only the open card's column moves. Card width comes from the
longest item name so no name wraps: at a 2226 px window that is 3 columns (it was 6). An
independent check measured that a minimum of about 272 px (or name room for about 85-90% of
names) gives about 5 columns at 2226 px, with the rare long name wrapping at spaces. The knob is
the 260 px name cap in `src/renderer/src/features/gear/sheetCardWidth.ts`.

The "cut-off left side" in the owner's screenshots was not a scrolled page: his always-on-top
DPS overlays cover the left ~450 px of the screen and the snips start right of them. Checks now
fail if any Best in slot box can scroll sideways, even without a scrollbar.

## 5. Other open questions

1. Kunark raid minis: which named mobs count? Karnor's (Watch Captain Troveg, Enraged Pawbuster,
   Plague Caller of Sathir, Atrox/Praesidium/Mortiferous Protector), Chardok (Loremaster
   Piza`tak, Grand Lorekeeper Kino Shai`din, Grand Advisor Zum`uul), Sebilis (Tolapumj, Sebilite
   protector).
2. Achievements export as a second source for raid targets ever killed (Overall view only)?
3. In-game overlays (con card, quest overlay) can still break names mid-word; fix before next
   release?
4. Profiles: bring back the dim "-" chip for an unknown loadout slot?
5. Gear hover: show Best in slot's untrained-weapon warning; keep the two-hander damage bonus in
   the Both hands row; give the Plan, Exaltations and Void motes hovers the Both hands row?
6. Damage meter: one pet per summon spell (needs its own summon tracking; deferred).
7. Quest data after the 2026-12-12 evening delta: check the re-stamped Necromancer Epic override;
   rewrite the stale Bard Epic override; restore Warrior Pike's "Geozite Tool Quest" prereq?
8. PRs #31 and #28: retarget to `pr-31-review` / `pr-28-review` so GitHub shows them merged
   (blocked by the permission check on 2026-12-12), then thank the contributor.
9. Kunark penalties: a game window of a Kunark item whose minus stat grew (the measured Censer
   and Tunic shrank). ANSWERED 2026-12-14 (owner's windows: Bracer of the Witless and Rod of Annihilation grow, Hammered
   Golden Hoop shrinks; built on `gear-facts-1215`, MEASURED.md "Penalties": the item ID fits all six).
10. Mask of War Quest (giver in Kael Drakkel) now out of era: right?
11. Gear table at 1280 px: stat columns sit behind a sideways scroll; size Gear columns to typical
    text, hide Own/Level by default, or tighter padding?
12. Pet two-handers: the wiki's pet formula (ratio x 28 one-hand, x 42.5 two-hand) makes Bo Staff
    beat Rod of Annihilation for a pet; a side-by-side melee test in game would confirm it.
13. Older: Max melee aiming for a haste number; looted items hiding when their expansion is
    unticked; Clear filters re-ticking the Era chip; /loc
    of the Chardok royal raid door and the VP wall. ANSWERED 2026-12-13 (owner, from playing): Juggernaut's
    Trinket cannot be leveled up at all (built on `no-upgrade-trinkets-1213`, requirements/bis-sheet.md). The second
    trinket from the Karnor's Castle Chest is not yet named: he recalls one with two exaltation slots and nothing
    else; Curio of Rage does not match that in our data. ANSWERED 2026-12-14: Thurible of Efficacy (his window, no
    tier bar; built on `gear-facts-1215`).
    The VP wall ANSWERED 2026-12-15 (owner): "VP wall is basically the same spot where that one voidling is on the
    map". The Skyfire Mountains map has one voidling (the seed: /loc 2732.54, 2873.21, -75.42; its Guardians of the Peak
    row is the same spot), and the game's own default map already marks the wall, `to_Veeshan's_Peak_(click)` at
    `P -2976.96, -2729.05, -81.84` (/loc 2729, 2977), 104 map units from it (brewall's `to_Veeshan`s_Peak`: /loc 2801,
    2986). The zone map draws that label and the travel graph has that seam; the app has no VP wall marker of
    its own, so nothing was built (branch `gate-asks-1215`). The Chardok royal raid door's /loc is still open.

## 6. Left for the morning of 2026-12-14

Owner, 01:00-02:30: release asked, then called off ("finalize any code and just shut down with no
release"). `main_community` already carries the 0.1.75 bump and its notes commit (`Community build
0.1.75`, `What's new: 0.1.75`); no tag was pushed and nothing was pushed to origin.

Release gate state on 3b80af159: typecheck green, unit suite 11,725 pass / 0 fail, `cargo test
--workspace` green. Red: `npm run lint` (5 errors in `scripts/community/doc-merge-status.mts`,
`docMergeStatusLib.mts`, `scripts/sources/questReviewCollect.ts`) and 5 e2e specs (con-card,
mob-resists, bis-sheet skill-mod row, overlay-sync fight meter at the floor, zone-loot-overlay
timeout); flaky under load only: engine-boots, engine-absent, alert-banner. A fix branch was in
progress at shutdown (see the branch list; `git branch --no-merged main_community`).

Questions for the owner:
1. Standing rule (my pick A + B + D): A. a merge that changes a screen runs that screen's e2e spec;
   B. the full suite and e2e once mid-day when the trunk has collected merges; C. the wiki delta
   and quest re-checks early in the day; D. lint in every helper's gate.
2. E2E audit: rank the 110 specs by time (con-card 140 s, bis-sheet 114 s), flag ones that repeat
   unit coverage or wait on sleeps, propose cut / merge / turn into unit tests?
3. Guardian IV: the app reads AC 27 (base 24 at 45+, scaled to rank IV); the owner's window says
   22. Which is right? ANSWERED 2026-12-14: the window ("20 base, and it shows 22 at IV"); the window prints
   the client value / 4, the wiki x 0.3 (built on `gear-facts-1215` for 110 AC lines).
4. Pet Den: its Era chip sits only on its Best in slot sub-tab but now also filters Wish and
   Exaltations; add a chip there?
5. Wiki Gaps weight: 19.9 and 20.0 both fit a +1 and +4 window; it takes the whole number and says
   so. Keep, or leave WT as `?`?
6. Best in slot: the Almar's guides credit moved behind an (i) next to Start from; keep?
7. The second Karnor's Castle chest trinket (one with two exaltation slots and nothing else):
   which item? Only Juggernaut's Trinket is marked non-upgradeable. ANSWERED 2026-12-14: Thurible of Efficacy.
8. Sebilis and Veeshan's Peak Key Quest: the post-delta AI reading lost nothing, so the owner
   override was retired to it ("retirable"); OK?

Wiki edits for the owner (found tonight):
- Rogue Epic Quest: `[[Stanos]]` -> `[[Stanos Herkanor]]` in the Checklist, and
  `Give [[Stano]]s the Translated Parchment` -> `Give [[Stanos Herkanor]] the Translated Parchment`.
  https://eqlwiki.com/index.php?title=Rogue_Epic_Quest&action=edit
- Bard Epic Quest: add the 50pp Belious letter step to the Checklist (would retire its override).
- Golem Plating needs a spell page for its worn AC to count.

## 7. 2026-12-14 midday: released

- 0.1.75 released and marked Latest (run 49392581885; installer sha256 and test.yml sha512 checked
  against a download). It carries a second delta of the day (795 pages: the wiki rewrote every
  `ALL except X` class line as an explicit list without BST and BER, 677 items lost both, 9 lost
  BST), its quest review (8 moved overrides; the Magician Epic owner override kept again), and the
  pack-import fix (a page newer than the pack keeps the fields its text still states).
- Question 1 above is answered by building: the release gate is `scripts/community/release-gate.sh`
  (all lanes at once, about 10 minutes, stamped by tree, `--rerun` after a fix); the delta stops
  before its gate when quest overrides moved; census reds that only move with the wiki are
  rewritten as invariants (DATA_REFRESH.md). B (a mid-day gate) is now one background command.
  A and D are declined (owner, 2026-12-14: "we do not want to move problems up to the merge time,
  we merge all the time"): the merge hook built that morning was removed. Question 2 (the e2e
  audit) is still open.
- New owner questions:
  1. The wiki now lists 677 items without Beastlord and Berserker (it was "ALL except ..."). If
     those classes can wear them in game, the wiki edit is wrong; the app mirrors the wiki.
  2. The Alternate Advancement page's Kunark rewrite (rev 205653) is held at rev 202078: adopting it
     turns 25 tests red, mostly the 2026-12-08 game-window corrections the wiki now states itself.
     Adopt the wiki's version on its own branch?
- Wiki edits found by the review: Regal Band of Bathezid Quest (`in Warsilik Woods near Cabilis` ->
  `in [[Warslik's Woods]] near Cabilis`), Cleric Epic Quest (`NE [Skyfire Mountains] giving you
  [Pearlescent Seal]]` -> `NE [[Skyfire Mountains]] giving you [[Pearlescent Seal]]`).

## 8. 2026-12-14 afternoon: faster without dropping a check

Owner: "I want us to be as efficient as possible without introducing bugs." The fable audit
(audits/2026-12-14-test-efficiency.md) found no over-testing; the time was waits, retries, plumbing
and live-data pins. Built and merged the same day: release-gate.sh (lanes at once, tree stamp,
`--rerun`, unit alone-retry), delta-gate.sh, CI checks beside the build, quest review spread over
parallel readers with the reader's missing rules, 25 unit tests unpinned from live wiki data, unit
suite plumbing (6 pools, true times), e2e dead waits and flakes (five checks that passed on nothing
now run), cargo test profile (opt-level 1, debug assertions kept). Measured, same scope, warm:

| | morning | evening |
|---|---|---|
| full gate | 606 to 753 s | 461 s |
| unit then cargo lane | 448 s | 158 s |
| e2e wall / summed specs / retries | 648 / 1569 / 124 s | 459 / 1341 / 11 s |

Open for the owner: chat-archive's 65 s archive wait (a seam under EQ_E2E), starting the gate before
the version bump, deleting agentsDoc.test (rule 14 names it), bis-sheet widths, merging tiny specs,
the reader at low effort. Product bugs found by the helpers, not fixed: Escape does not close the
roster popover; 4 quests carry a step note neither view shows (Odus Pearls, The Summoning of Fright,
Escort the Cargo Clockwork, Magic Elixir for the Warriors). Not yet exercised: the CI job split runs
on the next release tag.


## 9. 2026-12-15 night: 0.1.76 released (Latest)

`community-0.1.76` (run 49520345325, gate green on tree e521ad38: 602 s, 0 flaky; the CI job split
ran for the first time and held). Delta 2026-12-15: 1,273 pages; boss refresh fixed (a refused wiki no
longer aborts it); AA page rev 207093 adopted; the Developer's route generator joins its pieces (the
Dec 10 Sebilis crawl files at 55; 325/325 level and 555/555 gold rows match My log).

Open for the next session:
1. Incremental Developer's route (owner: "the ONLY time we need to recalculate is if we changed a core
   formula"): keep each row's totals and a cursor, re-read only when the rules' version changes.
   Then check every other release generator and the dev app's startup for full recomputes.
2. Quest pipeline bugs found by the delta helper, not fixed (no shipped data wrong; overrides cover
   them): `questReviewTrim.ts cleanWikitext` deletes `{{:Item}}` transclusions (render as `[[X]]`);
   `questSpawn.ts` has no negation guard ("not required to spawn Stanos"); `questPack.ts
   settleOverridden` prereqQuests never follow quest-page redirects.
3. Owner questions still open: Eldreth at dubious vs indifferent faction; Renux always or sometimes
   drops the Jagged Diamond Dagger; a caster's AC buff window (÷4 vs ÷3); the Rod of Annihilation's
   item ID (EQL-made items' penalties grow).
4. After the December 15 patch reaches the client: patch-check (client files, the remaining Kunark
   teleport renames, the Spellbook export's Source column).
5. AA board: the Unbound rows' rank 4 shows "next 0" (the log's 0-point grant at 55) where the window
   and /alt list print 5. Sebilite protector's eqlwiki portrait is labelled "sebilite guardian".
6. The AC softcap is documented (ACMitigation.txt) but not applied: needs the owner's stats window
   with and without one AC-only item.

## 10. 2026-12-15 afternoon: release-process review landed

A read-only review of the whole release process (one Fable helper) ranked 14 savings and 10 stale
spots; the owner said do every one with a clear yes. Merged on `main_community`: CI caches seeded on
the default branch and restored by prefix (`community-cache-seed.yml`, run twice by hand, green),
typecheck rides with lint, a job verifies the published release (`verify-release.sh`); the delta gate
reuses one worktree (`.claude/worktrees/delta-gate`, eslint cache warm) and the gate engine target is
an engine donor; `wiki-delta.sh` starts the gate and the override re-check; one release-prep branch
gated once (DATA_REFRESH.md); the release skill carries the owner's release rulings and real gate
times; `last-red` cleared on green; CI retries a flaky unit test alone; reds print live;
`release-bump.sh` / `release-tag.sh`; ledger time fields; the Developer's route is incremental (queue
section 9 item 1; 94 s -> 4-12 s). Pet BiS: a one-hander on a two-hander's Primary card is scored with
its best off hand (Wu's Fist read as Primary-only; not a set bug). Unproven until a real release: the
cache hits, warm delta-gate lint, the verify job, the background gate from an agent's shell.

Open, for the owner:
1. Engine `cargo clean` per release (skill section 6, his 11-27 ruling): keep, or clean on a size
   threshold (2.5-4 min per gate).
2. Bazaar tab: rename to Market with an Auction House section (sales, purchases, parcels from the
   log; listings have no item name in the log) beside the chat prices. Mockup first?
3. Fork #17 (Denon's Dirge Echo): close, no reply by the Monday he set.
4. Release skill section 4, "try it on a test install": script it, or mark it optional.
5. Delete the 10 stale non-retired branches (proto-1127-*, ui-probe, xp-new-session-hover), 3 stale
   worktrees and the leftover files in `.claude/worktrees`?
6. `build.yml` / `pages.yml` (original repo's, never triggered here): remove or keep. Owner,
   2026-12-15: remove; done on `drop-creator-workflows-1215` (site/ kept).
7. Trim the release-session reading (~120k tokens: AGENTS.md, WORKFLOW.md, INDEX.md rows) by moving
   history out: how far.
8. The 28 dead tag caches (4.16 GiB): delete with the command in the ci-speed report.
9. More full recomputes that could be incremental (voidling seed ~4 min, quest pack built twice per
   delta, the engine's launch read from byte 0 at 8.8-9.5 s, start_companion.ps1 clearing Vite caches
   each launch): which to take next.

## 11. 2026-12-16 night: release-prep delta, for the morning

Delta 2026-12-16 (1,927 pages, branch `delta-2026-12-16`) and its quest review, decided by the
coordinator while the owner slept. Each is shipped as it stands; answer only if one should change.

1. Deadeye Shortbow: its new page (an Eye of Zomm contribution) writes no Slot or Skill line, so its
   worn Deadeye was hidden by the Exaltation Planner's default filter (the R2 test went red). The app
   now infers RANGE for a bow whose page states no slot (`effectIndex.ts slotsOf`: an Archery skill,
   or no skill with Range, DMG and Delay lines and a bow's name; a stated slot always stands). It is
   the only such item in the data. The page itself still wants a `Slot: RANGE<br>` line (and Class /
   Race): https://eqlwiki.com/index.php?title=Deadeye_Shortbow&action=edit
2. Necromancer Epic Quest: your owner override was read again and replaced by the AI override (it
   loses nothing; the Cloak of Spiroc Feathers comes from Drakis Bloodcaster as the newer Checklist
   says). Retirable unless you want it back:
   https://eqlwiki.com/index.php?title=Necromancer_Epic_Quest&action=edit
   Magician and Shaman Epic Quest owner overrides were kept (the AI rewrites dropped your steps again).
3. Three AI overrides still drop lines their page states after one re-read (shipped as they are;
   say if any should become an owner override):
   - Crusader's Tests: the talk steps and say lines for Lords Gikzic, Korzin and Qyzar, an iksar
     knight, an Iksar crusader and Arch Duke Xog.
     https://eqlwiki.com/index.php?title=Crusader%27s_Tests&action=edit
   - Necromancer Skullcap Quests: the Mended Tapestry hand-in to Master Xydoz, the "true mission" talk
     and the candlestick hand-in to Master Kyvix, the hand-in to Ryx.
     https://eqlwiki.com/index.php?title=Necromancer_Skullcap_Quests&action=edit
   - Shadow Knight Epic Quest: three faction hits (DarkBargainers, DreadguardOuter, DreadguardInner)
     and a "kills you" danger mark.
     https://eqlwiki.com/index.php?title=Shadow_Knight_Epic_Quest&action=edit

## 12. 2026-12-16 night: 0.1.77 released (Latest), and what waits on the owner

`community-0.1.77` (run 49781962282, verify job green, caches hit; release-prep branch gated once,
537 s, then a 121 s carry). Tonight's review round (3 reviewers, then fixers, e2e on every touched
screen) fixed about 30 findings before the tag. Left as known: a worn amplified item can score above
its own Best in slot pick (the 12-13 worn-amplification rule).

Owner questions still open (section 11 has the delta's: Deadeye Shortbow slot, the Necromancer Epic
override, three quest overrides that drop page lines):
1. Loot place chips: show "Open world" for the ~5,700 wiki mobs with no raid mark (inference), or
   nothing until a loot is seen? Keep the "Instance" chip for an unfinished private instance?
2. Ship a seed of the owner's raid / crawl / open-world sightings to every player (like voidlings)?
3. Mob pictures: bundle ~8,200 wiki images, or keep the 29 raid-boss portraits?
4. Hide junk hides items with the bare "Quest" tag (Fine Steel, Rusty): OK? Named only: stricter, to
   also drop "Ancient Guardian" style names?
5. Unbound rank 4 (40% / 40% / 12% from /alt list): fill the AA table's "?"; price "free" or 5?
6. Old Classic "replaced" notes (Dragoon Dirk / Ornate Dagger): hide those too, or only Legends-era?
7. Resists on S on the owner's Best in slot board: keep, or one grade down?
8. Wiki upload: 228 unsent Kunark raid reports in the installed build until it updates to 0.1.77;
   1,388 already sent as `normal` (Dec 10-15) need the wiki side to fix. Same-name items
   (Illegible Scroll): skip them, or send without a page title?
9. Auction House tab to replace the Bazaar (log has sales with price/commission, purchases with
   price/seller, parcels; listings have no item name): build it, mockup first?
10. Gear tab: Zone / Level / Mob in the Columns picker as well as the Drop columns chip?
11. Leftover folders under .claude/worktrees from Dec 10-14 (empty shells) and ui-review-1211:
    remove now?
12. Necromancer Sacrifice line ("You now have N unspent ability points"): read it once a log shows it?
13. Item window: show the computed Dmg Bon line when the wiki page states none?

## 13. After 0.1.78 (2026-12-17)

Asked by the owner during the release, "not tonight, but for tomorrow":

1. **The developer's route is a delta.** "we need to stop doing full recalculate of the dev log route / that
   should only be a "delta" from the last release". It read all 5 logs again (64.7 s) because `dev-route.mts`
   drops its cache whenever an engine file on its FORMULA list changes, and 2026-12-16 changed the respawn and
   auction code, which the route does not read. Wanted: the pieces folded for the last release stand, only the
   log written since is folded, and a full run happens only when the XP, level or coin rules themselves change.
2. **More script, fewer tokens.** "we want to be scripting as much as possible in these processes to make them
   faster and use less tokens in the future". What was done by hand in this release and can be a script:
   - `wiki-delta.sh` has no flag to leave the Eye of Zomm download out (a scratch copy was run).
   - After the quest review, a re-read that lost steps was put back by hand, page by page: compare old and new
     steps, and when the page changed by a line or two keep the stored override with only that change taken in
     (Monk Shackle Quests, Crusader's Tests, The Penance, Druid Epic Quest), and `--keep` the owner's own two
     (Rogue and Shaman Epic Quest) without asking a reader at all.
   - A new wiki page that is a mob in a quest category, and a delta's item titles, now pass `quests.json`'s test
     only after `scrape-quests.ts --offline`; the delta can run that itself.

Waiting on the owner:

3. **Recommended Levels and ZEM List is held at revision 201763** (the wiki is at 210665). Its Kunark table was
   rebuilt: most open zones have no level range now and no range passes 50, so Where to level put The Field of Bone
   and Lake of Ill Omen above Chardok and Skyfire at 55. `page-4.wikitext`, its revision in `pages/index.json`,
   `zoneRecommended.json` and `zoneLevelTable.json` are the 0.1.77 ones. To decide: how a zone with no range ranks,
   and what a range ending at 50 says to a player past 50. A one-level cell ("Chardok 50") is already read. The next
   edit of the page brings it in with the delta; `wiki-delta.sh --extra="Recommended Levels and ZEM List"` does too.

Found by the release's gate:

4. **`character-switch-storm.e2e.mts` fails about half its runs alone on 2026-12-17** ("ZERO module deltas reached the
   renderer", 4 to 6 at the last reply). Not new: the same two lines failed in two gates of 2026-12-14, before 0.1.76.
   No alert fired and no card showed in any run. Measured: with no switching nothing arrives in 8 s, so the batch
   comes with the switches (an attach that meets the engine's heartbeat is the guess, not proved). The assertion is
   left as it is. To do: find which modules are in the batch and whose character they are.
5. **The release's lint step passed Node's 4 GB heap** on GitHub (run 50029014646). It has 8 GB now; what makes a
   cold lint of the tree that large is worth a look.
6. **`release-tag.sh` watches the wrong run when a tag is moved.** The second push of `community-0.1.78` was judged by
   the first, failed run (both carry the tag's name). It should pick the run by the tagged commit (`headSha`).

Released: 0.1.78, run 50033853520, Latest on the owner's word; installer and update path unchanged since 0.1.77, so the
test install was skipped. Issues #27, #32, #33 and #34 closed, PRs #35 and #36 merged.
