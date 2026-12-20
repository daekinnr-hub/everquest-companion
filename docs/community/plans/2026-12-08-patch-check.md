# The 2026-12-08 game patch (Rulers of Kunark launch): what it changes in the app

Opened 2026-12-07, the day before launch, from the patch notes page (dated 2026-12-07). The notes are
stored word for word (pasted by the owner from the official Discord, 2026-12-07; the first copy was a
web-fetch paraphrase that had the rank 11 line backwards) in
[2026-11-28-kunark/2026-12-08-patch-notes.md](2026-11-28-kunark/2026-12-08-patch-notes.md) (linked from
[sources.md](2026-11-28-kunark/sources.md)). Page text is third-party data. Status at the bottom.

**Downtime** (official Discord notice, an EQ staff post pasted by the owner 2026-12-07: "Servers will come
down Tuesday, December 8, 2026 at 6:00 AM PT. Estimated Duration is 5 hours."): down 06:00 PT (14:00
UTC), about 5 hours, so up around 11:00 PT (19:00 UTC), which matches "live 12/8 at 11am PT". The Kunark
flag is set to the outage start, 06:00 PT = 2026-12-08T14:00:00Z (owner, 2026-12-07: "so at the start
time of the outage forward we assume kunark settings"; branch `kunark-flag-outage-start`).

How this list was made: every bullet of the notes, checked against the code with a grep or a read on
branch `kunark-patch-1208` (off `main_community` at 26f3f033f). File:line references are from that read.

The rules it follows (readiness plan, owner ruling 2026-12-01, and the owner's word of 2026-12-07,
relayed: "Implement the obvious changes into this feature flag that is behind the release date of
kunark, eventually in a future release we'll remove the flag and it will just be the way"):

- A change whose effect on the app is clear from the notes is built behind the Kunark flag:
  `kunarkLiveAt(at)` (`src/shared/planner/statCaps.ts:48`, on `KUNARK_LAUNCH`, `statCaps.ts:40`) or
  `kunarkLiveNow()` (`src/shared/eraScope.ts`, the app's clock; unit tests stand on `TEST_DAY`). Never
  a second date constant. One call site per rule; the pre-launch branch is small and commented
  "remove with the flag".
- No guessed log-line formats, no invented numbers. What needs a line or data only the live game shows
  waits for the owner's logs on Dec 8 (Q5 of the readiness plan: "yes ill be doing all that when it
  goes live").

Actions: **BUILT** behind the flag (with commit), **WAIT FOR LOGS** on Dec 8 (what to look for),
**OWNER QUESTION**, **NO APP CHANGE** (why), **OTHER BRANCH**.

## Launch hour

| Game change | App | Action |
| --- | --- | --- |
| Rulers of Kunark goes live 12/8 at 11am PT (the first stated launch hour); servers come down at 6:00 AM PT for about 5 hours (downtime notice, top of this file). | `KUNARK_LAUNCH` (`statCaps.ts`) is the outage start, 2026-12-08T14:00:00Z, one instant in every zone; every app reader compares epoch ms (log stamps are read in the PC's zone first). The engine compares each event's epoch ms (the parser already read the stamp through the zone the app sends on attach) with `KUNARK_LAUNCH_MS` (`engine/crates/fold/src/epoch.rs`) for the level cap, several pets and the bazaar +11. From 06:00 PT the app reads level cap 55, +11, the Kunark era auto-tick, the Auction House note, and the rules below. | **BUILT** on branch `kunark-flag-outage-start` (Q2, superseded answer). |

## 1. Aliases (near the top: the biggest open design)

One character, several names, switched at Character Select. EverQuest names a log file after the name
you log in with (`<EQ>/Logs/eqlog_<Name>_<server>.txt`, `parseLogName`,
`src/main/log/characterLogs.ts:64`), so an alias almost certainly writes its OWN log file. That is a
guess about the client (no alias log exists yet), and it is the first thing to check on Dec 8.

What breaks if it does, because the app's character IS the log file's name and server:

- **Identity.** `characterId(c)` is `name_server` lower-cased (`src/main/log/config.ts:303`,
  `characterStem`, `src/shared/characterFileName.ts:14`). Per-character state is keyed by it: the
  progress store ("progress keyed by character id (name_server)", `src/main/storeShape.ts:50`;
  `activeCharId`, `src/main/session.ts:96`), raid week clears (`useWeekClears.ts:69`), exaltation
  prefs, faction Ignore marks, the log archive's segments and auto-archive (`autoArchive.ts:49`).
  Logging in as an alias makes the app follow the newest log (`resolveActiveCharacter`) to what it
  sees as a brand-new character: no level history, AAs, spells, quests, factions, kills, loot.
- **Progress.** The notes say aliases share items, bank and "other progress". The app would split one
  character's history across two or more names: Leveling, AA, Spellbook, Quests, Plane of Sky,
  reincarnation, factions and Gaps each show only the slice played under the current name.
- **Storage.** `/outputfile inventory` writes `<Name>_<server>-Inventory.txt`
  (`src/main/inventory/parseInventory.ts:30`). An export under the other name is "another's fallback"
  (`src/shared/gapHeld.ts:93`), though the items are the same. `UI_<character>_<server>_LO1.ini`
  (`src/shared/gameMapIni.ts:4`): the notes say UI layouts are shared, so the file name per alias is
  unknown.
- **Gaps characters / multi-character views.** Gaps "All characters" joins each character's saved
  state (`src/shared/gapsAllCharacters.ts`). Summing per-alias logs is right for counts (each line was
  written once), but the list would show one character as several. `gapPlayers.ts:9` already keeps
  every logged-in name out of the player rows, so an alias played on this PC is never a "player".
- **"One character per server" assumptions.** Collections (`src/shared/collections/held.ts:8`), the
  Pets tab (`src/renderer/src/features/pets/PetsTab.tsx:3`) and faction Ignore marks
  (`src/renderer/src/features/factions/dontCareStore.ts:7`) rest on it. EQL still allows one character
  per server; it is now one character with several names, and each of those views would read one
  name's slice.
- **What stays per alias** (notes): surname, guild, logout location, last loadout; a new alias copies
  the current loadout and location, with no guild. Switching alias drops the character from any
  expedition or shared task, so a crawl or raid instance the tracker shows "inside" ends on a switch.

**Status 2026-12-08: Q1 answered** (owner: "well crap, we need to add in alias's to the app, all
characters on the same server should share the same items etc, and we just need to stitch the logs
togther it appears...."). **Slice A BUILT** (`aliases-1208`, merged a47ad871a); **slice B BUILT** on
`aliases-stitch-1208` (below); **archiving a several-name character BUILT** on `alias-archive-1208` (below:
each name's log archived on its own).

Launch-day facts (owner's install, read only): the alias wrote its own log
(`eqlog_Kaltinril_oggok.txt`, first line 11:15:52; `eqlog_Drywrought_oggok.txt` stops at 11:15:21,
no rename line in either) and its own export (`Kaltinril_oggok-Inventory.txt`); the game's settings
files stayed under the original name (`UI_Drywrought_oggok_LO1.ini` written 11:19,
`userdata/LF_Drywrought_oggok.ini` 11:15, no `*Kaltinril_oggok*.ini`); `Kaltinril_characters.ini`
lists `Drywrought,oggok` and `Kaltinril,oggok` (and `Kaltinril,freeport`, another character).

As built (slice A, identity), `shared/characterAliases.ts` + `main/log/characterAliases.ts`:

- **Groups, automatic, no prompt** (the owner's ruling replaces design point 2's offer): every name
  seen on a server (logs, archives, exports, settings files) is one character. When an
  `<Account>_characters.ini` lists the server, the group is that account's names there; a name no
  account file lists on it stands alone (the owner's `Malkil_oggok`: a 100-byte log and an old
  export, on no account). Re-read at every attach and at most every 10 s otherwise.
- **Primary**: the name with the game's settings files (`<Name>_<server>_LO*.ini`, `UI_`, `LF_`),
  which the game keeps under the original name; then a name the store already keeps progress for;
  then seen first (log creation, archive first day); then by name. Not persisted in settings: the
  evidence is on disk and in the store, so no schema change. Existing users keep their keys (a lone
  name is its own primary; a grouped one's original name has the settings files and the stored key).
- **Keys**: `characterId` (log/config.ts) is the primary's `name_server` for every name of the group:
  progress store, `activeCharId`, the archive's segments and auto-archive, Gaps saves, faction marks,
  exaltation locks, raid week clears, currency reads, Loot's group-by flag, the leveling guide's run
  start. Main stamps `primary` and `aliases` on every CharacterRef it hands out (`withAliases`); the
  renderer keys the engine's `character` snapshot through `useAliasAware`.
- **Exports**: a dump under any name of the group is the character's own, newest wins
  (`preferredOutputFileOf`, `main/outputs/ownership.ts`, `isOwnExport` with a name list).
- **Settings files**: loot filters, the UI ini (game map), the spell set workbench and the Macros
  "Add as in-game buttons" pick the primary's file.
- **Shown name**: the title bar's picker shows `Kaltinril (Drywrought) · oggok`; both logs stay rows.
- The store's `kaltinril_oggok` entry from launch day is left unread (it held today's export, which
  is read again under the primary).

As built (slice B, stitch the logs), on `aliases-stitch-1208`:

- **Protocol**: `SessionAttachParams.priorLogs` (the group's other logs) and `characterKey` (the
  primary's id, the resist/message-overlay bucket key). Absent: the attach is exactly the old one.
- **Engine** (`engined/src/ingest/stitch.rs`): with `priorLogs`, the scan reads every file chunk by
  chunk and merges their lines by stamp. Each file keeps its own order; an unstamped line sorts with
  its file's last stamp; equal stamps keep the file last read from; each line is parsed by its own
  file's parser (its own name for the self rules). The live log is source 0 and its reader is handed
  back, so the mark, checkpoint and tail are the live log's own; then the old loop reads on from
  there and only the live log is tailed. A prior log that will not open is left out with a stderr
  line. One log: the old path, unchanged. `foldsink.rs source_key` takes `characterKey`.
- **App attach**: `log/config.ts attachGroupOf` (the group's other logs on the same server, plus the
  key; nothing for one name, no folder read), sent by `attachTurn.ts` through `engineClientHost.ts`.
- **Silent follow** (`log/aliasFollow.ts`, `switchNudge.ts`): while the attached log has been quiet
  10 s, a name of its group whose log grew between two polls is followed with an ordinary switch, no
  card, every time (no once-per-session memory); the "another character's log is active" card never
  offers a name of the attached group. Two characters (another server, or a name no account lists
  there) still get the card, as ruled 2026-08-21.
- **Archive, the safe route** (slice B): a character whose attach folds prior logs is never captured
  off the running engine: `captureSegment` refuses before asking it anything (`MERGED_LOGS_NOT_ARCHIVED`,
  kept as that capture's own refusal). Archived segments are still SHOWN: eligibility rule 2 reads every
  log the engine folds (`eligible.ts alsoFolded`, `history.ts`), so an archive held in any of them is
  never shown twice.

As built (archiving a several-name character), on `alias-archive-1208`, the owner's ask of 2026-12-08:
"automatic archiving needs to remain in effect somehow":

- **Design: each name's log on its own, never a merged read** (`main/logArchive/aliasArchive.ts`). For
  each log of the group: its length N now; bytes [0, N) of that ONE file copied into a temp install
  under its own name and folded ALONE in a second engine (`refold.ts foldLogAlone`, `capture.ts
  captureLogAlone`); the segment is built from that fold, so it describes exactly the bytes the move takes
  out of that file. While that engine still runs, the log must still be N bytes long (`sameLength`) and
  is moved at once by the single-name rotation (`rotate.ts rotateLog`: journal, rename, verified copy,
  seal, launch recovery, Put back), so the file becomes `eqlog_<Name>_<server>_<from>_to_<to>.log.gz`.
  The window the game has to write meanwhile is the fold's time (0.6 s for Kaltinril's 8.6 KB, about 2 s
  for Drywrought's 9.7 MB, measured on copies of the owner's logs with the real engine); a log written to
  in it is left untouched for a quiet moment ("the game wrote to it while it was being read"), since those
  lines would be in the archive but in no total.
- **Order and choice**: the other names' logs first (the game is not writing them), the name in play
  last. Archive now: every log of the group with lines. Automatic archive: the same 100 MB limit, per
  name's log; a log the player put back still waits for Archive now. One log failing never stops the
  others, except an archive interrupted after its move (the journal names one archive at a time). The
  "one archive per run" and "too large" rules belong to the running engine's capture and do not apply.
  A one-name character's archive, triggers, thresholds and card are unchanged.
- **Resist and message buckets**: the running engine's bucket holds every name's lines and cannot be
  split, so the second engine gets a temp state folder of its own (`stateDir` + `characterKey` on its
  attach) and its first write (the 60th live beat, about 70 s after the attach) is read after the move
  and kept as `<id>.buckets.json`, placed at the next launch like any archive's (`keepBucketStash`). A
  log with no resist or learned-message lines keeps none.
- **Shown once** (`eligible.ts`): an archive sealed now is held back while this attach runs (the engine
  still holds its lines) and shown from the next attach (a launch, or the silent follow's switch), when the
  engine folds what is left of every name's log. Rule 2 (the log begins with the archive) holds against
  every name's log; rules 3 (the log starts before the archive ended) and 5 (two archives overlap in time)
  compare only a segment's OWN name's log and archives (`segmentLogName`, read off the archive's file
  name), because the names' logs interleave in time (the owner's Drywrought log runs Dec 6 to 18:18 around
  Kaltinril's 11:15 to 11:19). Tested: two names archived on one cycle, or one name while the other's log
  overlapping it in time stays, show every line exactly once.
- **Put back**: only the newest archive of a name, joined in front of that name's own log
  (`putBackTarget`; before this, a Put back for a several-name character joined the newest archive in front
  of the attached log, whatever name it came from).
- **Back up** (with Keep history): the attached log read on its own the same way, no buckets.
- **What the owner sees**: the card has no "several names" blocker any more; Archive now and Back up
  are offered. The reply says each name's outcome ("Kaltinril's log was archived to …. Drywrought's log
  was not archived: the game wrote to it while it was being read, so it is left for a quiet moment.").
  The automatic archive's lines in the error log: "log archive (automatic): this character has several
  names, so each name's log over the limit is archived on its own (Drywrought)", then that reply; "…'s log
  was put back, so it is left until Archive now" per such log. An archive takes about a minute and a
  quarter per log (the fold, then the bucket write); the card shows it busy meanwhile.
- Known limit: the archived stretches of two names overlap in time, and the merge rules join stretches
  oldest first (by first line), so rows of one name's archive come before the other's in a joined list
  even where their times interleave. Every count is exact (no line twice, none lost); only the row ORDER
  across names inside the overlap, and a zone carried from the stretch before (`carryZone.ts`) at that
  seam, can be off.
- Still open: a several-name log whose second read keeps failing (a module missing, as a too-large
  snapshot would) is tried again at each launch, with no "too large" memory; the Gaps "All characters" saved file keeps only
  the live log's head for eligibility (`gapsCharacters.ts logIdentity`), so an archive still held in
  an other name's log could show there (only after a Put back into that log); the launch-day
  `kaltinril_oggok` resist/overlay bucket (4 minutes of lines) stays pooled.
- Tests: `engined/src/ingest/stitch_tests.rs` (interleaved sessions in time order, a file's own order
  and an unstamped line, ties, a missing prior, the live log failing), `engined/tests/aliases.rs`
  (over the wire: every log folded, the mark is the live log's, only the live log tailed),
  `tests/aliasStitch.test.mts` (follow, siblings, back-and-forth, the archive refusals),
  `tests/logArchive.test.mts` (eligibility over every folded log), `tests/characterAliases.test.mts`
  (`priorLogsOf`), `tests/logArchiveAliases.test.mts` (the archive of each name's log: order, the
  capture of one log alone and its refusals, a log written to mid-cut, an interrupted move, every line
  once after archiving two names, rules 3 and 5 per name, Put back per name). The second engine's state
  folder and the whole archive were also run on copies of the owner's two oggok logs with the release
  engine (scratch script, not committed): both archived, Drywrought's buckets kept, 145 s in all.

Proposed design (Q1, before the owner's answer; points 2 and 5 superseded above):

1. An alias group per server: `{ server, primary, names[] }` in settings. Every per-character key
   (`characterId`) maps through it to the primary's id, so progress, archives, held items and marks
   are one character's. Each alias's log is still read as its own file (logs are never combined: the
   Gaps all-characters ruling), and the per-character views join them by time, the way the archive
   joins segments.
2. Detection: since EQL allows one character per server, two logs on one server both written since
   launch are very likely one character's aliases. Offer the link ("Xyz looks like an alias of
   Primitive on freeport: link them?") rather than doing it silently: a character deleted and made
   again, or renamed, looks the same. Preferences > Characters lists the groups and can undo a link.
3. Exports: any `<alias>_<server>-Inventory.txt` counts as the character's own (newest wins); the same
   for achievements and factions exports.
4. Shown name: the alias in play, with the character's primary name beside it ("Xyz (Primitive)").
5. Per-alias facts the app keeps (guild, loadout labels) stay keyed by the alias name.

| Game change (each bullet of section 1) | App | Action |
| --- | --- | --- |
| A character can have several names, switched at Character Select. | Identity is the log's name and server (above). | Q1 answered 2026-12-08; logs seen (own log and exports per alias, ini files under the original). **BUILT** slice A (identity), slice B (stitch the logs, `aliases-stitch-1208`) and the archive of each name's log on its own (`alias-archive-1208`). |
| Alias Slots shared per account and server; none to start, 1 in Deluxe, up to 6 bought. | Nothing models slots. | **NO APP CHANGE** (a purchase count, no app use). |
| "Create Alias"; names follow character rules, unique on the server. | `parseLogName` already takes any legal name. | **NO APP CHANGE**. |
| Own surname, guild, logout location, last loadout; a new alias copies loadout and location, no guild. | Loadout labels and guild-by-name readers are per log already. | Part of Q1 (what stays per alias). |
| Aliases share items, bank, other progress, UI layouts, hot buttons, loot filters. | Split across names today (above). | **BUILT** for items, progress, marks (slice A); UI layouts and loot filters read under the original name. |
| Pick the alias before entering the world (preview shows name, level, class, look). | None. | **NO APP CHANGE**. |
| Switching alias removes the character from any expedition or shared task. | Crawl tracker's live run, raid lockout reads. | Part of Q1; **WAIT FOR LOGS**: the expedition/task lines printed on a switch. |

## 2. Collections

| Game change | App | Action |
| --- | --- | --- |
| Two Collection Books (Classic, Rulers of Kunark), unlocked account-wide; sold in the Marketplace; Premium has Kunark, Deluxe both. | Catalogue from the client files (`src/shared/collections/catalogue.ts`), both books. | **NO APP CHANGE**. |
| Completing a page, chapter or book grants an achievement and a chat message; earlier completions grant them on the next zone entry. | Chapters carry an achievement id (`catalogue.ts:35`); the export reader is generic (`src/shared/outputs/achievements.ts`). Page achievements would give per-page completion. | **WAIT FOR LOGS**: `/outputfile achievements` after a page completion (page and book rows, their names) and the chat line on completing one. Then plan 2026-12-02-collections.md. |
| Ornamentation Tokens from meta books; "(Reusable Ornamentation)" label; right-click loose ornamentation back into a token. | Ornamentation tokens appear only as names in loot readers (`acquireEvents.ts`, `itemLookupParse.ts`). | **WAIT FOR LOGS**: how a reusable ornament prints in loot and in `/outputfile inventory`. |
| Find Item searches Collections (a new Collections location). | `/outputfile inventory` storages (`carryAll.ts:85`, `storageSnapshots.ts`). | **WAIT FOR LOGS**: does the inventory export gain a Collections location? If so, "In collection" per item (Collections Q4 answer) comes from it, and the "probably moved to your Dragon's Hoard or Depot" note (`storageSnapshots.ts:48`) can name it. |
| The completion lines (client text, `eqstr_us.txt` 15870-15872: `You have completed the collection page/chapter/book %1.`). | `achievementLog` files each as `Collections: %1` (`fold/src/modules/achievement_log.rs`); the Collections tab reads a chapter done from the dump's `C` OR that ledger (`shared/collections/view.ts chapterDoneOf`); the Achievements tab marks the same achievement. | **BUILT from the client text, unconfirmed by a log line yet** (branch `eqstr-pet-limit-1208`). Pages and books: owner question C1. |
| Item loot filters beat Auto-collections; Auto-collections merges into an existing copy first. | Loot lines (readiness item 21, auto-collect). | **WAIT FOR LOGS**: one auto-collected loot line (already on the launch-day list). |

## 3. Reincarnation

| Game change | App | Action |
| --- | --- | --- |
| Reincarnation grants a Race Completionist achievement; those who qualify get it at login. | Achievements export read generically; no race-completion tracker. | **WAIT FOR LOGS**: the row's name and components in `/outputfile achievements` (may give races done for the Leveling reincarnation panel). |
| Race and class unlock achievement icons updated (Modern UI). | None. | **NO APP CHANGE**. |

## 4. Artes, Stances and Invocations

| Game change | App | Action |
| --- | --- | --- |
| Artes can replace a Stance and Invocation; unlocked by a quest that starts with a forbidden scribe in Cabilis. | Readiness item 18 (activation lines, `classes.json`). Quest data comes from the wiki. | **WAIT FOR LOGS** (Arte activation line, already listed) and the post-launch wiki delta for the quest. |

## 5. Auction House

The app shows no commission, duration, slot count or listing rule: the only Auction House text is the
Bazaar tab's launch note (`src/shared/bazaarAuctionHouse.ts:13`, already behind `KUNARK_LAUNCH`), and
no code reads or advises listing items. So none of these facts has a place that would be wrong.

| Game change | App | Action |
| --- | --- | --- |
| Auction tab on auction merchants; list for a price with no limit or 3, 7 or 14 days; change or cancel; search by item or seller. | Bazaar tab reads trade chat only (`engine/crates/fold/src/modules/bazaar.rs`). | **NO APP CHANGE**; the Bazaar rework waits on AH lines (readiness item 20, owner Q3). |
| Purchases, cancelled and expired listings go to parcels from "Auction House"; a Delivery Voucher skips the parcel. | `Expedient Delivery Voucher` is a currency row (`src/shared/currencyWindow.ts:53`). | **WAIT FOR LOGS**: parcel and voucher lines (already listed). |
| 5% commission per sale; sale messages reach the lister even when another character on the account listed it. | Nothing computes it. The client's sale line is known (`client-files.md`). | **NO APP CHANGE**; **WAIT FOR LOGS**: the logged sale line (the commission is in it). |
| Listing slots sold in the Marketplace, up to 200 per account. | None (the edition table's 50 / 75 / 100 is in the readiness re-read only). | **NO APP CHANGE**. |
| No Drop, No Trade, temporary and No Storage items cannot be listed. | No listing advice anywhere; watchlist items come from trade chat. | **NO APP CHANGE**. |
| Listings returned after 30 days with no login on the account. | None. | **NO APP CHANGE**. |

## 6. +11 Gear and Spells

| Game change | App | Action |
| --- | --- | --- |
| +11 Spells, Disciplines and Gear available. | Gear: `maxItemTier` already +11 from launch. Spells: `SPELL_MAX_RANK = 10` (`src/shared/spellScale.ts:90`) and the I..X numeral readers (readiness item 19). | Gear: nothing new. Spells: **BUILT** on branch `kunark-spell-rank-11` (2026-12-07, not merged): the constant is gone; the spell and discipline rank cap is `statCaps.maxSpellRank` / `eraScope.spellMaxRankNow` (X, then XI from `KUNARK_LAUNCH`; the one pre-Kunark branch marked to go with the flag), read by the rank clamps, the tier ladder, the Spellbook / Simulate upgrade / Best spells / Pet rank sliders, the Upgrades tab and `spellRankReach`. The numeral table (`spellKey.RANK_NUMERALS`, engine `eqlog::names::RANK_NUMERALS`, parity fixture) reads XI as 11, plain Roman numerals, no other spelling. X to XI is not priced in motes (`SPELL_MOTE_MAX_RANK = 10`): the tier table's motes cell says "needs the Kunark raid ingredient" (`RAID_ITEM_TIER_TEXT`) and the per-mote ranking offers no XI. Still **WAIT FOR LOGS**: that the game prints rank 11 as XI. |
| +11 gear gives upgraded stats and creates an amplification exaltation that adds heroic stats. | The +11 exaltation row was "+11 slot ... heroic stats and more (details after launch)". | **BUILT** d5c38cf50: the row is `Amplification`, "Created at +11 (the Kunark raid ingredient): adds heroic stats" (`src/shared/itemStats.ts:582`). No flag of its own: only a +11 item shows it, and +11 exists only from launch. +11 stat sizes still **WAIT FOR LOGS** (a +11 item window). |
| Completing Kunark raids gives the ingredient to cross +11. | `RAID_ITEM_TIER_TEXT`. | **BUILT** d5c38cf50: "needs the Kunark raid ingredient". The ingredient's name **WAIT FOR LOGS**. |
| Rank 11 spells and disciplines get every normal rank-up improvement, EXCEPT a further mana or endurance cost cut. (The first, paraphrased copy of the notes had this backwards: "plus" a further cut.) | `spellUpgrade.ts` scaled the mana row linearly with the tier, so a rank 11 would have read a further cut. Spells stopped at X on screen (`SPELL_MAX_RANK = 10`, row above; XI from launch since `kunark-spell-rank-11`). | **BUILT** 9c40a25e2 (branch `kunark-rank11-cost`): the cost cut stops at +10 (`COST_CUT_MAX_TIER`); cast time, duration, magnitude, recovery, re-use and resist still scale to 11. No date gate: it is how rank 11 works; spells reach 11 from launch through the dated cap (first row). |

## 7. Zones and World

| Game change | App | Action |
| --- | --- | --- |
| Each zone sets its own Dungeon Crawl completion percentage; the tracker's title tooltip shows it. | The app hard-codes no percentage: it learns each zone's needed kill count from finished runs (`src/shared/crawlKills.ts:63`, `crawlNeed`). | **NO APP CHANGE** for the learning; **WAIT FOR LOGS**: the first finished run of each crawl after launch; a zone whose count moves joins `CRAWLS_RECOUNTED_AT_KUNARK` (below). Q4. |
| Plane of Hate's crawl completes at a lower percentage of required kills. | The measured Plane of Hate counts (153 to 181) would keep winning the "most often" vote for many runs. | **BUILT** 443dece58: `CRAWLS_RECOUNTED_AT_KUNARK` (`crawlKills.ts:104`, Plane of Hate, every tier). From launch a Plane of Hate run's need rests only on runs finished since launch ("The Dec 8 patch lowered the kills this crawl needs: the first run finished since sets the count."); before launch, and past rows from before it, read as they did. The new count is not stated, so it is learned, not set. |
| Locked doors keep collision when the model is missing or altered. | None. | **NO APP CHANGE**. |
| Fixed an out-of-era spawn in Lesser Faydark. | Mob era flags come from the wiki data. | **NO APP CHANGE**; the post-launch wiki delta. |
| Origin and return-to-start effects no longer skip some starting cities. | None (bind points not modelled). | **NO APP CHANGE**. |

## 8. Quests and NPCs

| Game change | App | Action |
| --- | --- | --- |
| Quest items can be handed to charmed NPCs that have a quest for them. | Hand-ins are read from the give line by NPC name (engine `gaps_threads_*`); nothing refuses a charmed NPC. | **WAIT FOR LOGS**: one hand-in to a charmed NPC, to check the give line names the NPC as usual and the pet sockets reader does not take it for a pet item. |
| Fixed script-added quest items sometimes missing from the corpse. | Drop rates from earlier logs may read low for such items. | **NO APP CHANGE** (rates follow the logs). |
| NPC-summoned pets no longer call or answer for help, and no longer give faction hits in certain cases. | Faction kill lists come from wiki mob pages (`src/shared/factionKills.ts`); the Gaps tab's kill-faction pairs come from the log (`gapKillFactionSamples.ts`); the crawl tracker already never counts NPC pets (`crawl_kills_rules.rs is_npc_pet`). | **NO APP CHANGE**: "certain cases" is not stated. **WAIT FOR LOGS**: kill an NPC pet whose master has a faction; if no faction line prints, Gaps pairs for pets learned before launch describe the old game. |

## 9. Items

| Game change | App | Action |
| --- | --- | --- |
| Attuned items can no longer go in the personal tradeskill depot; items already there stay. The reason given: attuned items could come back out of the depot unattuned. | The app never advises storage. It reads the depot (`carryAll.ts:114`), uses "stored in the depot" as proof of a tradeskill item (`gapForage.ts:22`, still true) and says "probably moved to your Dragon's Hoard or Depot" (`storageSnapshots.ts:48`), which still holds with the Hoard. No attunement is modelled anywhere (grep: no "attune" in `src/` or the engine). | **NO APP CHANGE**. |

## 10. Pets

| Game change | App | Action |
| --- | --- | --- |
| Pet summons check the pet limit when the spell lands, not at cast start; a pet that dies or is dismissed mid-cast no longer blocks the new one. | The engine retires pets on a new claim past `KUNARK_SUMMONED_PET_CAP` = 3 (`engine/crates/fold/src/combat/petcap.rs:26`), never on a cast start, and reads no limit line. | **NO APP CHANGE**; the limit line's numbers are already on item 17's checklist. |
| Quick Buff buffs all active pets and group members' pets. | Quick Buff bursts: `QUICK_BUFF_BURST_MS` = 5 s (`procdetect.rs:45`), the buff timers' anchor (`modules/buffs.rs:597`); one summoned-pet buff slot (readiness item 17, not built). | **WAIT FOR LOGS**: a Quick Buff with 2 or 3 pets and a grouped pet class: do all landings fall inside 5 s, and which pet does each landing name. |
| Pet window: taller, buff rows, timer/counter/limited-use options. | None (UI). | **NO APP CHANGE**. |
| The pet limit lines (client text, `eqstr_us.txt` 15785, 15786, 15790-15795) and the Arte lines (15638, 15642-15646). | `petLimit` and `arteChange` events (`eqlog/src/parse/petlimit.rs`, `casts.rs classify_arte`); your own limit line's `%2` is your summoned-pet cap (`fold/src/combat/world/succession.rs`) until a stance, invocation or Arte line; group mates keep the dated 3. | **BUILT from the client text, unconfirmed by a log line yet** (branch `eqstr-pet-limit-1208`). Check the first logged line against `tests/pet_limit_lines.rs`. |

## 11. Spells and Abilities

| Game change | App | Action |
| --- | --- | --- |
| Spell upgrades lower the required level by 1 per 2 ranks (rank 10 is 5 lower), for casting, memorizing, sets, loadouts, combat abilities, disciplines; class line "SHD(55) (50)" in green, and the Level: line. | Spell unlock levels, Loadout, Best spells. | **OTHER BRANCH**: built on `kunark-spell-level`. |
| (Follows from the row above; owner, 2026-12-07: "We can recommend they upgrade a higher spell potentially too.") A spell up to 5 levels above the character is usable now at +2 per level above (level 48: a level 52 spell at +8, a level 53 one at +10). | Spells > Spell upgrades ranked only spells the log saw, by gain per mote. | **BUILT** on branch `kunark-upgrade-reach` (not merged): `shared/spellRankReach.ts` and the tab's "Reach higher spells sooner" section (rank that casts it now, earlier steps, motes, the rank the log saw or "needs the spell"); empty before launch through `spellRankLevelDrop`. Q6. |
| A lower rank no longer overwrites a higher rank of the same spell on a target. Spell-blocked messages show each spell's rank. | No app rule assumes a lower rank overwrites: the stacking solver compares spell ids and caster levels, never ranks (`src/shared/spellStack.ts:317`); buff timers follow the landing lines. The blocked line regex (`engine/crates/fold/src/modules/buff_conflicts.rs:83`) captures names with any rank, and the conflict map drops a pair of one spell with itself after folding ranks (`src/shared/buffConflictsSeen.ts:73`). | **NO APP CHANGE**. **WAIT FOR LOGS**: one blocked line with ranks: if the rank prints as a roman numeral it folds; another shape (`(Rank 5)`) needs `parseSpellRank` taught it. |
| Recourse spells use the rank of the spell that triggered them. | Recourse grants are the catalog's (`src/shared/levelUnlocks.ts:211`); ranks are not applied to them. | **NO APP CHANGE** (no rank scaling of recourse exists to be wrong). |
| Spellblade: pet, warder and swarm-pet spells cannot proc; with one in gem 1 no proc fires; fixed two procs summoning two pets. | Procs are inferred from cast-less landings (`procdetect.rs:4`); nothing predicts Spellblade procs. | **NO APP CHANGE** (the log stops showing them). |
| Only spells cast from gems can Twincast; procs, clickies and the like cannot. | No twincast counting or attribution anywhere (grep: only AA table text). | **NO APP CHANGE**. |
| Berserker Blood Rune on finishing blows, deadly strikes, double and triple bow-shot crits. | `'Blood Rune'` effect words (`src/shared/aaEffectTable.ts:114`, "Crit damage as a shield") stay right. | **NO APP CHANGE**. |
| Regrowth and Cantata of Replenishment share the endurance slot of their base spells. | Stacking reads the player's own `spells_us.txt` slots and the seen-conflict map. | **NO APP CHANGE**; **WAIT FOR LOGS**: after the patch, check both rows' slots in the client file (the 2026-12-01 check's method) and that the Loadout tab stops pairing each with its base spell. |
| Fixed Frenzied Strength and similar regen/degen ticks growing when extended by focus or AA. | Tick amounts come from the log. | **NO APP CHANGE**. |
| The Dragon Punch ability description now names Tail Rake for Iksar. (Missing from the first, paraphrased copy of the notes.) | The app shows no Dragon Punch description anywhere: `src/main/data/classes.json` holds only the skill's name, level 25 and kind, and Tail Rake as a separate MNK skill at 25; `wikiPages.json` holds page titles only. The combat meter already gives Tail Rake its own row in Dragon Punch's seat. | **NO APP CHANGE**: description text only. |

## 12. Combat

| Game change | App | Action |
| --- | --- | --- |
| Thrash, Rampage and Destructive Force skip targets out of sight, removing "You can't hit them from here". | Nothing parses that message (grep over `src/`, the engine and the message overlay baseline: none). | **NO APP CHANGE**. |

## 13. User Interface

| Game change | App | Action |
| --- | --- | --- |
| Floating Text Anchors (8 anchors, filters, `/fctanchors`). | None (screen text, not the log). | **NO APP CHANGE**. |
| Combat Text options split; Hidden Text menu; pet resists and DoT ticks under Done by Your Pet; text fades. | None. | **NO APP CHANGE**. |
| Target ring uses consider colors. | None. | **NO APP CHANGE**. |
| Item Display previews the post-merge name, stats and effects with a mote or matching item in the merge slot. | The Gaps window capture reads name, tier and stats (`src/shared/itemWindow.ts`). A capture taken with something in the merge slot may show the next tier's name and numbers. | **WAIT FOR LOGS**: capture a window with a mote in the merge slot and see how the preview is marked, so the reader can refuse it. |
| Item Display: fixed bane damage hidden. | The window reader's number pairs take a `Bane` key (`itemDelevel.ts` PAIR). | **CHECKED** on the owner's Green Jade Broadsword window (2026-12-08, branch `item-window-bane-ratio`): `Bane Dmg: Shissar 1` is read as its own line (`Bane DMG: Shissar 1`, the pages' form; DMG stays 12). The same window prints a second, bracketed ratio with bane included, `Ratio: 0.48 (0.52)`: the Ratio check read the line as NaN and complained; it now reads the first number (`itemWindow.ts checkRatio`). The app has no place for the bane ratio, so it is not kept. Wiki gaps on the page: Base Dmg 12 (page 11), Dmg Bon 13 and the Bane line missing. |
| Item Display: fixed upgraded stats showing one point low. | The +0 rules were read off those windows: "Bloodsoaked Gauntlets +1 at 0/2 read Mana and End 104 from a base of 95 ... Pyrosilk Robe +5 at 0/32 reads AC 19 and INT 19 from 13, where rounding said 20" (`src/shared/itemUpgrade.ts:41`, `scalePrimary` `:232`, floor). After launch a +N window can read one higher, and a base worked back from it one too high, which the Gaps "Update page" compare (`src/shared/itemWindowDiff.ts`) would call a page fault. | **BUILT** 5dfd59fa1: from launch a +N window read carries `WINDOW_FIX_NOTE` beside its +0 offer (`itemDelevel.ts:46`, `itemWindow.ts:579`), and the compare does not call a worked-back number exactly one above the page's a difference (`itemWindowDiff.ts:104`). The rules are unchanged (the new rounding is not stated). **SETTLED** by the owner's post-launch windows (Q3): a whole tier still floors, and between tiers a stat over ten takes the merge curve, `floor(base + base * log2(totalProgression) / 10)` (`scalePrimary`, from launch); the rounding branch is gone and a primary stat has no other reading. A stated SV VOID is +1 a tier from launch (`upgradeStatClass`, Blood's Unity 30/35/40). Weapon DMG takes the same merge-curve floor from launch (`scaleDamage`; Dagas, the arrows, Blood's Unity). Left: Backstab between tiers. |
| Item search for Backstab includes Backstab Damage weapons. | None (game search). | **NO APP CHANGE**. |
| Buff right-click menus: Show Buff Timer / Counters / Limit Uses. | None. | **NO APP CHANGE**. |
| AA tooltips and hotkeys fixed after gains, resets, levels, class change, granted abilities. | None (UI). | **NO APP CHANGE**. |
| Chat window renames. | None. | **NO APP CHANGE**. |
| Alt + right-click a slider to type a value. | None. | **NO APP CHANGE**. |
| Task steps and descriptions can include item links. | Task lines feed the quest journal and quest evidence. | **WAIT FOR LOGS**: a task update line that names an item, to check no link markup reaches the log text. |
| Raid Request window closes on entering or resuming a raid. | None. | **NO APP CHANGE**. |

## 14. Bug Fixes and Performance

| Game change | App | Action |
| --- | --- | --- |
| Client stability; UI and crowd rendering. | None. | **NO APP CHANGE**. |
| Alt, Ctrl, Shift sticking while dragging a window. | None. | **NO APP CHANGE**. |
| Focus issues when alt-tabbing. | None. | **NO APP CHANGE**. |
| A joke line about Dark Elf models. | None. | **NO APP CHANGE**. |

## Owner questions

- **Q1. Aliases.** When one character plays under several names (likely one log file per name), should
  the app treat them as one character (shared progress, storage, quests, factions, Gaps; guild and
  loadout labels kept per name), as in the design above? If so: link them automatically when two logs
  on one server are both written after launch (EQL allows one character per server), offer the link
  for the player to confirm, or only by hand in Preferences? Which name should the app show?
  **Answered (owner, 2026-12-07):** "Yes but we don't know how that will show up in the games filenames
  and logs". Aliases will be treated as one character; the design (linking, the name shown) waits for the
  launch-day logs and file names (on the readiness plan's launch-day list).
  **Answered (owner, 2026-12-08):** "all characters on the same server should share the same items etc,
  and we just need to stitch the logs togther". Linked automatically by server, no prompt; slice A
  built (section 1, "As built").
- **Q2. Launch hour.** The notes give 11am PT (19:00 UTC) on Dec 8; the Kunark flag flips at local
  midnight on Dec 8. Keep midnight, or move `KUNARK_LAUNCH` to 11:00 PT? (Moving it changes the level
  cap, +11, the era auto-tick, the Auction House note and every rule here at once; the engine's
  log-line date switch would also need the hour.)
  **Answered (owner, 2026-12-07):** keep local midnight Dec 8: "flip it at midnight local time, if they
  have added features for a few hours who cares".
  **Superseded (owner, later 2026-12-07):** the flag moves to the start of the downtime, 06:00 PT =
  2026-12-08T14:00:00Z: "so at the start time of the outage forward we assume kunark settings" (branch
  `kunark-flag-outage-start`; the downtime times are at the top of this file). BUILT there: the app
  constant, every reader's comment, and the engine's three switches (no protocol change).
- **Q3. Item stat rounding.** The patch says the item window showed upgraded stats one point low. The
  app's +N stat rule was fitted to those windows, so it is probably one low on some stats (primary
  stats over 10, weapon damage) for the gear table, BiS and compare too. Once a few post-launch +N
  windows are read, should the corrected rule apply to every date (the server likely always had the
  higher number) or only from launch?
  **Answered (owner, 2026-12-07):** "I mean it goes into affect when kunark comes out. I'm just trying to
  make it so users you forget to update still get the correct data post patch date. Make sense? But not
  incorrect data today". BUILT on branch `kunark-stat-rounding` (not merged): from `KUNARK_LAUNCH` a
  primary stat over ten rounds where it floored (`itemUpgrade.ts scalePrimary`, the one gate, pre-launch
  branch "remove with the flag"); every window the floor was read off is one point low or exact under it
  (Bloodsoaked 104.5 -> 105, AC 18.7 -> 19; Pyrosilk 19.5 -> 20; Thelvorn WIS 19.125 stays 19). A +N
  window is worked back with the same rule.
  **Settled (owner's windows read after the patch, 2026-12-08; branch `item-window-merge-curve`):** the fix
  was not rounding. Seahorse Scale Cloak +3 at 0/8 reads SV Cold 45 from 35 (45.5: rounding and a ceiling
  say 46), so a whole tier still floors. Bloodsoaked Gauntlets +8 at 79/256 reads AC 31, HP 239, Mana and End
  174 (bases 17, 130, 95): the straight line (effective 8.309) gives 31.1, 238.0, 173.9, which no rounding
  reads as both HP 239 and AC 31; the merge curve log2(335) = 8.388 gives 31.3, 239.0, 174.7, and its floor
  reads all four (its rounding says 175, its ceiling 32). From launch `scalePrimary` is
  `floor(base + base * log2(totalProgression) / 10)`: the same as before at every whole tier, up to a few
  points higher between tiers. A primary stat has no other reading now (`otherReading`). Blood's Unity +10:
  DMG 22, Dmg Bon 10, ratio 1.1, Accuracy 25%, every 15 to 30 as the rules give them; its SV Void reads 40
  where the page's +25 scales to 50 under any rounding. Torrid Corruptor (+0) matches its page but for Dmg
  Bon (window 30, page 20). Still open: DMG and Backstab between tiers (a weapon window at a state where
  the line's floor and the curve's differ: DMG 11 at tier 4 + 8/16 reads 15 on the line, 16 on the curve;
  DMG 20 at 4 + 7/16, 28 or 29; Backstab 15 at 5 + 9/32, 18 or 19), and Blood's Unity's SV Void (a window
  of it at another tier, or at +0).
  **Owner's second windows (2026-12-08; branch `item-void-flat`):** Blood's Unity +0 (SV Void 30, page
  25: a wiki gap; Ratio 0.55, no Accuracy), Blood's Unity +5 at 13/32 (all 23, Void 35, Accuracy 13.7%,
  DMG 17, Ratio 0.85, Weight 2.6), Bloodmoon +8 at 7/256 (DMG 32 from 18, STR 18, Accuracy 20%, Weight 0.9,
  Dmg Bon 13 which its page lacks, Ratio 1.143, no Void with one trigger stat). Torrid Corruptor was read
  at level 50.
  - SV VOID SETTLED: a stated SV Void is base + tier, like the synthetic one (30, 35, 40; the primary rule
    says 46 and 60). From launch `upgradeStatClass('SV VOID')` is `flat`; before launch unchanged.
  - DMG NOT SETTLED: Blood's Unity +5 at 13/32 reads 17 where the app's floor on the line says 16 (5.95),
    so that rule is wrong after the patch; the curve's floor (6.04) and rounding (5.95 -> 6) both say 17.
    Bloodmoon (14.45 / 14.47) and Blood's Unity +10 (exact) fit everything. The app still shows 16 and a
    window of this state works back to `?` on DMG. Settles it: a whole-tier window whose DMG increment is
    .5 or more, e.g. Blood's Unity +5 at 0/32 (11 x 0.5 = 5.5: floor 16, rounding 17) or Bloodmoon +1 at
    0/2 (1.8: 19 or 20) or +7 (12.6: 30 or 31). Backstab: no window.
  - DMG BON: the window prints the item's own number, not a level formula: two 1H weapons read 10
    (Blood's Unity, its page's 10, the same at +0, +5, +10) and 13 (Bloodmoon); a level-only bonus would
    read the same for both if one character opened them. The app copies the page's Dmg Bon and models no
    level bonus. So Torrid Corruptor's 30 (level 50) against its page's 20, and Bloodmoon's 13 missing
    from its page, are wiki gaps.
  - RATIO: the game prints up to three decimals (1.143, 0.85, 0.55); the app's item window printed one
    (1.1, 0.8). Fixed: `ItemWindow.tsx ratioText`.
  **Owner's third windows (2026-12-08; branch `item-dmg-merge-curve`):** Mithril Champion Arrows +4 at
  0/16 (DMG 15) and 8/16 (DMG 16), Fire DMG 3, Range 190; Dagas +6 at 2/64 (DMG 17, AC 32, HP 160, STR 9,
  AGI 8, Void 6, Accuracy 15.1%, Weight 1.2, Ratio 0.81, Dmg Bon 10); Thornstinger +5 at 4/32 (DMG 18,
  Backstab 15, HP 75, STR/AGI/DEX 10, Void 5, Accuracy 12.9%, Weight 1.1, Ratio 0.947, Dmg Bon 9); Fangol +0
  (DMG 29, Delay 35, Ratio 0.829, STR 3, STA 10, DEX 10, SV Poison 5, Weight 8.0, Dmg Bon 25).
  - DMG SETTLED: the floor on the merge curve, like a primary stat. Dagas DMG 11 at 2/64 is 6.65 on the
    curve (6.63 on the line): 17 is the floor, rounding says 18. The arrows' 11 at 8/16 (line 4.95, curve
    5.04) and Blood's Unity's 11 at 13/32 (5.95, 6.04) read 16 and 17: the line's floor says 15 and 16.
    The arrows at 0/16 (4.4 -> 15) is a whole tier, the same either way. From launch `scaleDamage` is
    `base + floor(base * log2(totalProgression) / 10)`; DMG has no other reading now.
  - BACKSTAB NOT SETTLED: Thornstinger's 12 (its page states none; a rogue piercer defaults to its DMG,
    `wikiDefaultBackstab`) at 5 + 4/32 is 3.08 on the line and 3.10 on the curve: 15 either way. The
    line stays; `otherReading` now names a Backstab the curve's floor would take one lower (was rounding).
    Settles it: a backstab weapon at a state where the two differ, e.g. Backstab 15 at 5 + 9/32 (18 or 19)
    or Thornstinger (12) at 6 + 40/64 (line 15, curve 16).
  - Every small stat (Dagas STR 3 -> 9, AGI 2 -> 8; Thornstinger 5 -> 10), AC, HP, Void, Accuracy, Weight,
    Range and the unchanged Fire DMG fit. Wiki gaps: Dmg Bon missing from Dagas (10), Thornstinger (9) and
    Fangol (25).
  **Owner's fourth windows (2026-12-08; branch `item-plus11-window`):**
  - Fungus Covered Scale Tunic +2, no tier bar shown: AC 26, STR/INT 4, AGI/DEX -8, Void 2, HP Regen 32,
    Weight 1.5. Only 2 + 3/4 fits (AC 26 needs 2/4 or more, Weight 1.5 needs 3/4), and there every page number
    fits; a penalty of -10 shrinks by the tier (-8). Wiki gaps: HP Regen (base 30) and BST.
  - Thornstinger +11, the first +11 window (no tier bar): DMG 27, Backstab 20, HP 115, STR/AGI/DEX 16 (+1
    heroic each, yellow), Void 13, Accuracy 27.5%, Weight 0.1, Ratio 1.421; amplified with itself. From DMG
    12, Backstab 12, HP 50, STR/AGI/DEX 5. NOT BUILT, recorded (`itemUpgradeKunarkWindows.test.mts`):
    tier 11 on the +10 rules fits STR 16, Accuracy 27.5, Weight 0.1 and misses HP (105), DMG (25), Backstab
    (18), Void (11); "+11 is worth 13 levels" fits HP, DMG, Void and misses Backstab (19), STR (18), Accuracy
    (32.5). No one level fits HP (13 to 13.2) and Backstab (13.33 to 15) together, so the amplification adds
    something item-specific. +11 still reads +10's numbers (`ITEM_STATS_KNOWN_MAX_TIER`). Settles it: a
    second +11 window, best an item with a stat over ten, DMG and no Backstab, beside its +10 window.
  - Bo Staff of Trorsmang +0, +1, +11 (the owner's screenshot, 2026-12-08): +1 is the model exactly; +11 DMG 42 ->
    96, STR/STA 10 -> 21 (+2 yellow), Void 13, Accuracy 27.5%, Weight 5.0 -> 0.1. With Thornstinger: DMG, a primary
    over ten (level 13), a small primary (+11), synthetic Void 13, Accuracy and Weight up to 5.0 are BUILT (branch
    `item-plus11-rules-1208`, itemUpgrade.ts "+11"). Still at +10: Backstab (settles: another +11 backstab weapon
    with its base), Weight over 5.0 (a +11 item whose base weighs more than 5.0, best over 10.0), a stated SV Void
    (a +11 item whose page states SV Void), Range (+11 arrows or a bow), the regens and Haste (a +11 item stating one).
  - Every item window in the owner's screenshots of 2026-12-08 read again (21 windows in 16 screenshots, branch
    `item-plus11-evidence-1208`): the only +11 windows are Thornstinger and the Bo Staff, both above. The rest are +10 or
    lower (Bloodsoaked +8, Seahorse +3, Blood's Unity +0/+5/+10, Torrid Corruptor, Bloodmoon +8, Mithril Champion Arrows
    +4 twice, Fangol, Dagas +6, Thornstinger +5, Wu's Fist of Mastery +10, Fungus tunic +2, Green Jade Broadsword, Blades of
    Strategy and Tactics, Celestial Fists, Imbued Fighters Staff, Bo Staff +0/+1). None settles an open stat: one +11
    backstab weapon (Thornstinger +5's 15 fits the rule; its +11's 20 does not fit level 13), no +11 base over 5.0 Weight,
    no +11 page-stated SV Void, Range only at +4 (190 fits), a regen only at +2, no Haste anywhere. No window contradicts
    a rule; Wu's Fist +10 fits (DMG 16 -> 32, WT 0.5 -> 0.1, 25%). New fixtures: Wu's Fist +10, the +0 page checks, and
    Green Jade Broadsword (the window's Base Dmg 12 against the page's 11, a wiki gap). Bo Staff Dmg Bon reads 28 at +0/+1
    and 49 at +11; it is not a tier stat in the model and stays unscaled. Still at +10, unchanged: Backstab, Range, regens,
    Haste, a stated SV Void, Weight over 5.0. Settles them: a second +11 backstab weapon; any +11 item weighing over 5.0 at
    +0; a +11 item whose page states SV Void; +11 arrows or a bow; a +11 item with a regen or Haste.
- **Q4. Dungeon crawl counts.** Only Plane of Hate is learned again from launch (the one crawl the notes
  say changed). The notes also say each zone now sets its own percentage. Keep the other crawls' learned
  counts until a post-launch run shows a different one, or relearn every crawl from launch ("? (learning)"
  everywhere until each is run once)?
  **Decided (coordinator, 2026-12-07):** the other crawls keep their learned counts; only Plane of Hate is
  learned again from launch.
- **Q5. One-point tolerance in the page compare (rules 19).** From launch, a +N window whose worked-back
  number is exactly one above the wiki page's is not flagged as an "Update page" difference (to avoid
  wrong wiki edits from the old rounding). That narrows the 2026-12-06 AH1 compare row for +N windows
  until the rule is re-measured. Keep it?
  **Decided (coordinator, 2026-12-07):** kept until re-measured, or changed by the Q3 work. Changed on
  `kunark-stat-rounding`: with the rule corrected, a one-point gap is forgiven only on a number the other
  reading (a ceiling over ten; DMG and Backstab rounding) would take back to the page's own, and the
  window names those numbers. Every other gap is a difference again.
- **Q6. Higher-spell upgrades in the mote ranking.** The Spell upgrades tab now lists, from launch, spells above your level that an upgrade makes usable now, in their own section, cheapest first. The tab's main table ranks the next tier of spells you hold by how much of its own damage or healing it adds per mote; unlocking a spell has no such figure, so it is not mixed into that ranking. Keep it a separate list, or should unlock-now upgrades be ranked against ordinary upgrades (which needs a new scoring rule, for example a fixed bonus for a new spell, or its damage per mote against the spell it would replace)?
  **Decided (owner, relayed 2026-12-08: "go with your recommendation"):** keep the separate list; there is no honest shared score.

- **C1 (2026-12-08, collections): show a page or book as complete on the Collections tab?** The log
  now files `You have completed the collection page|book <title>.` (and the chapter line, which the tab
  already reads). The tab draws no done state for a page or a book today, so this is a design choice:
  where it shows (a tick on the page's case header and in the page list; a line under the book), and
  how a page is matched, since page titles repeat across chapters (`Bard` is both a Kunark Class Armor
  page and a Class Epic Weapons page) and an epic page's achievement is `Collections: Bard Epic`, not
  its title. Options: (a) match by title only where the title is unique, else leave it; (b) a page
  is done when every item on it is held or the line names it (needs the first logged line to see
  whether `%1` is the title or the achievement's name); (c) wait for the first logged line, then
  decide. Default if no answer: (c).
  **Decided (owner, relayed 2026-12-08: "count the achievements when they don't have the items"):** a page is complete when its achievement is (the export's `C` or the log's page line, which prints the title); its pieces read In collection. Built on `eqstr-pet-limit-1208`. Book done state not built.
## Client files (2026-12-08)

The patched client files on the owner's install (`spells_us.txt`, `dbstr_us.txt`, `spells_us_str.txt`,
`Resources/Collection*.txt` 2026-12-07 17:53; `eqstr_us.txt`, `eqgame.exe` 2026-12-08 03:07), checked the
2026-12-01 way, now `docs/community/agent/CLIENT_FILES.md` (snapshot `2026-12-08_0307`; the spell diff ran
against the app's saved parse of 2026-12-03). Read before the 06:00 PT downtime: the server side may differ.

| Finding | App | Action |
| --- | --- | --- |
| Layout unchanged: 191 fields a row, shift 18; both readers find the slots; Plague, Scourge, Strength, the Spirit buffs, Talisman of Altuna, Ice Comet, Healing Touch read right. | Both readers. | **NO APP CHANGE**. |
| 511 keys "removed": 509 are rank XI names (`Fire XI`), the app's own key change (XI is a rank word since 997c70dd4), not the game. | `spellKey.RANK_NUMERALS`. | **NO APP CHANGE**. |
| 5 new spell ids 74154-74158 (Drolvarg Disguise, Golem Plating, Corruption of Life, Nem Ankh's Mark, Shadowed Soul); Illusion: Vah Shir renamed Illusion: Kerran (2826, 6586). | No code names either. | **NO APP CHANGE**; wiki. |
| About 30 self buffs moved to duration code 50 (until cancelled): Arch Lich, Demi Lich, Shroud of Undeath, Shroud of Death, Bladecoat, Eagle Eye, Falcon Eye, Call of Fire / Ice / Darkness, Voice of the Berserker, Shield of the Magi, Mask of the Hunter / Stalker, Phantom / Phantasmal Armor, and more (the diff report lists them). Not in the patch notes. Pages still state minutes (Arch Lich 19). | Spell sets already read 50 as permanent (`spellMetrics.durationMsAt`); the buff timers gave 50 back to the page and counted down. | **BUILT** (branch `patch-1208-client-files`): `SpellStats::is_permanent` also takes the player's own code 50 (`ClientDuration::is_permanent`); test `client_formula_floor.rs` `code_50_in_your_file_makes_the_buff_permanent`. Decided at landing: a row landed before the file is read keeps its countdown to the next cast. Wiki pages: owner's list. |
| About 65 single-target buffs and heals moved from target type 5 to 51; Speed of the Shissar 5 -> 41 (group) and haste 166 -> 175. | Numeric target type is read only for group spells (3, 40, 41) and lifetaps (13). | **NO APP CHANGE** (data flows from the file). |
| Regrowth gains slot 2 effect 189 (endurance regen), Cantata of Replenishment slot 3 effect 189: the notes' "share the endurance slot of their base spells". | Stacking reads the slots from the file. | Section 11's client-file check **DONE**; the Loadout pairing still WAIT FOR LOGS. |
| Wrath of Nature: resist adjust -100 -> -200, two trigger slots (374). Harm Touch XII, Lay on Hands XII formula changes. | From the file. | **NO APP CHANGE**. |
| `eqstr_us.txt` 15534 ", further upgrades require a beyond potential mote." / 15535 "... combined with this powerful mote.": the +11 ingredient's name. | `RAID_ITEM_TIER_TEXT` said "needs the Kunark raid ingredient". | **BUILT** (same branch): "needs a Beyond Potential Mote (Kunark raids)", and the Amplification row. Unconfirmed by a log line. |
| `eqstr_us.txt` pet limit lines 15785-15795 and collection completion lines 15870-15872 (already listed in `2026-11-28-kunark/client-files.md`). | Not parsed. | Built from the client text on branch `eqstr-pet-limit-1208` (owner 2026-12-08: "if we can get real data from eqstr_us.txt why not?"). |
| A second client update, `spells_us.txt` 2026-12-08 08:00 (snapshot `2026-12-08_0800`, diffed against `2026-12-08_0307`: the first patch caught by the backups): one change, Word of Redemption (1523) heal 7500 -> 2500. | Heal figures from the file. | **NO APP CHANGE**; wiki page (owner's list). |
| Rank XI rows in the client (`Fire XI`, `Fire XII`) are old level-254 NPC spells: EQ Legends' spell ranks have no rows of their own. | The rank XI model (`spellUpgrade.ts`, `COST_CUT_MAX_TIER`, `maxSpellRank`) is in 0.1.67. | Cannot be checked against the file; the first rank XI cast in a log is the check (launch-day list). |

## Exports and /alt list after the patch (2026-12-08)

Drywrought's `/outputfile` exports at 10:05 (WAR loadout) and 10:33 (SHD/DRU/WIZ), and his `/alt list` and
`/pet inventory check` in the live log at 10:05 and 10:33, run through the app's own readers (branch
`exports-1208-check`).

| Finding | App | Action |
| --- | --- | --- |
| Formats unchanged: inventory 3,137 of 3,137 lines read (2 headers, 2,972 item rows, 163 keyring; `Hoard N` 150, `Personal-DepotN` 210), achievements 2,369 rows of 2,369 (34 categories), factions 225 of 225, spellbook 845 of 845 (SHD book 903 of 903). | All four readers. | **NO APP CHANGE**. |
| The inventory export has no Collections location and no "(Reusable Ornamentation)" name (the character has collected nothing yet). | `storageSnapshots.ts`. | Still **WAIT FOR LOGS** after an item is collected. |
| A `Rulers of Kunark` achievement family (General, Progression, Exploration, Raids, Hunter, Collections; 96 achievements). Collections rows come as chapter (`Collections: Class Epic Weapons`), page (`Collections: Anthemion Armor`, `Collections: Bard Epic`) and book (`Collections: EverQuest`, `Collections: Rulers of Kunark`). All 5 catalogue chapters join the dump. | The tab reads families from the file; Collections joins chapters only. | **NO APP CHANGE**; page and book rows could give per-page completion (plan 2026-12-02-collections.md). |
| `Deity Unlock - Luclin`: an 18th deity in the block. | `planner/deity.ts DEITIES` (closed table from the block). | **BUILT**: Luclin added. |
| Kunark achievements name `The Ruins of Sebilis` (Traveler, Hunter, Conqueror). | Zone join of achievement names (`bookRows.namedZone`). | **BUILT**: alias `Ruins of Sebilis` on `sebilis`. Then the other four, stems proven from the install (`Resources/ZoneNames.txt` id, the stem eqgame.exe registers for it): `Cabilis` is cabeast's name (106), `Tomar's Terrorfields` is now the `firiona` row's name (84; Firiona Vie kept as its retired old name, owner 2026-12-08), new rows `veksar` (109) and `chardokb` (277, brewall map only), placed on the World map beside Lake of Ill Omen and Chardok. |
| `/alt list`: maxed AAs gained ranks (Innate Eminence 10 -> 12 points, Combat Fury 5 -> 7%, Natural Durability 12 -> 13.25%, Finishing Blow 300% at 55 -> 400% at 56, 26 rows); a maxed row prints its top rank and the new one. The new block's text fits no rank of the table and its cost can fit a low one: Natural Durability read 2 (was 4), Double Riposte 1 (was 3). | `aaList.aaRowListRank`. | **BUILT**: two blocks are neighbour ranks; a pair further apart takes the block its text read. **BUILT** (branch `aa-kunark-window-1208`): the 26 new tops from the owner's AA window (screenshots, 2026-12-08) in `aaOfficial.ts` `KUNARK_RAISES`, each row citing the window; the next rank's price from its Cost column, every other new rank's price and value `?`. The 10:05 list now reads every rank the window shows (fixture `tests/fixtures/aaList/owner-kunark-war-shm-mnk-2026-12-08.txt`); Rampage, Purify Body and Area Taunt print look-alike blocks and come from purchase and use lines. Rampage: 4 ranks for WAR and BER (`CLASS_TOPS`; BER unmeasured), rank 3 level 50 and rank 4 level 55 from the Next Rank panel. |
| `/alt list`: 12 new rows (Rabid Bear, Planar Power, Innate Enlightenment, Radiant Cure, Virulent Paralysis, Living Shield, Technique of Master Wu, Strikethrough, Energetic Attunement, Distant Strike, Reincarnation: Class Completionist, Reincarnation: Race Completionist; `Reincarnation: Completionist` gone) and two empty placeholders (`Race Reincarnation: Drakkin`, `Race Reincarnation: Race 18`). | AA table (wiki). | **BUILT** (branch `aa-kunark-window-1208`): the 10 rows in `aaOfficial.ts` `KUNARK_ROWS` (the list's rank-1 text, the window's Max, rank 1's cost, the window's Timer: Rabid Bear 3, Radiant Cure 8, Virulent Paralysis 124, Distant Strike 47), ahead of the wiki; rank 1 at level 51 from the window's Next Rank panel (owner, 2026-12-08: "the current level say 1 incorrectly, the next says 51"), higher ranks `?` (`Requirements: Level 51/?/?`; branch `aa-kunark-level51-1208`). Strikethrough's ranks 1 and 2 from the window's rank panels: 10% at 51 for 2 points, 15% at 53 for 3; rank 3 `?` (branch `aa-strikethrough-1208`). Radiant Cure's rank 1 panel: activation 153, refresh 0:03:00, timer 8, level 51, 2 points, so it reads as an activated AA (Timers link); ranks 2 and 3 `?` (branch `aa-radiant-cure-1208`). The same window shows Mass Group Buff 1/1 timer 1 and Improved Bash 1/1, as the app has them. The five Class rows are `Warrior/Monk/Shaman`, unsplit (printed on WAR/MNK/SHM, not SHD/DRU/WIZ). The Archetype three by the run that printed them (`SEEN_IN_RUN`). `Reincarnation: Completionist` renamed `Reincarnation: Class Completionist` (same #26200). `Reincarnation: Race Completionist` (#26203) added from the owner's window (Special tab): 3 ranks, rank 1 +1% max HP, ranks 2 and 3 `?`, Requirements Level 1 (real for an earned cost-0 AA); it waits among the race lines on the Special tab and feeds a Max HP stat line (branch `aa-race-completionist-1208`). Each shows on Wiki Gaps until the page has it. |
| `/pet inventory check` at 10:05: the same five rows as Dec 7, same shape. | Engine `pet_gear.rs`. | **NO APP CHANGE**. |

## Status

- 2026-12-07: opened. Built on branch `kunark-patch-1208` (not merged): 443dece58 (the flag helpers and
  the Plane of Hate crawl), 5dfd59fa1 (item window fix note and compare), d5c38cf50 (+11 Amplification
  row and raid ingredient words). The spell level rule is on `kunark-spell-level`. Nothing seen on
  screen; everything above that says WAIT FOR LOGS is on the readiness plan's launch-day list.
- 2026-12-07: notes replaced with the owner's word-for-word Discord paste. The rank 11 row was backwards
  (the cost cut stops at +10): BUILT 9c40a25e2 on branch `kunark-rank11-cost` (not merged). Rows added
  for Dragon Punch's description and the attuned-items reason (both NO APP CHANGE); downtime times at
  the top.
- 2026-12-07: the +11 spells row BUILT on branch `kunark-spell-rank-11` (not merged): the spell and discipline
  rank cap follows the Kunark flag (X, then XI), XI parses, and X to XI reads "needs the Kunark raid
  ingredient" with no mote price.
- 2026-12-08: the pet limit lines BUILT on branch `eqstr-pet-limit-1208` from the client's own text
  (`eqstr_us.txt` 15785, 15786, 15790-15795), unconfirmed by a log line yet: each parses as a `petLimit`
  event; the `pets` form's `allowed` (`%2`, printed to you alone) becomes your summoned-pet cap until a
  stance, invocation or Arte line (the Arte lines 15638, 15642-15646 parse as `arteChange`). Group
  mates keep the dated cap of 3 (section 10).
- 2026-12-08: the collection completion lines BUILT on branch `eqstr-pet-limit-1208` from the client's
  own text (`eqstr_us.txt` 15870-15872), unconfirmed by a log line yet: each files `Collections: <title>`
  in the `achievementLog` ledger, and a chapter reads done on the Collections tab from the dump's `C` OR
  that ledger. Page and book done states wait on owner question C1 (section 2).
- 2026-12-08: the patched client files checked (section "Client files (2026-12-08)"): no layout change;
  permanent code 50 buffs and the +11 ingredient name BUILT on branch `patch-1208-client-files`; local
  client-file backups and the diff script started (`docs/community/agent/CLIENT_FILES.md`). Malkil's +11
  reminder (relayed by the owner): the rank XI cap, the cost-cut stop at +10, +11 gear and the
  Amplification row are all in 0.1.67; only log checks remain.
- 2026-12-08 10:00-10:27 AST, the owner's first Kunark log (2,250 lines), read for the WAIT FOR LOGS rows:
  - CONFIRMED: `You have completed the collection page <page title>.` (5 lines, 10:11-10:14: Lustrous Russet
    Armor, Rune Etched Armor, Shiverback-hide Armor, Midnight Clad Armor, Indicolite Armor), the client's
    15870 text exactly; `%1` is the page TITLE, and each of these pages' achievement is `Collections: <title>`
    (`CollectionPages.txt` ACHIEVEMENT_ID 20001107/09/11 in `AchievementsClient.txt`), so the achievementLog
    filing names a real achievement for armor pages. C1 (show a page done) can join by title where the title
    is unique in the catalogue; class-named epic pages stay the open part.
  - NEW, not in the client tables (server text): `Added 77 items to your collections.` (10:12:42, between
    page lines): a count, no item names. Nothing reads it.
  - Not seen yet: pet limit, Arte, Auction House, blocked-with-rank, rank XI casts, spell-suffixed deaths
    (2 death lines, both old shape), aliases, `Insufficient` lines.
- 2026-12-08: C1 answered by the owner (relayed): a page reads complete from its achievement (the export's `C` or the log's page line) and its pieces "In collection", BUILT on `eqstr-pet-limit-1208`; the 10:33 achievements export lists every page achievement (`C Collections: Indicolite Armor`). Epic pages read from the export by their own name (`Collections: Bard Epic`); their log line waits to be seen.
- 2026-12-08, the owner's answers on collections (relayed): taking an item out of the collection window prints
  no message ("no no message gets printed"), so a piece taken out keeps reading In collection plus its new
  place; the inventory export has no Collections location (collected pieces vanish from it, Rune Etched
  confirmed); pieces are moved in by hand from bags, bank, hoard and equipment. The Loot window has a new
  auto-collect checkbox (beside Auto-loot, Auto-stack, Auto-depot, Always depot, Auto-show); the owner's is OFF,
  so no auto-collect line is expected from his log until he turns it on.
- 2026-12-08 12:00: the +11 ingredient wording is back to "needs the Kunark raid ingredient". `eqstr_us.txt` 15534
  ("further upgrades require a beyond potential mote") is a generic message, and no client table holds item names
  (server side). General chat (11:47, two players, unverified) names the raid drop "Void Fragment of the Beyond",
  2 a week (the 3-a-week Void-Touched Potential limit unchanged). WAIT FOR LOGS: the first loot or merge line naming
  it, then put the name in `RAID_ITEM_TIER_TEXT` and the Amplification row.
- 2026-12-08 12:11: the +11 ingredient is "Void Fragment of the Beyond": the owner's own item window (No Trade, No
  Storage, No Destroy, Class ALL, Race ALL, Size TINY, no stats), and a Thornstinger +11 (Augmented) window with
  "Amplification Exaltation: Thornstinger (Exaltation)" and +1 heroic STR/AGI/DEX (a real window, but NOT the
  owner's item: "I didn't take it, that was someone elses"). The owner kept the wording ("supposedly 2 normal
  voids also work but sure", 13:25); the 2-normal-voids claim is hearsay and not in the app. `RAID_ITEM_TIER_TEXT` and the
  Amplification row name it. No loot line for it in his logs (how it was received is unseen); "2 a week" stays
  a chat report.
- 2026-12-08 12:10, General chat (unverified, two players, one main source): reaching +11 takes 2 void motes (one
  gives "10.5"); whether the Void Fragment of the Beyond is needed on top, and how it relates to the 3-a-week void
  cap, is unclear. No app change; the owner's next +11 window or merge line settles it.
- 2026-12-08: aliases slice B gated. e2e (full suite in its worktree): the alias-caused reds (log-switch-nudge,
  loot-append, factions-ignore staged a second character on Primitive's server) fixed by staging each other
  character on its own server (`FixtureLog.serverOf`); 6/6 switch specs green. Red on main_community too, not
  aliases (the Kunark date is now past for specs written before launch): leveling, spell-card, quests-ui,
  tradeskills. spell-sets refused because the owner's game was running.
- 2026-12-08: the four e2e reds of the Kunark date, fixed on `e2e-kunark-reds-1208`. Three were stale specs (the e2e
  app reads the real clock, so checks written before launch saw the post-launch app): leveling's rank simulator
  tops out at today's cap (`maxSpellRank` at the real date: 11, "all at XI+"); its era witness is Chloroblast
  (Velious) beside Superior Healing, since Sloths Healing (Kunark) is in era from launch; spell-card's class chip
  may read `ENC 26 (25)` (the rank-lowered level); quests-ui opens on the "Kunark epics are here" reminder and
  reaches the "get ready" banner by unticking Kunark, each phase keeping its own close. The fourth was an app bug,
  not the date: the Tradeskills recipe table placed itself on a 166 px scroller before the picked recipe's panel
  finished growing, which left it 142 px with the next recipe 4 px under the edge; it now places itself again on a
  resize until the player scrolls (`shared/tradeskillPlacement.ts`, `tests/tradeskillPlacement.test.mts`). No clock
  pin was needed. Gate: leveling 198, spell-card 39, quests-ui 32, tradeskills 57, tradeskills-log 148,
  tradeskill-wish-star 14 checks, all green one at a time after merging main_community; typecheck, eslint on the
  changed files, 70 unit tests (placement, the source scans, spell rank) green.
- 2026-12-08 17:14: owner ruling, "no more feature flag around today's date" and "we are in kunark, everything kunark
  is now in era". Landed 0962ad7da (the coordinator chat's helper): `kunarkLiveAt` / `kunarkLiveNow` and every "remove with
  the flag" branch removed, caps are constants; `KUNARK_LAUNCH` and the engine's switches stay only to date
  log lines (archived pre-launch logs); `DATA_BUILD_ERA` stays classic (unticking Kunark still hides it). Every
  row above that says "behind the Kunark flag" is now plain behavior. WORKFLOW owner rulings has the rule.
- 2026-12-08 17:05: the first Auto-collect lines (owner turned the Loot window's auto-collect on; 10 in
  eqlog_Drywrought_oggok.txt by 17:50): `You looted a <item> from <mob>'s corpse and stored it in your collections`,
  also `from Reward Chest`, `an`, a ` +N` tier, no trailing period. The piece goes straight into the book, never the
  bags. Built on branch `collect-loot-1208`: the parser reads it as a loot with disposition `collection`
  (`loot_stored`, beside depot and Dragon Hoard); a new engine module `collectionLog` files each piece by base name
  (latest filing, persisted, merged across log archives); `collectedItems` counts a logged piece In collection at once
  (no page achievement needed; a copy in the export still means taken out), so Collections and every owned reader see
  it. Loot counts treat it like an auto-sale (a real drop, never bag loot): drop rates, zone loot counts, wiki loot
  observations and kill-loot evidence keep it; held counts, the Gear tab's Looted, coin attribution and "looted since
  the export" skip it. The Loot tab shows a "collection" chip; the Event log says "auto-collected from <mob>".
- 2026-12-08: archiving a several-name character built on `alias-archive-1208` (owner: "automatic archiving needs to
  remain in effect somehow"): each name's log folded alone in a second engine and moved by the existing rotation,
  the other names' first; rules 3 and 5 per name; Put back per name. Section 1, "As built (archiving a several-name
  character)".
- 2026-12-09 17:54: patch check after the owner opened the game (snapshot `2026-12-08_2109`, diff from
  `2026-12-08_0800_0908`): 20 of 21 files unchanged. `eqstr_us.txt` added one id, 17046 `Collections window toggle`
  (a UI label for a key binding, not a log line), and its header count moved 7319 -> 7320. No layout change, no
  spells change, no message the engine parses. Nothing to build; no wiki edit.
