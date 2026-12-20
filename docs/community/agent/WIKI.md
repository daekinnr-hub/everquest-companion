# The wiki (eqlwiki.com): reference

What a session needs to know about the EverQuest Legends wiki before scraping it, parsing it, or
writing pages for it (the Gaps tab). Facts are dated; re-check a fact before relying on it after a
long gap. How to refresh the app's copy of the wiki: `DATA_REFRESH.md`.

## Links

- Site: https://eqlwiki.com/ (pages at the root: `https://eqlwiki.com/Page_Title`, never `/wiki/`;
  `src/shared/wiki.ts`).
- API: `https://eqlwiki.com/api.php` (MediaWiki). Every scraper calls it through
  `scripts/sources/wikiApi.ts`.
- The wiki's own API documentation: https://eqlwiki.com/API_Documentation (owner, 2026-10-28:
  keep it at hand). Opening it by hand is a wiki read: ledger line (`../wiki-usage/README.md`).
  What it says (read 2026-10-28):
  - Any tool may read, create and edit pages and upload screenshots with a normal wiki account:
    `action=clientlogin` (interactive, challenges shown to the human) or a scoped Bot password
    with `action=login`; then `action=edit` (`createonly=1`, or `nocreate=1` + `baserevid` +
    `starttimestamp`; `assert=user`, `assertuser`, CSRF token, a summary) and `action=upload`.
    No EOZ secret, special User-Agent or bot account is needed; no bot flag to skip review.
  - `action=eqlmetadata`: read-only POST, `titles=` up to ~500 per call, returns `eraRevision`
    and revision-aware page info. A batched alternative to per-page era/revision reads.
  - `action=eozobservations` (extension EQLClientData, live since 2026-10-24; 1.5.0 since
    2026-11-21): private, attributed kill/loot observations stored in the wiki's own DB tables.
    Needs a confirmed-email account with `eoz-submit-observations` (Bot password grant
    `eozobservations`). Re-read 2026-11-28 (ledgered):
    - Limits: 100 events, 262,144 bytes a batch, 4,096 an event; default **120** new batches per
      account an hour (not 12), no lifetime quota; `operation=status` announces the live limits.
      Errors to back off on: `eoz-rate-limit`, `eoz-capacity`.
    - Event fields, only these: id, kind, observedAt, server, zone, zoneTitle, npc, npcTitle,
      item, itemTitle, quantity, tier, instance, sourceKind, sourceToken, sessionToken, sequence,
      catalogVersion, characterName (consent only, and only when status lists it in
      `limits.optionalEventFields`). `*Title` = the canonical main-namespace page title.
    - `kind` kill (npc, no item, quantity 1, sourceKind `kill-line`) or loot (item, quantity
      1-1000, tier 0-10 or omitted). `sourceKind` explicit-corpse, explicit-source, recent-kill,
      encounter-target, unknown (all but unknown need npc). `instance` normal, raid, unknown.
    - Same ID + same payload = duplicate; same ID + changed payload = conflict (never
      overwritten). Adding a field later conflicts on a resend of an already-sent ID.
    - Public reads since 2026-11: `Special:DropDatabase` and GET `action=eqldrops` (read schema 2)
      show explicit-corpse loot only, normal/raid/unknown kept apart, server and tier merged.
      `reportShare` is a share of reported loot, not a per-kill chance; kill events feed no public
      number yet. NPC loot lists show items from their first report and an observed % after 10
      reports where no rate is written; a written rate always wins.
    - `eqldrops` answer (the wiki's own source, `Maergoth/EQLWiki` `extensions/EQLClientData/includes/`
      `ApiDrops.php`, `DropObservationSummary.php`, `CumulativeDropReader.php`, read 2026-11-29 as
      data): `{eqldrops: {schemaVersion: 2, metric, denominator, coverage, minimumReports: 1,
      cacheSeconds: 300, available, snapshot, historyMode, cumulativeStatus, rows, totalRows,
      offset, limit, hasMore}}`; a row is `entryId, zone, zoneTitle, npc, npcTitle, item, itemTitle,
      instance, reports, quantity, contributors, totalReports, reportShare` (percent, unrounded).
      The `zone`/`npc`/`item` filters are EXACT on the stored subject: the `*Title` when the sender
      gave one, else the raw name, first letter upper-cased (`a gnoll pup` is stored and asked as
      `A gnoll pup`). The app reads it on mob pages, behind a switch (since 2026-11-29,
      `requirements/drop-db-submit.md`, `src/main/wikiDrops.ts`).
    - Audit 2026-12-04 (11 reads, back-filled into the ledger 2026-12-05; `ObservationPayload.php`, `DropObservationSummary.php`
      read as data): all 42,432 rows were `instance: unknown` (0 normal, 0 raid: no tool sent
      either); since then the app sends `raid` for a raid boss's instance and `normal` otherwise
      (owner). City quarters are reported as themselves (`East Freeport`: 127 rows, `Freeport`: 0;
      Eye of Zomm's pack titles it `East Freeport`). The subject is never tier-stripped by the wiki: an untitled `X +2` is its own
      entry (red link), hence the app's base-name `item` since then. A title holding any of
      `[]{}<>|#~:` or a leading `.` rejects the whole event (`invalid-title`); `clientVersion` is
      at most 40 characters. Public detail rows hold observedAt, receivedAt, quantity, source and
      a consented characterName only: no client, account or version, so a row cannot be tied to
      a tool, except that a report observed weeks before it was received is a Companion backlog
      (Eye of Zomm sends live lines only).
    - Contract check 2026-12-05 (5 ledgered reads: API_Documentation rev 201451 of 2026-11-22,
      paraminfo twice, mediawiki.org API pages, one `eqldrops`; the wiki's `ObservationPayload.php`
      at Maergoth/EQLWiki 7abf2b63 read as data): every event the app builds passes the wiki's
      admission rules. Reports already sent keep the shape they were sent in: the owner's backlog
      went 2026-11-28 to 11-30 (before 0.1.60's titles and before 0.1.64's `normal` and base name),
      so it sits under `instance: unknown`, and tiered items sit under raw `X +2` subjects (e.g.
      `Shield of the Slain Unicorn +2 / unknown`, 3 reports). The API can't move them: the same ID
      with a new payload is a `conflict` and is never overwritten, a new ID is a second report, and
      there is no amend or delete. Only the wiki admin can fold them server-side. The 2026-12-04
      audit's reads are not in `ledger.jsonl`.
    - Our app (2026-11-28, measured on the owner's install): one submit every 60 s, not 30 s
      (`drain.ts` books `nextAttemptAt` 30 s after the send ends, so the next 30 s tick is a few
      ms early and waits), so 60 batches an hour, half the limit; the card's "minutes to go"
      assumes 30 s and reads half the real time. 31 batches, 3,100 accepted, 0 refused.
    - Upload speed 2026-12-05 (owner: "I feel like we are uploading ungodly slow"; the installed
      app's `wiki-requests.jsonl` and `wiki-observations.json`, read-only; 2 ledgered reads:
      `paraminfo modules=main`, API_Documentation rev 201451; the wiki's `ApiObservations.php`,
      `ObservationRepository.php`, `ObservationPayload.php` at Maergoth/EQLWiki 7abf2b63 read as data):
      696 submits, all 200, 69,012 reports delivered (42,379 loot, 26,633 kills), 0 refused. Every
      batch held the full 100 (receipts of 5,049 bytes for loot IDs, 5,149 for kill IDs). After the
      11-28 fix the pace was 117 to 119 batches an hour (gaps of 30.3 to 30.8 s: the loot read, which
      holds main 0.5 to 0.9 s on that many reports, and the timer's slack come on top of the 30 s), so
      11,700 to 11,900 reports an hour against the ceiling of 12,000. The ceiling is the contract's:
      100 events a batch (262,144 bytes, 4,096 an event as normalized, never the bound for us: ours
      are about 400 bytes), and `hourlyBatches` (120) NEW batches an account in any rolling hour
      (`store` counts the actor's `eql_eoz_batches` rows received in the last 3,600 s; an exact resend
      of a stored batch returns its receipt and is not counted; a refused submit stores nothing). No
      spacing between batches is asked: the docs say the 100 events are "a batch boundary, not a
      backlog cap: send further batches until the queue is empty, resuming after backoff". `maxlag`
      is a main-module parameter (integer; the scrapers already send 5). Branch
      `drop-upload-speed-1205` (merged 2026-12-05, never released) then sent a batch as soon as the
      previous receipt booked, up to the hour's 120 in a few minutes, as Eye of Zomm does. The owner
      turned that down the same day: "I was fine with us trickling them in. I don't want to overwhelm
      his API, so as long as we are following rules sure but we shouldn't burst a bagillion messages
      in a short time span and overload him", and "batching is fine as long as it doesn't overload and
      also produce potential duplicates". Since branch `drop-upload-trickle-1205` the app trickles
      again: one batch every 30 s (an hour over `hourlyBatches`, never narrower), from when the last
      submit went out, that moment saved (`lastSubmitAt`) so a restart or a Sign in again never sends
      sooner, and never more than `hourlyBatches` in any rolling hour (`recentBatches` in
      `wiki-observations.json`). The ceiling is unchanged (12,000 an hour); the pace is 117 to 119
      batches an hour, a backlog of 66,812 about 5 h 40 min. Kept from the burst branch: `maxlag=5`,
      Retry-After up to a day, the 40-character client version, oversize events never built. A lost
      answer is resent byte for byte under the same batch ID, which the wiki returns as its stored
      receipt and does not count again. Faster than the ceiling is the wiki admin's setting
      (`$wgEQLClientDataObservationHourlyBatches`, default 120), not ours.
    - How Eye of Zomm paces (Maergoth/EQL-EOZ 199bcac2, `desktop/drop-observation-host.cjs` `tick`,
      `desktop/drop-observation-worker.cjs` `reserveBatchAttempt`, read as data 2026-12-05): up to 10
      batches back to back per tick (100 events, 262,144 bytes each), each first reserved against its
      own rolling-hour count per account (`hourlyBatches` from status, 12 when the status names none;
      an exact retry reuses its reservation); then 2.5 s and another tick while more wait, else the
      moment the oldest reservation leaves the hour; nothing pending, an hour. A failure waits 1, 2,
      4 ... 60 minutes, or Retry-After up to 24 h when longer. No `maxlag`, no spacing between its
      requests (each batch is userinfo, a token and the submit). It books a per-event `capacity`
      rejection as rejected, as we do. Its User-Agent is `EQLWiki-EyeOfZomm/<version>`.
  - Monster spawn locations use the log's order Y, X, Z (the `/loc` order).
  - Modules not on the docs page (`action=paraminfo modules=main`, 2026-11-29, ledgered):
    - `eqlplayers` (GET, read): public directory of character snapshots from User pages that use
      `Template:Character sheet` schema 1; `detail` + `snapshot` for one equipment snapshot,
      `continue`, `limit` 1-25 User pages a batch.
    - `eqlcharactereffects` (POST, read): `titles=` up to 50 canonical item titles; returns the
      items' current public effects, to fill effect metadata in existing character sheets.
  - What Eye of Zomm puts in an observation that we do not (its `app/drop-observations.js`, read
    2026-11-29): `kind=kill` (`You have slain X!` and `X has been slain by Y!`, players and pets
    left out); loot with `explicit-source` / `recent-kill` / `encounter-target` / `unknown` (not
    public, stored only); `zoneTitle` / `npcTitle` / `itemTitle` when its pack resolves the name;
    `catalogVersion` (pack version); `sourceToken` / `sessionToken` (hashes of a log id and a
    session id) and `sequence` (line cursor); `characterName` behind a consent switch that also
    needs the saved name to equal the detected one. `instance` stays `unknown` there too (the log
    cannot tell normal from raid). It sends live lines only (10 s freshness); we also send the
    backlog. Adding a field changes an event's payload: an already-sent ID resent with it is a
    conflict, so a new field only goes on events not yet sent.
    Since 2026-11-29 (branch `drop-obs-kills`) we send `kind=kill` for the kills the log credits
    to the player (own blow or bound pet's; others' kills have no name in the engine), the three
    titles when our data names one page, and `catalogVersion`
    (`requirements/drop-db-submit.md`, 2026-11-29 row).
  - Eye of Zomm also writes pages: an automatic drop-source edit (adds the NPC to the item's
    `dropsfrom` and the item to the NPC's `known_loot`, guarded by revision, exact title and an
    "already covered" check; `desktop/automatic-loot-sources.cjs`), reviewed item/NPC/zone page
    creation, and a character sheet on the player's own User page (read back by `eqlplayers`).
  Any of these from the app is a new network call: owner's sign-off first (RULES.md rule 15).
  The app's own page write (owner, 2026-11-29: "8 with the review"): Publish to wiki on the Gaps tab,
  `src/main/wikiEdit/` (`plans/2026-11-29-gaps-publish.md`): new pages, and empty fields of mob pages.
- The wiki's GitHub repo: https://github.com/Maergoth/EQL-EOZ (third-party: read as data,
  nothing from it is run).
  - Its `dataset` branch, the data pack: https://github.com/Maergoth/EQL-EOZ/tree/dataset
    (`manifest.json` + `eqlwiki-eye-of-zomm-data.json.gz`). Used by `scripts/eoz-compare.mts`
    before a delta, by `scripts/eoz-import.mts` (the fields we lack, never over a newer revision;
    since 2026-11-28) and by the item icon fallback; details in `DATA_REFRESH.md`.
- Editing help and the page blueprints: https://eqlwiki.com/Help:Contents (sections NPC, Merchant,
  Item, Spell Page Blueprint; drop-frequency table; categories; images; editing standards).
- Template docs: `Template:Namedmobpage`, `Template:MerchantPage`, `Template:Itempage`,
  `Template:Spellpage` (pages on the wiki).
- The owner edits as **Kaltinril** (`DATA_REFRESH.md`, "Whose edits a delta brought in").

## Rules for us

- **Every wiki text we read is cached** (owner, repeated; 2026-10-19). A scraper writes what it
  fetched under `scripts/sources/cache/<kind>/` and re-derives offline (`--offline`) from it. A
  parser fix is a re-parse of the cache, never a hand edit of a data file.
- **1 request per second, honest User-Agent naming the fork.** No retries on permanent errors;
  50 pages per request where the API allows it.
  The app's read client enforces it app-wide (since 2026-12-09, `src/main/wikiClient.ts`): every
  client's requests share one 1000 ms turn and one 429/`maxlag`/`ratelimited` quiet period.
- **Development, testing and validation send zero requests** (owner, 2026-10-10). A `--dry-run`
  that reads the wiki counts as a request. Real runs are the owner's call.
- **Every request is in the ledger** (owner, 2026-10-23: "i want to track it all"):
  `docs/community/wiki-usage/ledger.jsonl`, one line per script run, written by
  `scripts/sources/wikiLedger.ts` through `wikiApi.ts` and `deltaApi.ts`. A wiki read by hand goes
  through `npx tsx scripts/wiki-call.mts --reason "<why>" action=...`, never curl or WebFetch, so it
  is counted and names the fork. `npx tsx scripts/wiki-usage.mts` is the audit. The app's own
  requests go to `wiki-requests.jsonl` in its userData (`src/main/wikiUsage.ts`).
- **No runtime fetch for Gaps.** The tab reads committed data and local caches only.
- **The wiki's own rule on AI text** (Help:Contents, Editing Standards): "All graphics and readable
  page text should be crafted by real human contributors". Tools may polish spelling and grammar.
  Gaps copies structure and the player's own measurements (levels, rates, locations), never
  generated prose; the player finishes the page from a screenshot.
- **Out-of-era content is not allowed on the wiki** (Help:Contents). Pages carry an era banner.

## Handing wikitext to the owner

The owner pastes our wikitext into the wiki by hand. Owner rulings (2026-10-24, 2026-11-17):

- **An ask for wikitext is answered at once, as the last thing on screen.** One that lands mid-task
  pauses the task: write the page, end the turn's visible answer with it, then resume (why: text
  written between tool calls was not found, and one page took several asks).
