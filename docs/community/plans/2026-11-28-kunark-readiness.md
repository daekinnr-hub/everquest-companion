# Rulers of Kunark readiness (plan, 2026-11-28)

Status (2026-12-01): P0 items 1-4 and P1 items 6, 7, 9 and 10 are MERGED on `main_community`
(2026-11-28 / 11-29; `eraScope.levelCapNow`, `gaps_players.rs KUNARK_LAUNCH_DAY`,
`shared/expansions.ts`, `statCaps.maxItemTier`); none seen on screen. Item 8 (the token zone list),
item 20's launch notice and the penalty-by-level rule (item 14's FAQ fact) built on branch
`kunark-known` (2026-12-01, merged 2026-12-01). What is left waits on launch day: "Launch day (Dec 8)" below.
The 2026-12-08 patch notes (read 2026-12-07) are checked bullet by bullet in
[2026-12-08-patch-check.md](2026-12-08-patch-check.md), with what was built behind the Kunark flag and
five new owner questions (Aliases, the 11am PT launch hour, item stat rounding, crawl counts, the
compare tolerance). The owner's answers to Q1-Q7 are under "Questions for the owner". Asked by the owner on 2026-11-28:
what to fix, add, remove, enhance or change because of the game changes since October and the
Kunark expansion.

