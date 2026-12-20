# DATA_REFRESH.md history

Dated record moved out of docs/community/agent/DATA_REFRESH.md on 2026-12-15 (owner: history is not for agents to read in normal work). The rules these produced stay in DATA_REFRESH.md.

## Every page, whatever its template: the first all-pages run (2026-10-29)

- Measured offline (2026-10-29; the 2026-10-28 pack's `wikiEntities.titles` and the main clone's
  caches): the pack lists 26,607 ns0 titles, 4,148 of them our cached redirects, so ~22.5k
  articles. We hold the text of 23,400 pages (item cache 19,158 incl. indirect embedders, mob
  cache 2,500, spells 1,214, quests 295, drop groups 199, classes 6, rendered only 28; 1,527 of them
  are not in the pack's list). Never read: ~745 (a few are pack zones, items, NPCs; most are guides,
  factions, lists). Cost of the first `--all-pages`: ~45 listing requests (~22.5k / 500) plus ~15
  content requests (~745 / 50) on top of the normal delta, about a minute at 1 a second. The index
  from today's caches alone is 488 pages (~31 KB); after the run ~1.2k.
- Delta procedure, step 3, as it read then: "The first run after 2026-10-29 also passes `--all-pages`
  (previous section); `--dry-run --all-pages` lists nothing and states the cost."

## The wiki's GitHub data pack, before a delta: the first compare (2026-10-23)

- First run (2026-10-23, pack 00:25Z, our data 11:30Z): nothing behind; items 31 listed-not-kept,
  353 ours-only, 30 field disagreements (`FINGERS` for `FINGER`, `Type: Shield` in our slot, wiki
  typos `SECONDAY`, `RND`); mobs 44 ours-only, 539 disagreements, mostly our raw zone prose
  (`East Cabilis, also in Chardok?`) and placement (`Erudin Palace` against `Erudin`).
- Withdrawn 2026-10-25: "No pack age stands in for the delta; the 2026-10-23 five-hour rule is
  withdrawn."

## The wiki's GitHub data pack, before a delta: the import ruling (2026-11-28)

- The pack IS imported, under rules (owner, 2026-11-28, replacing "never import the pack's fields"):
  "pull in all data, it's the official wiki tool and cache, but the thing to be careful on. It has a
  date it was created and stored. We need to make sure we don't REVERT changes to that EOZ cache, if
  we do a delta scrape, the delta scrape should be applied AFTER the eye of zom stuff in case he
  doesn't have those changes yet right? And yes, if we can parse the data better our rules win. Just
  be careful we don't get WORSE data. So do some analysis on page update date vs his cached data in
  the tool before we go 100% with it." The analysis: `../audits/2026-11-28-eoz-pack-import.md`.
- Revisions: "A listed page with no recorded revision holds the pack's (measured: none of 19,198 had
  a pack revision above the lowest one the indexes hold)."

## The wiki's GitHub data pack, before a delta: pack fields on newer pages (2026-12-14)

- Still stated (2026-12-14): "Before, such a page lost them until the next pack (that delta: 16
  classes, 4 raid zones, 2 category zones)."

## Delta procedure: run notes (2026-10-18 to 2026-10-23)

- The script's reach: "A 3-week window was ~1,200 pages in ~25 batched requests."
- New quest pages (since 2026-10-23): "Before it, the delta never added a quest page, so the Lake
  Nerius quests (written after the 2026-10-18 scrape) were missing."
- mobs.json `factionAmounts` (2026-10-20): "the first delta after it kept it 1:1 with `factions` on
  every record."
- Mob redirects: "First real run 2026-10-21 (owner, "yes P3a"): 19 requests, 4,485 redirects, 517 on
  464 mob pages, committed on the full list matched the delta-kept otherNames byte for byte."

## Delta procedure: new fields and parser fixes re-derived (2026-11-09 to 2026-12-07)