- **Look up how the wiki lays out that fact BEFORE the first version**: the cached pages under
  `scripts/sources/cache/` (Conventions, below). An NPC who gave an item goes in `|dropsfrom` (zone
  line, then `* [[NPC]] - Gives it to you when ...`), never in `|notes` prose.
- **Change only what was asked.** No extra quest links, spelling fixes or reformatting riding along.
  Facts only from the source the owner names (usually the owner's log).
- **An edit link above each page's code**, labelled with the page name:
  `https://eqlwiki.com/index.php?title=<Page_Title>&action=edit` (spaces as `_`); also for partial
  edits ("replace the notes line"). One link per page.
- **Coordinates in the template's order**: a mob's `|location` is `(y, x)`, the `/loc` order
  (Conventions, "Location").

## Page types and their templates

| Type | Template | Key fields | Our parser | Data file |
| --- | --- | --- | --- | --- |
| NPC / named mob | `{{Namedmobpage` | imagefilename, name, race, class, level, zone, location, respawn_time, special, description, known_loot, common_loot, factions, opposing_factions, related_quests | `scripts/sources/mobPage.ts`, `src/main/mobLookupParse.ts` | `mobs.json` |
| Merchant | `{{MerchantPage` | as NPC, plus items_sold (no loot fields) | same | `mobs.json` (`merchant: true`) |
| Item | `<onlyinclude>{{Itempage` | itemname, lucy_img_ID, statsblock, merchant_value, dropsfrom, relatedquests, playercrafted, recipes, soldby, foraged, notes | `src/main/itemLookupParse.ts` (`|playercrafted`: `itemCraftParse.ts`) via `scripts/scrape-items.ts` | `items.json` |
| Spell | `{{Spellpage\|` or `{{Spellpagesmart\|` | spellname, spellicon, description, classes, mana, range, casting_time, recast_time, duration, target_type, spell_type, resist, msg_cast_on_you/other, msg_wears_off, where_to_obtain | `scripts/sources/spellCache.ts` and the spell scraper | `spells.json` |
| Quest | quest templates | | `scripts/sources/questPage.ts` (faction-tab) | `quests.json` |

A page is a mob page only if its OWN text opens the template (indirect transclusions such as
`{{:A zol ghoul knight}}` on a quest page do not count; `mobPage.ts` header).

## Conventions (measured on the cached pages)

- **Era banner** first: `{{Classic Era}}` (also Kunark, Velious, Luclin, revamps, Epics). `{{Sky
  Era}}` was retired 2026-09. The banner decides a page's era (`mobs.json eraTag`).
  A page the app writes opens `{{Kunark Era}}` when any zone it knows is a Kunark zone, else
  `{{Classic Era}}`, no zone included (owner, 2026-12-08; `planner/era.ts pageEra`).
- **Does Not Exist banner**: `{{:Does Not Exist}}` above an item's template (a transclusion of the
  main-namespace page, as `{{:Item}}` is) says no player can have the item; the Oakwynd page pairs it
  with "Obtained during a GM event." and `|gmitem`. 28 cached item pages, 2026-11-25 (27
  `{{:Does Not Exist}}`, 1 `{{: Does Not Exist}}`). Not `{{DNE}}` ("non-Legends content",
  `shared/pageNotices.ts`). The parser reads it (`itemPageCategories.itemPageMarkers`, also
  `{{Does Not Exist}}`, any case, comments skipped) into `items.json doesNotExist: true`;
  `itemsResearch.isUnobtainable` turns it into `GearRow.unobtainable`.
