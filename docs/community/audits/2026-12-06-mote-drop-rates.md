# Mote and fragment drop rates by difficulty (2026-12-06)

Owner, 2026-12-06, on the item window's "Dropped by" list: "would be nice to see not just times seen,
but also drop chance (times killed vs times seen). Obviously for motes of major potential and fragments
of major potential you can't get those in a +0 i don't think, so it's not fair to count kills from them.
Only count from the level, so major = +4, but could MAYBE be acquired in +3, not sure about +2. Run the
statistics on my log, my archived log, malkil's log ... See if we can identify patterns to help drive the
rules."

## Data and method

- **Owner:** archives Aug 12 to Dec 6 plus the live log, with the duplicate Aug archive dropped
  (7.7M lines). **Malkil:** `player-logs/malkil/extracted/`: two archives Aug 7 to Nov 12 plus his live
  log to Dec 5, which don't overlap (6.8M lines).
- **Zone and difficulty:** from each `You have entered X.` line. `You have entered an area where ...` is
  not a zone, as the engine's `pseudo_zone` rule also says. Difficulty is the leveling guide's
  `zoneKind` (`levelingGuide.ts`): ` N (Awakened|Adaptive|Fused|Refined)` is DN, and no suffix is D0.
  A ` - Solo` / ` - Group` zone is a Dungeon Crawl, shown here as DC-DN.
- **Kills:** every `You have slain X!` and `X has been slain by Y!` line, so group and pet kills count.
  The same mob slain in the same second counts once. This is the kills module's own counting rule.
- **Drops:** `You looted ... Mote/Fragment of ... Potential from <mob>'s corpse` (a drop event; a
  stack counts as one event, and every mote stack was 1). `from Reward Chest` is counted apart.
- **Rates** are drop events per 1,000 kills in that difficulty (all mobs), with a 95% Wilson interval.
  Scripts: `motestudy.py` and `moteanalyze.py` in the session scratchpad. They are short, so re-derive
  them from this method if they are gone.

## Headline

1. **Each difficulty has its own mote tier, one step per difficulty.** D0 Infinitesimal, D1 Minor,
   D2 Lesser, D3 plain (Mote of Potential), D4 Major. Each is about 2% of kills, and 5% for Major at
   D4. A Dungeon Crawl at the same difficulty gives the same tier at 2 to 5 times the rate.
2. **Major is a D4 drop.** 2,301 of the 2,314 open-world corpse drops (both players) were in D4, and 180 more came from D4 crawls.
   **D3 does drop it, rarely:** 11 drops, 4.3 per 1,000 kills, about a tenth of D4's 49.7. A D3
   crawl gave 11 more. **D2 is a fluke:** 1 drop in D2, and 3 in D2 crawls. **D0 never** (1 drop, in
   The Plane of Sky).
3. **Above Major (Greater, Superior, Grand, Ascendant) only drops in D4 and DC-D4.** Greater is 4.3
   per 1,000 at D4 and 15.2 in a D4 crawl. Superior is 0.6 and 4.8. Grand and Ascendant are 1 or 2
   drops each.
4. **D4 also drops every LOWER tier, at about 3 per 1,000 each, and mob level sets which.** In D4,
   mobs that con level 0-9 gave Infinitesimal and Minor, 10-19 gave Lesser and plain (Major only 3-5
   per 1,000), and 20+ gave Major at 45-99 per 1,000, rising with level. Superior first shows at level
   30+.
5. **Named mobs drop Major about twice as often as common ones** (D4: 79 and 96 per 1,000 named
   against 38 and 46 common, owner and Malkil).
6. **Fragments are rarer and mostly come from Reward Chests.** Fragment of Major Potential: 58 corpse
   drops in D4 (1.3 per 1,000) and 16 in D4 crawls, but 154 Reward Chest payouts. Infinitesimal and
   Minor fragments are D0 only (0.5 and 0.1 per 1,000), with 111 Infinitesimal from D0 Reward Chests.
7. **The two players agree** on every main-tier cell within the noise. One gap stands out: D3's plain
   mote, 30.7 against 9.4 per 1,000 (owner and Malkil). It's on few kills (1,272 and 1,277), probably
   from different D3 zones.

## Tables


**Motes per 1,000 kills, both players pooled** (95% Wilson interval; n = corpse drop events)

