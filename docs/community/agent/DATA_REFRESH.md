# Agent notes: refreshing wiki data

How to bring the committed wiki corpus up to date. Running any of this is an owner decision
(RULES.md rule 15; WORKFLOW.md "Wiki and network"). Output lands on `main_community` through a
work branch (step 5 below).

## When

Baseline: a full fresh scrape of every wiki file on 2026-10-18 (the phase doc in `../plans/` has the
run, the checks and what was kept). From then on refreshes are the delta only (owner, 2026-10-18).
The wiki keeps about 90 days of changes, so a delta must run within 90 days of the last stamp; past
that it refuses and only a full scrape is left (next one due before about 2027-01-16).

The owner's word to run it is the trigger, and it is run then (owner, 2026-10-25). Before every
release it runs too, with the GitHub pack compare (next sections). After a game patch or zone
rework, suggest one once wiki editors have had a few days. The Gear
tab's "wiki data from <date>" caption shows the current `scrapedAt`. Before the run, tell the
owner what it touches: it folds `items.json`, `mobs.json` (with redirects as `otherNames`),
`spells.json` (with the spell title index) and `quests.json` (with the quest cache), then refreshes
every other file the changes reach (next section). It lists every changed page it read and folded
nowhere, and closes with any wiki-derived file it left stale and the command that refreshes it.

## What the delta covers (since 2026-10-18, `sources/deltaFollow.ts`)