- **Level** as a range is written unspaced, `11-13` (983 pages) more often than `11 - 13` (281).
- **Location**: `|location = (y, x)`, the same order as the game's `/loc`; some pages write
  `100% @ (-1128, -2923)`.
- **Zones** on a mob page: one link, a comma list for several (143 + 43 pages), `Various` (22).
  Zone categories end the page: `[[Category:North Qeynos]]`. A category never follows a redirect,
  so it must use the wiki's own zone spelling (`Plane of Hate`, `The Hole`, `Lower Guk`), which the
  Gaps tab reads off the catalog (`src/shared/gapWikiZone.ts`).
- **Images**: NPC portraits are `npc_<name lowercase, non-alphanumerics as _>.png` (6,207 of 7,355
  named images). Upload: `Special:Upload&wpDestFile=<name>`. 6,364 of 7,954 mob pages name a file
  nobody uploaded (`mobs.json noImage`, from the cached file list).
- **Loot lines**: `<li> {{:Item}} <span class='drare'>(Rare)</span> <span class='ddb'>[...]</span></li>`.
  `{{:Item}}` TRANSCLUDES the item page (the colon is the main namespace; without it MediaWiki looks
  for `Template:Item`): the row shows what the item page offers, such as its era pill
  (`mobDropEra.ts`). `[[Item]]` is a plain link with the text only; drop GROUPS use it
  (`[[Rusty Weapons]]`), since a group page is no item page. Both follow a redirect, so a loot line
  naming a redirect title still lands on the item.
  Rarity bands (Help:Contents): Always 100%, Common >= 50%, Uncommon >= 25%, Rare >= 5%, Ultra Rare
  < 5%. The wiki's `ddb` holds loot-table data no log has; Gaps writes `[Overall: ~N%]`, the
  player's corpses over kills. The wiki writes one decimal (`25.0%`) on most pages.