| Tier | D0 | D1 | D2 | D3 | D4 | DC-D0 | DC-D1 | DC-D2 | DC-D3 | DC-D4 |
|---|---|---|---|---|---|---|---|---|---|---|
| Infinitesimal | **18.9** (17.7-20.2) n=892 | **1.7** (0.7-3.9) n=5 | - | - | **2.7** (2.3-3.3) n=127 | **40.7** (28.1-58.5) n=27 | **1.6** (0.3-9.0) n=1 | - | - | - |
| Minor | **2.5** (2.1-3.0) n=118 | **23.2** (18.4-29.3) n=69 | **0.9** (0.2-3.3) n=2 | **1.2** (0.4-3.5) n=3 | **3.2** (2.7-3.7) n=146 | **9.0** (4.1-19.6) n=6 | **39.9** (27.2-58.3) n=25 | - | - | - |
| Lesser | **0.4** (0.3-0.6) n=19 | **2.7** (1.4-5.3) n=8 | **20.4** (15.3-27.2) n=45 | **3.5** (1.9-6.7) n=9 | **3.7** (3.2-4.3) n=172 | **4.5** (1.5-13.2) n=3 | **8.0** (3.4-18.6) n=5 | **57.5** (41.8-78.6) n=36 | - | - |
| plain | **0.1** (0.0-0.2) n=3 | **0.3** (0.1-1.9) n=1 | **2.7** (1.2-5.9) n=6 | **20.0** (15.3-26.2) n=51 | **4.4** (3.9-5.1) n=206 | - | - | **12.8** (6.5-25.0) n=8 | **98.1** (74.6-128.0) n=47 | **1.0** (0.3-3.5) n=2 |
| Major | **0.0** (0.0-0.1) n=1 | - | **0.5** (0.1-2.6) n=1 | **4.3** (2.4-7.7) n=11 | **49.7** (47.7-51.7) n=2301 | - | - | **4.8** (1.6-14.0) n=3 | **23.0** (12.9-40.6) n=11 | **85.7** (74.4-98.4) n=180 |
| Greater | - | - | - | **0.4** (0.1-2.2) n=1 | **4.3** (3.7-4.9) n=198 | - | - | **1.6** (0.3-9.0) n=1 | **4.2** (1.1-15.1) n=2 | **15.2** (10.8-21.4) n=32 |
| Superior | - | - | - | - | **0.6** (0.4-0.9) n=29 | - | - | **1.6** (0.3-9.0) n=1 | - | **4.8** (2.6-8.7) n=10 |
| Grand | - | - | - | - | **0.0** (0.0-0.1) n=1 | - | - | - | - | **1.0** (0.3-3.5) n=2 |
| Ascendant | - | - | - | - | - | - | - | - | - | **0.5** (0.1-2.7) n=1 |

**Fragments per 1,000 kills, both players pooled** (95% Wilson interval; n = corpse drop events)

| Tier | D0 | D1 | D2 | D3 | D4 | DC-D0 | DC-D1 | DC-D2 | DC-D3 | DC-D4 |
|---|---|---|---|---|---|---|---|---|---|---|
| Infinitesimal | **0.5** (0.3-0.7) n=23 | - | - | - | - | - | - | - | - | - |
| Minor | **0.1** (0.1-0.3) n=7 | - | - | - | - | - | - | - | - | - |
| Lesser | - | - | - | - | - | - | - | - | - | - |
| plain | - | - | - | - | - | - | - | - | - | - |
| Major | - | - | - | - | **1.3** (1.0-1.6) n=58 | - | - | - | - | **7.6** (4.7-12.3) n=16 |
| Greater | - | - | - | - | **0.2** (0.1-0.4) n=11 | - | - | - | - | **1.0** (0.3-3.5) n=2 |
| Superior | - | - | - | - | **0.0** (0.0-0.1) n=1 | - | - | - | - | **0.5** (0.1-2.7) n=1 |
| Grand | - | - | - | - | **0.0** (0.0-0.1) n=1 | - | - | - | - | - |
| Ascendant | - | - | - | - | - | - | - | - | - | - |

| Kills | 24,091 + 23,059 | 617 + 2,355 | 877 + 1,329 | 1,272 + 1,277 | 21,484 + 24,824 | 332 + 332 | 327 + 299 | 321 + 305 | 236 + 243 | 1,084 + 1,017 |