| File | When | How |
| --- | --- | --- |
| `mobs.json` `otherNames` | a redirect page changed | folded from the read text (`sources/mobRedirects.ts`) |
| `respawns.json` | a mob page changed | rebuilt from the mob cache, zero requests; refuses if a catalog page is missing from it |
| `mobFactions.json`, `mobRaces.json` | a mob page changed | `gen-mob-factions.mts`, `gen-mob-races.mts` over the cache |
| `classes.json` | a class page changed | `scrape-classes.ts` (revid-checked) |
| `pageEra.json` | items, mobs or spells changed | `scrape-page-era.ts --fresh <changed titles>`: only batches holding a changed or new name are asked |
| `posky.json` | always | `scrape-posky.ts` through the render cache: one revid request per 50 pages, only moved pages rendered again; `--refresh` (all ~209) when the template feed (ns10) shows a change |
| `spell-overlay.json` | spells changed | `gen-engine-spell-overlay.mts` |
| `resources/wiki-images` | always; a File: page changed | the bundled copy is dropped, then `fetch-wiki-images.mts` fetches what is missing |
| `dataWeight.generated.json` | always | `gen-data-weight.mts`; under `wiki-delta.sh` once, last (after the quest pack and the second pack import) |
| `dropGroups.json` (Gaps) | a mob page or a cached group page changed | `scrape-drop-groups.ts --fresh <changed titles>`: only a page its cache lacks or the feed names |
| `bosses.json` | always | `scrape-bosses.ts`: every portrait it has is kept; only a target with none is looked up, through the render cache; a changed boss page is also named |
| `cache/files/files.json`, `mobs.json` `noImage` | always | `scrape-wiki-files.ts --fresh <changed File: titles>` (50 a request), else `--offline`; re-marks every mob whose page names no image or one the wiki lacks |
| `cache/pages/`, `src/main/data/wikiPages.json` | always | every read page no DB takes is kept raw; the index is rebuilt from the caches, zero requests (next section) |
| `questDetails.json`, `questItems.json`, `questNpcs.json` (Quests tab), `questReads.json` (engine input), `cache/quest-pack/item-where.json` | always | `build-quest-pack.mts`, zero requests ("The quest pack" below); under `wiki-delta.sh` built once, after the second pack import (the delta's `--quest-pack-after` leaves it out of the follow-ups; until 2026-12-15 it was built in both places, ~13-19 s each) |
| `src/shared/zoneKeys.json` (zones that need a key: the key, its quests or merchant, and the items its key quests link as its `pieces`) | always | `gen-zone-keys.mts` over the item cache (`--item-cache=<dir>` from a worktree), zero requests; run by `wiki-delta.sh` after the quest pack |
| `src/shared/zoneRecommended.json` (the wiki's recommended hunting level range and per-level legend marks per zone, from `Recommended Levels and ZEM List`; the ZEM number each zone page states) | always | `gen-zone-recommended.mts` over the committed page cache (the list page, pageid 4) and the item cache's zone pages (`--item-cache=<dir>` from a worktree), zero requests; run by `wiki-delta.sh` after the zone keys. Without the item cache the committed ZEM rows are kept. `tests/zoneRecommended.test.mts` goes red while the committed levels are behind the cached page |
| `src/shared/zoneLevelTable.json` (Maps > Where to level, baked: each zone's range, ZEM with its source, a dot per level step, the mob band without townsfolk, raid targets and odd levels, the raid version's bosses) | always | `gen-zone-level-table.mts` over `zoneRecommended.json`, `zemMeasured.json` and `mobs.json`, zero requests; run by `wiki-delta.sh` after the recommended levels (owner, 2026-12-09: computed at dev time, hard coded every release). `tests/zoneLevelTable.test.mts` goes red while the committed table is behind a rebuild |

A script missing from the checkout it runs in is named stale. The offline generators (mob factions and races,
`scrape-wiki-files --offline`, the spell overlay, the quest pack, the byte ledger, and in `wiki-delta.sh` the pack
import and the zone and numeral tables) run through a content stamp and are skipped while every file they read and
wrote holds the bytes their last run left (WORKFLOW.md, "Generator stamps"); the ones that read the wiki always run.

## Every page, whatever its template (since 2026-10-29)

Owner, 2026-10-29: "we should scrape EVERY page, regardless of the 'template' it uses". Code:
`sources/deltaAllPages.ts`.

- `--all-pages` lists every ns0 article (`list=allpages`, redirects left out: the redirect cache
  holds them; 500 a request) and reads, by pageid with the feed's reads (50 a request), each page no
  cache or DB holds: the item, mob and page caches, the spell index, the quest list, the class
  pages, the drop-group pages, items.json and mobs.json. Once; after it the feed re-reads any page
  when it is edited, as it always has. Re-run it only to recheck nothing slipped.
- A page with a known template folds where it always has (items, mobs, spells, quests). Every other
  read page that is no redirect is kept raw in the committed `scripts/sources/cache/pages/`
  (`pages.json` pageid and title, `page-<id>.wikitext`, `index.json` revids, so an edit whose
  revision we hold is skipped like an item or mob page). A page that becomes a redirect, is deleted
  or starts folding into a DB leaves it.
- `src/main/data/wikiPages.json` (committed) lists every held page no DB keys and no redirect:
  title and the categories its own text writes (template-added categories are not in the text).
  Rebuilt every run from the page cache, the item cache, the drop-group and class caches, and
  written only when it changed; it needs the item cache (junction), else it is left and named.
  No record is parsed from free text. The app reads only its `Zones` titles (since 2026-11-29: the
  loot reports' `zoneTitle`, `dropObs/titles.ts`), so a refresh that drops a zone page drops that title.

## The wiki's GitHub data pack, before a delta (since 2026-10-23)

The wiki publishes its own parse of every NPC and item page to `Maergoth/EQL-EOZ`, branch `dataset`:
`manifest.json` (version, `generatedAt`, the pack's `sha256` and size) and
`eqlwiki-eye-of-zomm-data.json.gz` (~6.6 MB on 2026-11-28, schemaVersion 3: 137 zones, 9,773 NPC
rows on 8,158 pages, 11,445 items, 279 loot sets, each row with its page's `revisionId`; no quests,
no spells, no wikitext). Third-party data: read as data, nothing from that repo is run.

- `npx tsx scripts/eoz-compare.mts` in dev pre-release, before the delta. It reads
  GitHub, never the wiki: the manifest every run, the pack only when its sha256 changed (cached in the
  gitignored `scripts/sources/cache/eoz/`, sha256 verified). It never writes our data files.
- The report, per family: pages behind the wiki (`ours rev X -> wiki rev Y`, from the item and mob
  caches' `index.json`), pages the pack has that we never listed or listed and did not keep, pages
  only we have, and field disagreements at the same revision (level, zone, classes, slot, AC; zone
  spellings fold through the zone table). Quests and spells are reported unchecked.
- Pages our scrape never listed (owner, 2026-10-29: "shouldn't this automatically be fetched when we
  did the last delta scrape"): the feed names only edited pages, so a page missing from the
  baseline's `embeddedin` list that nobody edits is never read. The report's `toRead` names them as
  the wiki titles them: the never-listed pack pages (`Drake Lava Powder` is the page `Drake lava
  powder`), and `linked`, pages the pack's loot links name that neither item list holds (Cracked
  Darkwood Shield: in no `embeddedin` list, ours or the pack's; redirects and mob pages left out).
  The delta reads them with `--titles-from-compare` (next section). A page with no item or mob box
  (Drake lava powder was free text) is named and kept as a page (`wikiPages.json`, next-but-one
  section), not folded, and stays in `toRead` until it is fixed on the wiki; it does not fail `--release`.
- The compare and the delta always run together, before every release and whenever the owner asks
  (owner, 2026-10-25: "wiki github pack from eoz and delta scrape should always run before a
  release"; "should run when i ask"): compare, delta, compare again (nothing behind). No pack age
  stands in for the delta. The second compare is
  `npx tsx scripts/eoz-compare.mts --release`: it exits 1 while any item or mob page is behind.
- The pack IS imported, under rules (owner, 2026-11-28: "pull in all data, it's the official wiki
  tool and cache", the delta applied AFTER it, "if we can parse the data better our rules win. Just
  be careful we don't get WORSE data"; full words: [history](../history/DATA_REFRESH.md#the-wikis-github-data-pack-before-a-delta-the-import-ruling-2026-11-28)).
  The analysis: `../audits/2026-11-28-eoz-pack-import.md`.
  Code: `scripts/eoz-import.mts` (I/O), `scripts/sources/eozImport.ts` (the rules).
  - Revisions: a pack value is taken for a page only when the pack's `revisionId` is at least the
    revision our caches record (item, mob and page indexes). A listed page with no recorded revision
    holds the pack's. A page a delta added to `batch-delta.json` before 2026-11-28 has none recorded
    (`deltaSkip.listedPages` records them from now on): taken only when our data is stamped before
    the pack. A raid row a zone page lists is checked against that zone page's revision.
  - Precedence: every field both sides state stays ours (level, zone, name, race, loc, era, classes,
    slots, stats, drops, icon, notes: the audit found ours equal or better on each, the pack's
    misreads named there). Only fields we lack are added: on mob records, last, `class` (markup off,
    `?`/`Unknown`/`Need Info` dropped), `raidZones`, `categoryZones` (only where the categories name
    a zone `zones` lacks); and `src/renderer/src/data/eqlegends/lootSets.json` (types in
    `shared/mobTypes.ts`). Not taken, the reason in the audit: descriptions (+0.9 MB bundled; our
    cache has the full text), aliases (3 new names), item notes, drop-source instance sections,
    loot-source counts, zone aliases.
  - Order: `wiki-delta.sh` runs the import before the delta, the delta lands newer edits on top (a
    re-read page's record is replaced, pack fields and all), then the import again (idempotent: it
    takes every pack field off and puts back what the rules allow), so a page the delta read at the
    pack's own revision keeps them. Each run prints "New or changed pack fields" (`class +N ~N -N`
    per field, loot sets, pages skipped as newer than the pack); the data commit carries the first
    run's lines.
  - Still stated (2026-12-14): an NPC page the delta read at a newer revision than the pack's keeps
    the pack fields its newer cached text still states (its own `|class`, a category zone it still
    carries, a raid zone while it is still in Raid Encounters and the zone is still its `|zone`);
    the import prints "of them, N keep the pack fields their newer text still states".
  - `npx tsx scripts/eoz-import.mts [--dry-run] [--data-weight]` in a tree with the item and mob
    caches (it refuses without them). Offline: the pack eoz-compare cached, no GitHub, no wiki.
    `--data-weight` re-measures the ledger when it wrote (the delta's own re-measure ran before).
  - The pack's `icons` (iconId -> PNG) were the first exception and still stand: item icons come
    from the pack first, at build time and in the app (owner 2026-10-25), PNG-checked.
- Revision indexes: `scripts/sources/cache/items/index.json` and `mobs/index.json`
  (`{ revs: { pageid: revid } }`), written by every delta for the pages it reads or proves current.
  `--seed-revs` seeds them once from the pack, only when our files are newer than the pack, marking
  the entries `seeded` (a lower bound: a later pack can at worst flag a page that is not stale).
- The delta skips a changed page whose newest revision we hold: the feed carries each edit's `sha1`
  and revid (same requests); a page is not read when its recorded revid equals the feed's, or the hex
  sha1 of our cached text equals the feed's sha1. Never a moved or logged title.

## Delta procedure

Since 2026-11-08 the whole procedure below is one script, `bash scripts/community/wiki-delta.sh`
from the main clone (the `wiki-delta` skill is its checklist): compare, dry run, work tree with the
caches junctioned in, the pack import, the delta with `--titles-from-compare`, the pack import
again, data-diff and validate-data, the data
commit with the counts, `--release` compare, `known-reds.sh` on the branch, merge from the main
tree, clean-up (`--dry-run`, `--no-dry-run`, `--no-merge`, `--push`, `--all-pages`, `--extra=`). The
steps stay here for when it stops (new reds, a stale file) and for what each one is for.
When it stops before the merge with a data commit (moved quest overrides, or `--no-merge`), it starts
the data's full gate itself since 2026-12-15 (`delta-gate.sh <data commit>`, in the background from
the main clone; its log is named next to the run's, `wiki-delta-<date>-<pid>-gate-<commit>.log`, and
ends `delta-gate: release-gate exit <N>`), and when overrides moved it runs the quest review's first
stage on the branch (`quest-review.sh prepare --recheck`, offline), so the review starts at its
readers. `--no-dry-run` skips step 1 for an unattended run (a release): the real delta reads the same
change feed and prints the same page count, so the preview only read the feed twice.

The script is `scripts/scrape-delta.mts`. It reads MediaWiki
`list=recentchanges` (articles, then File:) once from the oldest stamp and fetches only changed
pages at 1 request per second, through the creator's own parsers (output byte-compatible with the
full scrapers).

1. `npx tsx scripts/scrape-delta.mts --dry-run` from the main clone to see volume. It reads the
   wiki, so it is part of the owner's run, never a development check (WORKFLOW.md).
2. The run's work tree, which has every script and the caches: a work branch off the trunk,
   `git worktree add -b delta-<date> .claude/worktrees/delta-<date> main_community`, then junctions
   to the main clone's `node_modules`, `scripts/sources/cache/items`, `scripts/sources/cache/mobs` and
   `scripts/sources/cache/rendered` (gitignored, so the run keeps their text current where they
   live; without `rendered`, posky and bosses render ~209 pages again), and
   `scripts/sources/cache/eoz` (the compare's reports). The dev app can stay up.
3. `npx tsx scripts/eoz-import.mts` there (the pack's fields, previous section), then
   `npx tsx scripts/scrape-delta.mts --titles-from-compare` (`--spell-titles` the first
   time), then `npx tsx scripts/eoz-import.mts --data-weight` again. It folds, writes the caches back, runs the follow-ups above and re-measures the byte
   ledger. (`wiki-delta.sh` passes `--quest-pack-after`, imports without `--data-weight`, and builds the quest pack
   and the ledger once at the end.) `--titles-from-compare` reads the newest compare report's `toRead` titles by title, with
   the feed's own title reads (50 a request, usually no extra request), and folds them like an edit;
   `=<report.json>` names a report, `--extra=<Title|Title>` names pages by hand. It closes with one
   line per such title: folded, no item or mob template (kept as a page; fix it on the wiki if it
   is one), or no such page. `--all-pages` is in the previous section; `--dry-run --all-pages`
   lists nothing and states the cost.
4. `npx tsx scripts/data-diff.mts` and `npx tsx scripts/validate-data.mts`; cite the diff in the
   commits.
5. Commit every changed file on that work branch: the data files and their committed caches
   (items, mobs, lootSets, spells, quests, classes, pageEra, respawns, posky, mobFactions, mobRaces,
   dropGroups, the spell overlay, images, `scripts/sources/cache/pages/`, `wikiPages.json`) and the run's line in
   `docs/community/wiki-usage/ledger.jsonl` (its requests and bytes, printed at the end too); cite
   the ledger counts and the data-diff in the data commit.
6. Gate the work branch and compare `^✖` lines against `main_community`'s head; clear the census
   reds there (next section). Then merge into `main_community` from the main clone and gate again
   (RULES.md rule 11).
7. Remove the junctions first (`(Get-Item <wt>\node_modules).Delete()`, the same for the four cache
   junctions), then `git worktree remove --force`, then `git branch -d delta-<date>`.
- Known gap (2026-10-20 run): the quest scraper tells items by `cache/quests/item-titles.json`, a
  category listing cached once and never refreshed by the delta, so a quest linking a moved or new
  item page loses that requirement (Armor of Ro Quests lost `A Dark Cauldron`, now `Dark Cauldron`).
  Proposed: the delta adds the item pages it folds to that list and drops the ones it removes.
  The re-list scrape is dropped (2026-12-02): the quest pack resolves item names through the
  redirect cache and `items.json` records, so the gap stays only in quests.json's `requiredItems`.
- New quest pages (since 2026-10-23, `deltaQuests.ts` `namesQuestCategory`): a read page on no list
  whose own text links a category the full scrape walks (ends in Quest(s), not Quest Items) joins
  `quest-pages.json` and quests.json; unknown pages are read in the quest window too. 929 of 931 cached quest pages carry such a link; the 2 that do not are a
  `{{Simple Quest` page and a list page.
- mobs.json `factionAmounts` (2026-10-20) comes from the parser the delta folds
  with.
- The delta follows moves (reads by pageid), removes a page that was deleted, became a redirect or
  is no longer an item or mob, re-reads restores, and re-decides every key a change touches. A page
  that came back unreadable holds `scrapedAt` back and is named.
- Mob redirects after a full `scrape:mobs` (which writes records without them):
  `npx tsx scripts/scrape-mob-redirects.ts` (2026-10-18: 4,482 redirects in 19 requests, 516 on
  463 mobs). Since 2026-10-19 the list is cached at `cache/redirects/redirects.json` and
  `--offline` re-applies it at zero requests; the delta keeps it current. mobs.json now
  re-derives fully offline.
- A new field from an existing parser (2026-10-19, `commonDrops`): re-parse the cached pages with
  the fixed parser and take the field into a record only where the re-parse reproduces the record's
  other parser fields exactly; a full `scrape:mobs` would drop `otherNames` until the redirect
  cache exists. The field is appended after the record's last parser field; from then on the delta
  folds it from the parser like every other field (the runs so far: [history](../history/DATA_REFRESH.md#delta-procedure-new-fields-and-parser-fixes-re-derived-2026-11-09-to-2026-12-07)).
  For items.json it is one command since 2026-12-15 (zero requests):
  `npx tsx scripts/community/items-new-field.mts --fields <a,b> --cache <main clone>/scripts/sources/cache/items`
  (`--dry-run` counts only). It prints the pages matched, the records given the field, and the pages
  that state it whose record the cache no longer reproduces (left for the next delta). First run:
  `replaces` / `replacedBy` (37 records, 0 left), then `npm run gen:data-weight` and `scripts/data-diff.mts`.
  It serves a parser fix too (`soldBy`, 2026-12-16, 18 records): a field a record holds keeps its place, so compare
  items.json before and after record by record, then `build:quest-pack -- --item-cache=<main clone>/scripts/sources/cache/items`.
  mobs.json `commonRarity` (2026-12-15) was taken the same way by hand: `parseCommonLoot` over the cached mob pages,
  only where it reproduced `commonDrops` (220 pages, 152 given, 68 state no rarity, 0 left).
- A parser fix to an existing item field (2026-12-04, `|playercrafted`, BRANCH_NOTES "The item parser
  reads the recipes it dropped"): put the trunk's parser beside the new one for the run only (`git
  show origin/main_community:src/main/itemLookupParse.ts > src/main/__oldItemLookupParse.ts`, so its
  relative imports resolve; delete it before the gate), re-parse every page of the item cache with
  both, list each page whose parse differs in ANY field (only the fields the fix means to move may
  appear), and replace a record's moved fields only where the OLD parse reproduces the stored ones.
  Then `npm run build:quest-pack` (items.json is its input) and `npm run gen:data-weight`, and cite
  `data-diff.mts` in the data commit.

## One release-prep branch (since 2026-12-15)

Before a release the delta, its quest review, the guides pull and the developer's route all ride the
delta's branch and are gated ONCE, on its tip, so the merge itself carries the gate (why: each on its
own branch, then the trunk in full again, gated the same work twice; see
[history](../history/DATA_REFRESH.md#one-release-prep-branch-before-and-the-proof-2026-12-15)):

1. `bash scripts/community/wiki-delta.sh --no-merge --no-dry-run` from the main clone. The data
   commit lands on `delta-<date>`; the data's full gate starts in the background; with moved
   overrides the review's batches are prepared.
2. On that branch, in its worktree: the quest review (quest-review skill), the data's reds the
   background gate found (its log; "Expect new reds"), the guides pull ("The two tradeskill
   guides"; `npx tsx scripts/community/guides-pull.mts` writes only committed files) and the
   developer's route (release skill; `scripts/community/dev-route.mts` with the same `--parity`
   path as in any work tree: this tree has no `engine/target` of its own). One commit each.
3. Check the trunk has not moved since the branch was made:
   `[ "$(git rev-parse main_community)" = "$(git merge-base main_community delta-<date>)" ]`.
4. From the main clone, in the background: `bash scripts/community/delta-gate.sh --final delta-<date>`
   (it waits for the data gate if that is still running). It is `release-gate.sh` on the tip, every
   lane, in the gate's worktree, stamped by the tip's tree. Red: fix on the branch, then
   `delta-gate.sh --rerun delta-<date>` (a --final red is recorded as the last red gate, so `--rerun`
   re-runs only what the fix can have changed).
5. Green, and the trunk still where the branch left it: `git merge --no-ff delta-<date>` from the
   main clone. A `--no-ff` merge of a branch whose base is the trunk's tip has exactly the tip's
   tree, and `release-gate.sh` keys its stamp by tree (`<git common dir>/eqc-release-gate/<tree>.txt`;
   a tree already green exits 0 with "already green; nothing to run"), so the trunk's gate is that
   stamp: `bash scripts/community/release-gate.sh --status` prints it. The
   bump and the notes then carry from it as before (release-gate.sh, "The carry").
6. The trunk moved meanwhile: today's way. Merge (a conflict is resolved on the branch first,
   WORKFLOW.md "Branch work"), then the trunk's `release-gate.sh` as the release skill has it. It
   finds the tip's green stamp on an ancestor: when every change since is docs, the version or the
   notes, the carry runs typecheck, lint, the unit suite and the version specs; anything else runs
   the full gate. Nothing is skipped that the tip's gate did not run on the same inputs.

No check is dropped: the tip's gate is the same full gate on the same tree the trunk would hold.
`known-reds.sh` before the merge (the scoped gate) is part of it.

## The delta gate's worktree (since 2026-12-15)

`delta-gate.sh` gates in ONE worktree, `.claude/worktrees/delta-gate` (detached), moved to the commit
under test on every run (`checkout --detach --force`, then `git clean -fdx`, so it holds exactly a
fresh checkout of that commit). eslint names its cache file by the hash of the working directory
(`node_modules/.cache/eslint/.cache_<hash>`, checked by mtime), so a new path lints the whole tree
cold (why: a new `gate-<sha>` worktree per run did, see
[history](../history/DATA_REFRESH.md#the-delta-gates-worktree-one-worktree-per-run-2026-12-14-to-2026-12-15)). In the fixed
path the cache file is the same each run and a checkout rewrites only the files that differ, so
only they are linted again: the cache works as it does for every trunk lint. The first run in the
new path is still cold.

- Between runs it holds no junction: `node_modules`, the four wiki caches and `engine/target` (to
  `.claude/worktrees/.gate-engine-target`) are made at the start and unlinked by handle at the end,
  and nothing in it is cleaned or removed while any junction path still exists. It stays (like the
  engine target): it is the gate's, not a work tree, and shows in `git worktree list` as detached.
  `delta-gate.sh --remove` takes it down (the engine target stays).
- One run at a time: `.claude/worktrees/.delta-gate.lock` holds the running pid; a second run waits,
  a dead holder's lock is taken over.
- The last run's e2e artifacts stay in it until the next run.
- The engine binary its e2e lane builds stays, stamped, in `.gate-engine-target/release`, and is a
  donor for every other tree (`scripts/engineStamp.mts` `donorReleaseDirs`, after the main clone's):
  after the merge the trunk gate's e2e and the dev app's `ensure-engine` copy it when its stamp
  proves the same inputs, instead of compiling the engine again (WORKFLOW.md, "Engine binary reuse").

## The quest pack (since 2026-12-02)

After `npm run build:quest-pack`: the quest AI review of the new and changed quest pages, after every delta (owner, 2026-12-05; only if it cannot run does a release ship without it): the `quest-review` skill / `QUEST_REVIEW.md` (`bash scripts/community/quest-review.sh prepare`, Haiku readers, `compare`, Sonnet judges for contradictions only, `finish`); commit `scripts/sources/quest-review/` and `docs/community/ai-usage/ledger.jsonl` with the data. Cache only: the review sends the wiki nothing.

The Quests tab's data beyond `quests.json`: `src/renderer/src/data/eqlegends/questDetails.json`
(steps, say lines, faction gates, hand-ins, per quest page), `questItems.json` (where each item a
quest names comes from), `questNpcs.json` (zone, level, position of each NPC a quest names). Types:
`src/shared/quests/types.ts`. Three files because `quests.json` and `items.json` are engine inputs
and must not change shape. Audit of what they hold: `../audits/2026-12-02-quest-data.md`.
A fourth, `questReads.json`, holds the text each item a step says to read prints when right-clicked
(`scripts/sources/questReads.ts`; BRANCH_NOTES "A READ STEP TICKS ITSELF FROM THE LOG"). It IS an engine
input (`quest_reads.rs` embeds it): a refresh that changes it runs the fold crate's cargo tests.

- `npm run build:quest-pack` (`scripts/build-quest-pack.mts`, parsers `scripts/sources/quest*.ts`).
  Zero requests: it imports no network code. Deterministic: unchanged inputs write nothing.
  `--check` writes nothing and exits 1 when a file would change.
- Inputs, all committed: `quests.json`, `items.json`, `mobs.json`, `spells.json`, `wikiPages.json`,
  the quest cache (`cache/quests/`: wikitext, `index.json` revisions, `item-titles.json`), the
  redirect list, and `scripts/sources/cache/quest-pack/item-where.json`.
- `item-where.json` is an extract of the item cache: each item page's `|soldby` rows (vendor, zone,
  position; not in `items.json`) and its ground-spawn sentence. The item cache is gitignored, so the
  script re-reads the extract only where the tree has `scripts/sources/cache/items` (the delta's work
  tree, by junction; the main clone) or with `--item-cache=<dir>`; elsewhere it builds from the
  committed extract and says so. Commit the extract with the data.
- When: after anything rewrites `quests.json`, `items.json` or `mobs.json`. The delta does it
  (`sources/deltaFollow.ts`, before the byte ledger) and `wiki-delta.sh` again after the second pack
  import, which puts an NPC's `class` back on `mobs.json`. After `scrape:quests -- --offline`, a
  parser change or `eoz-import.mts` run by hand: run it by hand.
- **The owner's observations store** (since 2026-12-08, owner: "this needs to not get erased by updates to the wiki
  unless someone puts it on the wiki"): `scripts/sources/quest-observations/<pageId>.json`, what the owner saw in his own
  log that the wiki does not say (a measured time for a timed run, an EQL difference such as "answer no to are you an
  illusion?"), each entry keyed to its step by NPC, kind and item (never a line index or the wiki revision), with its
  `source` and a `retireWhen` (text, or `/regex/flags`). `build-quest-pack.mts` packs every entry whose `retireWhen` the
  cached page does not hold into the quest's `observed` (shown on the step, `shared/quests/questPageWarns.ts`
  `questAddObserved`; outside the review's hash) and prints "owner observation retired, the wiki says it now" and "owner
  observation whose step matches nothing on the page (kept)". Nothing in the delta, the pack build or the quest review
  deletes or rewrites an entry: after a delta, read those two kinds of line in the `wiki-delta.sh` output; remove a retired
  entry by hand, and re-key an unmatched one. Unlike the AI overrides (`quest-review/`, keyed to the revision, stale on
  an edit), an entry survives any page edit (`tests/questTalkRun.test.mts`). Reader: `scripts/sources/questObservations.ts`.
- `tests/questPackData.test.mts` fails while the committed files are not what the committed inputs
  build to; `validate-data.mts` checks keys, step ids, kinds and source order on the hydrated form.
- `npx tsx scripts/quest-unresolved.mts`: the item, NPC, zone and faction names the pack does not
  resolve, split (wiki gap, generic, ambiguous, spell, not an NPC, place); a Wiki Gaps list after a
  refresh. Offline, no model.
- Three forms (plan D19: readable in the repo, packed in the build), all in
  `src/shared/quests/questPackCodec.ts`:
  - **Committed**: the three files, name-based, one record a line, SLIM. A step has no `order` and
    no `id` (the loader derives them, `questStepId.ts`; an `id` stays only where the stored text
    cannot give it, a line cut at 260 characters), an item no `usedBy` (derived from the quests).
  - **Full**: the contract. `hydrateQuestPack` makes it from the committed files.
  - **Packed**: what the renderer bundle ships. `scripts/vite/questPackPlugin.ts` (in
    `electron.vite.config.ts`, renderer only) swaps each file's text for name tables and tuples as
    it is imported; the e2e bundle is built with the same config.
- Read the files through `loadQuestPack` (packed or plain) or `hydrateQuestPack` (plain). Never
  read a field off the raw JSON: it has no step ids and no `usedBy`.
- Never hand-edit a packed file, never commit one, never write one to disk: it is a build product.
  Never add compression (no zlib, no base64): the installer compresses, and a packed file must stay
  plain `JSON.parse` input.
- To add a field: the contract (`types.ts`), the builder (`scripts/sources/quest*.ts`), a slot in
  the codec tuple (`questPackDetails.ts` or `questPackItems.ts`: add the key to the known-keys set
  and a position at the tuple's END, before `extras`; never renumber a slot), a line in the small
  fixture of `tests/questPackCodec.test.mts`. Skip the codec and the field still ships (it rides in
  the tuple's `extras` slot by name), only less tightly. The round-trip test over the real files
  (`unpack(pack(x))` equals `hydrate(x)`) fails when a field is lost.
- A change to the tuples that an older build could not read bumps `v` (the loader refuses a
  version it does not know). Packed files live one build long, so a bump needs no migration.
- A parser change (`scripts/sources/quest*.ts`): run it, read the diff of the three files, commit
  them apart from the code (data and scraper code are separate commits).
- The item-title gap (Delta procedure, "Known gap") does not reach the pack's own resolution: an
  item name is an item page through `item-titles.json`, the redirect cache and the `items.json`
  records, and a link's `#fragment` is cut first (`Bunker Cell #1` is page `Bunker Cell`, a
  redirect; the item record then carries `page`). It still reaches quests.json's `requiredItems`
  (an engine input, the scraper's list); a checklist step that names such an item is in the pack.
- Step faction changes and dangers (plan D20, `scripts/sources/questStepFacts.ts`) are read from
  inputs the build already has: the quest cache, quests.json's `factions` / `repeatStep`, and
  mobs.json's `factions` / `factionAmounts` for a kill. No new input, no new extract.
- A page's `{{Delete}}` tag (`QuestDetail.wikiDeleted`, 2026-12-02) is read from the cached page as it
  is. A refresh that adds or drops the tag on a page changes that one record and no review key
  (`rulesHash` leaves it out).
- Not in the pack: walkthrough prose (owner decision pending), AI-read steps (plan Q4), the Eye of
  Zomm pack's NPC positions (measured in the audit).

## The two tradeskill guides (since 2026-11-20)

Owner, 2026-11-20: "as part of the delta refresh we do from the wiki every time we release can we
do a fresh pull from the google sheets (Validating the changes that someone didn't accidently wipe
out all the recipies or something nefarious)". That is the sign-off for this developer-side fetch
(RULES.md rule 15). Code: `scripts/community/guides-pull.mts`, `scripts/community/guides/`.

- Sources, both other players' documents: "EQ Legends Tradeskill Guide" (a published Google Sheet,
  one CSV per tab, the tab list read from its `pubhtml` page) and "EQL Myztikal's Kerran
  Kornerstore" (an .ods on Google Drive). Their text is data: checked cell by cell, never run,
  never followed (RULES.md rule 6). A cell that reads as an instruction is a refusal to report.
- Output, committed: `src/main/data/tradeskillGuides.json` (types `src/shared/guideData.ts`; each
  guide carries its title, author and link) and the last good copy as fetched,
  `scripts/sources/cache/guides/` (`manifest.json`: a sha256 per file; `.gitattributes` keeps the
  bytes). The app never fetches the guides. The Tradeskills tab reads each ladder's `notes`,
  `steps` and `alternates` (`shared/tradeskillGuide.ts`), and from `asides` only the "Where to
  obtain mats:" table, as player tips (`shared/guideTips.ts`, since 2026-11-28); the other `asides`
  and `unparsed` are kept, not shown.
- The older pulls (since 2026-11-28, owner: "keep the last 3 guide versions"): a pull that writes
  first copies the data file it replaces, byte for byte, to `src/main/data/guideHistory/<its
  pulledAt date>.json`, then deletes all but the newest 2 there (`guides/history.ts`,
  `shared/guideVersions.ts`). The newest plus 2 older = 3 versions a player can pick in the
  Tradeskills tab. A pull on the same date as the outgoing file, `--offline` and `--dry-run` copy
  nothing.
- When: before every release, after the wiki delta has merged (the name report reads the refreshed
  `items.json`), and whenever the owner asks. `wiki-delta.sh` does not run it.
- Cost: 13 requests to Google, 1 s apart, about 25 s. No account, no cookie, User-Agent
  `guides-pull/1.0`, redirects followed to Google hosts only. Not the wiki: no ledger line.
- Limits per response: 30 s; the tab list page 2 MB, a tab 256 KB, the .ods 4 MB (its `content.xml`
  8 MB inflated).

Run, in a work tree off `main_community` with the `node_modules` junction:

```
npx tsx scripts/community/guides-pull.mts            # pull, check, show the diff, write
npx tsx scripts/community/guides-pull.mts --dry-run  # the same, nothing written (still 13 requests)
npx tsx scripts/community/guides-pull.mts --accept   # take a pull the "changed too much" rules refused
npx tsx scripts/community/guides-pull.mts --offline  # 0 requests: the data file again from the last good copy
```

- Exit 0, "Byte for byte the last good copy": nothing written, nothing to commit. The copy keeps the
  date it was fetched (`pulledAt`).
- Exit 0, "Written": read `git diff`. Commit the paths by name
  (`git add scripts/sources/cache/guides src/main/data/tradeskillGuides.json src/main/data/guideHistory`;
  the script prints "Kept the replaced pull as ..." and any "Deleted ..." line, and the folder
  takes both the new file and the deletion) as one data commit with the script's per-tab counts
  in the message; `node --import tsx --test
  tests/guides*.test.mts`; then merge like any data change (RULES.md rule 11).
- Exit 1, "REFUSED": nothing was written and the last good copy is untouched. The release goes on
  with the last good copy. Give the owner the refusal lines and the diff.

What refuses a pull (`scripts/community/guides/rules.ts` holds the numbers):

| Kind | Rule | `--accept` |
| --- | --- | --- |
| `response` | not CSV (an HTML sign-in or error page), not a zip, not a spreadsheet, no `content.xml`, empty, over its size or time limit, HTTP status not 200, a redirect off Google | never |
| `content` | a cell over 400 characters; a URL (`http`, `www.`, `://`, a bare `.com/.net/.org/.gg/.io` host); HTML, entities or wiki/markdown markup; a control, zero-width or direction character (tab and line break included); a formula (leading `=`, or `+ - @` before a function call or a DDE pipe; any .ods cell with `table:formula`); an .ods hyperlink; text addressed to an agent | never |
| `layout` | a tradeskill tab with no `Leveling:` row; a step with no item; Welcome with no `Name:` row; a recipe table without its two header rows; two tabs for one tradeskill | never: the parser needs the change |
| `change` | a tab or table gone, or a new one; more than 10% of a tab's data rows removed; more than 30% of a tab's rows added, removed or rewritten; ladder steps or recipes down more than 10% in all; no last good copy | yes, after the owner has read the diff |

- A data row is a row with text. Rows are matched in order; between two matched rows, removed and
  added rows pair up as "changed", the surplus is "removed" or "added". Shares are of the last good
  copy's row count. The 400 cap: the longest cell on 2026-11-20 is 227 characters.
- A `change` share can read high for an honest edit: the in-order row matcher counts a row whose
  cell gained text as changed, and inserted rows shift every later pairing. Read the diff cell by
  cell before `--accept` (accepted pulls and why: [history](../history/DATA_REFRESH.md#the-two-tradeskill-guides-accepted-pulls-2026-11-28)).
- `--accept` fetches again and lifts `change` refusals only. A new tab that names a tradeskill joins
  the data; any other new tab is kept in the last good copy and checked, nothing more.
- Names: item and material names `items.json` does not hold (name, page, `otherNames`, folded for
  case and spaces) are listed, never refused. A spelling on the app's reviewed alias table (`GUIDE_NAME_ALIASES`, shared/tradeskillGuide.ts) counts
  as held when items.json holds its item (2026-12-05: Feir'dal fletching kit, Halas 10 lb Meat Pie,
  Bundled Steel Arrowshafts).
- Kept as written, not guessed: side tables beside a ladder (`asides`, with the column letter), rows
  no rule places (`unparsed`), a name cell that is more than name, count and remark (`text`), a
  merchant cell with no loc (`sourceText`). The recipe book's credit line is taken out of the
  tables and kept as `credit`.
- A parser change: `--offline`, commit the data file with it. `tests/guidesPull.test.mts` fails when
  the committed file is not what the committed copy parses to.
- Tests read `tests/fixtures/guides/`, a frozen copy of the 2026-11-20 pull (its `pubhtml.html` is
  only the page's title and tab entries). A pull never changes the fixtures.
- Traps: a file under `scripts/sources/cache/guides/` edited by hand fails its hash (restore it from
  git). The data file is 75 KB (2026-11-28); at 100,000 bytes `tests/dataWeight.test.mts` wants
  `npm run gen:data-weight` committed with it. The ledger walks `src/main/data` only, not
  `guideHistory/`; each older pull is its own lazy chunk in main (read only when picked), so it adds
  no startup parse. Three versions add about 25 KB gzip to the installer (measured 2026-11-28: the
  file is 75 KB raw, 12 KB gzip; the 2026-11-20 pull is 72 KB, a 54 KB chunk built).
- A parser change rewrites only the newest file (`--offline`); the older pulls keep their day's
  parse. Keep the shape readable by the same code, or regenerate a history file from its own
  snapshot in git (`git show <commit>:scripts/sources/cache/guides/...` into a scratch folder, then
  `--offline --root <scratch checkout>`).

## Expect new reds, and clear them

New wiki content turns the census tests red. Each failing test names its tokens.

- **A red that only moves with the wiki is rewritten, not re-pinned** (owner, 2026-12-14: release
  time spent on tests tightly coupled to live data; why: [history](../history/DATA_REFRESH.md#expect-new-reds-and-clear-them-delta-reds-commits-2026-12-09-to-2026-12-14)). A count, name
  or list asserted against the live committed data becomes a floor (`>=`) where the intent is
  "coverage did not drop", a property over every matching row where it is "each X is Y", or a
  value the test computes from the data by an independent route. A comment names the intent kept.
  Exact pins stay on fixtures (`tests/fixtures`) and wherever an exact value is what catches a bug.
  The parser tests' named quest pages are frozen copies in `tests/fixtures/wiki/quests` (2026-12-14,
  `eol=lf`), and crawlMark's City of Mist catalog in `tests/fixtures/dc-mark-city-of-mist.catalog.json`:
  never re-copy them from the cache to clear a red; a red there is the reader, not the wiki.
  A red that shows a real bug (wiki text read wrong, data lost by the import, a crash) gets a code
  fix and a test. An ambiguous one stays exact and goes to the owner.
- **Moved quest overrides go first.** When the delta moves a page that holds a quest override,
  `wiki-delta.sh` stops before its gate (since 2026-12-14): the quest review runs on the delta
  branch, then `known-reds.sh` once. Meanwhile `scripts/community/delta-gate.sh <data commit>`
  (started by the script since 2026-12-15) runs every lane (unit, cargo, e2e) on the data commit in
  the gate's own worktree ("The delta gate's worktree", below), so the data's other reds are cleared
  alongside the review instead of after it. Gating first only rediscovers the override's quest tests
  as reds (2026-12-14, 40 of 47).
- An Alternate Advancement page revision is taken as the delta wrote it: the classes cache and
  `classes.json` from the delta's commit, then `gen-aa-table.mts` and `gen-tradeskill-aas.mts` (the
  Kunark rewrite, revs 205653 and 207093: [history](../history/DATA_REFRESH.md#expect-new-reds-and-clear-them-the-aa-pages-kunark-revisions-2026-12-14-to-2026-12-15)).
  What the page's shapes need, all in place: `rankCost` reads the cost note (`<small>Ranks 1–5</small>`)
  and one price naming its ranks (`5 each<br><small>Ranks 1 and 3</small>` is `5/?/5/?`); `rankText`
  (generalAas.ts) takes off a leading `Ranks 1 - N` / `Rank 1` label, pads the text's lists to the
  row's count with `?` (`shared/aaRankLists.ts`, the same padding `aaOfficial.ts` gives a raised row)
  and puts a later label's `Rank 4 Granted at level 55` into the `Requirements: Level` list
  (`12/30/50/55`, the sentence kept; `withRankLevel` in `aaRankLists.ts`, the same code as a
  correction's `levelAt`); `cellText` keeps an external link's label only; a placeholder row with no
  cost (Energetic Attunement, Entrap, Innate Enlightenment) is skipped, and a game row in
  `KUNARK_ROWS` stands in for it. A raise or correction the page now states retires from
  `aaOfficial.ts`; one it states only in part keeps the rest (BRANCH_NOTES, Alt. Advancement, "THE
  WIKI CAUGHT UP"). `AA_SPELL_CAST_TOPS` follows a shared name's rank count, in the app and the
  engine's `combo/evidence.rs`. A rename moves the keys of `aaEffectTable.ts` and `aaStats.ts`. No
  AA page hold is in place.

- `itemsResearch.json`'s instrument table is pinned both ways against the corpus: a page that stops
  stating an instrument loses its entry in the data's work branch (2026-10-21: Unfinished Lute
  Neck, 47 to 46). Its size floor is 90% of 46 since 2026-10-29 and does not move with it.
- Corpus counts (spells, classes, categories, posky joins) are floors since 2026-10-29
  (`tests/corpusFloor.mts`): a delta that adds or drops a page or two no longer turns them red.

- gearIndex family ("slots/classes/sockets/tiers tokens are canonical", "class/slot table covers
  the corpus", "unindexed stat keys are exactly the five", `eraFromTag` token-for-token, layer-3
  census): add the new tokens to the hand-authored normalization/era tables they point at.
- A case or punctuation variant is folded in the test, not reported (WORKFLOW.md, wiki tokens).
- A real wiki typo: give the owner the page link, the exact current text and the exact
  replacement; the owner edits the wiki; a second delta run (seconds) reads it back.
- Fact pins and floors move in the data's work branch, and so do census tests that compared raw
  spellings or required a key the wiki dropped (written to hold on the refreshed corpus).
- `bundledImages` ("every item icon in the bundle"):
  `npx tsx scripts/fetch-wiki-images.mts --seed "$APPDATA/everquest-companion-dev/image-cache"`
  first (its `--dry-run` still copies seeded files), then the real run. Since 2026-10-25 a missing item icon comes from the GitHub pack first, then the wiki.
- Boss portraits are shrunk by the same script, after its fetch (since 2026-11-28, owner: "Smaller
  boss pictures is fine"): JPEG, at most 480 px wide, `scripts/sources/portraitShrink.ts` through
  Electron's own codec (no new dependency). `--offline` sends no request at all (no data pack, no
  wiki) and only shrinks and re-lists what is on disk; `tests/portraitShrink.test.mts` fails when
  a PNG or full-size portrait is shipped again.
- A top-up is not finished until those reds are cleared (BRANCHES.md, known reds).

## Plane of Sky quests (posky.json)

`npm run scrape:posky` reads the rendered `Plane of Sky` page plus one request per item/reward page
(~209). Since 2026-10-18 the renderings are cached by revid (`sources/renderCache.ts`, gitignored
`cache/rendered/<site>/`): a run asks one `rvprop=ids` request per 50 pages and renders only moved
pages; `--offline` sends nothing, `--refresh` renders all (a template changed: the Itempage template
adds `DMG Bonus` itself). A checkout without the cache renders all once. Since 2026-10-17 every scraper sends through `scripts/sources/wikiApi.ts` (1 s apart, maxlag,
retries 429/5xx); posky names pages that ended without stats, and refuses to write when any class
yields no quests.
A posky rescrape trips two audits by design: rows in `skyQuestRewards.ts` the wiki has caught up to
must be deleted, and `achievementInference` needs every reward to match the game's achievements
file.

## Boss portraits

- If either wiki has an image of a boss, use it (owner, 2026-10-18). Since 2026-10-18 scrape-bosses
  keeps every portrait bosses.json has and looks up only a target with none, so a run cannot lose a
  hand-picked one; the delta runs it every time and names changed boss pages for a look. eqlwiki and P99 both name NPC
  portraits `Npc_*`; scrape-bosses prefers those over the page's first image (a map, for Phinigel).
- Compare a run's `bosses.json` with the committed one before landing it (why: a P99 outage once
  moved every boss to eqlwiki's pick, see [history](../history/DATA_REFRESH.md#boss-portraits-p99-failures-2026-10-18-and-2026-12-15)).
- A refused lookup does not abort the run (why: P99's 403 on one boss once ended the delta's boss
  step, same history). The wiki that refuses or fails is named in one `!` line and not
  asked again that run; its cached renders still serve and a held portrait is kept
  (`untilRefused`). On eqlwiki the fallback pick skips loot icons, `Map_Icon` (Faydedar's page had
  only the 12px marker), `WarningIcon` and `.svg`. New portraits must be bundled the same run:
  `fetch-wiki-images.mts` (the delta's next step), else `tests/bundledImages.test.mts` goes red.

## Where the caches are (after the 2026-10-18 re-baseline)

- The fresh item and mob caches (gitignored) are in the main clone's `scripts/sources/cache/{items,mobs}`;
  a delta run there keeps their text current. The pre-baseline copies are archived at
  `.claude/worktrees/cache-backup-2026-10-18-items-mobs.tar.gz`.
- Spell, quest, class and era-verdict caches are committed.

## Other scrapers

`npm run scrape:quests|bosses|spells|page-era|mobs|classes` run only on the owner's word. A real `scrape:spells` refuses to write when the wiki lists no spell pages or under half the catalog (an error body or an outage); `--allow-shrink` overrides after a look.
`npm run scrape:classes -- --offline` (since 2026-10-17) re-derives `classes.json` from the committed
cache with zero requests and keeps `scrapedAt`.
`npm run scrape:quests -- --offline` (since 2026-11-20) does the same for `quests.json`: every page of the committed
`cache/quests/quest-pages.json` re-parsed, `scrapedAt` and `source` kept, no ledger line. It refuses when a list or a
page is missing from the cache, and with `--refresh`.
- A quest parser change (`sources/questPage.ts`): run it, read the field-by-field diff (only the fields the change
  means to move), commit `quests.json` with the parser. `tests/scrapeQuests.test.mts` fails while the committed file is
  not what the committed cache parses to. The delta folds a changed page through the same `buildCatalog`, so a new
  field needs nothing in `deltaQuests.ts` (`tests/scrapeDeltaFolds.test.mts` folds one with faction lines).
`scrape:spells`, `scrape:classes` and (since 2026-10-10) `scrape:quests` are
revid-checked: one request per 50 titles, then content only for pages whose revision moved, so a
rerun is cheap; the quest scraper's first run builds its index (~38 requests). A `scrape:mobs` run
that sets a new baseline passes `--refresh` (why: seeding `cache/mobs` from `cache/items` once
stamped 5,406 old pages as new, see [history](../history/DATA_REFRESH.md#other-scrapers-runs-2026-09-29-to-2026-12-08)).

A parser fix reaches the shipped data only when the data is re-derived. Every wiki-derived file re-derives from the caches with zero requests:
items, mobs, quests, `mobFactions.json`, `mobRaces.json`, `spellLines.json`, respawns, and since
2026-10-10 spells (`npm run scrape:spells -- --offline`, which needs the page titles a real run
records in `cache/spells/index.json`; the spell name is the page title, `Healing Water`, not the
page's copy-pasted `|spellname = Greater Healing`). After a spell re-derive, the name corrections
in `spellCorrectionsList.ts` and `engine/crates/eqlog/data/spell-overlay.json`
(`npm run gen:engine-spell-overlay`) follow in the same change.
A spell re-derive or a delta that moves an AC effect line turns `tests/spellAcUnits.test.mts` red (a stale row);
re-run `node --import tsx scripts/community/gen-spell-ac-units.mts "<EQ install>/spells_us.txt"` in the same change
(BRANCH_NOTES "Spell AC lines in the game window's numbers").
`src/shared/succorPoints.json` (succor points, fork #42) is regenerated by `wiki-delta.sh` after every delta:
`gen-succor-points.mts` (stamped) over the zone pages in the page cache AND the item cache, and the Travel Guide's
"Evacuate Locations" table (page cache), then `gen-succor-points.mts --check`, which stops the run when the committed
file is not what the caches give. The delta itself already re-reads any edited page (the Travel Guide in the page cache,
a zone page in either cache) through the change feed. The run prints the zones whose point changed (`+`, `-`, `~`) and
every entry left out; read them in the log. By hand (a checkout with the item cache, or `--item-cache=<dir>` from a
worktree): `node --import tsx scripts/community/gen-succor-points.mts --maps "<EQ install>/maps"`. Without the item cache
the points it gave are kept as committed. `tests/succor.test.mts` is red while the committed file is behind the caches.
No manual overrides: a point found in game goes on the wiki (BRANCH_NOTES "Maps", SUCCOR POINTS).

`mobs.json` spawn facts (`placeholders`, `respawn`, `despawn`; since 2026-12-08, owner on Brother
Balatin: "why doesn't our info say there is a Placeholder?"): the delta writes them through
`parseMobPage` (`sources/mobSpawnFacts.ts`). After a change to that parser, re-derive them alone with
`npx tsx scripts/gen-mob-spawn.mts <main clone>/scripts/sources/cache/items <main clone>/scripts/sources/cache/mobs`
(zero requests; only the three keys move; a record whose cached page gives other spawn points is kept
and counted), then `npm run gen:data-weight`. A `respawn` is kept only on a record that draws the
spawn line.

The General AAs table (since 2026-11-20): `npx tsx scripts/gen-tradeskill-aas.mts` writes
`src/shared/tradeskillAaTable.generated.ts`, the table the Tradeskills section reads (name, ranks,
cost and description of every row) and the Tradeskills page's line that links to the AA page. It
only parses: the cached `Alternate Advancement` page (`cache/classes/`) and the cached `Tradeskills`
page (`cache/pages/`, found by title in `pages.json`), zero requests on every run, no date in the
file, so a run over unchanged caches changes nothing.
- The delta does NOT run it (`sources/deltaFollow.ts` has no entry for it). After a delta or a
  class scrape that changed either cached page, `tests/tradeskillAaTable.test.mts` fails until the
  script is run and the file is committed with the data. A row the parser could not read is
  printed by the script and fails the same test: fix the parser (`sources/generalAas.ts`), never
  the file.
- It keeps every row of the General table and picks none: which rows bear on a tradeskill is
  `src/shared/tradeskillAa.ts`. `tests/tradeskillAa.test.mts` holds today's eleven as present, so a
  row the wiki removes or renames turns that test red for a look.
- `classes.json` `aas` is a different read of the same page (group, classes, levels, cast) and
  lacks the rows the wiki writes one cell per line; the two files are not kept in step.

## The ETL, as the owner wants it run (2026-10-10)

1. **Extract**: a real run fetches changed pages into the committed caches. Owner's word, 1 req/s.
   Run the delta where `scripts/sources/cache/{items,mobs}` exist (junction the main clone's into a
   worktree first): the 2026-10-10 run tree had neither, so its item and mob text was never kept
   and those files could not be re-parsed later; only its parsed output survives. After a top-up,
   `npm run fetch:images` (one request per missing icon; 41 on 2026-10-10) and, for new spell
   names, `scrape-page-era-spells.mts`. `mobFactions.json`/`mobRaces.json` read the mob CACHE,
   so a mob page the wiki renamed (`a dwarven merc`, `Cazic-Thule (God)`) misses its faction and
   race rows until the next mob scrape refreshes that cache.
2. **Transform**: the parsers, run offline over the caches. A parser fix means a re-parse, never a
   hand edit of a data file.
3. **Compare against what is known** before a data commit: `npx tsx scripts/data-diff.mts` (what
   changed, record by record; cite it in the commit) and `npx tsx scripts/validate-data.mts`.
   The wiki is the only source for scraping; the owner's log is the truth for what the game
   prints; the game's own files (`spells_us.txt`) may be parsed ONCE, at dev time, to find wiki
   errors (`validate-data --client-spells <path>`), and nothing in the app or a scraper reads them.
   A wiki title the client has never heard of is fixed on the wiki, or named in
   `spellCorrectionsList.ts` with evidence; the scraper does not guess.
4. **Load**: the data commit on a work branch off `main_community`, gated, then merged.

A spell re-derive leaves its new or renamed names without an era verdict (`spellEra` tests go
red). `npx tsx scripts/scrape-page-era-spells.mts` asks the era endpoint for only those names, one
request per 450, and merges them into `pageEra.json`; `--dry-run` names them and sends nothing.
A full `scrape:page-era` would re-ask every batch the new names shift (about twenty requests).

To re-derive `items.json`/`mobs.json` offline without undoing
later top-ups, replace a record only where the pre-fix parser reproduces it exactly from the
cached page; keep it otherwise (its page changed after the cache). Rulings from that review:
a faction bullet stating `(-0)` is a listed hit of unstated size and the mob stays in
`mobFactions.json` (a faction the page lists is shown); a quest's minimum level comes only from a
`Minimum Level` cell (a `Recommended Level` is not one); a page the wiki marks `{{Delete}}` is not
a spell; a `Song:` title prefix is decoration.

## Whose edits a delta brought in

- The owner edits eqlwiki as **Kaltinril**. Before calling a delta's changes the owner's, list them:
  `api.php?action=query&list=usercontribs&ucuser=Kaltinril&uclimit=100&ucprop=title|timestamp|comment`
  (one request; why: a data commit once called other editors' changes the owner's, see
  [history](../history/DATA_REFRESH.md#whose-edits-a-delta-brought-in-the-evening-run-2026-10-18)).
- The Itempage template renders a weapon's `DMG Bonus: N @ lvl 50` itself, after the statsblock's
  last `<br>`; scrape-posky turns every `<br>` into a line break so it keeps its own line.
- It also draws `BACKSTAB: <DMG>` for a rogue-usable `Skill: Piercing` weapon whose block states
  none (WIKI.md, Conventions). A wikitext parse adds it (`wikiDefaultBackstab`); a full offline
  `scrape:items` drops the records later deltas added (2026-11-01: 129), so take a re-parsed record
  only where it differs from the stored one by the new field alone.

## Wiki facts that matter to parsers (as of 2026-09-27)

- Pages sometimes carry an invisible left-to-right mark (U+200E) after a file name or link title;
  the wiki ignores it. Readers strip it with `stripFormatChars` and `wikiFileKey`
  (`src/shared/wikiTitle.ts`). On 2026-10-22 six cached pages carried one and two reached shipped
  data (An alligator, Vessel Spirit Companion). The owner removed An alligator's mark on the wiki
  (read back by the 2026-10-22 second delta); Vessel Spirit Companion's file is still missing from
  the wiki's file list. Not yet using the helper: `gapImages.ts`
  and `wikiPage.ts` (Gaps), `scrape-drop-groups.ts`, `questPage.ts`.

- `{{Sky Era}}` was retired: ~107 pages became `{{Classic Era}}`, ~45 have no banner. Pre-upgrade
  Sky rewards carry `{{Delete}} Replaced with X in EQL`; the app does not read that marker and the
  delta never drops a page.
- Per-class Sky test pages became `Plane of Sky#<Class> Tests` sections, so ~340
  `questUses.page` values no longer match quests.json/posky.json; `eraDerive` looks up
  `use.page ?? use.quest`, so its quest edge misses on them. The app's Sky links are built from
  posky.json and are unaffected.
- `{{Legacy of Ykesha Era}}` does not exist as a template on the wiki.
- Itempage fields: `|dropsfrom` = mobs, `|playercrafted` = how it is made, `|recipes` = what it is
  used in.
- Verifying a suspicious delta costs one request: `prop=revisions` for up to 50 titles.
- `scripts/sources/cache/quests` (and spells) wikitext caches ARE committed; mobs' is not. Quest
  facts (e.g. faction receipts) can be re-extracted with zero requests.

## Not every "the scrape broke it" is the scrape

Recommended-tab bars come from EQUIPPED items only. Check the inventory export's date and its
equipped slots before suspecting data; the remedy is equip + `/outputfile inventory`.

## In-game freshness to suggest to a player

- `/outputfile inventory`: gear, ownership, bars (the app reloads it on view open).
- `/outputfile achievements`, `/outputfile faction` (singular): achievements and factions tabs.
- `/who`: level and class detection, and group-mates' classes.
- `/pet who leader` after each zone-in: group-pet crediting (binds drop on every zone line by
  design).

## Audits

The app's Gaps tab merges the archived months with the live log, and an archive's rows are as the
version that recorded it read them (refreshed automatically once per update since 2026-10-18). An
audit of the live log alone misses them (why: one called the pet rows gone while the archive still
served them, see [history](../history/DATA_REFRESH.md#audits-the-live-log-alone-2026-10-18)). The archive lives where the app's Preferences card says
(`<EQ>/Logs/companion-archive`). `%APPDATA%/everquest-companion-dev/log-archive` is the stale
pre-2026-10-07 folder.

The whole Gaps list for a log, offline: concatenate the archived `.log.gz` and the live log into one
file named `eqlog_<Name>_<server>.all.txt` (the harness wants a slice-shaped name), then from a
`main_community` checkout's `engine/`: `GAPS_LOG=<file> GAPS_OUT=<out.json> cargo test --release -p
knowledge --test gaps_corpus -- --ignored --nocapture`. Fold against `main_community`, not `main`:
the data differs and so do the counts.

Dated, offline measurements of the data against the owner's log and the caches live in `docs/community/audits/`. The 2026-10-11 one (`2026-10-11-data-gaps.md`) is the reference for what the log names that the data lacks, what the caches hold that the data lacks, and where a re-derive from THIS clone's item and mob caches would regress (they are older than the committed data; refresh them first). Its section 4 is the to-do list.