- **known_loot vs common_loot**: known_loot is the mob's own drops (4,008 pages carry rate lines);
  common_loot is on 195 of 7,954 pages and holds loot shared across mobs: tables such as `Classic
  Raid Tier Treasures` (58 pages) and a zone's set loot (Plane of Fear/Hate belts and bracelets, 11
  pages each). Groups (`[[Rusty Weapons]]`) appear in both; members are listed one by one more often
  than the group link.
- **Factions**: `* [[Faction]] <span class='profac'>(-30)</span>` under `|factions` (lowered by a
  kill); `<span class='oppfac'>(10)</span>` under `|opposing_factions` (raised). `* None` when known
  to be none (most pages), `(?)` when unknown.
- **Quest faction lines** (941 cached quest pages, 2026-11-20; parser `questPage.ts` `parseFactionHits`): editors paste
  the game's line, 4,068 such lines on 658 pages, 3,947 of them list items (`* Your faction standing with [[X]] got
  better.`), 78 bare lines, 42 ending `<br>`. Three verbs: `got better` / `got worse` (also `has gotten`, `gets`;
  3,016 lines on 508 pages), `has been adjusted by N` (1,034 on 172; `by (+7)`, `by -300`), `could not possibly get any
  better/worse` (18 on 12). This game's log prints only the last two (MEASURED.md), so a direction line is an older
  server's.
  - The faction is a link on 3,713 lines, piped on 77 (`[[King Tormax (Faction)|King Tormax]]`: the title is the wiki's,
    the label the game's; other labels are run-together, `[[Emerald Warriors|EmeraldWarriors]]`). Plain text on 355:
    235 as the game spells it (`Kerra Isle` on 13 pages; 5 of them a link inside `<nowiki>`), 119 run together on 31
    pages (`LegionofCabilis`, `GuardsofQeynos`: an older server's log, no wiki title, no game name, not read; the 32
    crafted turn-ins they would add are all on Kunark and Velious pages), 1 `adjusted by X`.
  - A figure beside a direction verb on 303 lines (59 pages): `got better. (+5)`, `got worse (-1).`, `got better.<span
    class='oppfac'>(+1)</span>`, `got better. +1`, `<span class='profac'>(-30)</span> got worse`. Always signed like the
    verb. Not figures: `(10+)`, `+3?`, `(-20 or more)`, `[likely +5]`, `<<+5 in EQL>>`.
  - Read: 3,943 lines on 645 pages. Unread: the 119 run-together, `adjusted by ?` or `X` (3), two links broken in two,
    one typo (`wiht`). Prose about raising or losing faction (291 lines, `Faction improves with [[X]]`) is never read.
  - One list per page, each faction at its first line; a later figure fills it only when it points the same way. A
    page hosting several turn-ins (Muffin Quests: one per city; Plaguebringer Proof: a good and an evil hand-in)
    states one mixed list. The parse has no turn-in blocks.
  - `! ''' Required Faction: '''` in the top table (69 pages) is a standing the giver wants (`Amiable or better` 30,
    `Indifferent or better` 12), names no faction and is not read.
- **Item handed out by an NPC** (a quest container, a note): the giver goes in `|dropsfrom`, as a
  drop does: a `[[Zone]]` line, a blank line, then `* [[NPC]] - Gives it to you when you ...`
  (Klunga's Bracelet, Incomplete Blackbox, Stem of Candlestick). Not in `|notes` prose (155 of
  4,066 Quest Items pages do that; 1,822 fill `dropsfrom`). The quest goes in `|relatedquests` as
  `* [[Quest]]` (4,013 pages) only when its name is known, and the page carries
  `[[Category:Quest Items]]`.
- **Item soldby**: `{{ItemWhereTable|` + `{{ItemWhereRow | [[Zone]] | [[Vendor]] | | (x, y) }}` on
  1,243 of 1,278 pages that fill it. A page with one seller written as a bare `[[Zone]]` /
  `* [[Vendor]]` list is left as it is: the vendor's loc belongs on the vendor's mob page, and
  reformatting the item page to carry it is cleanup, not a fact (owner, 2026-11-09, the Drogmor
  drums and Stablehand Fleeb). The other row template is `{{ItemWhereRowVel| ... }}` (941 rows: a
  Velious-era row, read as `velious`); a struck vendor (`<s>[[Gralbug]]</s>`, "No longer sells") is no
  seller. Parsed into items.json `soldBy` since 2026-12-07 (src/main/itemSoldByParse.ts).
- **Merchant items_sold**: `<li> {{:Item}} <span class='ddp'>(5gp 2sp 4cp)</span>`. A scroll has no item
  page: `<li> [[Animate Dead|Spell: Animate Dead]]` links the spell page under the scroll's name (10,297
  `Spell:` and 115 `Song:` lines on 1,415 cached merchant pages, 2026-11-10; none transclude `{{:Spell: X}}`).
- **merchant_value** (item): `2s 7c` style.
- **Item lore text** (the in-game Lore tab, e.g. "The Cloth Seems To Be Moving") goes in
  `|notes = {{Item Lore|<text>}}`, not in `statsblock` and not in a `== Lore ==` section (that
  heading is for NPC pages). 624 of 772 `{{Item Lore|` uses in the cache sit in `|notes`; several
  same-named variants list one `{{Item Lore|...}}` each.
- **Foraged items**: `|foraged =` then a blank line and one `* [[Zone]]` per zone (`* ?` or
  `* Various` when unknown); after `</onlyinclude>` add `[[Category:Foraged]]` plus a
  `[[Category:<Zone>]]` per zone (`[[Category:Tradeskill Ingredient]]` when it is one).
- **BACKSTAB default** (`Template:Itembox`, read 2026-11-01): the box draws `BACKSTAB: <DMG>` under
  the DMG line when the statsblock holds `Skill: Piercing`, `DMG:` and no `BACKSTAB:`, and its Class
  line holds `ROG` or `ALL` (substrings: `ALL except CLR` counts; `1H Piercing` does not). The page
  text never states it. Measured on the cache: 231 pages take the default, 15 state their own;
  `wikiDefaultBackstab` agrees with the template on every cached page. The same box also generates
  `DMG Bonus: N @ lvl 50` (see DATA_REFRESH.md).
- **Replaced items** (item cache, 2026-12-15): no template field; a sentence in `|notes` or the page head,
  "Replaces [[X]]." on the new page, "Replaced by [[X]]" / "Replaced with [[X]]" on the old one, "Replaced the
  [[X]]" / "This item replaced the no longer dropping [[X]]", and `{{Delete}} Replaced with X in EQL` (unlinked) on
  the pre-upgrade Plane of Sky rewards. 37 item pages; often only one end says it. Parser
  `main/itemReplacedParse.ts` (items.json `replaces` / `replacedBy`), joined both ways by `main/itemReplaced.ts`.
- **statsblock flag line** (first line, measured 2026-10-20 on 11,594 cached pages): mostly classic
  caps, `MAGIC ITEM` 4,988, `LORE ITEM` 4,070, `NO DROP` 2,920; newer pages copy the Legends
  tooltip as-is (`Lore Equipped, No Trade, Quest`: No Trade 612, Lore Equipped 423, Quest 617).
  The temporary flag is `TEMPORARY` (146), rarely `NO RENT` (14): e.g. `LORE ITEM  NO DROP
  TEMPORARY<br>`. `LORE EQUIPPED` (33) is the caps form of "Lore Equipped".
- **Item lore missing**: 466 pages carry `{{Item Lore Missing}}` in `|notes` (813 have
  `{{Item Lore|`); a screenshot of the Lore tab replaces it.
- **Spell pages**: NPC-only spells say `| classes =` then `This spell is cast by NPCs only.` and
  carry `[[Category:NPC Only Spells]]` (321 and 311 of 354 cached NPC-only pages).
- **Redirects** send common spellings to the page (`Hoptor Thaggelum` -> `The Ghoul Lord`; item
  links such as `A Wooden Heart` -> `Wooden Heart`). Pages titled with an article (`A skeletal
  finger`) are reached from the bare name by a redirect. The wiki asks that prefixes like a, an, the
  stay in titles where they match the game (Help:Contents, NPCs).
- **Disambiguation**: same-named NPCs get a qualifier, `Orc Centurion (Crushbone)`; `Cazic-Thule
  (God)`. Pick by zone, never guess (`src/shared/gapMobPage.ts`).
- **Create a page**: the wiki's editor on a new title offers "Create from a Blueprint" (the first
  `<pre>` under each Help:Contents heading ending in "Blueprint"). The Gaps tab's Create page link is
  `index.php?title=<Title>&action=edit&redlink=1`; on an existing title it lands on the page.

## What the log can and cannot give a page

- From the log: level range (`/con`), location (`/loc` within 10 s of a hail or `/con`), loot and
  rates (corpses over kills), an item's forage zones (`|foraged`), its tradeskill (a skill-up in the
  combine's second), Tradeskill Ingredient (a loot line stored it in the tradeskill depot), factions with their amounts and direction, merchant status (a quote,
  a purchase, a sale), forage zones, Rampage and Flurry (`special`), the vendor value from an
  instant sale on loot (sale x 1.4 / 1.05, MEASURED.md).
- From the log by inference: an item an NPC handed over for a keyword, the giver line under
  `|dropsfrom` (`shared/gapNpcGifts.ts`). The game prints no give line; the say, the NPC's answer and
  the item's first mention in a merchant's offer a minute later are what the log has (MEASURED.md,
  "Items an NPC hands over for a keyword"), so the app fills it in marked "from your log, check before
  saving". A give line (`You have been given: X` after the NPC's words) names its giver outright: the
  same `|dropsfrom` line, with the words said before it (since 2026-12-05; it was a `|notes` sentence
  before). A KNOWN item's page that lacks either giver is a Drops Update row whose Copy reads the page
  and shows the line added (`shared/gapGiftUpdates.ts`, `gapDropsFromMerge.ts`).
- From the game's own files at runtime (owner, 2026-10-19, for spell pages only): classes and
  levels, mana, range, cast and recast time, resist, the three messages
  (`src/main/gapSpellFacts.ts`; field map in `src/main/resist/spellsUsParse.ts`).
- Never from the log: stats, slot, icon, race, HP, damage, respawn time (death-to-death floors at
  the fight length), summons or immunities (Legends prints none), a merchant's stock (vendor stock
  and player resells cannot be told apart; owner, 2026-10-18).
  Spells are the exception the owner asked for (2026-12-08): a scroll the log saw a merchant quote or
  sell is kept (`spellVendors`) and offered as a `{{SpellWhereRow` to add, marked "from your log, check
  before saving" (BRANCH_NOTES "Spell sources"); a pair with no stock evidence (seen once, no class vendor)
  is held back as a possible player resell (`spellVendorStock.ts`, 2026-12-08).

## The caches (where each wiki text lives)

| Kind | Path | Committed | Refresh |
| --- | --- | --- | --- |
| Items | `scripts/sources/cache/items/` | no (~30 MB) | `scrape:items`, the delta |
| Mobs | `scripts/sources/cache/mobs/` | no | `scrape:mobs`, the delta |
| Spells | `scripts/sources/cache/spells/` | yes | `scrape:spells` (revid-checked), the delta |
| Quests | `scripts/sources/cache/quests/` | yes (faction-tab); its text also ships as the Quests tab's Wiki guide (`scripts/vite/questGuidePlugin.ts`, CC BY-SA 4.0, credited per page) | `scrape:quests`, the delta |
| Classes | `scripts/sources/cache/classes/` | yes | `scrape:classes` |
| Era verdicts | `scripts/sources/cache/page-era/` | yes | `scrape:page-era` |
| Drop groups | `scripts/sources/cache/drop-groups/pages.json` | yes (gaps-tab) | `scrape-drop-groups.ts` |
| File list | `scripts/sources/cache/files/files.json` | yes | `scrape-wiki-files.ts` |
| Rendered pages | `scripts/sources/cache/rendered/` | no | posky, bosses |
| Redirects | `scripts/sources/cache/redirects/redirects.json` | not yet: first run is the owner's call (~19 requests) | `scrape-mob-redirects.ts`, kept current by the delta |
