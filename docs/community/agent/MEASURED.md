# Agent notes: measured game facts and analysis methods

Facts about EQ Legends established from real logs, dumps, in-game screens, or the wiki's own
source. Cite these instead of classic-EQ folklore. Each says how it was measured, so it can be
re-checked. "Owner's log" = the owner's character log, Aug 2026 onward (multiclass WAR/MNK/SHM,
SK, others).

## Spells

- **`spells_us.txt` column layout moves with game patches** (`src/main/resist/spellsUsLayout.ts`,
  `engine/crates/fold/src/spells_us/layout.rs`, one rule). 173 fields, slots at 172 (original);
  2026-10-13: one column added in 52..75 (174 fields, slots 173); 2026-11-16: sixteen more after
  aemaxtargets (190 fields, slots 189; icon 76, resist adjust 79, good effect 127, aemaxtargets 144
  unmoved, 100% of 48,296 rows against the app's saved parse of the file before); 2026-12-01: one
  more inside the unread block raw 145..189 (191 fields, slots 190, shift 18), nothing read moved
  (48,297 rows by id against the 11-16 parse), no code change and no cache bump (the readers were
  already right, and the cache is keyed on the new file's size and mtime). The symptom of a
  new shift: `resistBaseline` and `stackGroundTruth` go red on an untouched trunk (they read the
  install's file) and every spell parses with no slots. To place the columns, join today's file by
  id to an older `spell-resist-cache.json` (a `.bak` of the dev userData) and score each column.
  A layout fix also bumps `SPELL_RESIST_CACHE_VERSION`: the bad parse is cached under the file's
  own size and mtime.
- **Proc damage: 3% per rank of the BUFF, because the proc is cast at half the buff's tier**
  (patch notes 2026-07-07) and scales as a nuke, 6% a rank. Puma Maw over the whole log: buff
  rank I 154 (n=3453), IV 172 (n=196), VI 181 (n=1735), which is 154 x 1.12 and x 1.18 floored;
  rank I reads the base. Crits corroborate (400/154 = 472/181 = 2.6). An odd buff rank is not
  measured: half of V is 2.5, and whether that proc is rank II (172) or scaled to 177 is open.
- **Buff and debuff stats: 3% per tier, rounded** (`statAtRank`, 2026-11-15). The game's spell
  windows print the upgraded figure in green (probably since the 2026-10-22 note below); before
  that they printed base figures.
  Tier 4: 10 -> 11 (Grim Aura, Siphon Strength, Shadow Vortex), 20 -> 22 (Shroud of Hate, Heart
  Flutter), 25 -> 28 (Dark Temptation), 7 -> 8 (Heart Flutter AC: 7.84, so rounded, not floored).
  A roman rank is the tier (`IV` shows `Tier 4`). Same windows: debuff duration +10% and cast -4%
  a tier match the table; Heart Flutter's tick reads 24 -> 27, where the floored 3% gives 26.
  No reading yet for a percent stat (haste), a resist or a regen; the Chloroplast and Form of the
  Bear sheet readings (regen did not move) predate the patch.
- **DoT ticks: 3% per rank** (overturned the shipped 6%, which was fitted on nukes only).
  `scaleSpellDamage(amount, rank, perTick)`; a DD+DoT hybrid's direct hit stays 6%. Odium 387 ->
  445 at V, 468 at VII (exact); Envenomed Bolt 422 -> 473 at IV; Plague 180 -> 199 at IV. A
  constant-level window gave noisier reads (Plague 0%/rank), so treat DoT scaling as less certain
  than procs. To settle: cast rank I and rank IV of one DoT at one mob in one session.
  Write-up: `docs/plans/spell-upgrades-and-loadout.md` §0.9.
- **The healing rank rule (3% a rank, `healAtRank`) HOLDS on a same-day step** (2026-10-11): Superior
  Healing VII to VIII, non-crit, same gear, 48 and 27 casts: median 888 to 917 (+3.3%), p90 940 to
  970, max 961 to 985. A critical heal is exactly double (1,672 vs an 834 median) and the line ends
  `(Critical)`. The cross-week reading below is what to distrust, not the rule. On the owner's log
  Superior Healing's full heal (the parenthesised number of `You healed X for N (M)`) read 612 at
  rank I for weeks, then at rank IV alone climbed from 698 (8 Sep) to 870-943 (Oct) with no rank
  change: gear, focus or level move the heal far more than rank, and the August fit (892/943/968
  at II/IV/V) was taken during that climb. Read the HIGHER of the two numbers on every cast (the
  lower is the capped landing or the pre-crit value; owner, 2026-10-11): on a steady state, IV
  (Oct 6-8, n=140, median 834, p90 890) to VII (Oct 11, n=48, median 888, p90 940) is ~6% in
  total, about 2% a rank, and the heal now rolls within a range, so compare medians, not maxima.
  Do not re-fit from history: cast two ranks of one heal in one session on one gear state, ten
  overheals each, and read the two maxima. Until then the Upgrades tab overstates heal gains.
- **Form of the Bear:** upgrading buys only mana and duration. Stats window: +1 HP regen, +5 WIS
  with Bear IV up. A base of 1 cannot move under any rate. Shipped as `MEASURED_STATIC_MAGNITUDE`
  in `src/shared/spellUpgrade.ts` plus the `magnitudeCanMove` guard. Open: whether Chloroplast and
  Harnessing of Spirit behave the same. Known defect: the Upgrades tab scales a HoT's total healed
  by the magnitude rate, crediting duration growth twice.
- **The in-game spell window was not an instrument before 2026-10-22** (it printed base damage
  at every rank while mana, cast and re-use updated). Since then it prints upgraded stats and DoT
  ticks in green. A figure with no green value may be an effect the window does not show yet:
  still confirm a magnitude that matters from the Stats window or a log line.
- **The log states stacking verdicts:** `Your Dexterity spell did not take hold. (Blocked by
  Harnessing of Spirit.)`. 40 pairs are committed as `tests/stackGroundTruth.test.mts`; matching
  by EFFECT anywhere caught 40/40, the EQEmu slot-i-to-slot-i walk almost none. Ask the owner for
  more such lines when a stacking question is open.
- **Triggered spells stack too:** Form of the Great Wolf triggers spell 40593 (SPA 475) holding run
  speed in slot 2, so it conflicts with Bih`Li. The stacking check compares everything each cast
  lands (SPA 340/374/475, chance 100, id in `limit`).
- **Open stacking question (SPA 148 block directives):** a slot-specific reading
  (`other.effects[limit-1]`) fits all 52 blocks in the log and drops 21 false Augmentation-vs-AC
  conflicts; the shipped rule searches anywhere. Test in game: cast Augmentation, then Greater
  Shielding; if it lands, switch `directiveBites` to the slot.
- **Spell icons come from the client, no network.** `spells_us.txt` field 75 (0-based) is the gem
  icon id (field 76 is a decoy that renders a wrong tile). Sheets
  `<eqRoot>/uifiles/default/Spells01..63.tga`, 256x256, 6x6 grid of 40px tiles: icon `n` is sheet
  `floor(n/36)+1`, index `n%36`. Some sheets are RLE (type 10, e.g. Spells05); sheets 1-4 are
  top-down, 6+ bottom-up. Daybreak's art: read at runtime, never committed. Served at
  `eqimg://spell/<id>` by `src/main/spellIcons.ts`.
- **Client vs wiki names:** the client writes `O`Keil's`, the wiki `O'Keils`; keys fold backtick,
  apostrophe and typographic quotes. ~125 wiki spell names have no client row (Legends renames:
  Fay Gate -> Greater Faydark Gate).
- **A spell name the log never prints cannot be counted from parity's output** (2026-10-29). Landing
  and fade lines are shared by spell families (spells_us_str: `is bound by strands of solid music.`
  32 spells, `You feel replenished.` 29, `stumbles.` 62), and the fold names them by the DB's name,
  so a wiki typo in that name shows up as "the log's spelling". Count names from the raw log (`begin
  singing`/`casting X`, `resisted your X`, `Your X spell has worn off`, scribe and vendor lines). The
  owner's whole history (5.37 M lines) never names Largo's Assonant/Absonant Binding, Cantata/Cantana
  of Replenishment or GelatRoot/Gelatinous Root; spells_us.txt is the game's spelling for those
  (`audits/2026-10-11-data-gaps.md` section 4).
- **A discipline is ACTIVATED, not cast** (the owner's log, read 2026-11-29): `You activate Skull
  Bash.` (10 times; the same `aaActivate` shape as `You activate Quick Buff.`), `Duvad activates Asp
  Venom.`, and another player's rank shows on a damage line: `... by Asp Venom Strike III.` No
  upgraded discipline of the owner's yet, so neither `You activate <disc> II.` nor a discipline's merge
  line is seen. The observed-rank fold counts an activation with a numeral as a cast (since
  2026-11-29); a merge of a discipline the spell DB lacks (every one but the Rogue poisons) is still
  refused.
- **Buff durations scale with the CASTER's level, by the client table's formula** (owner's log,
  read 2026-12-05). `spells_us.txt` fields 11 and 12 (0-based) are the duration formula and its cap
  in ticks; formula 9 is 2 x level + 10, 10 is 3 x level + 10, both capped. The owner's self casts
  below the cap follow it at every level: Celerity (10, cap 160) 935 s at 40, 954 at 41, 978 at 42,
  1039 at 45, each 1.2 x the formula (his focus); Feedback (10, cap 150) 610 to 706 s from 29 to 34,
  1.05 x. Base-rank Shield of Lava (10, cap 150) landing on him with no cast line: 902 and 903 s,
  the cap (Oct 7 and 8). So the wiki's flat `15 Min` holds only from caster level 47 (14:30 at 45),
  and Kilva's Skin of Flame (9, cap 140; wiki `1.2 minutes @L1 to 13 minutes @L60`) gives 9:48 at
  44 and 11:00 at the level-50 cap, never 13:00. The Alchemy guide reads that potion by the
  drinker's level ("Damage shield equal to half of your level"). 266 committed rows state a flat wiki
  number the table scales below its cap; 181 state the formula (62 topping out past 50).
- **The duration codes, checked one by one** (owner's log and the catalog, 2026-12-05; the table and
  its source are in `engine/crates/fold/src/client_duration.rs`). Of the catalog's 1,043 rows with a
  duration, 1,020 are in the client file; 910 carry a code the engine reads (3: 416, 1: 96, 7: 91,
  10: 78, 11: 55, 2: 41, 6: 37, 9: 36, 8: 35, 4: 25); 688 of those equal the catalog's number at
  level 50, 130 are shorter there, 92 longer (EQ Legends re-tiers, focus-effect rows). Base rank, no
  focus, own casts land within two ticks of the code (usually one to two ticks over: the wear-off
  prints on the tick after the last): code 2 O`Keil's Embers 68-92 s at 11-18 (60-84 s by the
  code), code 3 Reckless Strength 188-191 s at 21-28 (180 s), code 6 Fleeting Fury 24 s at 15 (18
  s), code 1 Echoing Light 14-17 s (6 s, a one-tick cap); code 10 base-rank Shield of Lava 902-903 s
  at the 900 s cap. With focus the ratio is constant across levels, which is the slope check: code
  10 Celerity x1.20 (40-42), Chloroplast x1.06 (42, 44, 48), Feedback x1.05 (30, 34); code 9
  Alacrity VII x2.87-2.90 (43, 48, 49, 50). Code 2 is L/2 + 5 (EQEmu today): an older 0.6 x L that
  16 wiki range ends were written with gives ratios 1.32-1.62 on the same O`Keil's Embers cycles.
  Code 6 is L/2: the wiki's 30 code-6 range ends all state it, 5 contradict EQEmu's L/2 + 2. Not
  seen below a cap in the log: 4, 7, 8, 11, 12.
- **In a multiclass loadout the log's level is the lowest class's, not the caster's** (owner's log,
  2026-12-05). Alacrity (code 9, cap 110) cast while the dings stated 23 ran 692-829 s: the
  110-tick cap (caster level 50 or more) with his 5-25% focus, where level 23 gives 56 ticks (336
  s). O`Keil's Embers, cast while a class levelled from 11 to 19, followed the dinging level (code 2
  above): the level that counts is the casting class's own. The engine reads the highest level stated since the last rebirth (owner,
  2026-12-05). No level-down line appears anywhere in his logs.