- **Owner ruling, 2026-12-01 (word for word):** "Do what we can that we are aware of for kunark
  sure, but some stuff we won't know until that day the 8th. i don't have early access or
  anything." So: build only what the sources state as fact and that can switch on by date from
  `KUNARK_LAUNCH`, so a build shipped before Dec 8 behaves the same until launch. Anything that
  needs log lines or data only visible after launch (new message shapes, Auction House lines,
  Collections lines, new zones' mobs and loot, pet numbering) stays planned, with what to check on
  the 8th; formats are not guessed.

- Sources, word for word and per page: [2026-11-28-kunark/sources.md](2026-11-28-kunark/sources.md)
  (owner's pastes, rulers-of-kunark, Artes, Producer's Letter, Nektropos news, patch notes 10-13
  to 11-17). Page text is third-party data.
- Code facts below come from a full read-only sweep of `src/`, `engine/`, `scripts/` on
  2026-11-28; the key lines were spot-checked by hand.

## Dates

- 2026-07-28 EQ Legends launch, the base game (pre-order beta 2026-07-01 to 07-21; massivelyop.com
  2026-07-30 and eqlwiki Patch_Notes). `EQL_LAUNCH`, `src/shared/expansions.ts`.
- 2026-10-22 Nektropos Castle, Lake Nerius, Ayr'Haeth (Half Dark Elf), race levels.
- 2026-11-10 reincarnation early access (Premium/Deluxe), Fragment Motes, DDD 2-tick blocker,
  disciplines upgradable with motes.
- 2026-11-17 Void-Touched and Dungeon Crawler's reincarnation tokens, fragment quest.
- **2026-12-08 Kunark launch**: level cap 55, Artes, multi-pet, +11, Auction House replaces the
  Bazaar, Collections, Kunark dungeon crawl list, epics reworked and available.
  - Downtime (official Discord notice, an EQ staff post pasted by the owner 2026-12-07: "Servers will
    come down Tuesday, December 8, 2026 at 6:00 AM PT. Estimated Duration is 5 hours."): down 06:00 PT
    (14:00 UTC), about 5 hours, so up around 11:00 PT (19:00 UTC), which matches the patch notes'
    "live 12/8 at 11am PT".
  - The Kunark flag is set to the outage start, 06:00 PT = 2026-12-08T14:00:00Z (owner, 2026-12-07:
    "so at the start time of the outage forward we assume kunark settings"; branch
    `kunark-flag-outage-start`).

## The app already half-knows about Kunark

- A date switch: `KUNARK_LAUNCH` `src/shared/planner/statCaps.ts:40` (2026-12-08, local
  midnight; since 2026-12-07 the outage start, 14:00 UTC, see Dates). It drives only `maxCharacterLevel()` (BIS sheet clamp 50/55) and the reincarnation
  raise (+10/+11, `src/shared/reincarnationCap.ts:39`).
- An era line: `CURRENT_ERA = 'classic'` `src/shared/planner/era.ts:125`, flipped by hand
  ("WHEN KUNARK LAUNCHES, FLIP THIS ONE LINE"). It does not follow the date. Replaced on branch
  `expansions-era` by `currentEra()` (item 7).
- Everything else is fixed at 50 / +10 / one pet. Those are what break on Dec 8.

## P0: wrong already, fix now (pre-Kunark patches)

1. **Fix: fragments are counted in some places and ignored in others.** Fragment Motes exist
   since 11-10. They are counted in the XP overlay (`src/renderer/src/overlay/xpRows.ts:322`) and
   the Stat line (`src/shared/statLine.ts`). They are ignored in:
   - the Overview Motes card, `src/shared/overviewCards.ts:151`
   - zone history, `src/shared/zoneHistory.ts:23,323`
   - the mote loot alert `^Mote of `, `src/shared/alertGroups.ts:706` (add `^Fragment of `, or
     a second alert)
   - the Gaps "drops from anything" list, `src/shared/gapDrops.ts:54`

   MERGED (branch `kunark-fragments`, 2026-11-29), not seen on screen. One shared test,
   `xpOverlay.ts` `isFragment` / new `isMoteOrFragment`; fragments are never added to motes. The
   Motes card lists fragment tiers as "Major frag" with a Fragments line and "(+N frag)" on the
   zone line; zone history has a fragments goal and a Frags/hr column (Leveling > Stats, and the
   unmounted Maps table); the "Mote dropped" alert's one def also matches `Fragment of <tier>
   Potential`, and trigger migration step 3 widens a stored def the app wrote; Gaps `anyMobDrop`
   leaves fragments out. Open: zone history counts a mote stack as one (fragments by stack size).
2. **Fix: the race list.** 11-17 took Drakkin off the game's race lists and added Half Dark Elf.
   - `RACE_CODES` `src/shared/itemVocab.ts:30` lacks it. Take its code from `eqstr_us.txt`
     (measure it, don't guess).
   - `Race Reincarnation: Race 18` placeholder (`src/shared/aaOfficial.ts:118`) is probably
     Ayr'Haeth. Check the owner's current `/alt list`.
   - Keep the `Drakkin` row (`aaOfficial.ts:117`) until the game's own list drops it.

   MERGED (branch `kunark-checks`, 2026-11-29): `HDE` added to `RACE_CODES` (eqstr_us.txt 16111;
   racedata race 994 `HDM`/`HDF`; dbstr `994^11^Half Dark Elf`), `DRK` kept; no other list enumerates
   race codes. Race 18: not Ayr'Haeth (dbstr 994 says Ayr Haeth IS Half Dark Elf, already its own AA
   line). The next code after `HDE` is `DTM` (eqstr 16112, racedata race 995, unnamed); the
   placeholder is unchanged until the owner's `/alt list` names it.
3. **Check: disciplines upgrade with motes (11-10).** Confirm the spell upgrade planner and the
   exaltation audit read a discipline's `+N` / numeral the way they read a spell's. Not yet checked.

   CHECKED and MERGED (branch `kunark-checks`, 2026-11-29): the readers are name-agnostic
   (`parseSpellRank`/`spellLineKey`, the audit's trailing roman) and read every classes.json discipline
   with a numeral like a spell (pinned). The gap was the witness: a discipline is used with `You
   activate Skull Bash.` (`aaActivate`), which `observedSpellRanks` ignored; it now counts one with a
   numeral as a cast. Still open: a merge of a discipline the spell DB lacks (all but the Rogue
   poisons) is refused, and the Upgrades tab can value only catalog spells (disciplines land in
   "unranked"). Neither the upgraded activation line nor a discipline merge line is in the owner's
   log yet.
4. **Check: raid resume (10-13).** Each lockout boss is now a checkpoint, and joining a group
   mate's resumed raid gives no loot from bosses you already killed. Confirm that
   `src/renderer/src/features/bosses/weekClears.ts` / `lockout.ts` do not count a no-loot rejoin
   kill as a new clear.

   CHECKED (branch `kunark-checks`, merged 2026-11-29), no change: the week is one lock per boss per
   difficulty (`tierLocks` reads the run's `lastCreditedTs` in the week), so a second kill only moves
   the rung's date; the tally counts bosses with a lock, and the engine's kills fold adds the kill to
   the same tier run (count and credited, both true kills). Pinned in `tests/bossWeekClears.test.mts`.
   `weekClears.ts` is the manual base-rung mark only and reads no kills.
5. **Data only: a wiki delta (skill `wiki-delta`) covers these.** Rampage rank 2 at 40
   (War/Ber), the AC changes from 11-10, the Nektropos item fixes (Bloodsoaked Gauntlets, Checkmate
   No Trade, Cryptguard socket), and Plimptos / Lady Sileniu Everling respawns.

## P1: switch on Dec 8, build and release before then

Everything here is date-switched from `KUNARK_LAUNCH`, so a build shipped before Dec 8 behaves
the same until launch and changes over by itself.

6. **Change: one level cap, and it follows the date.** Each of these should read
   `maxCharacterLevel()` (Rust gets the value or the date passed in):
   - `LEVEL_CAP = 50` `src/shared/planner/planHorizon.ts:27` (gear route brackets; pinned by
     `tests/progressionPlanCap.test.mts:79`)
   - **`PLAYER_LEVEL_CAP = 50` `engine/crates/fold/src/modules/gaps_players.rs:24`: from Dec 8,
     every player who cons at 51-55 is marked an NPC for good.** This is the worst break.
   - `SUPPLY.levelCap: 50` `src/shared/planner/itemSupply.ts:110`
   - defaults of 50: `src/renderer/src/features/gear/bisPrefs.ts:56`,
     `src/shared/spellLoadout.ts:290`, `src/renderer/src/features/spells/SpellLoadoutView.tsx:82`
   - the reincarnation climb end point `src/shared/reincarnationClimbs.ts:26,125,155`, and the
     "level-50" text in `src/renderer/src/features/leveling/ReincarnationPanel.tsx:22,32,104`
   - the tier bands `'lvl 36-50'` / `'lvl 51+'` in `src/shared/planner/tierWeights.ts:140`
   - `moteGradeCap = min(10, floor(level/5))` `src/shared/zoneAdvice.ts:241`: is grade 11 a
     thing at 55? Unknown; leave it clamped until the log shows one.
   - MERGED (branch `kunark-level-cap`, 2026-11-29), not seen on screen:
     - `eraScope.levelCapNow()`: `maxCharacterLevel()` on the app's clock (tests stand on
       `TEST_DAY`), read at each use so a running app flips at midnight. `planHorizon` lost
       `LEVEL_CAP`; `SUPPLY.levelCap` is a getter; BiS `DEFAULT_LEVEL`/`DEFAULT_BIS_PREFS` became
       `defaultBisPrefs(now)`; `clampLevel`/`typedLevel` and the Level box's max read the same clock;
       both assumed caster levels (`spellLoadout.ts`, `SpellLoadoutView.tsx`) read it.
     - Reincarnation climbs end at the cap of each ding's own day (a November climb to 50 stays
       reached); rows carry `target`; the panel's caption, `Reached N` header and cells read it.
     - Engine: `player_level_cap(raw)` in `gaps_players.rs` compares the con line's own stamp date
       with `KUNARK_LAUNCH_DAY` ("2026-12-08", local wall clock); no readable stamp gets 55. No
       other engine player cap found.
     - Left as they are: the tier bands `lvl 36-50`/`lvl 51+` (buckets of an item's drop level for
       the stat-budget model, not the player cap; moving them would reshuffle every BiS score on the
       day); `moteGradeCap`.
     - The leveling guide followed separately (merged 2026-11-29): `levelingGuide.guideLevelCap()` /
       `atCapColumn()` read `levelCapNow`; climbs and the log's drop-from-cap split judge each ding
       by its own day's cap. Checked 2026-12-01: no hard-coded 50 left as a level cap in `src/` or
       the engine (the 50s left are AA unspent points, list caps and comments).
7. **Change: the era flip follows the date.** MERGED (branches `expansions-era`, `-2`, `-3`,
   `era-live-joins`, `kunark-midnight`, 2026-11-28 / 11-29; the owner's Q1 answer, word for word in
   `requirements/expansions-era.md`). Not seen on screen.
   - Built:
     - One registry, `src/shared/expansions.ts`: Base game (Classic, `EQL_LAUNCH` 2026-07-28),
       Nektropos Castle (2026-10-22; Lake Nerius, Nektropos Castle, Nektropos Undercrofts), Rulers of
       Kunark (`KUNARK_LAUNCH`, the same constant the level cap reads: one date), Scars of Velious
       (no date, so never in play and not listed).
     - `CURRENT_ERA` is gone. `currentEra()` (`src/shared/eraScope.ts`, re-exported by `era.ts`) is
       the latest ladder era (classic -> kunark -> velious) that is released and not unticked. Still
       ONE ordered value, so every rank comparison is unchanged. Unticking a ladder step also leaves
       out the later ones.
     - Nektropos Castle is side content, not a ladder step: unticked, its zones count as resolved and
       out of era (`era.ts zoneLeftOut`, read by `eraVerdictAt`, `plannerFarm`, `zoneAdvice`,
       `zoneTravel`). Ticked, nothing changes (its zones still state no era).
     - `metVersion()`/`eraVersion()` move with the scope (a prefs change, or the clock crossing a
       release date), so every era cache and memo recomputes; a running app flips at midnight.
     - Preferences > Expansions (GAME group, after Loot to the wiki): a checkbox per dated release,
       "Include in current era", with its date. Stored in settings (`expansions`, no migration),
       applied in main at boot (`main/storeExpansions.ts`) and pushed to every window
       (`IPC.onExpansions`); the main window feeds it from `MetInLogFeed` (`lib/useMetInLog.ts`).
     - Mob `outOfEra` stays baked at data build, now against the fixed `DATA_BUILD_ERA = 'classic'`
       (scripts never read the clock or a preference). At runtime `mobOutOfEra` lifts the flag when
       the row's own banner no longer overrules `currentEra()`. One direction only: the banner never
       flags a row the build left in. Measured 2026-11-28: all 2,951 flagged mobs carry `eraTag`, and
       the banner rule at classic reproduces every flag (0 of 8,164 differ).
     - Wiki banners the app writes use the page's own era: `pageEra(zones)` in `era.ts`, the
       earliest era the ZONE TABLE gives the page's zones (side content by its banner era, Classic),
       never the log; no zone (a spell page) falls back to `currentEra()`. Item pages read drop,
       forage and vendor zones; mob and merchant pages their zones; quest drafts the start zone.
     - Unit tests stand on 2026-11-28 by default (`TEST_DAY`, only under node's test runner and not
       in Electron; the `wikiLedger.ts` precedent), so the suite does not turn red by itself on
       Dec 8. The flip, an unticked expansion, Nektropos, routing and banners are pinned in
       `tests/expansionsEra.test.mts`; the old pin in `tests/plannerEra.test.mts` reads
       `currentEra()`.
   - Defaults taken (owner to confirm):
     - The base game cannot be unticked (checkbox shown, disabled, on).
     - Velious is not listed (no release date).
     - The log still outranks an untick (owner ruling 2026-10-17): a zone, mob or item the player's
       own log met stays in era even when its expansion is unticked.
     - The ladder stays one ordered value: a later step cannot be in while an earlier one is out.
   - Left:
     - `TAG_ERA` (`era.ts`) needs a row for any new banner token the wiki adds (e.g. "Rulers of
       Kunark"): an unknown token names no era and falls to **out** for good. `PAGE_ERA` still says
       `kunark`/`chardok` out; that does not hide Kunark pages after the flip (`eraBadgeOverrides`
       lets a token whose named era is in play through), but mirror the wiki when it moves them.
       Both need the post-launch delta.
     - DONE on branch `era-live-joins` (2026-11-29), not seen on screen: main's boot-time joins
       follow a live scope change (a tick/untick, the midnight flip), no restart.
       (1) Spells, the second option: `main/data/spellEra.ts` marks at the fixed `DATA_BUILD_ERA`
       (classic), so the cached spell DB and unlock dataset never go stale; `shared/spellEra.ts
       spellOutOfEra` lifts a mark whose banner overruled at the build era and no longer does at
       `currentEra()`. The unlock dataset carries `eraTag`; the renderer's one pull lifts it
       (`useLevelUnlocks` -> `liftedUnlocks`, re-read on `useMetVersion`), so Leveling, Best spells,
       Spellbook, Loadout, Upgrades and the ding toast follow; the spell card and line path lift in
       main per hover. This also fixes Dec 8 itself: the wiki sidecar marks the Kunark spells at any
       era, so a restart alone kept them out; 200 of 338 marks lift at Kunark (Velious 134 and 4
       with no banner stay). The engine embeds `spells.json` itself and never read these marks: left
       alone.
       (2) Gear: layer 3, the donor index and the spell-item index (`indexCurrent.ts`), the Gear
       index (`ipc/planner.ts`) and the Tradeskills book (`ipc/tradeskills.ts`) are kept per
       `eraVersion()` (`shared/versionedMemo.ts`). The renderer's Gear, Exaltations and Tradeskills
       fetches are kept per `scopeGeneration()` and re-asked on `useMetVersion`, so main's existing
       `IPC.onExpansions` push is the refetch signal (no new channel). `donorEra`'s cache key now
       holds the edge's verdict, or a refetched row could read the old one. 74 items lose a Kunark
       start-zone quest wall on Dec 8.
       Left: the item card and a mob's drop list read `ItemKnowledge` (layers 1-2 only), unchanged.
     - DONE on `expansions-era-2`: overlays follow the boxes (each overlay feeds its era scope from
       main's push; the Zone & loot overlay re-asks its pack; main rebuilds packs on `eraVersion()`).
       The midnight gap is closed too (checked 2026-11-29): main's release-day timer
       (`ipc/expansions.ts`, commit 34a86e6ae) pushes `IPC.onExpansions` when it records the one
       automatic tick, and that is the only case where the answer moves at a release time (a decided
       box does not follow the date).
     - DONE on `expansions-era-2`: unticking Nektropos Castle hides the quests that start in its zones
       (`QuestEntry.startZone`; 8 of 9 Nektropos quests; "Unfortunate news" states no zone and stays).
       The faction quest indexes and the tradeskill turn-in join now recompute on `metVersion()`
       (before, they froze at first use and would have missed the Dec 8 flip).
     - e2e runs on the real clock: from 2026-12-08 an e2e spec that assumes classic may change.
     - Epics: `Epics`/`EpicQuests` map to kunark in `TAG_ERA`, so they come into era with Kunark
       (the FAQ says epics ship at launch). The quests are reworked, so their old wiki text may be
       stale.
8. **Change: the Dungeon Crawler's token zone list follows the date.** The Leveling guide's token
   card (`levelingGuideToken.ts`, from the leveling guide work) listed the classic eight with no date.
   BUILT on branch `kunark-known` (2026-12-01, merged 2026-12-01), not seen on screen:
   `tokenCrawlZones()` is the classic eight until `KUNARK_LAUNCH`, then the FAQ's Kunark eight,
   spelled as `zones.ts` has them (Chardok, Karnor's Castle, Old Sebilis, Howling Stones, Kaesora,
   City of Mist, Mines of Nurga, Temple of Droga); the card's title and rules line follow (the New
   Sebilis finding is dropped from launch). Server date, not the Expansions boxes. Token counting
   reads the task lines, not the list, so it is unchanged.
   - Check on Dec 8: the names the zone lines give the Kunark crawls (each zone is revamped); whether
     New Sebilis counts; whether the classic eight still count (the FAQ also says "a set of Classic
     or Kunark dungeon crawls"). The `Dungeon Crawler's Reincarnation Token` `has been updated` line
     settles each.
9. **Change: +11 on items, date-switched.**
   - `ITEM_MAX_TIER = 10` `src/shared/itemStats.ts:508`; `ITEM_UPGRADE_STATE_COUNT = 1024`
     (2^10) `src/shared/itemUpgrade.ts:67`.
   - These read it: `UpgradeSlider.tsx:33`, `lib/ItemWindow.tsx:133`, `GearCompareCard.tsx:203`,
     `itemDelevel.ts:49`, `planner/rules.ts:223`.
   - Motes do not buy +10 to +11. It takes the weekly Kunark raid item, so `expToNextTier(10)`
     must not price it as 2^10 motes; show "needs the raid item".
   - The new exaltation slot at +11 (heroic stats and more) is not in `EXALTATION_SLOT_TYPES`
     (`itemStats.ts:535`).
   - `bazaar_words.rs:111` regex `\+(10|[1-9])` misses `+11`.
   - The void mote per-tier arrays have 10 slots (`src/shared/planner/voidMotes.ts:45,52`). A
     tier-10 item reads `?? 0`, and the `< ITEM_MAX_TIER` filters (l.154,167) drop it. The
     "+10" text is in `voidMotePrefs.ts`.
   - `itemUpgrade.ts:280` weight formula stays non-negative at +11 (goes negative from +12;
     clamped).
   - MERGED (branch `kunark-plus11`, 2026-11-29), not seen on screen:
     - `statCaps.maxItemTier(now)` (10, then 11 from `KUNARK_LAUNCH`) and `eraScope.itemMaxTierNow()`
       (the app's clock, read at use; tests stand on `TEST_DAY`, +10). `ITEM_MAX_TIER` is gone: the
       date-aware cap clamps tiers (`normalizeUpgradeState`, `statesAt`, the slider, the item
       window); `ITEM_MERGE_MAX_TIER = 10` is where merge exp stops and no `x / y` is banked (+10 and
       +11 both bank nothing). `ITEM_UPGRADE_STATE_COUNT` was a count, not a bitmask (states are
       stored `{full, fraction}`): now `itemUpgradeStateCount()`, 1024 then 1025; stored data unchanged.
     - `expToNextTier(10)` stays null; `nextTierNeedsRaidItem(tier, max)` and the item window's
       "Tier 11 needs the Kunark raid item" (`RAID_ITEM_TIER_TEXT`; sources.md names no item).
     - Void motes: the filters read `ITEM_MERGE_MAX_TIER`, so a +10 (or +11) piece is never ranked or
       priced in motes, before launch or after; the 10-slot per-tier arrays need no 11th slot. The
       "below +10" words in `voidMotePrefs.ts` stay right (a mote lifts nothing past +10).
     - Weight at +11 is 1% of base (a 4.0 reads 0.1), clamped at 0 beyond. REPLACED 2026-11-29, below.
     - `bazaar_words.rs` reads `\+(11|10|[1-9])` glued to a price (cargo test
       `tier_price_tests`). A glued `+115k` now reads +11 at 5k, not +1 at 15k. REPLACED 2026-11-29,
       below: it follows the line's date.
     - Exaltations: a `+11 slot` row (`unlocksAt: 11`, "heroic stats and more (details after
       launch)"), shown only on a +11 item.
     - Left (needs the owner's log after Dec 8, item Q5):
       - TODO: the +11 slot's game name and what it takes (sources.md: "heroic stats etc." only).
       - TODO: the raid item's name, for the "needs the Kunark raid item" line.
       - TODO: what stats read at +11. Until a +11 item window is read they show +10's
         (`ITEM_STATS_KNOWN_MAX_TIER`); once one is, raise that constant and write the +11 rules into
         `itemUpgrade.ts`. One read (Thornstinger +11, 2026-12-08) does not settle it: the candidates and
         the next window to read are in plans/2026-12-08-patch-check.md Q3.
       - Spells at +11 ("modify effect values", sources.md) are item 19's.
       - Not changed, tier-related: `itemDelevel.ts TIER_BAR` comment "at the cap `Tier: 10/10`" (a
         `Tier: 11/11` bar is not read for a fraction anyway); `D4_DROP_TIER`/extraction tiers in
         `planner/rules.ts` (below +5, unaffected).
   - CHANGED on branch `plus11-safe` (merged 2026-11-29; owner: "i have no idea what level 11 gear will be",
     and on void motes "no idea, kunark isn't out"): the two guesses above are undone.
     - Stats at +11 are NOT extrapolated. The tier stays +11 (tier row, slider max,
       `normalizeUpgradeState`, the +11 exaltation row); the stat maths reads
       `itemUpgrade.statsState`, which holds a +11 at +10 (`itemStats.ITEM_STATS_KNOWN_MAX_TIER = 10`):
       `effectiveLevel`, `totalProgression`, every scaling rule, Weight, Accuracy, the synthetic SV VOID,
       `scaleStatBlock`, `gearScale.scaleGearStats` (gear table, BiS, compare, character sheet),
       `tierBonusPct` (100% at +11) and `itemDelevel` (a +11 window worked back with +10's rules).
       Where +11 shows, `PLUS11_STATS_NOTE` (item window, Simulate upgrade, gear compare, delevel
       notes). Reworded on `kunark-known` (2026-12-01) to "+11 stats not known yet; shown at +10": a +11
       reads only from launch, so "until Kunark" was always wrong where it showed.
     - The Bazaar's glued `+115k` follows the line's own date (`bazaar_words.item_tier_cap(day)`, from
       `gaps_players.rs KUNARK_LAUNCH_DAY`): +1 at 15k on a line before 2026-12-08, as it always read;
       +11 at 5k from launch day. Old logs read the old way (cargo `tier_price_tests` for both dates,
       `bazaar_tests::a_glued_plus_115k_reads_by_the_line_date`).
     - Void motes unchanged: they already lift nothing past +10.
10. **Change: Firiona Vie.** It is gone (Tomar's Terrorfields replaces it). MERGED (branch
    `expansions-era`, 2026-11-28): the zone row stays for old logs and gets `goneFrom: KUNARK_LAUNCH`
    (`src/shared/zones.ts`); `zoneTravel.ts zoneInEra` refused it from that date. REPLACED 2026-12-08
    (owner: "sure rename if we know for sure"): Tomar's Terrorfields is the same stem `firiona`
    (ZoneNames.txt id 84, registered by eqgame.exe as firiona; the default maps' zone lines say
    `to_Tomar's_Terrorfields`). The row is named Tomar's Terrorfields and routable, no city;
    `retiredName` keeps Firiona Vie as written in quest data and keeps its wiki mobs out of hunting
    advice from launch (`zoneAdvice.ts huntable`).
11. **Release before Dec 8** so players have the switches (owner's word only, RULES 10).
- **Spell upgrades lower the level a spell needs** (2026-12-08 patch notes, section 11: 1 level per
  2 ranks, +10 is 5 earlier). BUILT on branch `kunark-spell-level` (2026-12-07), not merged, not seen
  on screen: `shared/spellRankLevel.ts` behind `kunarkLiveAt`; requirements/spell-upgrades.md, same date.

## P2: new features worth adding (owner picks; Q2-Q4)

12. **Add: a Dungeon Crawl completions source.** `You have completed the Dungeon Crawl and earned
    reward loot!` is measured (`docs/community/agent/MEASURED.md:301`) and **not parsed**. With
    the zone line before it, it gives which crawls were done and when. Needed by 13, and by the
    fragment source in 15.
    - Since 2026-12-04 the engine's `crawlKills` module keeps each completed crawl (zone line,
      instance id, kills by who, start and finish; requirements `dungeon-crawl-kills.md`), so 13 and
      15 can read runs from it. On Dec 8: the Kunark crawls' zone lines and kill counts are learned
      from the first completion of each (no seed for them).
13. **Add: reincarnation token tracker** (Overview card and/or Leveling panel).
    - Dungeon Crawler's: 5 of 8. Before Dec 8: Permafrost Keep, Ruins of Old Guk, Nagafen's
      Lair, Kedge Keep, Ruins of Old Paineel (The Hole), Plane of Hate, Plane of Fear,
      Nektropos Castle. From Dec 8: Chardok, Karnor's Castle, Sebilis, Charasis, Kaesora, City of
      Mist, Nurga, Droga. Repeatable; you can hold only 1 at a time.
    - Void-Touched: the 3rd "Potential of the Void - <boss> - Weekly" task each lockout week
      (task text at `MEASURED.md:336`; not parsed). Hold 1. Reuses the lockout week
      (`lockout.ts`).
    - Token of Reincarnation drops from Voidlings outside instances: a loot alert.
    - The game's Quest Journal tracks the DC task too. See whether `src/shared/questJournal.ts`
      or a journal dump can read it instead of counting crawls ourselves.
14. **Enhance: reincarnation XP penalty on the Leveling tab.**
    - BUILT on branch `kunark-known` (2026-12-01, merged 2026-12-01): the FAQ's "for any level previously
      held" in the guide's base rate. `levelingGuideLog.reincarnationsBelowCap`: a reincarnation made
      at a cap below a ding's level (the cap on its day: it needs max level) does not multiply that
      ding; a climb override is cut by the same count. Before launch no ding passes 50, so nothing
      changes. Left: the next-climb rate and `levelingGuideMeasure` are not cut by level; per class
      and race highest levels (the FAQ tracks each) are not modelled.
    - Rule: +10% XP needed per reincarnation, capped at +300%. It applies only up to the highest
      level that class (and race) held before, a mixed loadout levels at its slowest member,
      and it never applies to AAs. It is not tracked per loadout.
    - The ETA (`src/shared/levelEta.ts`) already uses the measured rate, so it corrects itself.
      The win is explaining it and forecasting where the penalty ends.
    - Race levels (new races start at 1) are a second climb to show.
15. **Enhance: model fragments as their own upgrade material.**
    - Fragments give up to 4.5x item progress and 2x spell progress at max tier, and carry an
      Item Max Tier. `src/shared/itemWindow.ts:95` already reads "Item Upgrade / Item Max Tier /
      Spell Upgrade" off the item window.
    - Spell costs are in mote units only (`src/shared/spellUpgrade.ts:432`).
    - Sources changed: raid bosses now drop fragments instead of motes, a crawl's end reward is
      a guaranteed fragment, and the chance from mobs level 35+ rises per level above you (or
      the party's highest).
    - Revisit `MOTE_RULES`/`SUPPLY` in `voidMotes.ts`/`itemSupply.ts` and the ranking plan
      (`plans/DONE/2026-11-19-void-mote-ranking.md`). Zone advice could favour higher-con mobs for fragments.
16. **Add: a Collections view** (the owner's Q4 answer; the request word for word in
    `requirements/collections.md`). Lists of collections; click one to see its items; hover an item
    for the item card; each item marked In collection / Wearing / In bag / In bank / On pet /
    Missing, so a player sees what they own but forgot to slot. The owned-where marks can reuse
    `/outputfile inventory` (the BIS and Gaps "owned" checks). Waits on how the game exposes
    collections after 2026-12-08 (`/outputfile`, the log, or neither).
    - Plan of its own (2026-12-02): [2026-12-02-collections.md](2026-12-02-collections.md), with the
      mockup; plan and mockup only, no app code (owner).

## P3: needs the owner's log after Dec 8 first (don't guess the text)

17. **Change: several pets per player** (Summoner Arte: one pet per pet class, up to 3, at most
    one charmed; Bifurcation Invocation: 2 summoned pets).
    - BUILT AS A BEST GUESS on branch `pets-several-summoned` (2026-12-02, not merged, not seen on
      screen). The owner, asked whether to wait for a real multi-pet log or build now from the
      stated rules (relayed by the coordinator chat, 2026-12-02): "make your best guess. We'll fix
      it on go-live day." The guess, date-switched by each line's own stamp
      (`engine/crates/fold/src/combat/petcap.rs`, `several_pets(raw)`: on or after
      `gaps_players.rs KUNARK_LAUNCH_DAY`, the same day as `KUNARK_LAUNCH`; a line with no
      readable stamp keeps the old rule):
      - Before 2026-12-08, exactly today's rule: a claim retires your earlier summoned pet
        (`world/succession.rs retire_prior_summoned`, "world-model law 4"). Proved by
        `fold/tests/pets_several_fixtures.rs` (every fixture log re-dated to Dec 7 reads the same
        rows) and, once by hand, a byte diff of every fixture's full combat view before and after the
        change (141 logs, identical).
      - From 2026-12-08 a claim retires nothing until you would hold more than
        `KUNARK_SUMMONED_PET_CAP` = 3 summoned pets (stated: Summoner Arte, three pet classes, one
        pet each; an Arte suppresses the invocation, so Bifurcation's two cannot stack on it). Past
        the cap the pet seen least lately goes (`acted_ts`: its claim, a repeat claim, any swing,
        miss or resist credited to it; `world/succession.rs retire_beyond_cap`).
      - What else retires a pet, as before: its death line (that pet only), a rebirth / character
        wipe (`Epoch`). A zone line keeps every summoned pet (it always kept the summoned one). The
        engine has no dismissal line and does not clear pets on your own death, so neither retires
        one. The same name claimed again is the same pet (idempotent, one row) and counts as seen.
      - A charmed pet is unchanged: never counted by the cap, never retired by a claim.
      - A group mate's guessed summons (`ally_summon.rs`): from launch day their summons wait side by
        side (up to 3, oldest dropped past that) instead of the newest replacing the last; each
        explains one pet, oldest cast first; a leader line spends one; a new guess ends only the
        owner's guesses past 3, oldest first. Before launch, unchanged.
      - The meter's "Group a player's pets in one bar" switch needed no change for 2 or 3 pets
        (`tests/combatPetPacks.test.mts`); the gathered row carries no kind chip (it read
        "Primitive's Pets · pet").
      - The pet buff timers were built 2026-12-12 (fork issue #29, `PetEntities.summoned`). Still not
        built: "pet buffs hit all pets" is not modelled; numbered-pet names; how pet commands print.
    - **Launch-day checklist (owner, with the first multi-pet log in hand):**
      1. Summon two pets (Bifurcation) or three (Summoner Arte), `/pet leader` each, fight. On the
         Combat tab under "Its own bar", every pet has its own `pet` row and none reads
         `Pet (X) - owner unknown`. If one does: copy the log lines from the summons to that pet's
         first swing.
      2. Note what each pet's name looks like (a table name like `Gobekn`, or a number such as
         `Gobekn 2`, `Pet 1`). A name outside the table breaks the group mate guess and the
         unclaimed-pet row: send three or four of them.
      3. Note whether a pet says anything when summoned, commanded one at a time, or dismissed
         (`/pet get lost`): a dismissal line would let the engine retire that pet at once instead of
         waiting for the cap. Send the exact text.
      4. Re-summon one pet while the others live. If the old one vanishes, look for any line at that
         moment; with none, the engine keeps it "yours" until a fourth claim (the cap) or its death.
      5. With only one pet class in the loadout, summon, then summon again (a new name). Before Dec 8
         the old pet retired on the new claim; now it stays listed until the cap. If that shows as a
         wrong row in later fights, say so: the switch may need to read the Arte / invocation lines.
      6. In a group with a pet class casting two or three summons back to back, check their pets
         read `Pet (X) - <Name> (guessed)` each, not `owner unknown`.
      7. Look for the limit line (`You cannot have more pets: you have N, and the Summoner Arte
         allows M.`): its numbers confirm or correct `KUNARK_SUMMONED_PET_CAP` = 3 (`petcap.rs`).
      8. Buff all pets with one cast and check the buff timers (not built, see above).
    - Same-named pets go "unreadable" (`routing.rs:1221`).
    - The pet name table (`engine/crates/eqlog/src/names.rs:174`, 1,204 names) may not cover how
      numbered pets print.
    - The meter UI already takes N pets (`petRows.ts:97`, `combatPetGroups.ts:23`), so check it
      only.
    - A pet buff now lands on every pet in one cast: check pet buff timers.
    - Needs: a log with 2-3 pets summoned, commanded one by one, buffed, zoned.
18. **Add: Artes as stance-like casts and as class evidence.** The arte activation text is
    unknown. Regenerate `src/main/data/classes.json` (`scripts/scrape-classes.ts`) when the wiki
    lists Artes and new stances. `combo/evidence.rs` can take an Arte as proof of the class mix.
19. **Change: spells past X, if the game has them.** `SPELL_MAX_RANK = 10`
    (`src/shared/spellScale.ts:90`) and the I..X numeral regexes are in about 10 places:
    - `eqlog/src/names.rs:67`, `fold/src/jsfn.rs:160`, `fold/src/modules/alerts.rs:259`,
      `buffs_shapes.rs:51`
    - `src/main/data/spellDb.ts:140`, `alertGroups.ts:279`, `buffTimers.ts:573`,
      `spellKey.ts:62`, `spellLines.ts:42,67`, `exaltationAudit.ts:67`

    Wait to see how a +11 spell prints (XI? `+11`?).
20. **Change: Bazaar to Auction House.**
    - The Bazaar tab prices come from trade and auction chat (`fold/src/modules/bazaar.rs`).
      With an Auction House where sellers need not be logged in, that chat may dry up and prices
      go stale.
    - Look for the player's own AH sale, purchase and parcel lines in the log. Delivery Vouchers
      skip the parcel NPC.
    - Owner to decide the tab's name and scope (Q3).
    - Owner, 2026-12-02: an AH sales tracker is not planned; nothing until launch shows whether AH data
      can be collected at all (requirements `bazaar-tab.md`).
    - BUILT on branch `kunark-known` (2026-12-01, merged 2026-12-01): from `KUNARK_LAUNCH` one amber line
      under the Bazaar tab's caption, "Since Rulers of Kunark (Dec 8) the Auction House replaces the
      Bazaar. This tab reads trade chat only: Auction House listings and sales are not read yet."
      (`shared/bazaarAuctionHouse.ts`). Nothing else changes until the AH lines are seen.
21. **Check: auto-collect.** Collections can take a looted item straight into the collection. The
    loot line may read differently, and the item leaves `/outputfile inventory`, which "owned"
    checks (BIS, Gaps) read. Needs one auto-collected loot line.
22. **Add: zones.**
    - 27 new or revamped Kunark zones. East and West Cabilis are merged under the Vekin Palace
      (zones.ts has two rows, `src/shared/zones.ts:405`).
    - Chardok and Karnor's Castle are now raids. Tomar's Terrorfields is new.
    - Missing today: Veksar, Chardok B, `oldkaesoraa` (`zones.ts:464`).
    - Lake Nerius, Nektropos and New Sebilis have no era, so routing never goes through them
      (`zoneTravel.ts:55`). Decide whether to give them one. (Nektropos Castle's three zones now
      belong to the Nektropos Castle release in `shared/expansions.ts`; that only decides whether
      an unticked release puts them out, and gives them no era.)
    - Short names come from the log's zone lines and the game's map files, not guesses.
23. **Add: the Kunark raid roster.**
    - `scripts/scrape-bosses.ts:48` is "Classic-only". Add Karnor's Castle (Lady-Regent
      Drusella), Chardok, Veeshan's Peak and Venril Sathir as the wiki gets pages.
    - Update `RERUN_BOSSES` (`itemSupply.ts`).
    - A new difficulty tier would also touch `tier_adj` (`fold/src/jsfn.rs:20`),
      `DIFFICULTY_TIERS` (`kills.ts:61`) and `respawnTiers.ts`.
24. **Data: a wiki delta after launch**, then the scrapes that feed era, respawns, quests,
    factions (Legion of Cabilis is already in the data) and the unlock rules (Iksar may pick
    New Sebilis or Cabilis; the app has no race-to-city map, so nothing changes in code).

## Launch day (Dec 8): what to check, and what waits on it

Left on purpose (owner ruling 2026-12-01): each needs a line or data only the live game shows.

- Token zones (item 8): the Kunark crawls' zone-line names, New Sebilis, the classic eight.
- Several pets (item 17): built as a best guess, date-switched (2026-12-02, branch
  `pets-several-summoned`): up to 3 summoned pets per owner from launch day. Check it against the
  first multi-pet log with item 17's launch-day checklist; how numbered pets print still waits.
- Artes (item 18): the activation line; the wiki's Arte list for `classes.json`.
- +11 (item 9 Left, item 19): a +11 item window (stats, the raid ingredient's name) and a +11 spell
  link (XI or `+11`?). ANSWERED by the 12-08 notes: the +11 slot is an "amplification exaltation" that
  adds heroic stats (row renamed `Amplification`, branch `kunark-patch-1208`); the +11 step takes an
  ingredient from Kunark raids; rank 11 spells get every normal rank-up gain EXCEPT a further mana or
  endurance cost cut (an earlier paraphrase of the notes had this backwards; the cut stops at +10,
  branch `kunark-rank11-cost`).
- Auction House (item 20): sale, purchase, parcel and Delivery Voucher lines; then the Bazaar rework.
  The 12-08 notes state the rules (5% commission, no limit or 3/7/14 days, up to 200 slots per
  account, No Drop / No Trade / temporary / No Storage cannot be listed); the app shows none of them,
  so nothing to change before the lines are seen.
- Collections (items 16, 21): how the game exposes them; one auto-collected loot line.
- Zones (item 22): short names of Tomar's Terrorfields, the merged Cabilis / Vekin Palace, Veksar,
  Chardok B, from the zone lines and the map files; then the era banner tokens (`TAG_ERA`) and
  `PAGE_ERA` from the post-launch wiki delta (item 24).
- Raid roster (item 23): Karnor's Castle, Chardok, Veeshan's Peak, Venril Sathir as the wiki gets
  pages; a new difficulty tier if one shows.
- Mote grade 11 (`zoneAdvice moteGradeCap`): the sources state none; stays clamped at 10 until a log
  shows one.
- Drop database raid instances (`src/main/dropObs/events.ts` `instanceOf`, `RAID_INSTANCE_ZONES`): a
  report goes as `raid` only from a ` - Group` / ` - Solo` zone line of the six classic raid zones
  (Permafrost, Nagafen's Lair, Fear, Hate, Old Paineel, Kedge Keep); a Kunark raid instance goes as
  `normal` until it is added. On launch, read the owner's log for the zone-line names of the Kunark
  raid instances (Chardok, Karnor's Castle, Veeshan's Peak, Venril Sathir, any other), check that a
  raid boss dies there and that the tail is not a Dungeon Crawl's, and add their map stems with the
  measurement (MEASURED.md "Places of a zone"). Owner, 2026-12-04, asked about checking the Kunark
  raid zone names on Dec 8: "we'll need to do some investigative analysis when it comes out yes".
- New from the 12-08 notes (details and what to look for in
  [2026-12-08-patch-check.md](2026-12-08-patch-check.md)):
  - Aliases: does an alias write its own `eqlog_<Alias>_<server>.txt`, and under which name are the
    `/outputfile` exports and `UI_*.ini` written? Q1 answered 2026-12-07: aliases are one character
    ("Yes but we don't know how that will show up in the games filenames and logs"), so the design
    (linking, the name shown) is made from these launch-day logs and file names.
  - Item windows: the "upgraded stats one point low" fix. From launch the app rounds a stat over ten
    (branch `kunark-stat-rounding`, Q3). Capture Bloodsoaked Gauntlets +1 (0/2) and Pyrosilk Robe +5
    (0/32) again (expected AC 19, Mana/End 105; AC and INT 20), plus one base whose exact value ends below
    .5 (Bloodsoaked AC at +2 0/4 is 20.4: 20 confirms rounding, 21 means a ceiling) and one weapon's DMG
    at a .5 (Thelvorn at 2 3/4 is 25.5: 25 keeps DMG's floor, 26 means DMG rounds too); a window with a
    mote in the merge slot (the new preview); one bane-damage item.
  - Plane of Hate crawl: its first finished run sets the new count (built: learned again from launch);
    note any other crawl whose finishing count moves (each zone now sets its own percentage).
  - A spell-blocked line with ranks (does the rank fold?), a Quick Buff with several pets and a grouped
    pet class, a hand-in to a charmed NPC, an NPC pet kill (faction line or not), a task line naming an
    item, `/outputfile achievements` after a Collections page (page achievements) and after a
    reincarnation (Race Completionist), and whether `/outputfile inventory` gains a Collections location.
  - Regrowth and Cantata of Replenishment: their endurance slot in the patched `spells_us.txt`.
- A broad investigation pass after launch is expected, not item by item (owner, 2026-12-04:
  "probably LOTS of stuff needs to be figured out"): plan a session for it over the first Kunark logs
  and the post-launch wiki delta, against this list and P3.

## Re-read 2026-12-02 (rulers-of-kunark, epics, Artes, Producer's Letter)

Sources in `2026-11-28-kunark/sources.md` under "Re-read 2026-12-02". Checked against the code; no
code change, nothing new is both stated and date-switchable.

- Epics: the wiki data already has 18 of the 19 weapons the epics page lists (`items.json`, eraTag
  `Epics` / `EpicQuests`, so they come into era with Kunark through `TAG_ERA`). The page's spellings
  "Innoruk's Curse" and "Nature Walker's Scimitar" are the data's `Innoruuk's Curse` and
  `Nature Walkers Scimitar`. Missing: the Beastlord's Claw of the Savage Spirit (no wiki page yet;
  the post-launch delta, item 24). The Berserker's Kerasian Axe of Ire is already on the wiki.
- Epics to +11: no item rule excludes an epic from upgrades, so the +11 date switch (item 9) covers
  them. Epic quest steps are reworked: the quests work (`plans/2026-12-01-quests.md`) reads them
  from the wiki after launch; old epic quest text may be stale.
- Edition table: Auction House slots 50 / 75 / 100 (Standard / Premium / Deluxe) is the listing
  count for the Bazaar rework (item 20); Reincarnation Tokens 2 / 3 from the editions are "shop
  tokens" (the hold-1 limit is for the earned ones only).
- Not modelled, left until a log shows them: Race Unlock and Class Unlock tokens, AA XP Potions (a
  log line for the potion's buff), Alias Slots.
- Collections rewards include "conveniences" (Producer's Letter, rulers page), not only cosmetics.
  Item 16 does not depend on the rewards.
- Zones named are all in `zones.ts` already (Cabilis East/West, Chardok, Karnor's Castle, The Field
  of Bone, The Overthere, Warslik's Woods) except Tomar's Terrorfields (item 22).

## Game client already holds Kunark (2026-12-02)

The 2026-11-30 patch shipped Kunark's client data before launch: [2026-11-28-kunark/client-files.md](2026-11-28-kunark/client-files.md)
(read only from the owner's install). It changes what can be built before Dec 8:

- Collections (item 16): the whole catalogue (2 books, 5 chapters, 64 pages, 341 items with game
  item ids) is in `Resources/Collection*.txt`; chapter completion is in `/outputfile achievements`;
  owned-where marks join `/outputfile inventory` by item id. Only "In collection" per item waits on
  launch. Candidate for its own plan.
- Auction House (item 20): the seller's sale line (`Your Auction House listing of %1 x%2 sold for %3
  platinum. After commission, %4 platinum ...`), listing lines, slot limit and commission text are
  known. The parser waits on one logged line. Candidate for its own plan with the Bazaar rework.
- Artes (item 18): three Artes are named (Triumvirate, Summoner, Unyielding) with their activation
  lines; Bifurcation and Anchored are invocations; the pet-limit lines are known. Effects and
  numbered pet names still wait (item 17).
- +11 (item 9): "beyond potential mote" (eqstr 15534) is the likely +11 material; item modifier
  levels Normal / Awakened / Adaptive / Fused / Refined.
- Q6 is partly answered by this: the text exists; whether and how it is logged is the launch check.

## Checked, no change needed

- Haste cap rules already cover 51-59 (`statCaps.ts:48`).
- Reincarnation soft cap is already 1/5 of levels (`reincarnationCap.ts:15`), and the +10/+11
  raise is already date-switched.
  - Check one thing: the Producer's Letter says the first reincarnation turns hard caps into soft
    caps "with no upper limit". Confirm the BIS caps do not still stop at `ATTRIBUTE_HARD_CAP =
    510` for a reincarnated character.
- `/who` takes any number of classes; the Leveling stepper goes to 65; `questJournal` max 125.
- DDD 2-tick blocker: no DDD-specific code; the meter books each hit line as it comes.
- The October pet changes (taunt, 6 s command hold, weapon ratio, pet level = player level,
  Monster Summoning War/Ber), the stance changes and the spell visuals change no parsed text.
- Halloween wands (ended Nov 3): nothing in the app.

## Questions for the owner

Answered by the owner on 2026-11-28 (quoted word for word).

- Q1. Flip the era by the date (Dec 8 local midnight) in a build shipped before launch, or by
  hand in a release after launch?
  - Answer: "Lets flip it automatically on Dec 8, but put a section somewhere in prefernces where
    they can have checkbox to include expansions like base, nektroplos castle, kunark, etc with the
    dates they were released. So they can turn them off themselves to not include them in the
    current era". Built on branch `expansions-era` (item 7, with item 10).
- Q2. Build the reincarnation token tracker (DC 5-of-8 and VTP 3-per-week)? Overview card,
  Leveling panel, or both?
  - Answer: "hmm, part of the leveling guide that one other agent is working on i suspect". The
    token tracker (item 13) goes with the leveling guide work, not this plan.
- Q3. Bazaar tab after the Auction House: keep, rename, or rework once we see the AH's log lines?
  - Answer: "we'll need to rework it, it may become obsolete, but we can investigate at that time".
    The Bazaar is reworked after launch, once the Auction House log lines are seen (item 20).
- Q4. A Collections checklist if the game exposes the pages?
  - Answer: "i think it should be more likle a fancy gui showing the collections they have maybe in
    lists and when they click it shows the items in the collection they can hover over them to see,
    and it indicate things like "in bank" or "in bag" or wearing or on pet or "in collection" so they
    know if they havve it or not and if they forgot to put it into the collection or not." Item 16
    now says so; the request is in `requirements/collections.md`.
- Q5. After Dec 8, can the owner capture log samples of: 2-3 pets (summon, command one, buff,
  zone), an Arte activation, a +11 item and spell link, an AH sale/purchase/parcel, an
  auto-collected loot, a Kunark crawl completion?
  - Answer: "yes ill be doing all that when it goes live". The owner captures the samples after
    Dec 8 (P3 waits on them).
- Q6. Should the app also read those new outputs for players (the token task, AH sales,
  collections), not only use them as test data?
  - Answer: "we won't know until it goes live unforutentely unless you have found information
    leaked online somewhere". A search on 2026-11-28 found nothing leaked about Auction House,
    Collections, Artes or multi-pet log text. Revisit at launch.
- Q7 (new, from item 7's defaults taken): may the base game be unticked (now locked on)? Should an
  untick beat the player's own log (now the log wins)? Should Velious be listed, disabled, before
  it has a date (now hidden)?
  - Answers (owner, 2026-11-28, relayed):
    - Untick the base game: "no, that makes no sense to untick the base game, but, maybe? maybe they
      want to look at only kunark gear?" The base game stays locked on. An "only Kunark gear" filter
      is DECLINED (owner, 2026-11-28, relayed): "no everything uses Current Era, and the user defines
      Current era with those checkboxes". Every view reads the current era; the boxes define it.
    - An untick against the log: "well i was thinking about it more from they are doing research, but
      yeah, maybe have a WARNING or RED ! somewhere to indicate to them HEY, uh, this doesn't make
      sense!" The log keeps winning; a red "!" says so when a box contradicts the log.
    - Velious before a date: "if it hasn't been mentioned by the vendor yet maybe put it in a section
      (unannounced?) that they can still toggle/play with. However, each page that has 'current era'
      should be defined from this setting. Maybe that's where the red ! warning goes?" An
      Unannounced section, off by default, that can be ticked for research; the red "!" shows beside
      every "current era" display when the setting disagrees with the dates or the log.
    - Built on branch `expansions-era-2` (merged 2026-11-28, not seen on screen): Preferences >
      Expansions > Unannounced (Velious, off by default, tickable; it still counts only once every
      earlier step is in); the red "!" (`components/EraWarning.tsx`, over the one shared
      `shared/eraWarnings.ts eraDisagreements`) beside a row and beside every Current era control
      (Gear, BIS sheet, Exaltations, Plan, Maps travel and zone advice, Tradeskills, Wish list,
      Spellbook) when a ticked unannounced release or an unticked release the log has been in
      disagrees. Defaults taken: the "!" on the in-page rules text of the Exaltations explainer was
      left out (that text takes a string; the same screen's era chip carries it); the Zone & loot
      overlay's "Out of era (N)" chip has no "!" (it counts, it does not name the era).

- Owner, after testing Preferences > Expansions (2026-11-28, relayed): "No, the kunark needs to be
  UNTICKED until the day, and then it will auto tick for them, they can then turn it off, and it will
  never auto tick again". Built on branch `expansions-era-3` (merged 2026-11-28, not seen on screen):
  - Prefs are `{ ticked, decided }` (`shared/expansions.ts`). An undecided dated release follows its
    date (unticked before, ticked from the day); a decided one keeps its box. Main records the one
    automatic tick (`autoTickReleased`, into `decided` and `ticked`) at boot and by a timer at the next
    release time (`main/ipc/expansions.ts`), and pushes it to every window.
  - The first stored shape migrates: `excluded` = decided and unticked, `included` = ticked.
  - An early tick counts at once (research) and shows the "!" ("has not opened yet; ticked for
    research").
  - Default taken: any manual change before the date (tick or untick) uses up the one-shot; the
    caption then says the box stays as the player left it.
  - The owner read the card's "Current era today: Classic" (with Nektropos Castle ticked) as wrong:
    one shared label (`currentEraLabelAt`, `eraScope.currentEraLabel`) names the ladder step and the
    side content in play ("Classic + Nektropos Castle"), on the card footer and in every Current era
    control's tooltip. Default taken: the chips keep the words "Current era" (toolbar room); the label
    is in their tooltip.