A new field from an existing parser, after `commonDrops` (2026-10-19):

  Done again 2026-11-09 for `relatedQuests` (the page's `related_quests` links): all
  8,098 records reproduced exactly, 2,372 gained the field, appended last in the record; the delta
  folds it from the parser like every other field. And 2026-11-10 for `sells` (a merchant page's
  `{{:Item}}` titles under `|items_sold`): all 8,098 reproduced, 1,009 merchant records gained it.
  And 2026-12-07 for items.json `soldBy` (an item page's `|soldby` rows, src/main/itemSoldByParse.ts):
  all 11,750 pages reproduced, 1,272 gained it (12,902 rows), inserted after the record's last parser
  field; items.json grew 9.05 to 10.04 MB.

A parser fix to an existing item field, after `|playercrafted` (2026-12-04):

  Done again 2026-12-07 for an ingredient's source after a parenthetical (`[[Platemail Helm]] (Med) -
  Bought`, itemCraftParse.ts): 19,369 cached page copies re-parsed, 7 differ, all in `craftedBy`; all 7
  records reproduced by the old parse, each gains one ingredient's `sources` and nothing else.

## One release-prep branch: before, and the proof (2026-12-15)

- Before: "Before a release the delta, its quest review, the guides pull and the developer's route
  each took their own branch, merge and (for the delta) gate, and then the trunk was gated in full
  again. They can all ride the delta's branch and be gated ONCE, on its tip, so the merge itself
  carries the gate:"
- Step 5's proof: "Measured 2026-12-15 in a scratch repo: merge tree = tip tree; `release-gate.sh` on
  the merge commit, nothing run."

## The delta gate's worktree: one worktree per run (2026-12-14 to 2026-12-15)

It made a new `gate-<sha>` worktree per run before, and eslint names
its cache file by the hash of the working directory (`node_modules/.cache/eslint/.cache_<hash>`,
checked by mtime): every run linted the whole tree cold, 10.4 minutes (12-15) and 5.1 (12-14)
against about 1 on the trunk, and that load doubled the e2e wall and brought flakes.

## The quest pack: the Delete tag's size (2026-12-02)

- A page's `{{Delete}}` tag (`QuestDetail.wikiDeleted`): "2026-12-02: 17 pages, committed details
  +774 bytes, packed +542."

## The two tradeskill guides: the first pull's names and the history seed (2026-11-20 to 2026-11-28)

- The older pulls: "Seeded with `2026-11-20.json` from git history (the data file before the
  2026-11-28 accept)."
- Names: "2026-11-20: 47 in the leveling guide (`Gold jade`, `HQ cat pelt`,
  `Filleted bear/lion/mammoth/wolf`), 16 in the recipe book (`Fresh Fresh`, `Water`)."

## The two tradeskill guides: accepted pulls (2026-11-28)

- Accepted pulls, each after the diff was read:
  - 2026-11-28: `[change] sheet/Baking: 28 rows ... 77.8%`. An honest edit by the guide's author,
    read cell by cell: columns A to G (the ladder, its notes and alternates) are identical row for
    row; the author added "where to obtain" notes in column I beside the existing column H mats
    list (Baking, and new lists on Blacksmithing, Brewing, Fletching, Jewelcrafting, Pottery), and
    on Baking split the "tradeskill recipes" list into sub-recipes for cream, dairy spoon,
    filleting knife and pie tin (rows 30 to 45, columns H to J). Nothing removed: `filleting knife`
    and `pie tin` became `filleting knife  (blacksmithing)` and `pie tin  (blacksmithing)` further
    down. The 77.8% is the in-order row matcher: a row whose column I gained text counts as changed,
    and the inserted sub-recipe rows shift every later pairing. Parsed: steps, alternates, notes and
    unparsed identical on every tab; only `asides` grew (Baking 24 to 38, Blacksmithing 12 to 17,
    Brewing 0 to 4, Fletching 0 to 4, Jewelcrafting 0 to 2, Pottery 28 to 30); the recipe book
    unchanged.

## Expect new reds, and clear them: Delta reds commits (2026-12-09 to 2026-12-14)

- The owner's ruling of 2026-12-14 (a red that only moves with the wiki is rewritten, not
  re-pinned) came from this: "every delta from 12-09 to 12-14 needed a "Delta reds" commit that only
  moved numbers, e.g. City of Mist named 17, 20, 22".

## Expect new reds, and clear them: the AA page's Kunark revisions (2026-12-14 to 2026-12-15)

- The Alternate Advancement page's Kunark rewrite (rev 205653, 2026-12-14: raised tops, cost cells with a
  `<small>Ranks 1–5</small>` note, `''Ranks 1–4''` labels, placeholder rows with no cost, Unbounded ->
  Unbound Strikethrough, Planar Power and Radiant Cure added) is adopted (branch `aa-kunark-1215`; the
  hold at rev 202078 is lifted). Taken as the delta wrote it: the classes cache and `classes.json` from
  the delta's commit, then `gen-aa-table.mts` and `gen-tradeskill-aas.mts`. What a page of this shape
  needs, all in place: `rankCost` reads the cost note, `rankText` (generalAas.ts) takes off a leading
  `Ranks 1 - N` / `Rank 1` label and pads the text's lists to the row's count with `?`
  (`shared/aaRankLists.ts`, the same padding `aaOfficial.ts` gives a raised row); a placeholder row
  with no cost (Energetic Attunement, Entrap, Innate Enlightenment) is skipped, and a game row in
  `KUNARK_ROWS` stands in for it. A raise or correction the page now states retires from `aaOfficial.ts`;
  one it states only in part keeps the rest (BRANCH_NOTES, Alt. Advancement, "THE WIKI CAUGHT UP").
  `AA_SPELL_CAST_TOPS` follows a shared name's rank count, in the app and the engine's
  `combo/evidence.rs` (Divine Aura 4 since this page).
- Its next revision (rev 207093, 2026-12-15: more Kunark tops, three window timers, a Strikethrough
  placeholder with a cost and no description, `Warrior's Endurance` -> `Warriors Endurance`) is adopted
  the same way (branch `aa-207093-1215`; the delta's hold at rev 205653, commit `6fd05c935`, is lifted).
  What this shape added, all in place: `rankCost` reads one price naming its ranks (`5 each<br><small>Ranks
  1 and 3</small>` is `5/?/5/?`), `rankText` puts a later label's `Rank 4 Granted at level 55` into the
  `Requirements: Level` list (`12/30/50/55`, the sentence kept; `withRankLevel` in `aaRankLists.ts`, the
  same code as a correction's `levelAt`), and `cellText` keeps an external link's label only. A rename
  moves the keys of `aaEffectTable.ts` and `aaStats.ts`. No AA page hold is in place.

## Expect new reds, and clear them: main's corpus and the pack's icons (2026-10-25 to 2026-10-26)

- Fact pins and floors: "until 2026-10-26 they also had to hold on `main`'s".
- `bundledImages`: "the pack holds 1918 and 1920, which the wiki answers 404, so the next real run
  bundles them (only 2850 stays missing)."

## Boss portraits: P99 failures (2026-10-18 and 2026-12-15)

- On 2026-10-18 the P99 wiki's `action=parse` failed for every boss (about 35 s of retries each)
  while its image files downloaded fine; the scraper then fell back to eqlwiki for all of them.
- "A refused lookup no longer aborts the run (2026-12-15: P99's 403 on King Tranix's revision check
  ended the boss step of the delta)."

## Other scrapers: runs (2026-09-29 to 2026-12-08)

- `scrape:quests -- --offline`: "On 2026-11-20, before any parser change, its output was byte for
  byte the committed file."
- "`scrape:mobs` was run once (2026-09-29, 2,547 pages, ~2 min) by seeding `cache/mobs` from
  `cache/items` first; that seeding served 5,406 pages from the August item cache and stamped them
  as new, so a run that sets a new baseline passes `--refresh`."
- `mobs.json` spawn facts: "2026-12-08: 108 mobs with a placeholder, 143 with a respawn (kept only on
  a record that draws the spawn line), 12 with a despawn timer."

## The ETL, as the owner wants it run: the re-derive and its client audit (2026-10-10)

- "Done 2026-10-10 for every file."
- "The client audit of the 2026-10-10 catalog: 85 of 2,013 spell names are not game names, four of
  them title typos whose `|spellname` is the game's (Largo's Absonant Binding, Rapacious Subversion,
  Selo's Assonant Strane, Wind of Tishani), the rest alias pages and NPC spells; before the
  re-derive, 118."

## Whose edits a delta brought in: the evening run (2026-10-18)

- 2026-10-18 evening: the owner made the Oggok NPC pages, the portraits and Black
  Lizard Talon; the 24 item stat re-reads and the Sky weapons' `DMG Bonus` change were other editors'
  (that run's data commit, from the retired local-data-refresh, calls them all the owner's; it is
  not).

## Audits: the live log alone (2026-10-18)

- An audit of the live log alone misses them: on 2026-10-18 it said the pet rows were gone while the
  test.19 archive still served 140 of them.