**Main tier per difficulty, each player** (per 1,000 kills, owner / Malkil): D0 Infinitesimal 15.4 / 22.6;
D1 Minor 21.1 / 23.8; D2 Lesser 26.2 / 16.6; D3 plain 30.7 / 9.4; D4 Major 44.6 / 54.1; DC-D1 Minor
52.0 / 26.8; DC-D2 Lesser 53.0 / 62.3; DC-D3 plain 118.6 / 78.2; DC-D4 Major 91.3 / 79.6.

**D4 by mob level** (per 1,000 kills of mobs with a /con in D4; owner, Malkil within the same shape):

| Level | Kills | Infinitesimal | Minor | Lesser | plain | Major | Greater | Superior |
|---|---|---|---|---|---|---|---|---|
| 0-9 | 1,957 | 18.9 | 17.9 | 2.0 | 0 | 0.5 | 0 | 0 |
| 10-19 | 2,049 | 0 | 2.4 | 12.2 | 20.5 | 5.4 | 0 | 0 |
| 20-29 | 3,898 | 0 | 0 | 0.8 | 1.8 | 63.6 | 1.8 | 0 |
| 30-39 | 2,432 | 0 | 0 | 0 | 0 | 44.8 | 4.1 | 0.4 |
| 40-49 | 819 | 0 | 0 | 0 | 0 | 63.5 | 4.9 | 1.2 |
| 50-59 | 1,548 | 0 | 0 | 0 | 0 | 88.5 | 9.0 | 0.6 |

D0 shows the same level effect inside its own tier: Infinitesimal climbs from 4.6 per 1,000 at level
10-19 to 42.9 at 50-59 (owner), and 54.6 to 83.7 at 50-69 (Malkil).

**Reward Chest payouts** (owner / Malkil, by difficulty): Infinitesimal mote D0 27 / 28, D4 4 / 20;
Major mote D4 13 / 17; Greater mote D4 4 / 4; Infinitesimal fragment D0 43 / 68; Major fragment D4
43 / 111.

## Ordinary items: "times killed vs times seen" holds as is

Ordinary items drop at every difficulty, so the denominator is all kills of that mob. The two players
agree closely:
- Bone Chips from a decaying skeleton: 47% (479 / 1,013) and 47% (1,015 / 2,180).
- Spiderling Silk from a spiderling: 46% and 46%.
- Phosphorous Powder from a zol ghoul knight: 68% and 73%.

Counting only the difficulties where the item dropped changes nothing for these, because they drop
everywhere.

## The rule the app uses (shared/moteDropTiers.ts)

Owner, 2026-12-06 (U1): "lets leave D2 out, and focus in same level, because it's a super small chance from
lower, so MAJOR = D4, infinitesimal = D0, etc right?"

1. **Each tier counts at its own difficulty only**, open world plus a Dungeon Crawl at that difficulty:
   Infinitesimal D0, Minor D1, Lesser D2, plain D3, Major D4, and Greater, Superior, Grand, Ascendant
   (and the never-seen Infinite) D4. Fragments follow the same rule by tier name.
2. **Both sides of the chance**, drops and kills, count only there. A stray drop a tier away (Major at
   D3, 4.3 per 1,000; the one D0 Major in The Plane of Sky) is left out together with its kills, so a
   chance is never inflated by kills where the tier almost never drops.
3. **Group kills count** (owner, 2026-12-06, U2: "every group member has their complete own loot
   table"): a groupmate's kill is a full roll for the player, so K is every kill the kills module saw.

The first build (same day) counted every difficulty that passed 3 drops and 0.5 per 1,000 kills, plus
any difficulty where the mob itself dropped the tier; the owner's rule above replaced it.
Known gap: Fragment of Minor Potential was seen only at D0 (2 drops, 0.1 per 1,000), so its D1 chance
shows nothing until one drops at D1.

## Doubtful, or not settled by these logs

- **Major in D2:** 1 open-world drop plus 3 in D2 crawls. Too few to say whether D2 can roll Major or
  whether these were mislabelled zones. Left out by the owner's rule (U1).
- **D3's plain mote rate differs** between the players (30.7 against 9.4 per 1,000).
- **Mob level inside D4** decides the tier (finding 4), but the app's per-mob drop chance needs no
  level rule: a mob that drops Major is a mob of the right level.
- **Group kills:** settled by the owner (U2): "every group member has their complete own loot table",
  so a groupmate's kill counts as a full roll.