- **NPC partial dispels take time, not buffs, and the log does not say how much** (owner's log Aug 12
  to Dec 5, read 2026-12-05). Patch notes 2026-06-09: Avatar Power, Lava Breath, Frost Breath,
  Beholder Dispel and Phobocancel "now only reduce the duration of the effected buff". In the
  client table their dispel effect (SPA 27) has a negative base (Beholder Dispel -10 in four slots,
  Phobocancel -15 in two, the others -20); the full dispels a positive one (Cancel Magic 1, Nullify
  Magic 4, Annul Magic 9, Strip Enchantment 1). On you: `You feel very dispelled.` (Beholder
  Dispel, Strip Enchantment), `You feel a bit dispelled.` (Cancel Magic, Phobocancel), `You feel
  dispelled.` (Nullify Magic): 808 lines, and no buff wears off at them (11 wear-offs in the same
  second, mostly debuffs). Most buffs up through dispels ran full (Spirit of the Puma: 54 of 58
  dispelled cycles within 4 s of the same day's clean ones; Malkil's Shield of Lava through five
  Beholder Dispels 2518 s, the week's longest); 9 ended early by 26 to 589 s, no fixed amount per
  dispel, kind or count. Nothing names the buff that lost time.

## From the game's patch notes

The wiki's `Patch Notes` page (pageid 57054, revid 200638), read whole on 2026-11-15: 2026-05-22
to 2026-11-10, the newest note there. A dated line is what the note says, not a measurement.
Re-read from the cached page (`scripts/sources/cache/pages/page-57054.wikitext`) after a delta.

- **Spell ranks.** 06-29: a rank lowers mana, cast, recovery and re-use, raises duration, lowers
  resist. 07-07: damage and healing bonuses; small durations are rounded; mez and charm cap one
  level higher a tier (07-14: pacify, fear and stun too); 10% a tier not to use a reagent, none at
  tier 10 (09-22: Alter Plane spells too); a summon-item spell summons the item at the spell's
  tier; a proc buff casts its proc at HALF the buff's tier (`Vampiric Embrace X` casts proc `V`).
  06-29: an item's proc that is also an upgraded spell fires at base rank. 08-25: pets gain from
  pet proc spell upgrades. 11-10: disciplines upgrade with motes like spells; Fragment Motes are
  rare drops with more upgrade power; on-expire effects upgrade one-to-one with the spell (not
  Promised Renewal); Cancel Magic casts half a tier of levels higher; stun, mez, charm and lull
  windows show the upgraded max level. 07-28: Void-Touched Potential is +1 rank to an item or
  spell, three a week from raids.
- **Spell windows.** 10-22: descriptions "adjusted to provide more specific and accurate
  information ... More effects will be implemented over time". The upgraded stat figures the owner
  showed on 2026-11-15 are not named in any note.
- **Stacking.** 06-09 and 06-11: the Paladin, Shadow Knight and Ranger combat innates (the self
  proc buffs) all stack, with each other, with Boon of the Garou and with a Rogue's poisons. 09-01
  and 09-09: a detrimental spell never overwrites or strips a beneficial one of the same effect
  (haste and slow, run speed and snare, HoT and DoT). 06-11: a permanent buff is not dispelled by
  a duration reducer.
- **Pets.** 06-02: Necromancer and Shadow Knight pets are Shadow Knights, Magician earth pets
  Rangers, Enchanter animations Paladins; every summoned pet is also a Warrior; a multi-class pet
  has double health. 06-11: Shaman wolves are Beastlords. 06-29: warders are Beastlords. 10-22:
  Monster Summoning pets are Warrior/Berserker. 07-07: a pet's level is its base plus the spell's
  rank, capped at player level - 1 (10-13: at player level); each added level is +6% hp, +1 base
  damage, +5 skill; pets gain ATK, HP regen and mana regen from items. 10-13: pet weapon damage
  follows the weapon's ratio far more than its base damage. 10-22: fixes to that; pets gain mana
  from WIS and INT and HP from STA. 09-09: pets proc AoE spells again. 08-18: no secondary-only
  item beside a two-hander. 09-15: pets respect Lore Equipped.
- **Pet procs, the owner's log (2026-11-14, measured):** an Animate Dead IV pet procced Winter's
  Roar (required level 30) 33 times in 21 minutes at 234, from a Shaman-only Garduk +10, while
  the owner was WAR/SHD/MNK. Spirit Strike (required level 35) fired once in two days. `Your
  pet's will is not sufficient to command its weapon.` printed 24 times in those two days:
  probably the proc's level requirement, not confirmed. The wiki's pet page lists that pet at
  level 19 and says a pet wears only what its classes or yours can: both are behind the log.
- **Combat.** 05-26: a point-blank area spell hits at most 8 targets (`aeMaxTargets`). 05-22:
  attack range is reciprocal. 06-09: the out-of-combat timer is 9 s (was 12). 06-11: a lifetap
  heals what it taps. 07-07: the low-level item haste cap is gone. 07-28: a stun leaves a short
  immunity; NPC charm on a player lasts 30 s at most. 09-22: upgraded weapons gain accuracy and
  backstab damage scales with weapon upgrades.
- **Motes and loot.** 05-28: motes drop within 10 levels (was 5). 06-21: a Constructed Potential
  condenses motes two to one (ranks 1 to 8). 07-14: motes are not tradable. 07-28: no motes at the
  class lock cap or on a kill that gave no experience. 07-29: loot rolls the difficulty tier or
  higher (+1 or more in D1). 09-09: in a Dungeon Crawl nothing respawns, and completion pays
  motes, experience and a bonus chest.
- **Quests and faction.** 05-22: the smallest faction hit is 5; race unlocks check the faction
  achievements, not current standing. 05-28: a Paineel NPC gives at most 100 faction a hit. 08-25:
  a bulk turn-in is calculated at once and shown in at most 4 chat blocks; NPCs take coin in any
  denomination. NOT CHECKED: whether the faction receipts the app counts survive that 4-block cap.
- **Levels.** 08-18: grouping gives a small experience bonus. 06-23: zone experience modifiers
  changed. 11-10: Reincarnation resets each class and the race of a level-50 three-class loadout
  to level 1 for reincarnation AAs (early access now, everyone on 2026-12-08). What the app's level
  history does with that reset (2026-11-22, the owner's two): the dings restart at 2 and
  `buildLevelSegments` reads the drop as a class swap, so each reincarnation is a dashed break, one
  of the Level over time chart's "class swaps" (23 on the owner's log, 2 of them these) and an `afterSwap`
  feed row. The label is wrong and was left alone. One reincarnation prints a race line and three
  class lines in one second as cost-0 AA purchases (`Class Reincarnation: Warrior`, then `... 2`
  through "improved"). None of the owner's 240 purchase lines repeats an ability and rank, so the re-log a
  comment in `progressionStatsTypes.ts` describes is not seen on this log. The Reincarnations panel
  (`shared/reincarnationClimbs.ts`) guards against it anyway.
- **Log lines.** 07-07: the rank is in `begin casting` lines; heal crits are logged. 09-15: the
  rank suffix is in interrupt, fizzle, wore-off and damage lines. 08-25: several item rewards
  print a count.
- **Spell levels the notes moved** (client file agrees, 2026-11-15): Lifespike to Shadow Knight 5
  (08-18), Enchant Steel to Enchanter 21 (06-29). The wiki pages still said 8 and 46, so the
  catalog does too: the page edits went to the owner. Not corrected in the app, because a `classes`
  correction is projected into the engine's spell overlay and needs the engine gate. The June Shaman heal levels (Slugs 28, Sloths 42) were reshuffled
  later; the catalog and the client agree on Snails 14, Tortoises 28, Slugs 42.

## Items and upgrades

- **Elemental damage:** a stats block can carry `DMG: 11 Fire DMG: 3`. The parser names five
  elemental keys; `repairElementalDamage` re-parses stored blocks at load (`itemsDb.ts`), because
  `items.json` is one line with two copies and a data patch would conflict on every rebuild.
- **Range: +10 flat per upgrade tier.** Mithril Champion Arrows 150 -> 220 at +7 (game), 250 at
  +10; Blessed Champion Arrows 170 -> 270 at +10. Bows too: Windstriker 200 -> 300 at +10 (2026-10-28).
- **Primary stats over 10: `floor(base + base * effective / 10)`, no inner rounding** (2026-10-28,
  game windows): Bloodsoaked Gauntlets +1 (0/2) Mana/End 95 -> 104, AC 17 -> 18; Pyrosilk Robe +5
  (0/32) AC/INT 13 -> 19. The old `floor(base + round(...))` cannot give 104 from any base. AC, HP,
  Mana and End qualify the synthetic SV Void (Bloodsoaked shows Void 1 with only those). A RANGE bow
  gains Accuracy (Windstriker +10: +25%, its page states none). Weight at a whole tier is exact
  decimal arithmetic (Windstriker +10 reads 0.4 from 4.0; the double artifact said 0.5).
- **The regens qualify the synthetic SV Void** (2026-11-28, game window): Talisman of Kejaar
  Kerrath +10 states only HP/Mana/End Regen (2 -> 12, +1 a tier) and shows SV. Void 10. Bloodstar
  Pendant +8 at 43/256: AC 5 -> 13, attributes 9 -> 17, saves 5 -> 13, Void 8, every number as the
  rules give it. Whether one qualifying stat is enough is not measured (the slider says two).
- **Penalties past -10 shrink 10% of |base| per tier**, reaching 0 at +10:
  `-10 <= base < 0` -> `min(0, base + full)`; `base < -10` ->
  `min(0, base + round(|base| * effective / 10))`. Stonemelder's Band DEX/AGI -35 reads 0 at +10.
  Source: the wiki slider `scalePrimarySpreadsheetStat`.
- **When an in-game number disagrees with the app's upgrade math,** diff the live slider source
  (`https://eqlwiki.com/load.php?modules=ext.itemLevelSlider&only=scripts&debug=true`, one
  request) against `src/shared/itemUpgrade.ts` first. The slider has moved since the creator's
  2026-08-12 port (Range, penalties). Keys the port calls "unchanged" (Attack, Dmg Bon, Backstab)
  are not re-checked.
- **Instant sale on loot pays base price / 1.4**, rounded to the nearest copper (2026-10-11, the
  owner's log: 9,129 `sold it for` lines, 806 priced item+tier; sale x 1.4 lands on a round gold
  figure for 222 of 224 sales of 20g or more; the same price at every tier for all 225 items seen
  at 2+ tiers). Real price = sale x 1.4. A vendor at the owner's usual standing pays base / 1.05
  = sale x 4/3 (80 of 95 gear vendor-sale lines); the vendor side moves with CHA, faction and
  merchant, the instant side never does. `for free` is base 0. The wiki's `merchant_value` is a
  hand-typed vendor offer on 964 pages at varying CHA (median 0.745 of sale, some authors typed
  the instant price itself): not a usable denominator. Two items can share a name at two prices
  (Gold Ring: 6g from Gynok Moltor, 12g in the Karanas). The 1.05 / 1.4 pair is classic EQ's
  best / worst vendor multiplier.
- **A free sale is not a price** (owner, 2026-10-11). A worn item is bound and a vendor pays nothing
  for it, so `for free` on a vendor-sale line says nothing about the item's value; an item that EVER
  sold for coin has that price. A loot-line instant sale was never worn, so `for free` there is a
  genuine zero-value item. Any price reading takes the most frequent priced sale and shows nothing,
  never 0, for an item that only ever sold for free (`derivedPrices`, shared/gaps.ts on gaps-tab).
- **Item DB:** `src/main/data/items.json`, ~11.5k items, keys lowercased names. Use it instead of
  wiki fetches.
- **Race codes the item window prints** (the install's string files, read 2026-11-29; `RACE_CODES`,
  `shared/itemVocab.ts`). `eqstr_us.txt` 3050-3063 `HUM`..`VAH`, 4044 `FRG`, 305 `DRK`, 16111 `HDE`,
  16112 `DTM`. `HDE` is Half Dark Elf: `racedata.txt` race 994 codes `HDM`/`HDF`, `dbstr_us.txt`
  `994^11^Half Dark Elf` and `994^8` "Half Dark Elves, or Ayr Haeth" (one race, two names). `DTM` is
  `racedata.txt` race 995 (one gender, no name in dbstr: `995^11` is "Metric"); not in `RACE_CODES`.
  The wiki's Races page writes `KER` for Kerran; the window prints `VAH`.

## Exaltations (socketing)

- Gems carry their donor item's effect per socket kind. Dump child index: 7 Focus, 8 Click,
  9 Worn, 10 Proc, 2 Ornamentation (`SOCKET_TYPE_OF_INDEX`, `shared/planner/inventorySlots.ts`).
- The donor's SLOT must match the host's (belt gem -> belt). Donor CLASSES must overlap the
  host's, and socketing re-restricts the host to the donor's classes.
- Same-name effects do not stack: one per family, highest tier (roman numeral) applies.
  Exception: PROCS are per weapon; the same proc in Primary and Secondary both fire.
- Unknown: whether un-socketing is lossy. Never claim it either way.
- An item's proc lives in its Proc socket and is itself an item (owner, 2026-12-04, item window):
  "Fangol (Exaltation)", Combat Effect Fangol's Breath, Req Level 50. From the +N a socket opens at,
  the item's own effect sits in that socket as its gem: the owner's dump has Razing Sword of Skarlon
  +3 holding its own gem in Worn (`-Slot9`), Eye of Innoruuk +7 its own in Click (`-Slot8`),
  Bladestopper +6 its own in Click. Below that +N the effect is built in (a base Fangol lists only
  `-Slot2`).
- HASTE PROCS DO TRAVEL (owner, 2026-12-04): "Earthen Blade (Exaltation)" (Combat Effect Haste, Req
  Level 25) sits in the Proc socket of the owner's Fangol +10, and the dump holds Ashenwood Short
  Spear and Executioner's Axe exaltations (Haste procs) in Exaltations storage. So the wiki FAQ's
  "haste cannot travel" is wrong for combat Haste; the lock (`planner/normalize.ts isHasteLocked`)
  lets a haste proc through since 2026-12-05. Whether worn or click haste travels is not seen.
- Item window on a socketed +6: Sode of Empowerment +6 shows "Click Exaltation: Refugee Shroud" and
  "3 empty slots" (Focus, Worn, Proc). `/pet inventory check` prints names and +N only: the pet's
  sockets are seen only in the item window.
- The inventory dump writes `Ear`, `Wrist`, `Fingers` and `Any Slot` twice; a socket row
  (`Ear-Slot9`) follows its own host row, so the host is the nearest one above it.

## Stats, combat, procs

- DEX = proc rate + weapon/rogue skill-up speed + bow average hit only; melee hit/damage is
  STR/ATK. AGI below 75 is a large AC penalty. (eqlwiki Statistics page.)
- Measured proc rate: ~1.3% per swing, ~0.81 procs/min both hands (dual-wield WAR), below the Live
  formula the wiki carries unverified.
- Ranged characters get an AA to fire at melee range; the planner scores Ranged STR and ATK at 0
  (owner ruling 2026-09-26).
- Melee verbs: `slash` = 2H swing, `cleave` = extra 2H hits (a pet cleaves with any weapon, "Pet
  melee"), `punch`/`claw` = H2H, `reave` = SK auto-special, `kick` and `strike` = the monk special
  lines, `bash` = WAR bash.
- Specials auto-fire. `You will now use X instead of Y while attacking` prints only on a manual
  change, and the choice can revert silently; `You have become better at <special>!` shows which
  one is firing.
- Slotting a low-level class lowers the DISPLAYED level and everything scaled from it.

### BiS sheet research (2026-11-24): SOURCED, not measured by us

Read from public sources for the Best in slot sheet (`plans/2026-11-24-bis-sheet.md`, Version 2).
Code: TAKP/EQMacEmu (github.com/EQMacEmu/Server: zone/client_mods.cpp, attack.cpp, mob.cpp,
client.cpp, special_attacks.cpp, common/ruletypes.h) and EQEmu (github.com/EQEmu/Server,
zone/client_mods.cpp). Guides: almarsguides.com/eq/endgame/classguides/classic-por/<class>/. Legends
wiki pages read through `scripts/wiki-call.mts` (ledger): Statistics, Game_Mechanics, Skill_Archery.
wiki.project1999.com refused the fetch (403).

- HP = L*F/10 + L*F/10*STA'/300; STA' = 255 + (STA-255)/2 above 255. F at 60: WAR 300 (steps up
  from 220), PAL/SHD 260 (from 210), BER as PAL/SHD (EQEmu), RNG 200, MNK/BRD/ROG/BST 180,
  CLR/DRU/SHM 150, NEC/WIZ/MAG/ENC 120. HP per STA = L*F/3000. The Legends Game_Mechanics page
  gives the same factors at 50 and 60.
- Mana from WIS (CLR DRU SHM PAL RNG BST) or INT (NEC WIZ MAG ENC SHD BRD): S' = S, or 200 +
  (S-200)/2 above 200, plus 1.5*(S'-100) above 100; Mana = S'*15L/200 + 15L. Per point at 60: 4.5
  below 100, 11.25 from 100 to 200 (Legends wiki observed 11.27), 5.6 above 200. Hybrids get none
  before level 9. Multiclass rule: unpublished (eqlegendstools says INT and/or WIS by class mix).
- STR: melee offense, skill + ATK + (2*STR-150)/3 at STR 75+; raises the average hit, not the max.
  No effect on archery in Legends: eqlwiki Skill_Archery test, STR 199 to 299 gave no gain (the P99
  wiki says otherwise for P99).
- DEX: archery offense in place of STR. Legends test: DEX 139 to 338 took the average bow hit 118
  to 153 and DPS 34 to 45 (+32%). Proc chance (0.000417 + 0.0000114*DEX) * delay, DEX capped at
  255 for it. Warrior crit +DEX/90; ranger archery crit +DEX/34.
- AGI: AC loss below about 38; avoidance -25..0 below 40, +6..+53 from 75 to 200, none above 200;
  mitigation +AGI/20 above 70.
- AC: item AC x4/3 except NEC/WIZ/MAG/ENC; anti-twink cap 6L+25 below 50; mitigation softcap 350 to
  50, then (Velious) WAR 430, PAL/SHD/CLR/BRD 403, RNG/SHM 375, others 350. Legends wiki: "caps
  are changed in EQL" (unverified).
- ATK: worn cap 250. Haste: worn haste does not add, the highest counts; item haste capped 10% at
  level 25 and under; total cap level+25 (1-50), 85 (51-59), 100 (60+).
- Regen caps: worn mana regen 15, HP regen 30 (60 and under).
- Caps: classic 255 per stat; Legends 510 (515 for Magician) per eqlwiki Statistics and
  eqlegendstools; reincarnation raises the softcap +10, excess counts 20%. Resists cap 500.
- Resists: about 6 points per 1% (eqlwiki, from EQEmu; unverified for Legends); 5%/95% floor and
  ceiling.
- Item stat budget: no public point-cost formula (Verant, SOE or EQEmu). Our own fit over the
  corpus (2026-11-24): items of one drop level and slot vary about 4x in total stats; one attribute
  is worth about 3 mana and 3 to 6 points of one resist; AC follows armour type, not budget.
- eqlegendstools.com/char-sheet/ is a Legends BiS planner with per-stat weights 0-100; it
  publishes no weights.

## Progression and world

- **A respawn estimate is death-to-death, so it carries the fight** (2026-10-11, owner: timers 1 to
  1.5 min long). `respawn.rs record_death` takes the MINIMUM gap between two counted deaths of a name
  in one zone stay (not a median), raised to the wiki floor under the exact lowercased name. Lower
  Guk 4 (Refined): Hoptor Thaggelum respawns in exactly 570 s (death to first sighting, 569-571 s
  over seven cycles; the wiki says 9 min, and its floor sits under `the ghoul lord`, a key his name
  never matches), yet the estimate read 634 s because the group's fights ran 60-90 s; a reanimated
  hand and the ghoul arch magus read the same way. The archive refold and merge changed none of
  it (the respawn code is byte-identical to test.20). Fix to make: measure death to first sighting.

- **Disarm** (`npx tsx scripts/disarm-stats.mts`, 2026-11-08, every log Aug 12 to Nov 8): 32,458
  attempts that rolled (`Your attempt to disarm failed.` / `You disarmed <mob>!`), 357 successes,
  1.1% per attempt; 17,343 presses were "too far away" and 2,091 had no target (no roll). Once a
  mob is disarmed in a fight it is never disarmed again that fight: 0 of 655 later attempts (the
  weapon is gone). Named mobs land it more often than trash (Knight V`Tal 8.1%, Korven Nisere 5.7%,
  Avatar of Fear 5.8%, Master Yael 2.8%; Teir`Dal trash 1.4-1.8%); 144 distinct mobs disarmed, 51
  named. A success prints `<Mob> was disarmed!` (anyone's) and then `You disarmed <mob>!` (yours).
- **Death:** no XP loss. `Slain by <groupmate/pet>` means you were charmed
  (`You lose control of yourself!`).
- **Multiclass XP:** every active class gets the full amount; displayed level = lowest active
  class.
- **Personal-instance charges:** max 2, regen 1/hour. Loot/XP scale by difficulty tier (D0-D4)
  and solo vs group.
- **Instance tier is in the log:** `You have entered <Zone> <N> (<Word>).` with 1 Awakened,
  2 Adaptive, 3 Fused, 4 Refined. A `- Group` variant is the short 4-kill mission. Dungeon Crawl
  completion prints `You have completed the Dungeon Crawl and earned reward loot!`; its loot reads
  `... from Reward Chest`.
- **Re-entering an instance tier opens a new instance, spawns up** (owner's logs, 2026-11-03): Chief
  Goonda (WK 4) killed again 4:34 after his last death, 1 min after a re-entry, against 14-21 min
  cycles; Slizik the Mighty (Old Paineel 1) 3:15; Asaka L`Rei (Befallen 4) 5:15; Corrupted
  Kedgespawn (Lake Nerius 4) 7:54 against 12 min. Owner ruling (same day): clocks are still kept
  per tier across visits, so a re-entry can show a clock for a mob that is already up.
- **A tier's zone line is the open world too** (owner, 2026-11-03): `Lake Nerius 4 (Refined)` is the
  open-world +4 unless `Player <You> creating instance Lake Nerius <Id>.` came just before; the
  private instance prints the same zone line. A group invite (`X has asked you to join the
  instance: ...`) has no accept line. So the 2026-11-03 "re-entry is fresh" rows above may be
  private instances.
- **Places of a zone** (owner, 2026-11-03): open (anyone can join; the pickzone tiers `Zone`, `Zone 2
  (Adaptive)` ... `4 (Refined)`, `/pickzone` between them, 5 min apart) against a private instance
  (`Player <You> creating instance <Zone> <Id>.`, one at a time, the next closes the last, every mob
  up at creation), the difficulty +0 to +4 on either. A dungeon crawl is the `<Zone> - Group[ N
  (Adj)]` zone line (`You have completed the Dungeon Crawl` follows); nothing respawns inside.
  CORRECTION (2026-11-29, owner's logs Aug 12 to Nov 29): in the raid bosses' zones (Permafrost,
  Nagafen's Lair, the Planes of Fear and Hate, Old Paineel, Kedge Keep) the `- Group` / `- Solo`
  zone line is the RAID instance (Vox, Nagafen, Cazic-Thule, Innoruuk died there in 92 of 99 stays,
  never in a plain version, and none of the 99 printed a crawl completion). It is not a crawl there.
  Not the only crawl shape (2026-11-18): a crawl run from a private instance keeps the plain zone
  line. `Player Drywrought creating instance The Ruins of Old Guk 257.` at 23:28:21, `You have
  entered The Ruins of Old Guk.` at 23:28:40, then `You have completed the Dungeon Crawl and earned
  reward loot!` at 00:01:47 with no `- Group` line anywhere. A crawl flag read from the zone line
  alone misses it; the completion line is the sure sign. The respawn time is the same in every place of a zone (owner).
- **Respawn across a visit elsewhere runs longer** (Corrupted Kedgespawn, open-world Lake Nerius 4,
  2026-11-03): death to first sighting 12:11-13:15 in one stay; 14:55-15:03 when you left the zone
  and came back (the owner waiting at the spawn).
- **Motes:** grade order Infinitesimal < Minor < Lesser < Major < Greater (< Superior). Yellow/red
  cons drop ~7-10 per 100 kills vs blue 4.2, green 3.1. Player level caps grade (~1 tier per 5
  levels). Party XP lines carry the percent: `You gain party experience! (0.718%)`.
- **Loot at a difficulty is that difficulty's tier** (owner's logs 08-12..11-19): D4 7,988 of 7,989
  gear loots are +4 (one +5); D3 629 of 635 are +3; D2 416 of 427 are +2; D1 325 of 402 are +1 (76
  are +2). A +N copy merges for 2^N item experience (wiki Item Upgrade System), so a D4 drop is 16.
- **Gear looted per kill at D4** (the owner's own loots over the group's kills, mobs with 10+ kills):
  raid roster 1.83 (263 / 144), named 0.99 (1,618 / 1,640), common 0.39 (4,924 / 12,716). One item
  from one mob: Innoruuk's jewellery 21-43% a kill (14 kills), Grandmaster R`Tal's Indicolite 33-42%
  (12), the same Indicolite from Hate trash 1-4% (a forsaken revenant 5 in 185).
- **Void-Touched Potential:** `You have been given: Void-Touched Potential`, one per weekly task
  `Potential of the Void - <boss> - Weekly`; 3 in every week from 2026-08-18 (14 weeks). A USE has
  no line of its own: it prints the ordinary `You have successfully merged two items together to
  create a new item: <Item> +N`, so a use is inferred (single-step tier-ups seconds apart at a high
  tier, soon after motes arrived), never read. Inferred uses, all at +7 or higher: Blood's Unity
  +8/+9/+10 (Oct 30), Talisman of Kejaar Kerrath +8/+9/+10 (Nov 3), Slime Blood of Cazic-Thule
  +9/+10 and Shield of Rainbow Hues +9 (Nov 11), Shield of Rainbow Hues +10 (Nov 17).
- **Ordinary motes at level 50 in Refined zones** (70.8 active hours, gaps under 5 min; 5,093 kills):
  Major 215, Greater 27, Superior 9, Grand 1, Ascendant 1, Infinite 0, plus fragments Major 4,
  Greater 2. Condensed two to one upward, the item experience an hour usable at a tier: +4 18.6, +5
  12.5, +6 7.8, +7 4.55, +8 2.6, +9 1.45. Hours for one tier by motes alone: 0.9, 2.6, 8.2, 28, 98,
  353. Active play over the same logs: 494 h in 14.3 weeks.
- **Fragments of Potential** (owner's logs, 2026-11-10 to 11-22, 64 active hours): none before the
  11-10 patch; 98 looted (Infinitesimal 63, Minor 1, Major 28, Greater 6), 64 of them from Reward
  Chests. Usable item experience an hour, condensed two to one: +4 5.04, +5 3.79, +6 2.76, +7 1.89,
  +8 1.38, +9 0.97. Loot lines read `You looted N Fragment of <grade> Potential from <source> and
  stored it in your currency`. The game's window for Fragment of Minor Potential (2026-11-22): Item
  Upgrade 3, Item Max Tier 2, Spell Upgrade 4. The wiki gives 3, a limit of +1, and 4: whether Max
  Tier 2 means "raises an item to +2" (the wiki's limit) or "usable on a +2" is not tested.
- **Raid cadence:** a raid boss at D4 1.3 kills a week (Innoruuk, 14 in 11 weeks); each plane entered
  at D4 1 to 3 times a week; `<Zone> - Group[ N (Adj)]` is also the group RAID instance (the first
  void mote arrived with the Innoruuk kill in `The Plane of Hate - Group`).
- **Con colours** (`src/shared/conColor.ts`) were measured by pairing each con with the HIGHEST
  "Welcome to level" so far (multiclass; the last ding is noise).
- **"a rare creature" on a con** (2026-11-28, owner's logs 2026-08-12 to 2026-11-28, 11,901 cons):
  `<mob> - a rare creature - <faction> -- <difficulty> (Lvl: N)` marks a RARE SPAWN, from the first day.
  Steady per mob (3 of 180 marked mob/zone pairs had an unmarked con, all in August). Never on a boss,
  a raid mob or a city or quest NPC (Lord Nagafen 9 cons, Cazic-Thule 19, Coercer T`vala 23, Sulgar,
  Zahal the Vile, every guard): its absence says nothing of named. Often on `a`/`an` names (A Spectral
  Handmaiden, a ghoul sage). One name can be both (`a death beetle`: plain in Unrest, marked in
  Nagafen's Lair). Code: `shared/planner/namedVerdict.ts`.
- **Faction:** the log prints numeric receipts (`has been adjusted by N`) and cap lines
  (`could not possibly get any better/worse`), no classic better/worse wording.
  `/outputfile faction` (singular) writes `<Char>_<server>-<CLASS>-Factions.txt` in the install
  root: TSV `ID/Name/StandingValue/PointsToMax`, standings clamped +/-2000. The con-rung floors in
  `factionTiers.ts` are classic community values, not measured.
- **Slayer counters** count by model race (a Ghost Dwarf counts as a Dwarf); `I'm a People
  Person!` counts only the true race; the Clockwork counter counts kills whose NAME says clockwork.
- **Log rotation:** the game opens the log by path per write. Moving the live log while EQ runs
  works; the game creates a fresh file on the next line.

## Alternate advancement: the game window and `/alternateadv list` (2026-11-25, owner's WAR/SHM/MNK)

- **AA point cap stops AA points, not level experience** (2026-12-05, Malkil's log Nov 12 to Dec 5 and
  the owner's Nov 20 to Dec 5): "You have reached the AA point cap, and cannot gain any further
  experience until some of your stored AA point pool is used." is printed per kill, then the kill's
  ordinary `You gain experience! (N%)` line in the same second: 7,275 of Malkil's 7,278 cap lines
  below 50 (all 179 at a stated 50 too, which were loadout swaps down) and all 43 of the owner's.
  Dings keep coming. AA points are also earned while levelling (Malkil 227 of 230 gains below 50,
  the owner 204 of 228), so what the cap costs is those points.

Sources beside `plans/2026-11-25-aa-window/`: seven AA-window screenshots and the list's log text.

- **`/outputfile` has no AA kind.** The game's usage line: achievements, faction, guild, guildbank,
  guildhall, inventory, missingspells, raid, realestate, recipes [argument], spellbook. The
  `alternateadv` kind in `shared/outputs/kinds.ts` was the original author's unverified guess.
- **`/alternateadv list` (`/alt list`) prints to the log**: every AA the class combo can see, one
  block each, all lines in one second (118 blocks, 354 lines on the owner's log):
  `Ability #<id>: <name>`, `Description: <the rank's text>`, `Cost per Level: <n>`. No rank number.
  An ability not yet maxed prints a block per rank shown (current and next: Banestrike 1/4 prints
  its 2% and 4% texts; Class Reincarnation: Warrior 2/3 prints rank 2 and the activated rank 3); an
  unowned one prints rank 1; a maxed one prints one block. The `#id` is stable per ability.
- **The window** (General, Archetype, Class, Special tabs; Title, Cur/Max, Cost, Timer columns):
  Archetype and Class list only what the class combo can take. Cost is blank once maxed, 0 on
  Special rows. The owner: AA Points 20, Assigned 810, Total Spent 810.
- **WAR/SHM/MNK facts**: all 32 General AAs maxed. Archetype for this combo (29 seen, all maxed):
  Point Blank Fire, Healing Adept, Healing Gift, Spell Casting Mastery, Mastery of the Past, Spell
  Casting Deftness, Finishing Blow, Mass Group Buff, Quick Damage, Improved Bash, Ambidexterity,
  Double Riposte, Spell Casting Reinforcement 4, Mental Clarity 4, Physical Enhancement, Acrobatics,
  Destructive Fury, Pet Affinity, Rampage 2/2, Fury of Magic 4, Master of All, Healing Boon,
  Critical Affliction, Destructive Cascade, Persistent Casting 6, Intimidation, Companion's
  Discipline, Burst of Power, Mnemonic Retention 6. Class (13, all maxed): Warriors Endurance,
  Unbound Cascade, Unbound Wrath, Cannibalization, Improved Mend, Purify Body, Rapid Feign, Area
  Taunt, War Cry, Dragon Force, Innate Fighters Tenacity, Unbound Alacrity, Heroic Leap. Special:
  Banestrike 1/4; Class Reincarnation: Warrior, Monk, Shaman 2/3; Race Reincarnation: Half Elf 1/3
  and Iksar 1/3 (two reincarnations, one into each race); every other row 0/3.
- **Where the game differs from the wiki's AA page** (the game wins, WORKFLOW.md ruling):
  - Race lines are named `Race Reincarnation: <race>` in the game; the wiki writes `Class
    Reincarnation: <race>`.
  - The game has `Race Reincarnation: Drakkin` (#26145) and a placeholder `Race Reincarnation:
    Race 18` (#26151); the wiki has neither. Race 18 is NOT Ayr'Haeth: that is Half Dark Elf
    (dbstr 994), already its own line. In the client's race-code order (14 classic codes, FRG 15,
    DRK 16, HDE 17) the 18th is `DTM` (eqstr 16112, racedata race 995), which nothing names yet
    (2026-11-29). Unconfirmed: the owner's `/alt list` decides.
  - `Race Reincarnation: Half Dark Elf` is #26148 (owner's `/alt list`, 2026-11-29 15:29:39, and
    already on 11-25): `Description: This passive ability will increase the range of your tracking and
    map awareness by 10%.`, `Cost per Level: 0`. The wiki's `Class Reincarnation: Half Dark Elf` row
    says the same words (3 ranks); a `confirms` entry in `aaOfficial.ts` records it, no row added. An
    unowned race prints rank 1 only, so the list states no rank count. Drakkin and Race 18 still print
    an empty Description. Race ids step by 3 from #26100: Human, Barbarian, Erudite, Wood Elf, High
    Elf, Dark Elf, Half Elf, Dwarf, Troll, Ogre, Halfling, Gnome, Iksar, Kerran, Froglok, Drakkin, Half
    Dark Elf, Race 18 (the `itemVocab.ts RACE_CODES` order through Drakkin).
  - Rampage 2/2 shows cost 4 (the wiki: 1 rank, cost 5); Daybreak's 2026-10-22 notes added rank 2.
  - NOT a fourth Pottery Mastery rank. Right after a rank-3 purchase (15:42, cost 6), the 15:44 and
    15:59 lists still printed Pottery's rank-2 and rank-3 blocks plus a third, "rank 4" text at cost 20
    ("... past its Specialization cap by 5 points by learning more recipes"). From the first loadout
    swap (16:02) every list prints one block, rank 3 maxed, and the window shows 3/3 (owner,
    screenshot). TRAP: a list taken soon after a purchase can be stale until a swap or zone; a hidden
    rank's text can show there that the game does not sell.
  - Point Blank Fire is in the combo's Archetype list (Monk; Daybreak 2026-09-22: Rangers, Rogues,
    Monks, Berserkers).
- **The list follows the combo in force and includes AAs not owned** (16:02 to 16:07, WAR + MNK +
  each other class in turn, the owner saying the class after each run; raw lines
  `plans/2026-11-25-aa-window/alt-list-runs-by-class-2026-11-25.txt`). `/alt list` is the short form.
  Every wiki Class table matches the game's per class except the two removed steeds and the
  Unbound(ed) Strikethrough name; `Strike As One` is #2261, cost 6, game text "grants the Beastlord a
  chance on hit to increase their Warder's chance to flurry by 30% for 12 seconds". Costs differ only
  on Rampage (5 then 4).
- **Archetype AAs by class** (the wiki's Archetype table names no classes). In every run, so from
  WAR or MNK (a WAR-out and a MNK-out run would split them): Point Blank Fire, Finishing Blow,
  Improved Bash, Ambidexterity, Double Riposte, Physical Enhancement, Acrobatics, Rampage,
  Intimidation, Burst of Power. Added by the third class:
  - SHM: Healing Adept, Healing Gift, Spell Casting Mastery, Mastery of the Past, Spell Casting
    Deftness, Mass Group Buff, Quick Damage, Spell Casting Reinforcement, Mental Clarity, Destructive
    Fury, Pet Affinity, Fury of Magic, Master of All, Healing Boon, Critical Affliction, Destructive
    Cascade, Persistent Casting, Companion's Discipline, Mnemonic Retention.
  - SHD: Mastery of the Past, Spell Casting Deftness, Quick Damage, Spell Casting Reinforcement,
    Mental Clarity, Destructive Fury, Pet Affinity, Fury of Magic, Critical Affliction, Destructive
    Cascade, Persistent Casting, Companion's Discipline, Mnemonic Retention.
  - WIZ: Spell Casting Mastery, Spell Casting Subtlety, Mastery of the Past, Spell Casting Deftness,
    Exodus, Quick Damage, Spell Casting Reinforcement, Mental Clarity, Destructive Fury, Fury of
    Magic, Master of All, Persistent Casting, Companion's Discipline, Mnemonic Retention.
  - NEC: Spell Casting Mastery, Spell Casting Subtlety, Mastery of the Past, Spell Casting Deftness,
    Mass Group Buff, Innate Invis to Undead, Quick Damage, Mend Companion, Spell Casting
    Reinforcement, Mental Clarity, Destructive Fury, Pet Affinity, Fury of Magic, Master of All,
    Critical Affliction, Destructive Cascade, Persistent Casting, Companion's Discipline, Mnemonic
    Retention.
  - PAL: Healing Adept, Healing Gift, Mastery of the Past, Spell Casting Deftness, Mass Group Buff,
    Quick Damage, Spell Casting Reinforcement, Mental Clarity, Destructive Fury, Fury of Magic,
    Healing Boon, Persistent Casting, Mnemonic Retention.
  - RNG: Healing Adept, Healing Gift, Mastery of the Past, Spell Casting Deftness, Mass Group Buff,
    Quick Damage, Innate Camouflage, Spell Casting Reinforcement, Mental Clarity, Destructive Fury,
    Fury of Magic, Critical Affliction, Destructive Cascade, Persistent Casting, Mnemonic Retention.
  - ROG: Thief's Intuition. BER: nothing beyond the ten.
  - DRU: Healing Adept, Healing Gift, Spell Casting Mastery, Mastery of the Past, Spell Casting
    Deftness, Mass Group Buff, Exodus, Quick Damage, Innate Camouflage, Spell Casting Reinforcement,
    Mental Clarity, Destructive Fury, Pet Affinity, Fury of Magic, Master of All, Healing Boon,
    Critical Affliction, Destructive Cascade, Persistent Casting, Companion's Discipline, Mnemonic
    Retention.
  - ENC: Spell Casting Mastery, Spell Casting Subtlety, Mastery of the Past, Spell Casting Deftness,
    Mass Group Buff, Quick Damage, Spell Casting Reinforcement, Mental Clarity, Destructive Fury, Pet
    Affinity, Fury of Magic, Master of All, Critical Affliction, Destructive Cascade, Persistent
    Casting, Companion's Discipline, Mnemonic Retention.
  - MAG: Spell Casting Mastery, Spell Casting Subtlety, Mastery of the Past, Spell Casting Deftness,
    Mass Group Buff, Quick Damage, Mend Companion, Spell Casting Reinforcement, Mental Clarity,
    Destructive Fury, Pet Affinity, Fury of Magic, Master of All, Persistent Casting, Companion's
    Discipline, Mnemonic Retention.
  - BRD: Mastery of the Past, Spell Casting Deftness, Quick Damage, Mental Clarity, Destructive Fury,
    Fury of Magic, Thief's Intuition, Critical Affliction, Destructive Cascade, Persistent Casting,
    Companion's Discipline, Mnemonic Retention.
  - BST: Healing Adept, Healing Gift, Mastery of the Past, Spell Casting Deftness, Mass Group Buff,
    Quick Damage, Mend Companion, Spell Casting Reinforcement, Mental Clarity, Destructive Fury, Pet
    Affinity, Fury of Magic, Critical Affliction, Destructive Cascade, Persistent Casting,
    Companion's Discipline, Mnemonic Retention.
  - CLR: Healing Adept, Healing Gift, Spell Casting Mastery, Mastery of the Past, Spell Casting
    Deftness, Mass Group Buff, Innate Invis to Undead, Quick Damage, Spell Casting Reinforcement,
    Mental Clarity, Destructive Fury, Fury of Magic, Master of All, Healing Boon, Critical
    Affliction, Persistent Casting, Mnemonic Retention.
  Every Archetype row on the wiki appeared in at least one run.
- **The ten split** (a fresh level-1 two-class character, 16:16 to 16:20, `WIZ MAG`, `ENC WIZ`, `ENC
  WAR`, `ENC MNK`; raw `alt-list-runs-fresh-character-2026-11-25.txt`). A level-1 list still shows
  level-50 AAs (Mass Group Buff), so the list ignores level. WAR: Finishing Blow, Improved Bash,
  Ambidexterity, Double Riposte, Rampage, Burst of Power. MNK: Point Blank Fire, Finishing Blow,
  Ambidexterity, Double Riposte, Acrobatics, Intimidation. Physical Enhancement is in every combo
  measured (WIZ MAG and ENC WIZ too), so it is read as everyone's. A class seen only beside WAR and
  MNK may still have some of the melee nine (Daybreak's notes add Rampage for BER, Point Blank Fire
  for RNG, ROG, BER). A new character can change classes in the starting area.
- **The stale list's third block is far from the other two** (owner's 15:44 list): Pottery Mastery's
  rank-2 and rank-3 blocks are back to back, the unsold "rank 4" block about seventy blocks later. So a
  repeated `#id` inside one run is not a new run; every measured run opens on `#1` Innate Eminence.
- **Other ownership evidence in the owner's live log** (2026-11-25, 35 MB, read-only scan; parsed into
  the leveling snapshot's used set since then, BRANCH_NOTES.md "Alt. Advancement"):
  `You can use the ability <AA> again in N minute(s) N seconds.` (Heroic Leap 20,320, Rampage 887);
  `You begin casting <AA> <roman>.` names the rank (`Rampage II`, `Heroic Leap I`, `Cannibalization I`,
  `Area Taunt I`, `Dragon Force I`); `... (Finishing Blow)` after your own melee hit; `You disable Point
  Blank Fire.`; `Your Quick Buff combat ability is interrupted.`. `You activate X.` also names skills
  (`Skull Bash`).
- **The window's rank panels** (`aa-special-*.png`): Current Rank and Next Rank show the text plus
  "Requirements: Level: 1, No previous ability requirements". `/alt list` prints neither the
  requirements nor, for an activated rank, its passive half or its refresh. Rank 3 of a class
  reincarnation: "Ability Activation ID: <id> - Refresh Time: 0:02:00 - Ability Timer(s): 90", the
  activated text, then "As a passive effect, ..." at the rank-3 value (Warrior #26000 melee damage
  -6%, Monk #26024 dodge +6%, Shaman #26036 beneficial non-heal mana cost -9%). So the shared
  timer is number 90 with a 2-minute refresh; the wiki's Special header says "HK Share CoolDown on
  90sec timer". Rank values match the wiki's columns (Warrior 2/4/6, Monk 2/4/6, Shaman 3/6/9,
  Half Elf stat caps and resists +3/+6, Iksar HP regen 2/4 and AC 5/10). Completionist's text
  matches the wiki word for word.
- **Another player's Special tab and the Completionist "twist"** (2026-11-29, screenshots the owner
  handed over; `plans/2026-11-29-aa-reincarnation/`: `01-special-all-classes-3of3-completionist.png`,
  `02-completionist-the-twist-log.png`, `NOTES.md`): all 16 `Class Reincarnation: <class>` lines at
  3/3 with Timer 90 (so 3 ranks, not the datamined post's guess of 4); `Race Reincarnation:` High
  Elf, Kerran, Froglok 3/3, no timer; Banestrike 2/4, cost 0 (4 ranks, as the table already had);
  `Reincarnation: Completionist` 3/3, Timer 90, rank 3: "Ability Activation ID: 26200 - Refresh
  Time: 0:02:00 - Ability Timer(s): 90 / This ability, when activated, will instantly return you to
  your bind point.... with a twist. / As a passive effect, this ability increases the damage of your
  melee by 3%. You can raise your rank in this ability by completing all Class Reincarnations."
  (rank 1: 1%, the owner's window and `/alt list`). Its activation in chat: `You begin casting
  Improved Ranger Gate.` / `You hit yourself for 100000000 points of unresistable damage by Improved
  Ranger Gate.` / `You have been slain by <your own name>!`.
- **The datamined client files** (r/EQLegends "Datamined Details For Reincarnation", 2026-11-10
  patch; `plans/2026-11-29-aa-reincarnation/reddit-datamined-reincarnation.md`): each class line's
  activated ability name, effect, duration and range, and each race's passive wording, match the
  wiki's Special table (Drakkin blank in both). The client prints "#" for every per-rank value: the
  server fills them, so rank numbers come only from the game's window or `/alt list`. The app tags
  each of these facts "client files" (`aaOfficial.ts` `aaFactSources`). UNVERIFIED and kept off the
  screen (owner, 2026-11-29: "only the facts"): the poster's stat-cap and token-trade lines, the
  rank-cap guess from string-id spacing, Race 18 / DTM, and the comment claims (character-wide
  passives, a week's wait, 3 tokens a week, Steadfast Will caps).
- **The Completionist self-kill in the log** (traced 2026-11-29, engine not changed): the self-hit
  parses as `damage` You to You, 100,000,000, skill Improved Ranger Gate; routing ignores You-to-You
  (no DPS, no damage taken, no fight; `tests/dot_on_you.rs` pins the 41-point Envenomed Bolt case),
  but `deathrecap::note_hit` keeps it as the killing blow. `You have been slain by <self>!` is an
  ordinary `playerDeath`: deaths count and "Killed by", the death recap and "died xN", the buff wipe,
  and the built-in "You died" alert all take it. Smallest fix: `classify_death` (world.rs) gets the
  parser's `character_key` and drops or tags a death whose killer is the character; `note_hit` skips
  You-to-You hits. The app cannot filter it cheaply: `foldDeaths` has no character name and the
  alert is a bare event trigger. Whether a `You died.` line follows is not seen.
- **Fear Resistance has 4 ranks; Turn Summoned is used at rank 1** (2026-12-01, for Malkil's report;
  the owner's archives and live log, read-only). Fear Resistance: the window's 4/4 (above) and four
  purchase lines, `You have gained the ability "Fear Resistance" at a cost of 2 ability points.`
  (08-20), `You have improved Fear Resistance 2/3/4 at a cost of 4/6/9 ...` (09-07, 10-02, 10-06; rank
  4 at shown level 46). Spend check against the window's 810: the deduped paid lines up to the
  11-25 window sum 754, the unlogged rungs below a logged top 29 at the table's prices, held AAs with
  no line at all (Combat Fury, Quick Buff, Improved Bash) 21: 804, 6 short (unexplained), and 795 with
  a 3-rank Fear Resistance; so the sum is not decisive, the window and the purchase lines are. Turn
  Summoned: `Malkil begins casting Turn Summoned I.` and `Malkil hit <mob> for 400 points of magic
  damage by Turn Summoned I.` (35 casts and 32 hits, Aug 17 to Oct 15, every hit 400, rank 1's value; a crit
  proc reads `... by Infusion of Elemental Light I. (Critical)`); `Malkil's Turn Summoned I spell is
  interrupted.` The player's own forms are `You begin casting Turn Summoned I.` and the reuse line.
- **Fear Resistance's top depends on the classes** (2026-12-01). Malkil's window on RNG/WIZ/MAG: 3/3
  (relayed by the owner: "malkil's issue is he is showing 3/4 when he's on RNG/WIZ/MAG"). The owner's
  WAR/MNK combos: 4/4, rank 4 bought as WAR/MNK/ENC (2026-10-06). Not separated: WAR from MNK (every
  owned-rank-4 list is WAR + MNK; every Drywrought loadout in its logs has WAR, WAR/SHD/SHM the only one
  without MNK, never listed), and any class other than RNG, WIZ, MAG without WAR or MNK. Not seen: what
  an owned rank 4 prints on a combo whose top is 3. Drywrought's 21 runs (11-25 15:44 to 11-29 22:19:
  WAR/MNK/SHM, WAR + MNK + each of the 13 others, WAR/CLR/MNK at level 9; settled by the owner's `You
  say` after each 16:02 to 16:07 run, the self `/who` rows, and the class AAs listed, e.g. Unbound
  Cascade = SHM) all print `This passive ability grants you immunity to most fear spells ...` at cost
  9. The test character Dataex (rivervale, 2026-11-25, `alt-list-runs-fresh-character-2026-11-25.txt`)
  prints rank 1 (`additional 25%`, cost 2) on WIZ/MAG, ENC/WIZ, ENC/WAR and ENC/MNK alike: unowned
  prints rank 1, so a fresh character's list cannot show a top. The deciding check is its AA window
  (Max on ENC/WIZ, ENC/WAR, ENC/MNK). Across Dataex's four runs no AA's text or cost differs; 36 rows
  differ only in being listed. Across Drywrought's runs no General AA differs (Pottery Mastery only in
  the stale 15:44 and 15:59 lists); Archetype ranks are held per loadout: Rampage maxed (rank 2, cost 4)
  on the SHD, PAL, ENC and SHM loadouts, rank 1 plus next (5, 4) on the others; on the level-9
  WAR/CLR/MNK (11-26 01:43) Rapid Feign and Double Riposte print all three rank blocks (3, 6, 9). A class swap logs skill lines only, no spell lines.
- **Malkil's Class tab on RNG/WIZ/MAG** (2026-12-01, relayed by the owner;
  `plans/2026-11-25-aa-window/malkil-rng-wiz-mag-2026-12-01-class.png`): Cur/Max Companion's Fury 1/1
  (timer 14), Conjurer's Efficiency 5/5, Elemental Form 1/1 (0), Hunter's Attack Power 26/26, Improved
  Familiar 1/1 (8), Innate Called Shot 1/1, Mana Burn 1/1 (115), Quick Evacuation 3/3, Strong Root 1/1
  (105), Turn Summoned 1/1 (112; "Ability Activation ID: 559 - Refresh Time: 0:05:00 - Ability
  Timer(s): 112", "Requirements: Level: 45, No previous ability requirements"), Unbound Companion,
  Unbound Destruction, Unbound Strikethrough, Weapon Mastery of the Scout 3/3. Every maximum matches the
  table; the wiki's timer numbers for Turn Summoned (5), Mana Burn (7) and Strong Root (2) do not.
- **Malkil's whole window on RNG/WIZ/MAG** (same day, `malkil-rng-wiz-mag-2026-12-01-*.png`, every row
  in `malkil-rng-wiz-mag-2026-12-01.txt`). General: the owner's WAR/MNK/SHM window's 32 rows and maxima
  but two, Fear Resistance 3/3 (owner 4/4) and Steadfast Will 7/7 (owner 8/8, a Warrior's). Archetype, 27
  rows: the measured RNG, WIZ and MAG lists plus Physical Enhancement, Finishing Blow, Ambidexterity
  and Double Riposte; no Acrobatics, Burst of Power, Improved Bash, Intimidation, Rampage or Healing
  Boon. WIZ and MAG were listed without those three (Dataex), so they are the Ranger's. Shared rows
  have the owner's maxima. Timers: Exodus 106, Innate Camouflage 103, Mass Group Buff 1, Mend Companion
  104, Point Blank Fire 0, Spell Casting Subtlety 0, Gather Party 99, Origin 20, Quick Buff 98 (the
  owner's: Gather Party 99, Origin 20, Quick Buff 98, Rampage 81, Mass Group Buff 1, Point Blank Fire 0).
  Special: Banestrike 2/4 and 34 reincarnation rows at /3, the same set as the owner's 11-25 window
  (Class Reincarnation x16, Race Reincarnation x16, Reincarnation: Completionist), sorted by name here,
  by id in the owner's; Class Reincarnation: Ranger 3/3 shows a blank cost; a line at rank 2 or more
  shows timer 90 (Beastlord, Magician, Wizard 2/3), rank 1 none. Neither window lists Race
  Reincarnation: Drakkin or Race 18, which the owner's `/alt list` prints.
- **AA window Timer column against the wiki's `Ability Timer(s)`** (2026-12-01; both windows' screenshots
  read again). The number is a shared reuse-timer group, not a duration (the refresh is). Differ, game
  over wiki, now `aaOfficial.ts` `WINDOW_TIMERS`: Malkil's Exodus 106 (3), Innate Camouflage 103 (2),
  Mend Companion 104 (2), Mana Burn 115 (7), Strong Root 105 (2), Turn Summoned 112 (5, also its Current
  Rank panel); the owner's 11-25 Class tab (`aa-window-class.png`) Cannibalization 101 (2), Area Taunt
  100 (2), War Cry 108 (3). Match: Gather Party 99, Origin 20, Quick Buff 98, Mass Group Buff 1, Rampage
  81, Spell Casting Subtlety 0, Companion's Fury 14, Elemental Form 0, Improved Familiar 8, Purify Body
  87, Dragon Force 7, Heroic Leap 9, the reincarnation lines 90. Point Blank Fire shows 0 in both
  windows; the wiki's row has no activation line (a toggle), so nothing to correct. `/alt list` prints
  no timer. Not seen: the other classes' activated AAs (their wiki numbers stand unchecked).
- **Malkil's Special rank panels** (same day, `malkil-rng-wiz-mag-2026-12-01-special-<line>-<current|next>.png`,
  text in the transcription): Banestrike rank 2 4%, rank 3 7%; Bard rank 2 6%; Beastlord 6%, 9%; Druid
  2%, 4%; Magician 6%, 9%; Paladin 3%, 6%; Ranger rank 3 9%; Wizard 4%, 6%; Erudite mana regen 4, 6;
  Froglok jump 10%/HP regen 1, 20%/2; Iksar HP regen 2/AC 5, 4/10. Every figure is the app's (wiki
  cells and text). Rank 3 of a class line is the activated rank, refresh 0:02:00, timer 90, with the
  passive at rank 3's value: Beastlord #26056 (pet +100% proc chance for 30 seconds), Magician #26048
  (restores the pet's HP, mana and endurance, removes detrimental effects), Ranger #26012 (double chance
  to hit, always strike through), Wizard #26044 (twincast the next 2 direct damage spells); the app's
  hotkey cells (wiki and client files) say the same. With Warrior #26000, Monk #26024 and Shaman #26036
  (owner's window) the seen ids sit 4 apart in class-id order; ids for the other nine are not seen.
  Wording only: the game says "your pet" where the wiki's Magician row says "your pets".
- **A free grant is logged up to a second BEFORE its ding** (owner's logs, 2026-11-26): `You have
  gained the ability "Unbound Affliction" at a cost of 0 ability points.` then `Welcome to level 12!`
  in the same second, or the ding one second later (Harm Touch, Unbound Drain). A grant's level is
  the NEXT ding's. Paid purchases were all at or above the wiki's level except Tireless Sprint, rank
  1 bought at shown level 8 (wiki: 10). `plans/2026-11-26-aa-wiki-levels.md`.

## Converted items (pet illusions)

- An item window can show "Converts to <item>" (owner's screenshot, 2026-11-25: Amulet of
  Necropotence +4 -> Collar of Necropotence). The converted form is a pet illusion: it appears in
  the Pet tab's Pet Illusion list (Guise of the Deceived, the Petamorph Wands). Its wiki page states
  `Class: NONE`, `Race: NONE`, no stats, sometimes `Pet Illusion: <race>`; no player wears it.
  Pairs: Amulet of Necropotence -> Collar of Necropotence, Guise of the Deceiver -> Guise of the Deceived.
- An item kept in Storage > Activated Items unconverted is not in the Pet Illusion list (Drywrought's
  Amulet of Necropotence +4). Activated rows are not counted as held (`HELD_KEYRING_CATEGORIES`).
- Not known: whether a converted item can be turned back into the wearable form.
- The game window shows Amulet of Necropotence +4 as `Class: ALL`; the wiki page says
  `Class: ENC MAG NEC WIZ`. Unresolved; a wiki fix candidate.

## /outputfile dumps

- **Inventory:** the bank is always in it. Hoard and Personal Depot appear only after that window
  was opened this session (`inventorySource.storagesCovered` records which). The Currency tab
  (Wind Runes, motes) is never in it, so the "rebaseline" count source reads held currency as 0.
- Location `Equipment` is the Storage > Equipment TAB, not worn gear (worn gear is named slots
  and their `-SlotN` sockets). `Augmentation` = Storage > Exaltations; `Activated` = Activated
  Items; these rows have an empty Count. The Equipment tab is listed incompletely (62 of 68 rows
  once).
- **What /outputfile inventory holds (2026-12-06, the owner's dump of Dec 6 00:12 and his log; the
  shapes of Malkil's dump of Nov 24, no contents copied).** In: worn slots (`Head	Hammerhead Helm +8`,
  `Any Slot` x2, `Held` empty in all three files seen), each item's exaltations and ornament as `-SlotN`
  children (`Head-Slot7	Batfang Headband (Exaltation)`, `Head-Slot2	Rubicite Helm (Ornamentation)`),
  bags `General 1..12` and their contents, the bank `Bank1..24` and its bags' contents (in the owner's
  dump taken in East Freeport with no "Welcome to my bank!" since 22:46 in another zone), and the
  keyrings after the `KeyRing` header: `Equipment` (counted as held), `Activated` (illusions, mounts,
  Petamorph Wands), `Augmentation` (collected exaltations). `SharedBank1..6` are always listed, always
  `Empty`. Only with the window opened: Dragon's Hoard rows `Hoard N` (212 in Malkil's, none in the
  owner's though his log stored a Small Mammoth Tusks in the hoard Dec 5 15:47) and `Personal-DepotN`
  (37 in Malkil's, none in the owner's after 2,508 "stored it in your tradeskill depot" lines). Never:
  the currency tab (motes "stored it in your currency" Dec 5, none in the dump; no coin row) and the
  pet's gear (`/pet inventory check` in the log is the only reader). The parser counts `Hoard N` rows
  as held but does not record the hoard in `storagesCovered` (the token is unknown to `parsePlace`).
- **Movement speed tiers: the game's own Velocity (2026-12-06, the owner read the Stats window's "Velocity" with each
  buff on; screenshots, his words: "run 39 / SoW (Jboots) 36% 41 / SoW (Shaman/dru) 55% 46 / SoW (Level 1) 56% 46 /
  Spirit of Bih'Li 55% (level 5 is 59%) 47 velocity / SoC (Cheetah) 115% velocity 64 / Mounts get from the mount page
  there are 4 levels").** Velocity is units a second: run 39 sits inside his steady on-foot /loc pairs (38.1, 39.9, 43.3
  Aug 25; 45.0 Oct 23) and SoC's 64 equals his fastest timed pair (64.2, 62.6, 63.8 across South Karana Dec 6 18:04-18:07,
  on his Brown Chain Bridle, the fast horse; his Activated keyring holds it and Bristly Boar Reins). VELOCITY IS NOT
  LINEAR IN THE PERCENTAGE: +36% gives 41, +55% gives 46, +115% gives 64 (a linear +115% over 39 would be 84). The
  earlier reading here (2026-12-06, merge 127c3ac7e), a run of 41.4 and every tier as run x (1 + %), was wrong; a tier
  is only a Velocity read in game, or "-". Mounts (eqlwiki "Mounts" page and the bridle/drum item pages, 2026-12-06):
  four speeds by material, horses rope / leather / silken / chain, Drogmor drums small / plain / large / giant, named
  Very Slow, Slow, Moderate, Fast; only Fast states a Velocity (64, the same as SoC); the three slower pages read
  "Velocity: Unknown"; Bristly Boar Reins (Marketplace) is Moderate. No Velocity read yet for walking or Selo's. The
  spell file's movement percentages (spells_us.txt SPA 3: Spirit of Wolf +55% from level 50, Selo's +65%, Spirit of
  Cheetah +115%) match the buff windows, but they are the percentage, not the speed. Mount spells state no speed at all
  (Summon Horse is one summon slot).
- **A field export keeps the bank (2026-12-06, the owner's dump of Dec 6 19:51 taken in Lake Rathetear, bank window
  closed; his last "Welcome to my bank!" was 16:33 in another zone).** The file still listed the whole bank: `Bank1..24`
  with 672 items and 1,323 `Empty` slots, so the client writes the bank from its own memory of the last visit, open or
  not. `SharedBank1..6` listed, all `Empty`. No `Hoard N` and no `Personal-DepotN` rows (both windows closed). Worn and
  augments 215 items, bags 142. So only the Dragon's Hoard and the Tradeskill Depot depend on their window being open;
  the bank is in every export (its contents as of the last bank visit). Other facts an agent needs: one file per
  character, `<Name>_<server>-Inventory.txt` in the install root, rewritten whole on every run (no history kept by the
  game: the app keeps the earlier reads); tab-separated columns `Location Name ID Count Slots`; an empty slot is a row
  named `Empty` with ID 0; a bag is its own row (`General 5	Spacious Rucksack`) and its contents are `General 5-SlotN`
  rows; an item's exaltations and ornament are `-SlotN` children of the worn slot. Never in it: currency, coin, the
  pet's gear.
- **No earlier inventory export survives (2026-12-06, the owner's install and both app data folders searched at 22:20).**
  The owner said he had exported with the Dragon's Hoard open before; no `Hoard N` row for Drywrought exists in any file
  on disk (only `Malkil_oggok-Inventory.txt` has them), and no older copy of `Drywrought_oggok-Inventory.txt` exists:
  the game overwrote it, and the app stored only the newest read's counts. Since 2026-12-06 an archive keeps a copy of
  the export and the per-storage counts beside the segment (BRANCH_NOTES "AN ARCHIVE KEEPS THE EXPORTS").
- **Currency in the log (2026-12-06; the owner's archives Aug 12 to Dec 6 and live log, Malkil's Aug 7 to Dec 5;
  counted lines, owner / Malkil).** In: `You looted a Mote of Major Potential from a gnoll's corpse and stored it in
  your currency` 2,347 / 3,082; from a Reward Chest (often a stack, `You looted 4 Fragment of ...`) 163 / 303; the older
  `--You have looted a Wind Rune Kala from ...--` 29 / 75. Out: a completed hand-in (`You offered 2 Wind Rune Ozah to
  Holwin.` then `You complete the trade with Holwin.`) to a quest NPC 109 / 165, to the mote condenser Constructed
  Potential 86 / 167 (each one tier in one trade; 1,012 / 1,674 items). Silent in: the condenser's return ("Give two motes, be ... Given
  one", no line). Not seen in either: a currency reward line, a destroy of a currency item, a merchant price in
  currency, a trade to a player, any line stating a currency total. Coin, for comparison: in `You receive ... from
  the corpse.` 31,605 / 34,271, a merchant sale 2,084 / 2,129, an NPC's coin reward 1,533 / 3,572, `You receive <coin>.`
  with no source 11 / 7; out `You purchased N X from M for ...` 968 / 1,705 and `You give N silver to the merchant.` 0 / 1.
  Coin handed over in a trade prints nothing, and no line states a coin balance.
- **The ledger against the currency window (2026-12-06, the owner's window screenshots at 13:00 AST against his archives
  Aug 12 to Dec 6 plus the live log; the two `2026-08-12_to_2026-10-06` archives overlap, read the `_2` one only).**
  Wind Runes, window / looted less handed in (a plain line count, no refusal settling): Azia 7/7, Beza 12/12, Caza
  10/9, Dena 6/6, Ena 16/16, Fana 5/5, Geza 6/6, Heda 13/13, Izah 14/13, Jaka 18/18, Kala 16/16, Lena 12/12, Meda
  11/11, Neza 13/13, Ozah 13/13; total 172/170 (278 looted, 108 handed in). Izah: the 2026-09-20 Holwin trade
  returned a wrong rune ("You must turn in all quest items at once", then a refusal), which the app's
  `settleRefusals` already puts right. Caza: 2026-09-16 00:10:24 `You offered 1 Wind Rune Caza to Wizard Schrock.`,
  then the bank opened (`Chest told you, 'Welcome to my bank!'`), then the same rune offered again at 00:11:00 and the
  trade completed: the engine kept both offers (5-minute window), so the app read one low. Fixed the same day: a
  banker's greeting closes the trade like a cancel (`gaps_quests.rs` `trade_cancelled`, read by `turnins.rs` and both
  Gaps folds), and a zone change or camp does too. Only 4 trades in the whole log had a bank window open inside them;
  19 completed trades offered the same item twice with no bank between (the condenser's two motes), so a repeat offer
  is never read as a replacement. Motes and fragments,
  window / ledger with the condenser model: Mote of Major Potential 0/1,056 (1,149 looted, 118 to the condenser, 25
  back), Mote of Potential 0/164, Mote of Infinitesimal 1/301, Lesser 3/100, Minor 1/125, Superior 1/13, Greater
  0/126; Fragment of Infinitesimal 13/50, Major 2/69, Superior 1/12, Ascendant 1/2. Upgrades spend them silently, so
  no log count of them is kept. `You have been given: Void-Touched Potential` 48 lines; the export held 3.
- **Reading the currency window (2026-12-06, the owner's six pictures, `tests/fixtures/shots/currency-window-*.png`).**
  OCR (tesseract, 2-3x) found every row and name but slipped on digits: `Meda Wind Runes ... 1` for 11 on the whole
  625x556 window (2x), and its journal prep read `Li}`, `ta]`, `18` for 16. The game font (GDI Arial) on the whole
  picture found no scale on 3 of 6 (icons and art), and on a crop of the Expansion and Quantity columns read every
  quantity exactly on all 6 (scale 1). OCR 0.7-1.5 s a picture; the crop's font read well under that.
- **Achievements:** the dump holds what the window shows, following its Show/Complete checkboxes.
  `General: Keys` and `EverQuest: Keys` are printed twice.

- **Spellbook (2026-12-04, the owner's `Drywrought_oggok-WAR-Spellbook.txt` of 2026-09-10, 352 rows):**
  `<Character>_<server>-<CLASS>-Spellbook.txt`, one spell per line, `<level>	<name>`, no header.
  The level is the current loadout's (lowest of its classes'); `255` marks a spell in the book that no
  class of the current loadout casts (197 rows: the druid rings and circles in a WAR loadout). So the
  dump is the CHARACTER's whole book across loadouts, not the current class's slice. A spell learned
  after the dump is missing from it (the 2026-09-10 file has none of the wizard gates the owner cast in
  late November): it is as fresh as the last `/outputfile spellbook`.
- **Rituals (EQ Legends, owner 2026-12-04, from the game window):** the Actions window has a Rituals tab
  listing every port and utility spell the character has across ALL its class loadouts (Gem / Name /
  Location columns), castable whatever the current loadout. The owner's list: Bind Affinity; Cazic Temple
  Gate and Portal; Circle of Butcherblock, North Karana, Surefall Glade, Toxxulia; Evacuate: Greater
  Faydark and North Karana; Gate (its Location column reads "Bind: Dagnor's Cauldron"); Greater Faydark,
  Nektulos and North Karana Gate and Portal; North Ro Gate; Ring of Butcherblock, Feerrott, Lavastorm,
  Misty Thicket, North Karana, South Ro, Steamfont, Stonebrunt, Surefall Glade, Toxxulia, West Commons;
  Shrink; Stonebrunt Gate; and more below the fold. Players in General (2026-11-21): "Shrink is also a
  ritual spell", "ritual drains all your mana and end".
- **What the log says about ports (owner's log, 2026-11-20 to 2026-12-04):** a cast names the spell
  (`You begin casting Nektulos Gate.`, `You begin casting Ring of Feerrott.`), so a port the log saw you
  cast is one you have. Scribing does not: `Your spellbook has been updated!` names nothing. A bind:
  `You feel yourself bind to the area.` (the zone is wherever the log stood then). The casts are not
  read by the engine; the bind is (next bullet).
- **The bind line (owner's log and archives, Oct 6 to Dec 4, 2026; read since 2026-12-04 by engine
  `character.rs`):** `You feel yourself bind to the area.` is the only bind sentence: Bind Affinity's
  cast-on-you text (spells.json), so the parser makes it a `buffApply` with the client spell DB and a
  `spellEmote` without. The bind zone is the last `You have entered X.` before it (an instance name such as
  `Lake Nerius 4 (Refined)` folds to its zone). The owner's binds: Oct 6 Stonebrunt, Oct 10 South Karana,
  Oct 16 Qeynos Hills 1 (Awakened), Oct 22 Lake Nerius, Nov 3 and Nov 9 Lake Nerius 4 (Refined), Nov 18
  Oasis then Estate of Unrest, Nov 21 North Kaladim, Nov 28 17:05:31 Dagnor's Cauldron (the last; the game's
  Rituals window reads "Gate · Bind: Dagnor's Cauldron"). A refused bind prints `You cannot seem to develop
  an affinity for this place. Try a city.` and moves nothing. `You have entered an area where Bind Affinity
  is allowed.` / `You have exited the area ...` are area notices, not zone lines and not binds.
- **A death says nothing about the bind (EQ Legends):** every death in the live log (25, Nov 20 to Dec 4) is
  followed by `Returning to Zone Safe Point. Please wait...`: you go back to the safe point of the zone you died
  in, never to the bind (Nov 29: died in New Sebilis Expedition 4 (Refined), then removed from the instance and
  `You have entered New Sebilis Expedition.`; Dec 2 the same in The Plane of Fear 4 (Refined); bound in Dagnor's
  Cauldron both times). A zone line after a death is not proof of the bind; only the bind line is.

## Analysis methods

- **Parity replay** (offline fold of a log): `cd engine && cargo build --release -p parity`, then
  `engine/target/release/parity.exe <log> [--snapshots]`. The file name must be
  `eqlog_<Char>_<server>.<tag>.txt` (an extra dot segment) or parity refuses. Each snapshot is one
  giant JSON line, so count with `grep -o <token> | wc -l`, never `grep -c`. Bisect a poison line
  by slicing the log (`awk '/^\[Sat Aug 15/,0'`) and replaying.
- **Unknown-line audit:** parity's NDJSON, bucket `kind:"unknown"` by template (digits -> N, chat
  collapsed) and by last four words, with per-week histograms; a format change shows as one kind
  dying while an unknown family is born. An audit of unknowns misses MIS-parses: replay and
  eyeball the fields too.
- **Rate fits from the log:** bucket by the rank printed in the cast/tick line, take the MODE per
  bucket (means are dragged by crits and partial resists), compare inside one level and one day.
  Tick magnitude is immune to death/dispel/recast; tick COUNT is censored downward, so use the
  mode. Cast time, reuse and mana are not measurable from the log (stance changes and AAs
  confound them).
- **Log segmentation:** split on `You have entered`, then count per segment (slain lines, party XP
  % sum, motes by grade, `+N` gear loots, crawl flag, dings). Level-up lines do not name the class:
  split into monotonic ladders and identify each by class-spell evidence.

## Known log gaps (not built)

- The spell DB is wiki-only: `spells_us_str.txt` (landing/wear-off text per id) is read by
  nothing; ~36k unknown lines are landings it names (all Legends-only 74xxx spells). Touches the
  original design's parse-purity law; the owner decides. Related to issue #56 on the original repo.
- Unclaimed families: `Your <item> (Exaltation) flickers with a pale light.`, `<mob> tries to
  cast a spell on you, but you are protected.`, outgoing damage-shield absorbs (uncounted by the
  owner's 2026-10-25 rule: no damage passed). Claimed 2026-10-25: `You were hit by non-melee`
  (catch_all 71, the Environment row). `You have taken N damage from <Spell> by <mob>.` is
  counted by fix-self-dot-ticks (an agent measuring catch_all alone, which lacks it, read it as
  unknown: measure on main_community).
- Ally pet binds: a charm bind drops on every zone line; a summoned (`Summon`) bind is kept, as a
  summoned pet zones with its owner (2026-10-26, `ally.rs zone()`: Malkil's Gonekab lost 319k of
  damage over three zones when every bind dropped).
- The engine has no checkpoint: it replays the whole log from byte 0 every start (the creator
  built one, JOS-208, and removed it, JOS-230).

## /loc is in the log (EQ Legends, 2026-10-18)

- `Your Location is -790.65, 173.39, -12.01` IS written to the log file on EQ Legends (6 lines in the
  owner's live log on 2026-10-18), against `features/maps/locMarker.ts`'s header, which measured zero on
  the creator's log. Order is /loc's (y, x, z), the same order the wiki's `|location` uses.
- How far apart a mob's `/loc` points fall (owner's 68 placed mobs, 2026-11-10; 10 had two or more):
  standing NPCs 36 to 50 (A scouting kobold, Trooper Axyl, Scribe Noglleg), roamers 273 to 878 (a feral
  bleeder, a bleeder pupa, a dune spiderling, a kobold, Dar Guard Lraktol), one wanderer's three at 51 and
  118 (an undead servant). `gaps_locs.rs CLUSTER_UNITS` = 20 (owner's ruling, "20 or so"): points
  within it of a spot's mean are that spot, averaged; his standing NPCs' pairs above still read as two.
- The faction line on Legends is `Your faction standing with X has been adjusted by -20.` (or `could not
  possibly get any better/worse.`), printed just before the kill's death line, same second.

## Respawn constants from the owner's kills (2026-10-25)

- Castle of Mistmoore 4 (Refined), same-stay gaps ending at the first sign of life (2026-08-12..10-06 archive): Lasna Cheroon 8:50 (49 of 50 gaps at 526-532 s; the wiki says 8:50), Princess Cherista 8:48, a dark librarian 8:49, a cloaked dhampyre 8:50, Enynti 8:50 (the wiki says 22 minutes), Xicotl 4:55, a fallen noble 5:54. A named casts a buff the moment it spawns (`begins casting Greater Shielding`), so its gaps are second-accurate.
- Common names cluster at the 60 s floor (a deathly usher, the gargoyles): two spawn points sharing a name, not a respawn.
- Cost of learning every mob's gaps (respawn-first-sight): no slower (Oct log 105 MB: 28 s vs 30 s; Aug-Oct 334 MB: 85 s vs 91 s); respawn snapshot 5.5 KB to 72 KB and 125 KB.

## From the 2026-11-19 issue sweep

**Slayer kinds (fork #5)**

- 2026-11-19, committed mobs.json + mobRaces.json (8,154 catalog mobs), branch matcher: the
  `yieldsTo` rule changes the facts of exactly one mob, An emerald drake (page race Dragon, level 8
  ~ 14, Butcherblock Mountains): { race: 'dragon', nameTerm: null } becomes { race: '', nameTerm:
  'drakes' }. Mobs matching `True Dragons`: 84 before, 83 after. Mobs matching the You Call That a
  Dragon? line: 309 before, 310 after.
- mobRaces.json `races.Dragon` holds seven pages: An emerald drake, Hoshkar, Nexona, Silverwing,
  Trakanon, Trakanon (triggered), Xygoz. Lord Nagafen and Lady Vox are `Lava Dragon`.
- Dump lines (tests/fixtures/slayer-open-Achievements.txt): Dragonbane `True Dragons 19/250`
  (:234-235); You Call That a Dragon? `Dinosaurs, Dracoliches, Lesser Dragons, Drakes, Drixies,
  Raptors, Witherans, Wurms, and Wyverns. 90/1000` (:236-237); You Keep Dragon Me Into This `Drakes,
  Drixies, and Fay Drakes. 63/100` (:295-296); Here Be Dragons! 109/5000 (:178-179), which is 19 +
  90.
- Not measured: whether killing An Emerald Drake moves any drake counter in game (the reporter was
  asked in the reply draft).

**Respawn (fork #8)**

- Enynti, owner's log: four kills on 2026-11-12 in one stay in The Castle of Mistmoore 4 (Refined)
  gave gaps of 527, 567 and 529 s to the first sign of life; the page states 22 minutes. Under the
  agreement rule those three gaps agree on 527 s (8m 47s) and the 31 archived Aug to Oct gaps on 529
  s (8m 49s). Both cases are engine tests.

**Skills, combines, feign, fishing and forage lines (fork #6)**

- Skill-up line `You have become better at <Skill>! (<n>)`: archive 2026-08-12 to 2026-10-06 has
  5,071 lines over 61 distinct skills, every line with the value; live log 2026-10-25 to 2026-11-19
  has 195 lines over 11 skills.
- The line can repeat the level it already stated: `Specialize Evocation! (50)` 37 times in 7
  minutes (live log lines 286520-286873). A level can go down between lines: Specialize Evocation
  200 in the archive then 50; Forage 52 then 50.
- Combines (archive): 606 `You have fashioned the items together to create something new: X.`, 130
  `You lacked the skills to fashion X.`; a tradeskill tick lands in the same second for only 160
  successes and 55 failures. `You can no longer advance your skill from making this item.` (60
  lines) prints just before a trivial success; nothing reads it.
- Feign Death: no attempt line and no success line. Only `<You> has fallen to the ground.` (28
  archive, 5 live; mobs keep swinging, the failure) and `You are no longer feigning death, because a
  spell hit you.` A success rate cannot be computed.
- Fishing (live): `You cast your line.` 131, `You caught X!` 64, `You didn't catch anything.` 62,
  `You lost your bait!` 4, `You spill your beer while bringing in your line.` 16, `Your fishing pole
  broke!` 2. Forage: `You have scrounged up X.` 526 live / 159 archive, `You fail to locate any food
  nearby.` 568 / 357.
- Checked in code by this change: the real parser types `You have become better at Fishing! (127)`
  as Kind::SkillUp with skill `Fishing` and value 127 (test in skills.rs).

**Combines in detail (fork #6, measured 2026-11-20 on the 2026-08-12 to 2026-10-06 archive)**

- 736 combines (606 made, 130 failed), 43 items (31 of them on 2026-09-12; one only ever
  failed); Jewelry Making 2 to 205 in 204 raises, 129 of
  them on 2026-09-12 (563 combines, 91 minutes of crafting inside 4 h 43 min of clock).
- Raise and combine share a second. The raise is one or two lines before the combine line (133) or
  the line after (49); a failed combine can raise too. Taking both orders, all 204 raises pair.
  Only 215 of 736 combines carry a raise.
- `Consumed N x <item> (leaving M) from your personal depot.` precedes a combine made from depot
  stock (328 of 736): ingredient, quantity, stock left.
- `You can no longer advance your skill from making this item.` precedes a trivial combine, made
  or failed, in the same second or the one before.
- `Requesting favorite recipes...` prints when the tradeskill window opens. `Sorry, but you don't
  have everything you need for this recipe in your general inventory.` is a refused attempt, not
  a combine.
- Merchant lines: `You purchased N <item> from <merchant> for  N platinum N gold ...` (two spaces
  after `for`) and `You receive N platinum ... from <merchant> for the <item>(s).` 491 sales on
  2026-09-12, about 12,262 pp.
- Wiki trivials match the game: of 25 items that gave a raise, the last raise equals the
  `items.json` trivial on 22, is under it on 3, over it on none. All 31 items made have a
  `craftedBy` with a trivial and ingredients.
- The Inventory dump lists depot stock as `Personal-Depot<n>` rows (143 in the owner's dump of
  2026-11-20). `items.json` has no merchant data: no record says who sells an item.
- Merchants pay for a made jewel what its materials cost at the same merchants: Golden Ruby Ring
  141.75 pp of Gold Bar (10.50) and Ruby (131.25), sold for 141.75; Fire Emerald Golden Bracelet
  99.75 and 99.75; Golden Jaded Bracelet 14.88 and 14.17. Over the four crafting days: about
  28,823 pp paid, 13,452 pp received. The money lost is the failed combines.
- The in-game Tradeskill Window's search (owner, in game, 2026-11-20, Tailoring 1 in a Large
  Sewing Kit, Max Trivial 300): it lists only recipes within about 30 of the skill. "cloak" gave
  seven recipes at trivial 26 and 36 and none of the wiki's cloaks at 56 and up; "quiver" (wiki
  trivials 115, 115, 222) gave nothing. A search with no name lists nothing. So a recipe far above
  the player's skill cannot be checked in that window. The list named Leather Cloak and Small
  Leather Cloak at 36, which the wiki's Tailoring recipes do not have (not followed up).
- `/outputfile recipes Jewelcrafting` (owner, in game, 2026-11-20): the game prints `You haven't
  learned any notable Jewelry Making recipes, yet...` and writes no file, at skill 205 with 31
  recipes made. The dump is for "notable" learned recipes, not ordinary ones.
- Skill-mod items in `items.json`: five, as `Skill Mod: Fishing +5% (10 Max)` style strings in
  `stats.flags` (four Fishing, one Baking).

**The engine's `crafting` module on the same archive (2026-11-20, `parity --snapshots` on a copy)**

- The module gives 736 combines (606 made, 130 failed) over 43 items; 215 paired raises (Jewelry
  Making 204, Brewing 7, Baking 4); Gold Malachite Bracelet 92 made, 29 failed, 33 raises, 114
  to 146. A line-by-line count of the same file agrees on every number.
- Raise order, all 215: before the line of a made combine 160, after the line of a failed one 55,
  never the other two ways. No two combines share a second, so the pairing is never ambiguous.
- One tradeskill line pairs with nothing: a point bought from a trainer (`You have become better
  at Alchemy! (2)`, then the trainer's `You have increased your skill in Alchemy.`).
- The trivial notice: 60 lines, each claimed by a combine within one second.
- By-product: `You have fashioned the items together to create an alternate product: Bottle.`
  (4 lines, with `an`), each in the second of a failed Brewing combine and after its raise. It
  is not a combine of its own.
- `Consumed` lines: 466 for 328 combines, one per ingredient drawn. `You have deposited N <item>
  to your personal depot.` (254) and `You have taken N <item> from your personal depot.` (20)
  state a quantity and no count left. Refused attempts (`Sorry, but you don't have everything
  ...`): 54.
- Crafting spans (gaps over five minutes end one): 11. The four of 2026-09-12 hold 563 combines
  and 129 raises in 91.4 minutes: 369 combines and 85 raises per crafting hour.
- Merchants, whole archive: 680 purchase lines, 3,951 items of 555 distinct names, 57,811 pp;
  1,258 sale lines over 375 names, 45,815 pp. Most rows are not tradeskill goods (spell scrolls,
  drink, loot sold).
- Snapshot: 149 KB as JSON (bought 92, sold 44, items 10, spans 1.2, depot 1.1, levels 0.4).

**Fishing and forage outcomes (fork #6, measured 2026-11-20, read-only, on the owner's three logs)**

- Live log (2026-10-25 to 2026-11-20, 1,223,143 lines): `You cast your line.` 131; `You caught
  <X>!` 59 over 5 names; `You caught something...` 5 (no `!`, no name; after each the player
  destroyed a junk item within 12 s, so it is a catch); `You didn't catch
  anything.` 62; `You lost your bait!` 4; `You spill your beer while bringing in your line.` 16;
  `Your fishing pole broke!` 2. The 64 in the fork #6 block above is the 59 and the 5 together.
- October archive (2026-10-06 to 2026-10-25): casts 72, caught 26 named over 5 names and 7
  unnamed, nothing 35, spilled 8, lost bait 2, pole broke 0. The August archive has no fishing line.
- Lost bait, spilled beer and a broken pole are not outcomes of their own: each was followed in
  its second by `You didn't catch anything.` (32 of 32 over both logs). So of the live log's 62
  misses, 22 carry one of the three.
- A cast is followed by its outcome 11 to 30 s later (185 of 190; five within 3 s). 13 of 203
  casts had no outcome line at all (the next fishing line was another cast, or there was none):
  `You stop fishing and go on your way.` (4 lines, printed twice per stop) or nothing. 4 outcome
  lines had no cast line before them. Casts with an outcome: 125 live, 65 in October.
- Refused fishing prints no cast: `You can't fish while holding something.` 17, `Trying to catch
  land sharks perhaps?` 3 (live).
- Forage: `You have scrounged up <X>.` 550 live over 19 names, 659 over 26 in October, 159 over
  15 in August; `You fail to locate any food nearby.` 588, 659, 357. Two live lines have an
  article (`a Tuft of ...`); the rest name the item bare. Refused attempts print neither line:
  `You must wait longer before you can forage.` 30, `You can't try to forage while attacking.`
  24, `You must be standing to forage.` 12 (live).
- The parser types none of the eight shapes: all reach a module as `unknown`.
- The engine's `crafting` module on a copy of the live log (`parity --snapshots`, debug build,
  79 s): fishing 131 casts, 64 caught, 62 nothing, 4 lost bait, 16 spilled, 2 pole broke, 5 item
  rows adding up to 59; forage 550 found, 588 failed, 19 item rows adding up to 550. A line count
  of the same file agrees on every number and on every item's count. Both sessions were 0: no
  fishing or forage line follows the log's newest offline gap.
- Snapshot on the live log: 26.6 KB as JSON, 1.7 KB of it new (fishing 0.5, forage 1.2). The live
  log has no combine, so its `items`, `levels`, `spans` and `depot` are empty and no
  by-product line was there to count.

**Left menu (fork #10)**

- Measured in the hidden e2e app, fresh install, default window (inner 1280 x 860, 100%), every
  group open: the drawer is 820 px tall. At 14 px text in 32 px rows the open menu was 841 px and
  scrolled by 21 px: 20 destination rows of 32 px (Overview, seven under Stats/Data with Skills, nine
  under Research, two under Config, Preferences), three group headings of 28 px, and the Send
  feedback row at 57.4 px.
- The Send feedback row is 41.8 px when the menu fits. It read 57.4 px only because the menu was
  overflowing: the scrollbar narrows the text column and the row's second line ("Off in the
  community build") wraps. So the true overflow at 32 px rows was about 5 px, the Skills row, and
  the scrollbar it caused made it 21.
- At 28 px rows (the default since): the menu is no taller than the 820 px drawer and every
  destination row reads back 28.0 px. The row heights always read back exactly as set, so the
  styling holds; only the total was wrong.
- 2026-11-20, with the Tradeskills row (21 destination rows, ten under Research): the menu's
  blocks take 774 px of the 820 px drawer and nothing scrolls (`tradeskills.e2e.mts`, the sum of
  the drawer's children). 46 px spare: one more 28 px row fits, a second does not.

## The engine against a large log (2026-11-19, owner's PC: 16 cores, 64 GB, busy with other test apps)

- From `plans/2026-11-19-reading-log-robustness.md` ("Measured on a real machine"), where each
  number has its method and its caveats. Synthetic logs of a real shape (fights of 20 to 180 s, a
  pet, two group members) and a private copy of the owner's 99 MB log.
- Read rate: 7 to 11 MB of log a second with CPU to spare. Attach to live: 9 to 12 s at 99 MB
  (real), 55 to 73 s at 500 MB, 100 to 150 s at 1 GB, 208 to 270 s at 2 GB. The gap between the last
  progress frame and live is under 0.2 s.
- Engine memory at go-live, not released afterwards: about 0.5 GB at 99 MB (real), 2.2 to 3.1 GB at
  500 MB, 4.3 to 5.8 GB at 1 GB, 8.6 to 11.3 GB at 2 GB: 3.8 to 5.9 MB per MB of log, by shape. The
  combat fight history dominates it.
- Answers once live do not slow with size: a window's meter 1 to 7 ms and a warm module 0 to 25 ms
  up to 2 GB; the slowest first build of a module 720 to 760 ms (gaps). No window reply over 1.7 MB
  on those logs (they were mostly before the 2026-07-28 character epoch, which clears
  character-scoped modules such as loot: a log wholly after it grows loot at about 3.7 MB per GB of
  that shape).
- The reply that grows without bound is the loot history: 122 to 129 characters per looted item
  (10.5 KB of reply per MB of the owner's log). 8 MiB (the old limit that ended the connection) is
  about 65,000 looted items; 32 MiB (not shown) about 260,000 to 275,000; 64 MiB (not read) about
  520,000 to 550,000. The 1.19 MB "event feed" of the first measurement is the `messageOverlay`
  module; `eventFeed` is capped at 100 rows.
- A long loot history is paid for on every pickup: each new loot line makes every window that holds
  loot fetch the whole history. At 110,000 rows: engine about 45 ms, main's parse 33 to 48 ms, the
  hand-over to a window 245 to 280 ms, main stalled 155 to 410 ms per loot line.
- The engine refuses an ask its one reader thread has not answered within 5 s of being posted
  (`world.rs SNAPSHOT_PATIENCE`); it still finishes the build and drops it, and the log tail and
  every other ask wait behind it.
- The only shape found that makes the meter's own reply large or slow is one fight (or zone stay)
  with tens of thousands of mob instances: about 1,160 bytes and 40 to 50 microseconds per row of
  `selected.incoming` (81 MB and 2.6 to 3.4 s at 70,111 rows). The owner's largest fight has 38 such
  rows.
- The watchdog: with CPU to spare a health probe on a new connection takes at most 15 ms during a
  read (1,140 probes), and 14 launches from 99 MB to 2 GB ended no engine. With the engine starved
  (pinned to one core shared with a normal-priority spinner) the same probe takes 4.8 to 4.9 s at
  the median against the 5.0 s limit (7 of 83 single probes over 5 s, the worst 13.8 s; up to 18 s
  when probes overlap), while the app's own kept connection is answered in milliseconds and was
  never silent longer than 8.4 s. In the app: at Idle priority 4 engine restarts in 10 minutes and
  the log never live (one run; a 6 minute re-run saw none); at BelowNormal, the app's default, 4
  timeouts, all forgiven by the second ask, and no restart in 10 minutes, the read crawling at 0.045
  MB/s (about 160 times slower); with every process of the app starved, one kill and then 13
  launches that missed the 10 s announce wait (a starved engine alone announces in 4.8 to 5.1 s). A
  kill needs two timeouts in a row, so the rate varies widely; an endless loop was shown only at
  Idle.
- The e2e harness switches the app's lowered priority off, so no e2e run exercises the BelowNormal
  engine a real install runs.

## In-game macros (2026-11-20, owner's game window and files)

- A character's macros are in `<Character>_<server>_LO<n>.ini`, `[Socials]`: one file per class
  loadout, numbered from 1. A new loadout's file starts as a copy of the first (macros and hotbars).
- Name 15 characters, five lines, 255 characters a line (typed to the stop, read back from the file).
- 10 pages of 12 buttons = 120 macros. Page 1 is 12 built-ins (Assist Main ... Who) and is not in the
  file; pages 2 to 10 are the player's 108.
- Colour numbers 0 to 19, top row then bottom row of the edit window; RGB in `EQUI_SocialEditWnd.xml`.
- A hotbar button stores `E<n>`, a zero-based macro slot, `n = (page - 1) * 12 + (button - 1)`, 0 to
  119 (five buttons on the owner's bar). No name is stored. Values of 120 and up are something else.
- The game rewrites the character file within seconds of a macro being saved, while logged in.
- No ini file names a loadout or its classes. The log prints no line naming a loadout switch: around
  the owner's two switches of 18:39 and 18:41 the only system line was "You are not currently
  assigned to an adventure." (two samples; not known whether it also prints at other times).
- The character's own `/who` row names classes AND race:
  `[36 WAR/MNK/SHM] Drywrought (Half Elf) <Neon Knights> ZONE: ...`. It says nothing of which loadout
  is on. The live log can be short after an archive: search `Logs/companion-archive/*.log.gz` too.
- Not measured: whether the game picks up an outside edit of `[Socials]` at login.
- `/alt act <id>` fires the AA by the wiki's Ability Activation ID (owner, 2026-11-28): 331 Origin,
  4 Quick Buff and 47 Cannibalization fired; 80 Innate Camouflage, not trained, gave "you don't have
  this AA". An id the game does not know gives "not a valid id". EQL's AA window does not show the id.

## Pet owner guesses (2026-11-21, the owner's 3 sealed archives, 2026-08-12 to 2026-11-20)

- Real fold replay: 91 guesses, 25 right, 0 wrong, 57 with no later leader line, 9 with a line only after the stretch (8 name the guessed owner, 1 someone else, 23 h later across a zone change).
- A stretch ends at the pet's death, the guessed owner's next summon, a new guess of that name, a zone change or a 30-minute log pause.
- 88 of 91 guesses and all 25 judged are one group mate. The 95% upper bound on the wrong rate is about 11% if independent. A stranger's pet joining inside the window is not tested.

## Hand-in reward inference (2026-11-21; 6.6M lines, 4 characters, 563 completed NPC trades)

- Rule tried: an item's first sighting within 60 s of a completed NPC trade, no earlier mention. Replayed with the log's own give lines hidden, 15 known rewards: 2 right, 0 wrong, 13 missed; of 6 other firings 1 is provably wrong and 5 cannot be judged. At 300 s: 3 right, 2 wrong. Not shipped.
- The game prints `You have been given: X` for some rewards and nothing for others (Beacon Mount), so a silent reward cannot be read from the log.

## The Painting's repeatable hand-in (2026-11-21, the owner's log)

- 4 Capt. Orlin's Spiced Ale to Palatos Kynarn is one hand-in: +5 Craftkeepers, +5 High Council of Erudin, -1 Heretics; High Guard of Erudin was already at max (the wiki states +5). At 52 copper an ale, 2 gold 8 copper a hand-in.
- A stack counts: one trade of 100 ales printed 25 replies. 1,704 ales made 426 hand-ins. Craftkeepers reached max at 17:20:22 and High Council at 17:21:46, nearly all of it in about 8 minutes; 1,804 ales bought for about 94 platinum.
- The game prints no receive line for this quest's items: Beacon Mount, Ak`Anon's Portrait. Only the NPC's words hint at them (`Here is the portrait ...`). The log also never lists what went into a combine, so a Copy page cannot state a recipe's materials from it.

## XP per kill: the reincarnation penalty and event boosts (2026-11-28, the owner's log, Aug 12 to Nov 28)

- **Method: exact value pairs, not medians.** Key a solo `You gain experience! (N%)` line to the
  `You have slain <mob>!` in the same second, then group by mob name + player level (+ zone). One
  mob name spans several mob levels, so medians mislead (they gave x1.18 where the pairs give
  x1.10). Count how often `before / after` lands within 0.0015 of a candidate factor; the true
  factor gets dozens to hundreds of hits, the others single digits.
- **Reincarnation: +10% XP needed per reincarnation of the loadout's MOST reincarnated race or
  class** (owner ruling 2026-12-05, after Amonti; `shared/reincarnationPenalty.ts`). Not the
  character's total: that reading (2026-11-28) fitted the owner's log only because all three of his
  reincarnations were Warrior/Monk/Shaman (Iksar 1 + 1/1/1, Half Elf 1 + 2/2/2, Iksar 2 + 3/3/3),
  so the highest count always equalled the total. After reincarnation 1 (2026-11-12): x1.10, 126
  exact pairs (next factor 7). After reincarnation 3, with the event boost below divided out: x1.30,
  141 exact pairs (next 9). Not +10% per race and class summed: that would be +40% per reincarnation.
  Reincarnation 2 is not measurable (3 solo kills with a percent; that climb was grouped).
- **Malkil's log settles the mixed loadout** (read 2026-12-05, Aug 7 to Dec 5; solo stated kills
  between two consecutive dings, keyed mob|level|zone against his time before his first
  reincarnation, `levelingGuideMeasure.measureFactor`). His five: Iksar + Ranger/Bard/Beastlord all
  1 (Nov 12); Erudite 1 + Ranger 2, Wizard 1, Magician 1 (Nov 18); Erudite 2 + Paladin 1, Druid 1,
  Beastlord 2 (Nov 24); Froglok 1 + Ranger 3, Wizard 2, Magician 2 (Nov 24); Froglok 2 + Wizard 3,
  Magician 3, Beastlord 3 (Dec 3). After the 1st: x1.10 (204 pairs, next 8). After the 4th, two
  climbs to 50: x1.30 (140 pairs, next 1) and x1.30 (206, next 0); both show Ranger archery, the
  second also Hawk Eye. So the highest count (Ranger 3) sets it: not the character's 4 (x1.40), not
  the sum, mean or lowest. After the 2nd: x1.20 on 3 pairs only. The other climbs share no mob,
  level and zone with the reference.
- **What neither log can tell:** whether the race joins the highest count (in every reincarnation of
  both players the race's count was at or below a class's), and whether a loadout WITHOUT the
  character's most reincarnated member pays less (every measured climb carried it: the owner's
  Nov 25-27 loadouts with Shadow Knight and Cleric or Paladin spells also kick or punch, so likely
  held Warrior or Monk, and paid one rate;
  Malkil's nearly always had Ranger). The owner's words, Amonti's and the FAQ ("slowest rate in
  loadout") say it does. The cap at +300%, AAs exempt, and the stop at the level reincarnated from
  are the FAQ's and the owner's, not measured.
- **The four climbs of Nov 25 to 27 paid one rate** (66 to 72 exact pairs at x1.00 between each
  pair of them), so no loadout swap that week reached base rate.
- **`(with a bonus)` marks an XP event:** `You gain experience (with a bonus)! (N%)` appears only
  on 2026-09-03..07 and from the evening of 2026-11-25. Sep 3-7 was +25% (86 exact pairs against
  no-bonus kills); Nov 25-28 +10% (99), matching the announced "10% XP boost" for Nov 26-30. A
  rate compared across climbs must divide both out (event boost, then reincarnation penalty).
- **Dungeon Crawler's Reincarnation Token in the log:** `You have been assigned the task
  'Dungeon Crawler's Reincarnation Token'.`, then per eligible crawl two `Your task 'Dungeon
  Crawler's Reincarnation Token' has been updated.` lines at the completion second, and `You have
  been given: Dungeon Crawlers Reincarnation Token` (no apostrophe) on the 5th. Holding one prints
  `You were unable to receive the task for a new Dungeon Crawlers Reincarnation Token because you
  already have a token.` at each completion. The owner's token (2026-11-19) came from 5 different
  zones: Old Guk, Permafrost, Nagafen's Lair, Kedge, then Old Paineel. Four New Sebilis
  Expedition crawls (2026-11-25) logged no update: not eligible.
- **The token takes 5 DIFFERENT eligible zones; a repeat zone does not count** (owner ruling
  2026-11-28). Sources: the official Rulers of Kunark FAQ, "Complete 5 of 8 of: Permafrost, Lower
  Guk, SolB, Kedge, Hole, Hate, Fear, Nektropos"; players in General on the owner's log, 2026-11-28:
  "doing kedge means you have to backfill to get your dungeon reincarnte token", "kedge 40-45, then
  do a nagafen's lair DC for the reincarnation credit", "forget hole for tokens, nagafen's lair,
  perma, kedge, fear, hate"; 2026-11-23: "I'll do it [Kedge] once so I can have my token". The
  patch notes 11-17 ("5 Dungeon Crawls in any of the following zones") and the news write-ups
  ("any combination of eligible zones", MMORPG.com; Massively OP) are looser and never say a zone
  may repeat. Not yet seen first hand: a repeat crawl while the task is active should print no
  `has been updated` line, and the Quest Journal task should list the zones.
  Run time, zone line to completion: Nagafen's 14 min, Permafrost 17, Kedge 20, Old Guk 33,
  Fear D4 44, Hate 52, Old Paineel 54, Nektropos D4 258.
- **Dungeon Crawl kill counts** (2026-12-04, the engine's `crawlKills` folded over the owner's log
  and archives by `parity --snapshots`, 2026-08-12 to 2026-12-03: 95 completed crawls; owner's ask
  "how many kills out of how many required"):
  - The game prints no progress. `You have completed the Dungeon Crawl and earned reward loot!`
    comes BEFORE the slain line of the kill that finished it, in the same second (`You gain
    experience` → the completion → `You gained reward experience ...` → `You earned a refund of your
    instance charge.` → `You have slain X!`). Count that second's slain lines into the run.
  - What counts: kills by you, your pet, the group and the entrance guards (`X has been slain by
    Trooper Axyl!`; the New Sebilis guards are Trooper Axyl, Trooper Kraer, Trooper Loxra, Crusader
    Graez, each with a `<guard> pet`). New Sebilis Expedition 4 (Refined): 37 in 32 of 39 runs (36
    twice, 38 three times, 39 twice). Guard runs, you + guards: 36+1, 36+1, 34+3, 35+2 = 37, 35+1 =
    36, 33+6 = 39; without the guards none of the six reaches 37.
  - NPC pets (`a spiderling pet`, `Flaming Wraith pet`, `A Vitrified Skeleton pet`) do not count:
    21 of them in 17 of the 39 runs, and the completion still came at the 37th other kill.
  - Off 37: four of the five runs over 37 end on `A Vitrified Skeleton`, a named that is not always
    up (no line of it in 5 runs); the two 36s and the guard-run 39 follow a death of yours inside
    (kills while you are dead or away may be missed or not credited). So the count is near-fixed
    per zone line, not exact: the app shows the most common completion count and the spread.
  - Most common count (runs, range) per zone line: New Sebilis Expedition 4 (Refined) 37 (39,
    36-39); Kedge Keep 55 (20, 54-71: often ends on a seahorse matriarch); Nagafen's Lair 59 (2,
    59-60); Permafrost Keep 119 (1); The Plane of Fear 78 (6, 77-78); The Plane of Fear 4 (Refined)
    75 (2); The Plane of Hate 153 (2, 153-156); The Plane of Hate 4 (Refined) 155 (6, 154-181); The
    Plane of Sky 66 (5, 66-83); The Ruins of Old Guk 136 (1); The Ruins of Old Guk 4 (Refined) 131
    (1); The Ruins of Old Paineel 179 (5, 178-215); The Ruins of Old Paineel 4 (Refined) 178 (2,
    178-192); Nektropos Castle 4 (Refined) 149 (1); The Castle of Mistmoore 4 (Refined) 136 (1); The
    Lair of the Splitpaw 135 (1). Shipped as `MEASURED_CRAWLS` (`shared/crawlKills.ts`). Median New
    Sebilis 4 run 8.2 min.
  - An instance in the log: `Player <You> creating instance <Zone> <Id>.` before the zone line (the
    id), `<Name> has asked you to join the instance: <Zone line>.` (accepting prints the line
    without ` 0 (Normal)`), or a `- Group` / `- Solo` line. A plain zone line is the Normal
    difficulty. The ids also show in `/who` (`ZONE: New Sebilis Expedition 954 (newsebexp_954)`).
  - The owner's own analysis named "instances" 773, 775, 784, 785, 952, 953, 954, 957. None is a
    crawl instance in this log (its New Sebilis instances run 1546 to 2404, and nothing since
    2026-11-29); all eight are depot counts of 2026-11-22 (`Consumed 1 x Kiola Nut (leaving 773)
    from your personal depot.` 19:47, Water Flask 957 to 952 at 19:55). 954 and 957 are also
    Malkil's instances in today's `/who`, so those runs may be from Malkil's log, which is not on
    this PC. The rule (guards count, NPC pets do not, 37 for New Sebilis 4) holds on the owner's 39.
- **Leveling rate per zone (method behind the Leveling-zones mockup):** active time = gaps of 10
  minutes or less between combat lines; each ding's level is split across zones by the XP percent
  earned in each. The owner's fastest zone per level, at base rate, merged where neighbours share
  a winner: 1-10 New Sebilis Expedition 4 (Refined), 10-26 Befallen 4 (Refined) (Old Guk 21-23,
  Mistmoore 2 23-24), 26-46 Kedge Keep, 46-50 Plane of Hate. That is the route the owner reports
  playing.
- **Re-measured in the app's own terms (2026-11-28, the whole history folded at once by the E1
  engine, solo stated kills keyed mob + player level + zone, capped kills left out):** climb 1
  x1.10 from 29 exact pairs, climb 3 x1.30 from 45, climb 2 no overlapping kills. Beside each, a
  STRONGER off-step cluster: x1.257 (64 pairs) and x1.486 (73), both the step times 8/7 (1.143), so
  part of the reference stretch paid about 14% more per kill for a reason the log does not state.
  Count on the +10% steps; never take the clearest ratio. XP per kill is CAPPED: level 11 in
  Befallen 4 paid exactly 9.36% for five different mobs.
- **Every log, 2026-12-05** (owner: the Aug 12 - Oct 6 `_2` archive, which holds the first one byte
  for byte plus 40 KB; Oct 6 - 25; Oct 25 - Nov 20; the live log; the language-strip `.bak` is a copy
  of Oct 6 - 17. Malkil: Aug 7 - Dec 5. Solo stated kills: one slain and one XP line in the second):
  - Reference before the first reincarnation (Nov 12 for both): owner 3,951 kills (the app's fold of
    its segments: 4,353), Malkil 9,543. At player level 25: owner Befallen 3 (Fused) 45, Befallen 4
    (Refined) 32; Malkil Befallen 50, Befallen 4 (Refined) 248. Neither killed anything in The Lair
    of the Splitpaw at 25 or 26 before Dec 5.
  - CROSS-PLAYER XP IS THE SAME: the 104 keys (mob, level, zone) both killed before their first
    reincarnation give 327 pairs, all at x1.00, none on another step. Race and classes do not change
    XP per kill; only the penalty does. The app does not use another player's kills (owner's call).
  - THE ZONE CHANGES XP for one mob level at one player level (conned kills before the first
    reincarnation): Befallen 4 (Refined) / Befallen 3 (Fused) x1.077 (mob 23 at 24 and 25, mob 25 at
    25), Befallen 4 / Befallen x1.4 to x1.6. A key without the zone is wrong.
  - XP DIFFERS BY MOB AT ONE CON LEVEL: Dec 5 in Splitpaw at 25, a Rosch Mas Gnoll con 30 paid 1.505%
    (twice), a Tesch Mas Gnoll con 30 2.839%; both x1.096 to con 31. A gnoll prisoner, a Lteth Mal
    Gnoll and a Lteth Mas Gnoll, all con 25, paid 1.724% each.
  - Same-key agreement (pairs within 0.0015 of x1.000, before the first reincarnation): name key 37%
    (owner) and 31% (Malkil); on conned kills the con-level key 33% and 38%, the name key 30% and 23%
    on the same kills. The latest con of the same name in the zone stay within 5 min joins about a
    third more kills than the con printed just before the kill within 3 min, at the same agreement.
  - The owner's Dec 5 test (a silent swap from a level-35 loadout to a level-25 one near 22:50; 40
    solo kills at 25 in Splitpaw to the ding to 26 at 23:13:42): no shared key by name, con level,
    earlier climbs or Malkil's kills, so nothing measures it. The log's reincarnation lines name Half
    Elf (Nov 18, rank 1) and never High Elf.
  - With the earlier climbs in the reference (R2), the Nov 25 climb reads x1.30 from 100 pairs over
    37 keys (45 over 28 against the time before alone); Nov 12 x1.10 from 29; Nov 18 shares 1 key.
    Every log folded by the engine with `killConLevel` (as the archives read after a refold): 5,769
    of 37,842 credited kills carry a con level; Nov 25 x1.30 from 95 pairs over 40 keys, Nov 12 x1.10
    from 38 over 31 (1 pair on a con-level key; the rest kept by the new cap rule), Nov 18 none. Con
    keys add few pairs on the steps: conned kills are about a tenth of solo stated kills.

## Reincarnation penalty proven on a 0/3-class loadout (2026-12-06)

- **The test:** the owner's Half Elf (reincarnated once) with Shadowknight / Cleric / Ranger (never
  reincarnated) at level 26 in open Befallen, Dec 6 00:22 to 00:37, against a second player's kills at
  level 26 in open Befallen from before that player's first reincarnation (no penalty). Percent per
  kill, reference then the owner's:

  | Mob | Reference | Owner |
  | --- | --- | --- |
  | Soldier of V`Zher | 1.893 | 1.721 |
  | Baron Telyx V`Zher | 2.322 | 2.111 |
  | Korven Nisere | 1.520 | 1.382 |
  | Knight V`Tal | 1.520 | 1.382 |
  | a Teir`Dal ranger | 1.700 / 1.520 | 1.545 / 1.382 |
  | a Teir`Dal rogue | 1.354 / 1.199 | 1.230 / 1.090 |
  | a Teir`Dal shadowknight | 1.700 / 1.354 | 1.545 / 1.230 |

- Every pair is x1.100 (+10%). The cross-player check before it (XP per kill, above): 104 keys, 327
  pairs, all x1.00, so the two players' kills compare directly.
- **Settles both open cases of `reincarnationPenalty.ts`:** a loadout pays the highest count among its
  own race and classes, not the character's highest (the owner's Warrior / Monk / Shaman at 3 are not
  in this loadout, and the penalty is 10%, not 30%); and the race counts (`RACE_COUNTS`): the classes
  are at 0, so the 10% is the Half Elf's one reincarnation.
- Another player's kills are a measuring reference during development only, never in the app (owner,
  2026-12-06).
- **An extra x8/7 in Refined zones, on some days** (both players' logs; solo stated kills, no penalty
  unless said):
  - Befallen 4 (Refined), player level 25, Soldier of V`Zher: 2.954% on Aug 25, Sep 1 to 24 and Oct 28
    (a second player) and Oct 17 (the owner); 3.376% (2.954 x 8/7) for the owner on Nov 6, before his
    first reincarnation (Nov 12). Dec 6, the owner at 26 at +10%: Soldier 2.754 against the second
    player's 26 before November, 2.650 (2.650 x 8/7 / 1.10 = 2.7536); Baron Telyx V`Zher 3.251 -> 3.377,
    a Teir`Dal rogue 1.895 -> 1.969, a Teir`Dal ranger 2.380 -> 2.473, each x8/7 / 1.10.
  - Across keys, before Nov 12: Refined kills before Oct 29 against Refined kills from Nov 6, same key:
    x1.143 2,237 pairs, x1.000 416. Keys with one fixed percent (3+ kills, 90% one value, under 9%):
    the second player Oct 28 and 29 x1.000 (78), the owner Nov 6 x8/7 (25) and Nov 7 x8/7 (5), the
    second player Oct 21 18:50 to 21:50 x8/7 (4 keys); base zones x1.000 on Oct 20 and 21. Fused,
    Awakened and Adaptive: no kill with no penalty after Oct 28, so not shown either way.
  - NOT PERMANENT: Refined kills of Nov 12 to Dec 5 against the same fixed keys paid the usual percent
    divided by the penalty exactly: the owner 52 at x1.300 (his Nov 25 climb), the second player 121
    at x1.100 and 86 at x1.300; with the extra they would read x1.1375 and x0.9625. So it comes and
    goes (a day in a zone, the cause not in the log), and a pair of one kill with it and one without
    reads the penalty x8/7 or x7/8 (x0.96 for +10%), off every step.
  - The measurement (`levelingGuideMeasure.ts` `extraRatio`, `plainKills`): the owner's reference
    shows it (x1.1429 over 32 keys; the second player's does not clear the bar); his Nov 25 climb goes
    from 47 pairs on x1.30 with 61 off at x1.486 to 80 on x1.30.

## Items an NPC hands over for a keyword (2026-12-04, the owner's log)

- **The game prints no give line.** Librarian Kesler, Paineel, 2026-12-04 (zone line
  `[Fri Dec 04 22:58:44 2026] You have entered Paineel.`), the owner's lines word for word:
  ```text
  [Fri Dec 04 23:20:26 2026] You say, 'Hail, Librarian Kesler'
  [Fri Dec 04 23:20:27 2026] Librarian Kesler says, 'Hello, researcher!  There are many things to be found here.  Our selection grows daily.  Would you [care for any books]?'
  [Fri Dec 04 23:20:29 2026] You say, 'care for any books'
  [Fri Dec 04 23:20:29 2026] Librarian Kesler says, 'Excellent!  I love to see the young so interested in knowledge.  What subject would you like to research? My most interesting topics today would have to be the Hole, old Paineel, the Underfoot, and the history of Paineel.'
  [Fri Dec 04 23:20:36 2026] You say, 'the hole'
  [Fri Dec 04 23:20:36 2026] Librarian Kesler says, 'Here you are, Drywrought.  The book has old bindings and is worthless to most, but the value of knowledge is priceless.'
  [Fri Dec 04 23:20:47 2026] You say, 'old paineel'
  [Fri Dec 04 23:20:47 2026] Librarian Kesler says, 'Take this book, Drywrought.  It contains the history of the ancient city from which we came.'
  [Fri Dec 04 23:20:56 2026] You say, 'the underfoot'
  [Fri Dec 04 23:20:56 2026] Librarian Kesler says, 'Excellent choice, Drywrought.  The Underfoot is a mysterious place.  I hope you get as much from the book as I did.'
  [Fri Dec 04 23:21:02 2026] You say, 'history of paineel'
  [Fri Dec 04 23:21:03 2026] Librarian Kesler says, 'Tis an excellent topic, Drywrought.  Much can be learned of a civilization if one first understands its history.  I hope you enjoy the book.'
  [Fri Dec 04 23:21:54 2026] Dannis Faleet told you, 'I'll give you 1 copper for the History of the Hole.'
  [Fri Dec 04 23:21:56 2026] Dannis Faleet told you, 'I'll give you 1 copper for the Old Paineel.'
  [Fri Dec 04 23:21:56 2026] Dannis Faleet told you, 'I'll give you 1 copper for the History of Paineel.'
  [Fri Dec 04 23:21:57 2026] Dannis Faleet told you, 'I'll give you 1 copper for the Underfoot Musings.'
  ```
  No `gives you`, `You receive`, `added to your inventory` or trade line between them; each book's name
  first shows in the merchant's offer 54 to 78 s after its say. The whole log's receive-like lines are
  `You have been given: <item>` (task rewards: 6 Void-Touched Potential), the parcel pair (`You have
  received a new parcel delivery containing ...`, `Klok Koglin hands you the ... that was sent from ...`)
  and one key ring line. The topics in the answer are not `[bracketed]`.
- **Pairing rule, replayed over the whole history** (4 archives + live log, 2026-08-12 to 2026-12-04:
  1,191 NPC visits, 126 items first named by a sell offer or a hand-in, every item, not only the ones the
  wiki lacks): an item first named by an offer or a hand-in, GIFT_MS (10 min) or less after a say the
  NPC answered, takes the say whose words its name shares most (`the hole` -> History of the Hole,
  `the underfoot` -> Underfoot Musings), then by time the says whose answer hands over (`Here you are`,
  `Take this`, `I hope you enjoy/get`). Pairs 5, all right: Kesler's four books and Sealed Sack
  (`Metallurgist Mirakzin says, 'Bah!  Don't worry.  You'll be rewarded well.  Take this Sealed Sack and
  get three samples.  ...'` after `You say, 'favor'`; the wiki's own page reads `* [[Metallurgist
  Mirakzin]] - Gives it to you when you say "favor" (hail, then "help", then "favor")`).
- **Two near misses the rule refuses: a turn-in.** Karam Dragonforge (2026-09-12 17:01:42, `You say,
  'wedding ring'` -> `I need a Platinum Diamond Wedding Ring.`, then `You offered 1 Platinum Diamond
  Wedding Ring to Karam Dragonforge.` 34 s on; the ring came from a player, `Rodrigo has offered you 1
  Platinum Diamond Wedding Ring.`) and Trantor Everhot (2026-11-23 00:26:55, `You say, 'Tumpy Tonics'`,
  then `You offered 400 Tumpy Tonic to Trantor Everhot.`). A say to the NPC the item is later handed to
  is no gift of it, unless that answer hands the item over by name (the Sealed Sack, handed back).
- An item first seen in the inventory export cannot be placed: the export's time is when
  `/outputfile` ran, not when the item came. Such rows get no giver.

## Pet melee (2026-12-05, the owner's log, Nov 20 to Dec 5, the Oct 25 to Nov 20 archive, and his two Wu fists on the pet that afternoon)

- **A weapon hit carries the pet's fist.** Frenzied Spirit X (fist 20 x 2 = 40, bonus damage +11,
  the Pet Guide's row) wearing Fangol +10 (2H Slashing, 58/35, ratio 1.657): its slashes run on an
  11-point ladder up to 231 (Konektik 290 of 1,127 slashes at 231; Kabaner, Xtik, Jarartik, Garer the
  same top). 231 = 11 + 20 x 11, and 2 x (40 + 1.657 x 42.5) = 220.9, so the hit is the guide's
  (fist x mote) + (ratio x type), doubled at this level, plus the bonus. Without the fist it would top
  out near 152.
- **No off-hand swing beside a two-hander.** Every pet of the owner's in these logs (20 names in the
  current log, about 40 in the archive, all on a slashing two-hander, Fangol in every pet gear check)
  shows `slashes`, `bashes` and a few `kicks` / `backstabs` (plus `tries to` misses): about 13,000
  and 25,000 swings, not one `hits`, `strikes` or `punches` from a bare hand. The owner's own
  hand-to-hand swings print `You strike`, so a fist off hand would show.
- **Each off-hand swing is a full hit, fist included (measured 2026-12-05).** The owner gave Garer
  (Frenzied Spirit X, pet 46) his two Wu's Fist of Mastery +10 (Hand to Hand, 32/22, ratio 1.4545)
  for about half an hour; no give line and no `/pet inventory check` in that window, so the stretch is
  read off the swings: the last Fangol slash before it is Dec 05 00:23, the check at 00:44:20 still
  lists Fangol +10, the first fist swing is 14:48:07, the last 15:15:18, and Fangol's 11-point ladder
  is back from 15:15:58 (220 and 231 on Lord Grimrot at 15:21). Mobs: North and South Karana druids,
  guards, skeletons, elephants, aviaks, Quillmane (low level, so most full hits land on the top rung).
  - North Karana, 14:48:07 to 14:50:50: every round is main hand first, `slashes`, then off hand,
    `claws` (14:48:07: slashes 173, slashes 173, claws 173). 28 main-hand swings (22 hits, top 173,
    13 at 173) and 16 off-hand swings (15 hits; 10 not finishing blows, median 149, top 173, 4 at 173).
    Off hand per main hand: 16 / 28 = 0.57 (the guide's Dual Wield 55%).
  - Both hands' hits sit on one ladder, 11 + 8.1 k (43, 60, 84, 92, 100, 108, 116, 149, 165, 173),
    which is the Wu's: 173 = bonus 11 + 2 x (40 fist + 41 weapon, 1.4545 x 28 = 40.7). Without the
    fist an off-hand hit would top out at 11 + 2 x 41 = 93; Fangol's ladder (11 + 11 k, top 231) fits
    none of them, so the main hand `slashes` were Wu hits too (the main hand kept the verb of the
    weapon it held before, it seems, until the zone).
  - South Karana, 14:52:31 to 15:15:18 (after zoning at 14:51): every hand swing prints `claws`.
    132 swings (102 hits, 30 misses), top 173 (37 of 59 non-finishing hits at 173).
  - Hand swings per round the target lived through: 2.37 with the fists (38 rounds, A and B), 1.48
    with Fangol (Garer, Dec 04, 148 rounds): 1.60 times, where one main hand plus 55% off hand gives
    1.55. A finishing blow prints only what the mob had left (`claws ... for 2`), so the tops and
    medians leave them out.
  - Whether a pet with ONE one-hand weapon swings a bare off hand is still not seen (the score says no).
- **Cleave: every pet's, a main-hand hit about once every 4 rounds; in the score since 2026-12-05.**
  Measured on the owner's log (Oct 6 to Dec 5, the live log and the two archives before it):
  - Rate: 78,252 main-hand swings (`slashes`, hit or `tries to`) of pets holding Fangol carry 19,589
    cleave swings at the same target, 0.25 a main-hand swing (Dec 01 to 05 alone 0.20 to 0.32 a day),
    and 0.06 more at other mobs in front (up to 3, the wiki's Cleave). The score counts the 0.25.
  - Timing: a cleave event (one pet, one second) comes about every 4 of the pet's rounds, not on a
    clock: gap floor 7 s and mode 7 to 8 s on days the pet's rounds were 1.8 to 2.0 s, mode 9 to 10 s
    on 2026-11-06 when they were 2.4 to 2.5 s. So haste speeds cleave like the rounds (the player
    skill's 12 s timer does not apply). 1.34 swings at the target per event (double attack).
  - Size: a cleave hit is a main-hand hit. Same targets, non-finishing hits: cleave mean 155.3 and
    median 165 (14,894), slash mean 154.9 and median 165 (47,881), top rung 24% and 25%; cleave and
    slash both land 65%.
  - Any weapon, any pet: the two Wu fists (Dec 05 14:48 to 15:15) cleave on the fists' ladder (top
    173), 26 events, 31 swings (26 at the target per about 112 main-hand swings, 0.23), 21 of 26
    events one swing, so the off hand does not join. Other players' pets with one-hand pairs
    (Zarartik `slashes` + `hits` + `strikes`, Vebn) or a piercer and biter (Kiber) cleave every 3.7
    to 4.3 rounds, 1.5 to 1.7 swings per event. Every shaman spirit tier the owner ran cleaves. The
    Pet Guide: every pet is a Warrior with "Block, Cleave, Parry, Dual Wield, Kick"; Warriors get
    Cleave at level 5 (the score gives none below pet level 5, `petCleave`).
  - Fangol against the two Wu fists on Garer (Frenzied Spirit X, pet 46). Same main-hand swings per
    round (Wu 28 slashes in 19 rounds, 1.47; Fangol 1.45 to 1.50), round 2.18 s with the fists and
    2.00 to 2.05 s with Fangol (89 and 203 rounds, inside the noise). A hit is bonus 11 + the
    weapon's step x a roll rung 1 to 20 (Fangol step 11, top 231; Wu step 8.07, top 173), the rung
    set by the mob, not the weapon, so a Fangol hit is 1.33 a Wu hit on any mob. Per main-hand swing:
    Fangol 1 + 0.25 cleave, the Wu pair 1 + 0.57 off hand + 0.25 cleave, so the pair does 9% more
    single-target melee (8% at the guide's 55%), 18% without cleave. Applied to each stretch's own
    rolls (the Wu stretch, rung 17.0 and hit 81%; Garer with Fangol Dec 04 21:00 to Dec 05 00:30, rung
    14.8 and 77%; Frenzied Spirit X pets Dec 01 to 03, rung 13.2 and 64%) the ratio is 1.09 every
    time. Measured as played, finishing blows counted at the mean hit: the fists 284 a round, 7,800 a
    minute of melee, on easy Karana mobs (3.2 minutes, 63 kills); Fangol the night before 265 a
    round, 7,700 a minute, on harder mobs (6.9 minutes). The two are not the same mobs, so only the
    normalised 9% compares them. Not counted anywhere: the +11 bonus (the score leaves it out, which
    favours a big main hand by about 3%), procs, the pet's spells.
- Method: `grep -E "\] <pet> (hits|slashes|punches|strikes|crushes|pierces|kicks|bashes) "` per name
  from `<pet> says, 'My leader is Drywrought.'`, damage values counted per name. A name can be a
  group mate's pet another day (Xabantik, 2026-11-19, `strikes` and `hits` beside `slashes`: not the
  owner's). TRAP: the shaman spirit's hand-to-hand verb is `claws`, not `hits`, `strikes` or
  `punches`, so a search for those found no fist swing; the owner's pet per day is also named by its
  `<pet> told you, 'Attacking <mob> Master.'` tells. Of 264 (day, pet) pairs of the owner's across
  every archive, only Garer on Dec 05 swings a fist.

## An item's right-click text in the log (2026-12-05, the owner's log, 1,148,131 lines to 2026-12-05 15:46)

- **A quest item's right-click text is a plain line**: `[Sat Dec 05 14:46:11 2026] As you stare into the
  fading embers within your palm, ...`, no prefix, no speaker, the whole text on one line (694 and 666
  characters for the Burning Souls of the Pious and the Virtuous). The engine's parser claims it as
  nothing (`unknown`). So a line is a read only when its whole text is a known one (`questReads.json`;
  BRANCH_NOTES "A READ STEP TICKS ITSELF FROM THE LOG").
- **The wiki copies it word for word**: the item pages' `|bookcontents =` and The Torrid Corruptor's
  quotes equal the log's lines after straightening quotes and folding whitespace. The three Souls share
  their first 54 characters ("As you stare into the fading embers within your palm, "), so a prefix
  would not tell them apart.
- Counted: Pious read 4 times (2026-12-03 23:15:48, 2026-12-05 14:46:11, 15:16:29, 15:20:38), Virtuous
  once (14:46:13), Pestilent not yet (looted 15:21:43). 63 lines of the log have 300+ characters of text
  (AA descriptions, the map's Find mode notice, a Warrior berserk notice); none matches a read text.
- Not measured: whether a book the game shows in its book window prints anything to the log (214 item
  pages carry `bookcontents` in the gitignored item cache, most of them books; none is a step's read
  item today).
- Method: `grep -n "fading embers"`, and every line's text keyed as `readKey` (scripts/sources/questReads.ts)
  against the committed texts.

## NPC replies to the player's say (2026-12-06, the owner's log and archives Aug 12 to Dec 6, Malkil's Aug 7 to Dec 5)

- **An NPC answers by `says` in the say's second or the next**, every line of a multi-line answer inside 3 s
  (`gaps_dialogue.rs` measured 123 of 124 answers in the window). No quest NPC answered by a tell or a whisper: the
  NPC tells in both logs are two `*Inte Akera tells you, 'I'm busy right now.'`, the one NPC whisper an emote
  (`Lich of Miragul whispers, 'Ahhh, finally...' and vanishes.`).
- **Volume** (`parity --part npcTalk` per file, files merged oldest first as the archive merge does): the owner 550
  rows (280 NPCs; 28-68 KB of JSON a file), Malkil 292 rows (114 NPCs); a scratch replay of the same rule counted
  1,370 and 3,415 answered lines. Repeats dominate: one farmed answer 1,539 times, a turn-in reply 473 and 290 times. Longest
  answer 749 characters (p99 433).
- **A faction's stock reply comes from many NPCs to any keyword**: `I didn't know Slime could speak common.  Go back
  to the sewer before I lose my temper.` (7 NPCs), `I wonder how much I could get for the tongue of a blithering
  fool?  Leave before I decide to find out for myself.` (4), `Oh look, a talking lump of refuse.  How novel!` (4),
  `You need to prove your dedication to our cause before I can discuss such matters with you.` (3), `Is that your
  BREATH, ...` (11). The Slime line goes on "common.", so the old `gaps_stock.rs` prefix (ending "speak.") never
  matched it.
- **A keyword is answered whatever the quest state**, refusals included, so the keyword alone is weak where the page
  quotes the answer: in the two logs a quest keyword answered with something else than the page's quote was a refusal
  each time (`The Clerics of Underfoot have yet to see your faith directed towards our wills.`, `Don't take this
  personally, but I can't quite trust you with such matters.`, `There is much you must do to prove your loyalty to
  the cause of the Greenbloods.`). And a hail is answered for any player: the owner hailed Bait Masterson (Fisherman
  Convert) without being on the quest.
- **The pages quote the game closely**: the misses are the player's name (`Soandso`, `______`, `[name]`), a
  quote cut with "…" (111 of 3,454 quotes), and typos either side (the game's "secets" for "secrets", the wiki's
  "withn", "Fairie", "Lucky" for "Luckily"). Two quotes of one NPC can share most words: Vira's broom and shovel
  replies share 22 of 27 ("I will construct a replica of the broom of Trilon ..." / "I will create a replica of the
  shovel of Ponz ..."), so a likeness bar must sit at 90%, not 80%.
- **What ticks** (the shipped rule, every page's graph with and without the rows): the owner 57 talk steps on 27
  pages and 209 of 3,500 Start card say lines; Malkil 37 steps on 17 pages and 140 lines (the Broom and Shovel pages'
  four Vira lines each, Magician Epic's optional Vira talk). False ticks 0 (each step, and each line ticked by the
  quote while the player said other words, read by hand). Before the no-cascade rule 28 more of the owner's graph nodes read
  done through the parent rule (93 moved, 65 after), four of them Fisherman Convert steps he never did.
- Method: `parity <copy> --part npcTalk` on decompressed copies of each archive and the live log (the owner's
  `_2` archive and the `.bak` are duplicates, left out), `mergeNpcTalk`, then `buildQuestGraph` per catalog page
  with `QuestEvidence.talks` against the same build without it, and `questSayLinesHeard` per page.

## Pet spells and mana (measured 2026-12-05 from the owner's logs, Aug 12 to Dec 5)

- Method: combat minutes are runs of a pet's actions with gaps of 10 s or less; pets tied to their
  owner by the app's own binding rules (`<pet> says, 'My leader is X.'`, the owner's pet buffs
  landing on it).
- Malkil's magician pets: the water pet casts Water Elemental Attack 7.2 a minute at a fixed 50
  damage (2.4% of its damage); the earth pet about 11 casts a minute, about 6% of its damage (Earth
  Elemental Attack is a root, no damage); air pets mostly cast nothing, and Air Elemental Attack is a
  stun, no damage. Since Oct 21 spells are 0.5% of his pets' damage (melee 94.6%, procs 4.4%).
- The owner's spirit pet: 5.5 casts a minute (Ice Spear 1.61, Envenomed Breath 1.19, Drowsy 1.19,
  Sicken 0.45, Malaria 0.32); spells 5.8% of its damage now (melee 85.7%, Puma Maw procs 8.2%).
- Mana: no out-of-mana line exists for pets; cast gaps do not grow late in long fights (Ice Spear
  median 20, 21, 20 s); a full pool gives at most about 9% more casts in a first minute; at worst mana
  is worth about 0 to 1% of a pet's damage for the whole pool. So mana stays out of every pet score
  (weight 0, `petScore.ts`), now on the logs as well as the owner's word.
- Malkil's own log (Aug 7 to Dec 5) agrees: his pets cast often and hit little with it. Below,
  "Malkil's pets".

## Malkil's pets (2026-12-05, his log Aug 7 to Dec 5: the live log and two archives, about 4.3M lines)

Froglok RNG/WIZ/MAG (and other loadouts); levels several classes at once and reincarnates, so his
pets run every tier. Method: a pet "life" is one successful summon cast up to the next, its pet the
name bound by `My leader is Malkil` or a `Master.` tell in that window; combat minutes as in "Pet
spells and mana". Scripts were scratch (Python over the logs, the release `parity` for the engine view).

- **Pets summoned** (lives with a bound pet): water 142, earth 147, air 111, beastlord warders 98
  (named `Malkil`s warder`, one fixed name), necromancer and shadow knight undead 43, enchanter
  animations 27. The Nov 12 to Dec 5 log is nearly all air: Elementalkin to Greater Conjuration X as
  the magician class levelled again. Died: water 36, earth 52, air 47, warders 68.
- **Damage by source** (melee / cast spells / procs / damage shield), combat minutes:
  water 91.2 / 3.1 / 5.2 / 0.6 (1,925 min); earth 88.3 / 4.3 / 1.8 / 5.6 (2,127); air 95.7 / 0.0 / 3.8
  / 0.5 (1,001); warder 83.0 / 5.7 / 11.1 / 0.2 (650); undead 84.8 / 13.3 / 1.8 / 0.1 (208); animation
  93.1 / 6.6 / 0 / 0.3 (371). The owner's Frenzied Spirit X, Oct 25 to Dec 5: 83.4 / 3.5 / 12.7 / 0.3
  (864 min).
- **Casts a minute:** water 7.3 (Water Elemental Attack, mean 38 a hit, n 10,744); earth 11.0 (Earth
  Elemental Attack 3.3, Ensnaring Roots 2.6, Tangling Weeds 1.5, then Careless Lightning, Immolate,
  Call of Flame: ranger spells, the pet being WAR/RNG); air 0.5 (Air Elemental Attack, a stun);
  warder 6.5 (Tainted Breath, Frost Dagger, Drowsy, Sicken, Ice Spear); undead 6.6 (Lifedraw 3.9 a
  minute, mean 104); animation 6.4 (Furor 2.9). The owner's spirit 4.8 (Ice Spear 1.7, mean 181).
- **Class skills, not in the score:** water pets (WAR/ROG) backstab 0.19 to 0.23 times a main-hand
  swing at Greater Conjuration, 15 to 21% of their damage; Greater Conjuration Water X backstabs top at
  336 = 8 x 42 (Pet Guide: 8 x the pet's base hit), rank VII at 234. Earth
  pets kick 0.36 and bash 0.37 a main-hand swing (kick 8 to 14% of damage). Air pets (WAR/MNK) kick
  0.31, bash 0.32 and strike (a monk skill, top 22 at Lesser Conjuration) 0.44 a main-hand swing.
- **Cleave at the target**, every magician pet together: 0.207 a main-hand swing (224,040 main-hand
  swings), 0.033 more at other mobs; Greater Conjuration earth VII 0.226, water VII 0.204, water X
  0.213, air X 0.196; lower tiers 0.15 to 0.27. The owner's shaman spirits: 0.25 (the score's).
  Other kinds, re-read 2026-12-06 the same way (a `cleaves`/`tries to cleave` at the pet's last
  `slashes` target per `slashes`/`tries to slash`, every slash being a main-hand swing: two-handers
  like Earthshaker, no off hand): magician elementals 0.209 (274,411), beastlord warders 0.200
  (31,012; `Malkil`s warder`), undead 0.196 (9,994), enchanter animations 0.349 (8,086 over 27
  pets, the fewest). Cleave at other mobs: 0.045, 0.045, 0.030, 0.066. In the score per kind since
  2026-12-06 (`PET_CLEAVE_BY_KIND`: 0.21, 0.20, 0.20, 0.35; shaman 0.25).
- **Dual wield.** Air pets with Dagas +10 and Wu's Fist of Mastery +10 (the Nov 24 check): off-hand
  swings (`hits`) per main-hand swing (`slashes`) 0.320 at Minor Conjuration (6,002 main-hand
  swings; guide 34%), 0.512 Lesser (3,661; 50%), 0.574 Conjuration (4,145; 58%), 0.273 Summoning
  (1,884; 28%), and 0.887 at Greater Conjuration X (10,567; guide 69%). The off hand is a full hit:
  Lesser Conjuration air, main hand top 100, off hand top 125 (fist 17 + 29.3 and + 40.7 doubled, plus
  about 5); a weapon-only off hand would top near 86. No off-hand swing beside a two-hander: water
  and earth pets on Earthshaker's ladder (Aug 26 to Oct 7), 82,501 main-hand swings over 113 pets.
- **A hit's size.** The Sep 2 check put Earthshaker +9 on a Greater Conjuration Water VII pet; its
  slashes top at 154 on a step of 7 (fist + weapon about 70 after a bonus near 14), where the score
  reads 35.7 + 42.5 = 78.2 (Earthshaker +9 at the scaled DMG 70). SETTLED 2026-12-06: not the item,
  not the model. His item window (the owner's screenshot): Base Dmg 70, Delay 70, Ratio 1, Strength 15,
  Stamina 15, SV Void 9, no DEX line, Weight 3.0, Tier 9 (11/512), Accuracy +22.5%, Dmg Bon 27; the
  app's +9 is the same on every number the score reads (DMG 37 + floor(37 x 0.9), DEX -5 + 9 stops at
  0; weight 3.1 against 3.0 is the window's 11/512 toward +10, 16 x (1 - 0.09 x log2 523) = 2.996;
  Dmg Bon is the viewing character's, not the pet's). Every Earthshaker swing in his logs is from Aug
  26 to Oct 7, BEFORE the 2026-10-13 change to how pets use weapons that the Pet Guide's formula
  describes ("As of October 13th, 2026, how pets use weapons has changed once again"). After it the
  formula fits his air pets (Greater Conjuration X, fist 21 x 2 = 42): Dagas +10 (22/21, ratio 1.048)
  2 x (42 + 29.3) = 142.7, plus the bonus of 18 to 21, is 161 to 164 (seen 160 to 164); Wu's Fist +10
  off hand 2 x (42 + 40.7) + 19 = 184 (seen 184). Test `petBestGear` "EARTHSHAKER +9 MATCHES ITS ITEM
  WINDOW".
  The bonus above the doubled hit grows with pet level: about 5 at pet 33, 11 at 46, 18 to 21 at 50
  (air X, Dagas top 160 to 164, Wu off hand 184).
- **Procs need the pet's level, and the game says so.** Short Sword of the Ykesha's proc (level 37)
  fired from Conjuration: Water pets (pet 37: 8 to 42 procs a life) and never from Lesser
  Conjuration: Water pets (pet 33) the same evening (Aug 10 to 11), which printed `Your pet's will is
  not sufficient to command its weapon.` instead (23 to 67 a life). 3,271 such lines in his logs, the
  owner's archives 1,972. The engine claims the line as nothing (`unknown`).
- **The log's level is not the pet's cap.** Greater Conjuration VII pets fired that level 37 proc
  while his log stated 17 to 30 (a lower class in the loadout dinging). The Pets tab reads your pet
  from your newest summon cast (BRANCH_NOTES "Pets tab").
- **Stored pet gear goes on every new pet.** At each summon and zone-in (and a charm) the game puts
  the stored items on the pet and prints one line per item it will not wear: `Neither you nor your
  pet has an eligible class to equip <item>.` (the class rule: Wu's Fist of Mastery, MNK only, refused
  by earth, water, warder, undead and animation pets in loadouts without MNK, worn by an air pet,
  WAR/MNK) or `Your pet prefers what it already has equipped and declined <item>.` (a second item
  for a filled slot). So `/pet inventory check`
  lists what THAT pet wears: the Dec 3 check came from a level 5 undead pet and lacks items an air pet
  would wear. Checks: 3 in all his logs (Sep 2, Nov 24, Dec 3).
- **Kill credit and loot**, Nov 12 to Dec 5: `<mob> has been slain by <pet>!` 1,063 against 12,131
  `You have slain`; 130 loot lines from corpses his pet killed, 1,755 from his own kills.
- **How a pet's damage reads:** melee `<pet> slashes <mob> for N points of damage.` with `(Critical)`,
  `(Flurry)`, `(Riposte)`; misses `<pet> tries to slash <mob>, but misses!` (or the mob dodges,
  parries, blocks); spells and procs `<pet> hit <mob> for N points of <kind> damage by <spell>.`; its
  damage shield `<mob> is burned by <pet>'s flames for N points of non-melee damage.`

## Loot and coin in a second player's log (2026-12-05, Malkil's live log, Nov 12 to Dec 5, 1,219,032 lines)

- Corpus: `player-logs/malkil/` (git-ignored, the owner's local copy of another player's logs;
  never commit its lines). Folded with `parity.exe <copy named eqlog_Malkil_oggok.full.txt>
  --snapshots` (the name needs a `.slice.` part) and through the app with a scratch probe.
- Loot lines by shape: auto-sold 9,831 (`and sold it for`, 1,177 of them `for free`), dashed
  `--You have looted ...--` 2,482, currency 1,323, depot 1,151, `to create` 915 (all 915 create the
  same base name `+N`), Dragon Hoard 3, destroyed 73. The `loot` module held the same counts, row
  for row; acquisitions sum to 20,191 items with stacks.
- Coin: corpse coin reads `You receive <coins> from <mob>'s corpse.` (10,422 lines), not the
  `from the corpse.` form; merchant sales `You receive <coins> from <NPC> for the <item>(s).` (658),
  `You received <coins> from that item.` (26). The progression coin column matched the log to the
  copper (97,631.294 pp over 19,760 rows).
- Neither his log nor the owner's has a group loot line (`<Name> has looted`) or a split coin line
  (`as your split`): every loot line is the player's own.
- Kills: 12,131 `You have slain`, 1,174 credited to a bound pet (his warder and his named
  pets, claimed by `told you, 'Attacking ... Master.'` or `My leader is Malkil.`).
- Tradeskills (his first archive, Aug 7 to Oct 16): 11,825 combines made, 1,354 failed
  (`You lacked the skills to fashion <item>.`); the `crafting` module matched per item.

## Mote and fragment drops by difficulty (2026-12-06, the owner's log and archives Aug 12 to Dec 6, Malkil's Aug 7 to Dec 5)

Full tables, method and the rule: [../audits/2026-12-06-mote-drop-rates.md](../audits/2026-12-06-mote-drop-rates.md).
- **One mote tier per difficulty:** D0 Infinitesimal, D1 Minor, D2 Lesser, D3 plain, D4 Major. Each is
  about 2% of kills, Major 5% (49.7 per 1,000 over 46,308 D4 kills). A crawl at the same difficulty is
  2 to 5 times that.
- **Major at D3:** 4.3 per 1,000 kills (11 drops). D2: 1 drop. D0: 1 drop. Greater and higher only
  drop in D4 and DC-D4.
- **D4 drops lower tiers from low-level mobs:** level 0-9 Infinitesimal/Minor, 10-19 Lesser/plain, 20+
  Major (45-99 per 1,000, rising with level).
- **Named mobs drop Major about twice as often** as common ones in D4 (79/96 against 38/46 per 1,000).
- **Fragments are mostly from Reward Chests:** Major fragment 154 chest payouts against 74 corpse drops.
- **Ordinary items:** drop chance = drops / all kills of that mob, and the two players agree (Bone Chips
  from a decaying skeleton 47% and 47%).
- **The Pets tab's rules and their evidence (moved out of the app 2026-12-06; owner: "These feel like developer messages
  that no one cares about", "shrink or remove it if it's 'Dev' info").** The tab now shows each rule as a plain
  sentence in a closed "How this tab works" fold; how sure we are and why lives here and in `shared/pets/petRules.ts`:
  - A pet uses items its own two classes can wear, or your current loadout's classes can (Verified). Tested in game 2026-12-04: Sode of Empowerment +6 (MNK) applied with MNK in the loadout (pet STR 222, STA 177, AGI 149, DEX 134) and sat red without it (each 13 lower). A magician's log, 2026-08 to 12, agrees for six pet kinds: at each summon the game refused Wu's Fist of Mastery (MNK) to earth, water, warder, undead and animation pets in loadouts without MNK, and an air pet (WAR/MNK) wore it.
  - A proc is per copy and can be swapped (the Proc Exaltation socket) (Verified). Seen in game 2026-12-04: Fangol +10 holds Earthen Blade (Haste, level 25) in its Proc socket instead of Fangol's Breath (level 50).
  - A proc fires only at its required level (Seen). Pet Guide "Weapon Procs". A magician's log, 2026-08 to 12: Short Sword of the Ykesha's proc (level 37) fired from Conjuration: Water pets (pet 37) and never from Lesser Conjuration: Water pets (pet 33) the same evening; when the proc is too high the game prints "Your pet's will is not sufficient to command its weapon." (3,271 times in his logs).
  - Pet level is the summon spell's pet level plus one per rank, never above your level (Verified). Owner, 2026-12-06: "Pets start out at their level indicated on the spell, and go up 1 level per spell upgraded level, up to a maximum of the player's level. So my pet goes from 36 -> 46, but Malkil's stops at 50." The Pet Guide says the same. Pet window 2026-12-04: Frenzied Spirit X at 50 gives a level 46 pet (36 + 10). A magician's Greater Conjuration VII pets fired a level 37 proc while his log said 17 to 30 (the log states the loadout's lowest class), so the tab reads your pet from your last summon, never below the level that spell is cast at.
  - Slots: 4, plus MAG 3, BST 3, NEC 2, ENC, DRU, SHM 1; SHD none; 12 at most (Seen). WAR/MNK/SHM gives 5, and the check lists 5 items.
  - One item per wear slot (two ears, wrists, rings); with two, the higher AC is worn (Wiki). Pet Guide "Pet Armor". Not seen in a log.
  - Delay is fixed per pet; a hit is the fist plus ratio x 28 one hand or x 42.5 two hand (Seen). Pet Guide "Pet Damage Calculation" (patch 2026-10-13). A log, 2026-12-04: Frenzied Spirit X with Fangol +10 hits at most 231 = bonus 11 + 2 x (40 fist + 70.4).
  - Beside a two-hander the pet does not swing its off hand (Seen). A log, 2026-11-20 to 12-05: about 30,000 swings of pets holding Fangol +10, all slashes and bashes, not one fist swing. A magician's water and earth pets on Earthshaker's ladder (a two-hander), 2026-08 to 10: 82,501 main-hand swings over 113 pets, no off-hand swing.
  - Off-hand swings per main-hand swing follow the guide's Dual Wield measure (Best gear's "Use measured off-hand swings" reads the logs' instead) (Seen). A magician's air pets with two one-hand weapons, 2026-11: 0.32 (Minor Conjuration, guide 34%), 0.51 (Lesser, 50%), 0.57 (Conjuration, 58%); at Greater Conjuration rank X 0.89 (guide 69%), so rank may raise it (10,567 main-hand swings). Frenzied Spirit X with two Wu fists: 0.57 (28 main-hand swings, guide 55%).
  - With two one-hand weapons each off-hand swing is a full hit (fist + ratio x 28) (Seen). A log, 2026-12-05: Frenzied Spirit X with two Wu's Fist of Mastery +10, off-hand claws top out at 173 = bonus 11 + 2 x (40 fist + 41), the main hand's top (93 without the fist); 16 off-hand swings per 28 main-hand ones (the guide's Dual Wield 55%).
  - Every pet cleaves: about once every 4 rounds its main-hand weapon hits again, with any weapon; the off hand does not join. Hits a main-hand swing by pet kind: magician 0.21, shaman 0.25, beastlord 0.20, undead 0.20, enchanter 0.35 (Seen). A log, 2026-10-06 to 12-05: 19,589 cleave swings at the target per 78,252 main-hand swings of pets holding Fangol +10 (a shaman spirit), a cleave hit the size of a slash; with two Wu's Fist of Mastery +10 26 per about 112, top 173. A magician's log, 2026-08 to 12: elementals 0.21 (274,411 main-hand swings), warders 0.20 (31,012), undead 0.20 (9,994), animations 0.35 (8,086, 27 pets). Pet Guide: every pet is a Warrior, and Warriors get Cleave at level 5.
  - Give the Primary weapon first, or the pet will not dual wield (Wiki). Pet Guide "Dual Wielding" note.
  - CHA does nothing for a pet; INT and WIS give mana only to one that casts (Wiki). Pet Guide "Pet Equipment Stats". No score counts mana: it adds no melee damage, and how much more a pet casts with it is not measured.
  - Pet gear stays through death, logout and class changes (Seen). Pet Guide "Pet Equipment". Slots past your count turn red. A magician's log, 2026-08 to 12: at every summon and zone-in the game puts the stored items on the new pet and names each one it will not wear ("Neither you nor your pet has an eligible class to equip ...", "Your pet prefers what it already has equipped and declined ..."); a charmed pet gets them too.
  - From Kunark one pet inventory is copied to every pet (Game news). Artes page, 2026-11-24 (plans/2026-11-28-kunark/sources.md).
  - Deity items on pets (Unknown). The wiki asks the same question; such items carry a deity note.

- **Text moved off screen by the dev-text scan (2026-12-06, docs/community/audits/2026-12-06-dev-text-scan.md).** Kept
  here so nothing is lost: (1) the Spells upgrade confidence chip: "measured" means fitted to the owner's own combat
  log, "reported" a community model's tooltip captures, "inferred" that model's extrapolation; the upgrade system is
  server-side, so none of it comes from client data. (2) The Pets off-hand switch: a log measured air pets at Greater
  Conjuration X swinging the off hand 89% of rounds against the Pet Guide's 69%. (3) The Tradeskills disclaimers: no
  one has measured how often a combine fails or raises the skill in this game, so no chance, combine count or total is
  shown, and a held-materials route cannot say whether the combines held reach a step's trivial; the faction route
  forecasts nothing because the data holds no faction thresholds.

