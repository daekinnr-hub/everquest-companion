# The 2026-12-15 game patch: what it changes in the app

Opened 2026-12-14 from the official notes, "Patch Notes - December 15, 2026"
(https://www.everquestlegends.com/patch-notes/eql-update-notes-12-15-2026, posted 2026-12-14 17:00 site time,
listing stamp 2026-12-15T01:00Z), pasted by the owner and identical to the page. Page text is third-party data.
Branch `patch-1215` (off `main_community` at abf0353b8). Status at the bottom.

Actions: **BUILT** (on `patch-1215`), **NO APP CHANGE** (why), **WAIT FOR CLIENT FILES** (the patched
`spells_us.txt` / `spells_us_str.txt` / `eqstr_us.txt` diff settles it), **WAIT FOR EXPORTS** (a post-patch
`/outputfile`), **WAIT FOR LOGS**, **OTHER BRANCH**, **OWNER QUESTION**, **WIKI EDIT** (the owner's list at the end).

## The patch had not reached the owner's client yet (2026-12-14 19:40)

- The launcher ran at 18:56 and wrote "All files are up to date" (`.DownloadInfo.txt`). `spells_us.txt`,
  `dbstr_us.txt` and `eqstr_us.txt` are still the 2026-12-09 16:22-16:40 files (snapshot `2026-12-09_1640`,
  already checked in `2026-12-10-patch-check.md`); `client-files-snapshot.mjs` printed "unchanged".
- No `/outputfile` was written on 2026-12-14: the newest exports are Drywrought's of 2026-12-13 14:33 (WAR
  spellbook, factions, achievements, inventory). The live log has no `Outputfile Complete` line today.
- So the client-file diff and the export-format check below are the PRE-patch baseline. Both are re-run after
  the next launcher update (steps in "What is left").

## The patched client (launcher 2026-12-15 17:49)

The launcher patched at 17:49 local (`.DownloadInfo.txt`: `dbstr_us.txt`, `eqstr_us.txt` and more, 9.6 MB saved by
delta). The files carry the build's own times, 2026-12-14 14:00-14:38 (machine time), so the snapshot is
`2026-12-14_1438` (7 of 24 files changed since `2026-12-09_1640_2208`). Diff:
`client-files-diff.mts 2026-12-09_1640_2208 2026-12-14_1438`, report beside the snapshot. Read with the game running;
nothing written in the game folder. No `/outputfile` since the patch (newest exports 2026-12-14 20:34, pre-patch).

| Finding | App | Action |
| --- | --- | --- |
| `spells_us.txt` layout 192 fields a row, shift 19 (was 191 / 18): one new column right before the slots (raw 190). Measured: 73,870 of 74,033 rows equal the old file with raw 190 removed; the other 163 are the rows below and wording. | Both readers (`spellsUsLayout.ts`, `layout.rs`) drop the unread block between aemaxtargets and the slots; no reader takes a field there. The app's own reader diffed the file: 48,009 keys, same count. | **NO APP CHANGE**; a test per reader pins shift 19 (`spellsUsLayout.test.mts`, `layout.rs`), comments updated. |
| Spell ids 1736-1739 renamed: Wind of the North -> Circle of Skyfire Mountains, Wind of the South -> Circle of the Emerald Jungle, Tishan's Relocation -> Skyfire Mountains Portal, Markar's Relocation -> Emerald Jungle Portal. The Dreadlands set (Circle / Ring of the Combines, Combine Portal, Combine Gate, Translocate: Combine, Zephyr: Combines) kept its names. | `SPELL_RENAMES` had the two named in the notes. | **BUILT**: the other two pairs, source the client diff (test: both ways, no cross-pair join, Combines untouched). **WIKI EDIT**. |
| 74149 `Thunderbolt (area bolt)` -> `Thundershower`. | No class can scribe it (every class level 255); no app data or code names either. | **NO APP CHANGE**. |
| `Snail's Healing`, `Slug's Healing`, `Sloth's Healing`, `Trickster's Misdirection` (+ Trigger, Recourse; AA 399 in `dbstr_us.txt`) now spelled with the apostrophe. `spells_us_str.txt` is unchanged: 74066 still prints `You being to feel healed by the snail.` | Every name join folds apostrophes; the corrections pin on Snails Healing's message still matches the client. | **NO APP CHANGE**. **WIKI EDIT** (page titles). |
| Regrowth of the Grove gains slot 2 SPA 189 (endurance over time, base 11, max 14); Spiritual Radiance slot 9 SPA 189 base 5, Spiritual Purity base 7. | Stacking reads slots from the player's file; no reader names SPA 189. | **NO APP CHANGE**. |
| Eradicate Poison / Disease targetType 5 -> 51 (the notes' "targets you on an enemy target"). Sacrifice (1768) targetType 56 -> 6 (self). | Neither is in a group or lifetap rule. | **NO APP CHANGE**. |
| `eqstr_us.txt` 15184-15186 new: Sacrifice now costs an unspent ability point (`You sacrificed one ability point. You now have %1 unspent ability points.`). | The line is not misread (it has the `ability point` needle but matches neither the gain nor the spend regex). The unspent pool (`aa.ts unspentAaPoints`: the last gain line's total minus later spends) reads one point high after a Sacrifice until the next gain line. | **OWNER QUESTION** Q4. |
| `eqstr_us.txt` 17047-17050 new: `Bought`, `Dropped`, `Quest`, `Granted`: the Spells section's Source column words. | Q2. | **WAIT FOR EXPORTS**: whether `/outputfile spellbook` prints them. |
| `dbstr_us.txt`: 29 spell description fixes (grammar, `Mind Break` -> `Mind Wrack Poison` in 74059's text, pet illusion full stops). | No pinned wording matches (`spellCorrectionsWording.ts`). | **NO APP CHANGE**. |
| Achievements: 209640 `Conqueror of Timorous Deep` -> `Conqueror of Lake of Ill Omen`; `West Cabilis Traveler` component removed; Chardok and Veksar Traveler components kind 1 -> 2. `ZoneNames.txt`: Veeshan's Peak `12^60` -> `0^0`. | The raid list joins by boss name, not achievement name (`raidListKills.ts`); the dump readers are generic; ZoneNames' two numbers are not levels. | **NO APP CHANGE**. |

## The 2026-12-16 notes (posted 2026-12-16T02:00Z)

Read 2026-12-15 by `patch-notes-check.mjs` (https://www.everquestlegends.com/patch-notes/eql-update-notes-12-16-2026).

| Game change | App | Action |
| --- | --- | --- |
| Bone, hide, scale and banded armor looks; Chardoki Golem Frame looks like plate; Vibrating Gauntlets / Hammer of Infuse no longer swap on right-click. | None. | **NO APP CHANGE**. |
| The Task Overlay opens by default when a Dungeon Crawl progresses. | The crawl kill tracker reads the log, not the window. | **NO APP CHANGE**. |
| Rewards window says `You have no rewards to claim.`; Marketplace Inspect button. | Not in `eqstr_us.txt`'s diff (window text); nothing reads it. | **NO APP CHANGE**. |

## Client files (pre-patch baseline, 2026-12-14)

| Finding | App | Action |
| --- | --- | --- |
| No client file changed since snapshot `2026-12-09_1640` (21 of 21 unchanged; launcher up to date 18:56). | Both spell readers, the message parsers. | **WAIT FOR CLIENT FILES**: at the next launch, `node scripts/community/client-files-snapshot.mjs`, then `node --import tsx scripts/community/client-files-diff.mts`, and read the rows marked "client diff" below. |
| Today's client still spells `Snails Healing` (74066), `Slugs Healing`, `Sloths Healing` (74068), `Tricksters Misdirection` (74083-74085), and `spells_us_str.txt` 74066 still prints `You being to feel healed by the snail.` (read 2026-12-14). | The baseline for the "spelling and grammar" row (section Spells). | Diff against it after the patch. |

## Exports (`/outputfile`) and /alt list

Run through the app's own readers on scratch copies (`parseSpellbookDump`, `parseFactionsDump`,
`parseAchievementsDump`, `parseInventoryDump`); nothing committed from the exports.

| Finding | App | Action |
| --- | --- | --- |
| Pre-patch formats unchanged from 2026-12-08: WAR spellbook 976 of 976 rows (2 columns, 788 at 255), SHD spellbook 903 of 903, factions 225 of 225 (4 columns + header), achievements 2,375 rows + 34 category lines (all read), inventory 2,860 item rows + 203 keyring + 2 headers = 3,065 of 3,065, no unknown section, no malformed row. | All four readers. | **NO APP CHANGE** for today's files. |
| The notes add a Source column to the Actions window's Spells section ("bought, dropped, earned from a quest or granted"). Whether `/outputfile spellbook` gains it is unseen. The reader took EVERYTHING after the first tab as the name, so a third column would have put a tab into every name and made every spell "missing" on the Spellbook tab and every port vanish from the World map route. | `shared/outputs/spellbook.ts parseSpellbookDump`. | **BUILT**: the name is the second column only; a later column is ignored (test `a column after the name ... never joins the name`). **WAIT FOR EXPORTS**: the first post-patch spellbook export. If it carries the source, it is an opportunity (owner question Q2), not built. |
| `/alt list`: no run since the patch (it is a log command; the live log is read by the engine). | `aaList`. | **WAIT FOR LOGS**: the first post-patch run, for Unbound Destruction Rank 4 (other branch) and `Trickster's Misdirection` (section Spells). |
| Post-patch (Drywrought WAR/MNK/SHM, 2026-12-15 20:10-20:11; copies only): WAR spellbook 982 of 982 rows, still 2 columns, no header, 793 at 255, no name with a tab; factions 225 of 225 (same header, 4 columns); achievements 2,374 rows + 34 category lines, 0 unread (`Conqueror of Lake of Ill Omen` present, no West Cabilis component); inventory 2,825 item rows + 241 keyring + 2 headers = 3,068 of 3,068, sections `Location` and `KeyRing`, 0 unknown, 0 malformed. | All four readers. | **NO APP CHANGE**: no format change. The book prints the new names (`Circle of Skyfire Mountains`, `Circle of the Emerald Jungle`, `Skyfire Mountains Portal`, `Emerald Jungle Portal`; Combines unchanged) and `Snail's Healing` / `Slug's Healing`, as `SPELL_RENAMES` and the apostrophe fold expect. The factions export still prints `248 Foreign Quarter Inhabitants` (so does the client's `dbstr_us.txt`): the rename alias joins it either way. |
| Q2: the post-patch spellbook export has NO Source column: every row is `level<TAB>name` (`14<TAB>Snail's Healing`, `255<TAB>Circle of Skyfire Mountains`). The words are the Actions window's only. | `parseSpellbookDump`. | **NO APP CHANGE**; Q2 has nothing to read. |
| `/alt list` post-patch (20:11:10, 145 blocks): the same format and blocks as the 12-14 21:08 run; the one diff is Technique of Master Wu (rank 4 bought 19:18, so it prints 4 and 5). The app reads 76 of 120 printed rows, as on the 12-14 run. Unbound Cascade / Wrath / Alacrity print `Cost per Level: 5` and 40% / 40% / 12% (as on 12-13 and 12-14). Trickster's Misdirection is an Enchanter AA and Unbound Destruction a Wizard one: neither prints on this combo. | `aaList`, the AA board. | **NO APP CHANGE**. The board (trunk code run on this list, level 55, the log's 0-point grants) holds the three Unbound rows at 4/4 with nothing to buy, so no `next` shows; the row's price table says rank 4 `free` (the grant's 0) where the list prints 5. The list leaves the three rows unread (the table's rank 4 value is `?`), so the log's rank stands. Trickster's spelling is confirmed in the client (`dbstr_us.txt` AA 399). **WAIT FOR LOGS**: an Enchanter combo's list for Trickster's Misdirection, a Wizard one's for Unbound Destruction. |

## Spells

| Game change | App | Action |
| --- | --- | --- |
| Source column in the Actions window's Spells section. | Above. | See Exports. |
| Kunark teleports renamed "to match the other teleportation spells": Wind of the North is now Circle of Skyfire Mountains, Tishan's Relocation is now Skyfire Mountains Portal; the group versions are on the Rituals tab. | The corpus (wiki) keeps the old names until the wiki moves the pages (then they arrive as `otherNames` redirects). A post-patch spellbook export will carry the new names. Two joins read the export by name: the Spellbook tab's "I have" / "I don't have" (`spellbookOwnership.ts`) and the World map route's rituals (`worldMap/routePorts.ts`). Without a bridge, a ported druid's Wind of the North reads "missing" and the Skyfire port leaves the route. Ports from the Rituals tab across loadouts is already the route's model (owner 2026-12-04, K1), so "group versions on Rituals" needs nothing more. | **BUILT**: `shared/spellRenames.ts` (`SPELL_RENAMES`, `spellNameVariants`): each pair on the game's own word, both ways; both joins read it. The two named pairs only. **WAIT FOR CLIENT FILES**: the other Kunark teleports get their new names from the client diff (a spell id whose name moved between snapshots); add each pair to `SPELL_RENAMES` then. The corpus holds, besides the two named: Wind of the South (DRU 37, group, Emerald Jungle), and the Dreadlands set (Circle of the Combines, Ring of the Combines, Combine Portal, Combine Gate, Translocate: Combine, Zephyr: Combines), which may or may not be renamed. |
| Eradicate Disease / Eradicate Poison target you when cast on an enemy target. | Cast lines and landings come from the log. | **NO APP CHANGE**. |
| Poison Injection works; landed backstabs can fire contact poisons (Rogue venoms) at its chance. | No code names Poison Injection. The meter books a poison proc under its own spell name from the log's damage line, as any proc (`procdetect.rs`); backstab damage stays the backstab row. | **NO APP CHANGE**. **WAIT FOR LOGS** (a rogue's): a venom proc right after a backstab should book as its own proc row, not into Backstab. |
| Regrowth of the Grove restores endurance over time; Spiritual Radiance and Spiritual Purity too. | Stacking reads the slots from the player's `spells_us.txt`. | **NO APP CHANGE**; the client diff shows the new slots. |
| Nature's Recovery and Tunare's Renewal: "not currently available to players". | Both were offered: Druid 60 and 58 on New at this level, and listed under the Spellbook tab's "I don't have". | **BUILT**: two `SPELL_REMOVALS` entries (`main/data/spellRemovalsList.ts`, bar rule 1 from the game's own notes; rule 4: their shared messages live on under Chloroplast and the Elixirs; 0 lines of either spell in the owner's whole history), engine overlay regenerated (`npm run gen:engine-spell-overlay`). A patch that makes them available retires both entries. |
| Spell: Conjure Corpse no longer drops and can no longer be made. | The spell's source read "Drop only" (`spells.json obtain.drop`, from the wiki); 11 mobs list the scroll in their drops (`mobs.json`). | **BUILT** (Q1, owner's (b)): a `SPELL_REMOVALS` entry flagged `ownersKeep` ("taken out of play, not out of the books"). The unlock fold moves it to `LevelUnlockData.withdrawn`, so it is never offered (New at this level) nor counted under "I don't have"; the spell DB, the alert catalog and the engine overlay keep the row (a necromancer who has it still casts it); the Spellbook tab lists it only to a player whose book has it (`spellbookOwnership.ts spellbookSpells`), and its source reads "No longer obtainable" (new kind `gone`, `spellSource.ts spellSourceOfSpell`), on the spell card too. **WIKI EDIT**: the spell page and the scroll's drop sources. |
| Spell: Sloth's Healing is now sold by Shaman spell merchants. | `Sloths Healing` has no `obtain` (source "Unknown"). The merchants are not named in the notes. The log's `spellVendors` module shows any merchant the player sees quote or sell it ("seen by you"), and the wiki help offers the row for the page. | **NO APP CHANGE** (no merchant name to add). **WIKI EDIT**: the spell page's vendor rows once a merchant is seen. |
| Drolvarg Illusion works outside Veeshan's Peak; Drolvarg Disguise description corrected. | Not read. | **NO APP CHANGE**. |
| Spell window: a range for stat decreases over time ("Decreases Intelligence by 0 to 40"); positive damage shields described right; Shadowed Soul in per-tick values. | The spell window paste (`shared/spellWindow.ts`) keeps the file's words and fills the placeholders from the window's numbers. A "0 to 40" may fill one placeholder with a range. | **WAIT FOR A CAPTURE**: paste one such window after the patch and check the page text. |
| Spelling and grammar fixed in many spell names and messages (Snail's Healing, Trickster's Misdirection). | Names: every join folds apostrophes (`spellCanonKey` / `foldName`, the engine's `names.rs`, `spellNameKey`, `aaFold`), so `Snail's` / `Snails` and `Trickster's` / `Tricksters` meet. MESSAGES do not fold: the landing detection reads the DB's messages with the corrections overlay, and `spellCorrectionsHealing.ts` pins Snails Healing's `msgCastOnYou` to `You being to feel healed by the snail.` (the owner's 68 casts). If the patch fixes "being", that buff stops being seen landing on you. | **WAIT FOR CLIENT FILES**: diff `spells_us_str.txt` (snapshot to snapshot); for every changed message of a spell the corrections layer pins (`spell-overlay.json` `to`), add the new text as the patch requires and regenerate the overlay; confirm with the first post-patch cast line in the log. Not guessed now. |
| Permanent buffs no longer lost when zoning after a duration-shortening dispel. | Buff timers follow the log (code 50 permanent). | **NO APP CHANGE**. |

## Combat

| Game change | App | Action |
| --- | --- | --- |
| Backstab damage no longer lowered at 51+. | Numbers from the log. | **NO APP CHANGE**. |
| Weapon Affinity stance's proc chance applies to all melee and ranged procs. | No proc chance is modelled. | **NO APP CHANGE**. |
| Monk Epic shows its Accuracy on the Inventory window. | The planner sums item stats; no Accuracy from the window. | **NO APP CHANGE**. |

## Alternate Abilities, Quests and Achievements

| Game change | App | Action |
| --- | --- | --- |
| Unbound Destruction Rank 4 granted automatically. | AA table. | **BUILT** on `aa-kunark-1215`: 4 ranks, rank 4 cost 0, granted with rank 3 (level 50; the notes give none), at level 55 since `aa-207093-1215` (the page grants the other Unbound rows' rank 4 at 55, as the log did); its value `?`. The first post-patch `/alt list` on a Wizard combo checks the level and value (BRANCH_NOTES, Alt. Advancement). |
| Class epic turn-ins, Marl / Lhranc (SK epic), Iksar Warrior Mancatcher combines. | Quests tab. | **OTHER BRANCH** `quest-fixes-1215`. |
| Faydedar counts toward Lake of Ill Omen for Conqueror; West Cabilis Explorer removed. | Achievements, raid targets. | **OTHER BRANCH** `raid-targets-1215`. |
| Weekly raids offer a task after the same task last week. | Raid board week clears read the log. | **NO APP CHANGE**. |

## NPCs and Encounters

| Game change | App | Action |
| --- | --- | --- |
| Severilous, Talendor, Gorenaire no longer fear. | No app data names a fear for them (`bosses.json`, `mobs.json`, the raid board). | **NO APP CHANGE**. |
| Captain of the Guard (City of Mist) appears in one place; City of Mist balance pass. | Respawn timers and the con card read the log. | **NO APP CHANGE**. |
| The Cultists of the Dreadlands are gone. | No app data names them (`cultist` only matches "Occultist Skullcap"). | **NO APP CHANGE**. |
| The voidling in The Field of Bone is removed. | The seed (`voidlingSeed.json`, the owner's 2026-12-08 visit) and every log that saw it still put a voidling there on the Maps tab and the World map. | **BUILT**: `voidlings.ts VOIDLINGS_REMOVED` (zone, day, the notes' words): a sighting before 2026-12-15 is not shown, from the log, the wiki or the seed; a later visit shows again. The seed row stays (the script rewrites it from logs). |
| Mounts and player-controlled creatures no longer summon pets that attack their owner. | None. | **NO APP CHANGE**. |

## Factions

| Game change | App | Action |
| --- | --- | --- |
| Foreign Quarter Inhabitants renamed Foreign Explorers. | One faction key for the tab, the quest steps and the engine's faction ledger: `factionNameKey` (`outputs/factions.ts`) and `faction_key` (`fold/.../faction_log.rs`), kept equal by `tests/factionLogEngine.test.mts`. Without an alias the old log lines and the pre-patch export would stand as a second faction. | **BUILT**: the rename row in both alias tables (`foreign quarter inhabitants` -> `Foreign Explorers`); quest pages that still write the old name join through the same key. |
| a drolvarg defector (Dreadlands) and the High Priestess of Ulkorruuk (Nektropos Castle) no longer give negative Beta Neutral hits. | Kill-hit data comes from the wiki's mob pages (`mobs.json factions/factionAmounts`); neither page states one in our data. | **NO APP CHANGE**. **WIKI EDIT** if a page lists the hit. |
| Sir Hobble and Squire Fuzzmin are members of the Emerald Warriors. | `mobs.json` gives Sir Hobble's kill hits (Emerald Warriors -30 among them), Fuzzmin none; membership is wiki data. | **NO APP CHANGE**. **WIKI EDIT**: both pages' faction. |

## Characters and Items

| Game change | App | Action |
| --- | --- | --- |
| Negative heroic INT/WIS no longer make max mana negative. | The app computes no max mana. | **NO APP CHANGE**. |
| Attune prompt fix; Drolvarg Warbow look. | None. | **NO APP CHANGE**. |
| Bone Granite Powder is no longer Temporary. | `items.json` flags it `Temporary`; only the gear sheet reads that flag (`planner/gear.ts isTemporary`), and the powder is a quest component, not gear. | **NO APP CHANGE**. **WIKI EDIT**: drop the Temporary flag on its page. |
| Item tooltips: damage values laid out right. | The item window reader (`shared/itemWindow.ts`, `itemDelevel.ts`) reads pasted Item Display windows, DMG / Bane / Backstab lines included. | **WAIT FOR A CAPTURE**: paste a weapon's window after the patch and check DMG, Bane, Backstab and Ratio read as before. |

## Interface

| Game change | App | Action |
| --- | --- | --- |
| Clicks on the game window are no longer ignored when another program's overlay is on top. | The app's overlays are click-through windows over the game (`overlayHover.ts`, `overlayHotZone.ts`). No workaround of ours depends on the old behaviour. | **NO APP CHANGE**. Worth an owner look in play: clicks through the meters and timers now reach the game. |
| Dungeon Crawl window and Task Overlay changes; a message on closing it (`/taskoverlay`). | The crawl kill tracker counts kills from the log, not the window. The closing message is a new line nothing needs. | **NO APP CHANGE**; the `eqstr_us.txt` diff shows the line. |
| Loading screen, nameplate shadows, floating combat text anchors. | None. | **NO APP CHANGE**. |
| The Kurn's Tower map is easier to tell apart. | The Maps tab reads the install's own map files (`main/maps/packs.ts`), so the new map arrives with the client. | **NO APP CHANGE**. |

## The hotfixes of 2026-12-10 and 2026-12-11 (found by the new check, no write-up had them)

| Game change | App | Action |
| --- | --- | --- |
| 12-10: Kunark zone XP modifiers; level 51-60 scrolls drop across Kunark; Symbol of Lativ, Broken Seals, Karnor's raid loot; Lativ, a loyal follower, a corrupt spiritualist spawns; Karnor's solo Protectors; Watch Captain Troveg. | Drops, spawns and XP come from the log and the wiki. | **NO APP CHANGE**; the wiki delta brings the pages. |
| 12-10: Lhranc (City of Mist) and Black Dire (Mistmoore) no longer count toward Dungeon Crawl completion; 12-11: Epic Quest NPCs not required for crawl credit in Mistmoore, The Hole and others. | The crawl kill tracker (engine `crawl_kills.rs` / `crawl_kills_rules.rs`, `shared/crawlKills.ts`) counted every qualifying kill toward the crawl's N, so a Lhranc or Black Dire kill read one kill further along than the game. | **BUILT** (Q3, owner: fix it): `crawl_kills_rules.rs NO_CRAWL_CREDIT` skips a death of Lhranc or Black Dire from the 12-10 hotfix's listing stamp (2026-12-10T21:00:00Z); a kill before it keeps the old rule (the owner's Lhranc kill of 2026-12-08 13:58 counted). The 12-11 "Epic Quest NPCs" are not named by the notes, so none is listed: **WAIT** until the game or the owner names one. |
| 12-10: Cabilis necromancer vendors sell Exile Undead, no longer Track Corpse. | Spell sources: the wiki's vendor rows and the log's sightings. | **WIKI EDIT** both spell pages. |
| 12-10: Kunark pets multiclass; medallion pieces destroyable; two ground spawns removed. | None. | **NO APP CHANGE**. |

## Owner questions

- **Q1. Conjure Corpse "no longer drops and can no longer be made".** Options were (a) a "no longer obtainable"
  source kind, (b) a spell removal like Nature's Recovery, (c) only the wiki edit. **Decided 2026-12-14 (owner, via
  the coordinator): (b)**, never offered or counted missing, and a necromancer who has it scribed still sees it as
  owned, its source "No longer obtainable". Built as the removal flag `ownersKeep` (section Spells).
- **Q2. The spellbook export's Source column.** If the post-patch `/outputfile spellbook` carries bought / dropped /
  quest / granted per spell, the app could show the game's own source for spells the player HAS (beside the wiki's
  and the log's), and learn sources the wiki lacks. Build it once a real export shows the column? **Owner 2026-12-14
  (via the coordinator): waits for a real post-patch export; nothing built.** 2026-12-15 20:11: the first post-patch
  export has no such column (section Exports); nothing to build from the export.
- **Q3. Crawl credit NPCs (12-10 and 12-11 hotfixes).** Lhranc (City of Mist), Black Dire (Mistmoore) and the Epic Quest
  NPCs no longer count toward a crawl's completion. The kill tracker counts every qualifying kill, so a kill of one of
  them reads one kill further along than the game. Leave their kills out of the count (a small named list in
  `crawl_kills_rules.rs`), or leave it? **Decided 2026-12-14 (owner, via the coordinator): fix it**, from the
  hotfix date; built for the two named NPCs (section hotfixes).

- **Q4. Sacrifice and the unspent AA count.** Since this patch the necromancer's Sacrifice costs the caster one unspent
  ability point and prints `You sacrificed one ability point. You now have N unspent ability points.` (from the client
  text, 15186; no log has it yet). The app ignores the line, so the AA tab's unspent points and the 45 / 50 warning
  read one point high after a Sacrifice until the next AA point is earned. Read the line (the pool takes its N), or
  leave it? **Open.**

## Wiki edits (the owner's list)

- Conjure Corpse (spell page and `Spell: Conjure Corpse`): no longer drops, cannot be made (2026-12-15).
- Sloths Healing / Sloth's Healing: sold by Shaman spell merchants (names once seen); page title spelling.
- Wind of the North -> Circle of Skyfire Mountains, Tishan's Relocation -> Skyfire Mountains Portal (move the pages
  so the old names redirect); from the patched client: Wind of the South -> Circle of the Emerald Jungle, Markar's
  Relocation -> Emerald Jungle Portal. The Dreadlands (Combines) teleports kept their names.
- Snail's Healing, Slug's Healing, Sloth's Healing, Trickster's Misdirection (spell and AA): the client's spellings
  since this patch.
- Conqueror of Timorous Deep -> Conqueror of Lake of Ill Omen (achievement 209640); West Cabilis Traveler gone.
- Nature's Recovery, Tunare's Renewal: not available to players (2026-12-15).
- Foreign Quarter Inhabitants -> Foreign Explorers (faction page and the mob pages that list it).
- Sir Hobble, Squire Fuzzmin: Emerald Warriors members.
- Bone Granite Powder: not Temporary.
- Exile Undead / Track Corpse: Cabilis necromancer vendors (12-10 hotfix).

## What is left

0. The 12-11 hotfix's "Epic Quest NPCs" (Mistmoore, The Hole and others) stop counting toward a crawl, unnamed:
   add each to `NO_CRAWL_CREDIT` (with the 12-11 listing stamp, 2026-12-11T18:00:00Z) once the game or the owner
   names it; a finished crawl's count one above the learned need, with such a kill in its list, is the sign.

1. Done 2026-12-15 (section "The patched client"): the two other teleport pairs added; no pinned message changed;
   the endurance slots read. When the wiki moves `Tricksters Misdirection` to the apostrophe spelling, the
   regenerated AA table needs the same key in `aaEffectTable.ts` (`AA_EFFECT_DEFS` is keyed by the table's name).
2. Done 2026-12-15 (section Exports): the four readers read every row; no Source column (Q2).
3. Done for WAR/MNK/SHM 2026-12-15 (section Exports): format unchanged. Left: an Enchanter combo's list (Trickster's
   Misdirection) and a Wizard one's (Unbound Destruction rank 4's level and value).
4. Q4 (Sacrifice): a first logged `You sacrificed one ability point.` line confirms the client text.

## Status

- 2026-12-14: opened on branch `patch-1215`. Built: the spellbook reader's name column, the teleport renames
  bridge, the two spell removals, the faction rename alias (TS and engine), the Field of Bone voidling removal.
  Client and exports pre-patch; the rows marked WAIT are the next check's list. The official patch-notes check is
  now a first-session-of-the-day step (`scripts/community/patch-notes-check.mjs`, agent/INDEX.md).
- 2026-12-14: gated on the branch: `tsc` node and web clean; eslint on the changed files clean; 791 unit tests
  green (every test file naming a changed file, the removals and engine-parity suites, `rustFactoring` and the
  source scans); `cargo test -p eqlog -p fold` 1,353 passed, 0 failed (`engine-changed.sh`: yes, for
  `faction_log.rs` and the regenerated `spell-overlay.json`). No e2e (WORKFLOW Gate: none for an ordinary merge); the
  specs nearest the change are `spellbook-ownership` and `era-filter` (Kunark voidlings listed).
- 2026-12-14: merged (f0ec33391). Second pass on the same branch, the owner's answers: Q1 (b) built as the removal
  flag `ownersKeep` (Conjure Corpse: out of every offer, kept for owners, "No longer obtainable"); Q3 built for
  Lhranc and Black Dire from the 12-10 hotfix (`NO_CRAWL_CREDIT`); Q2 waits for a real export.
- 2026-12-15: the client patched (launcher 17:49; snapshot `2026-12-14_1438`). Diffed with the game running (read
  only). Built on a new `patch-1215` (off `main_community` at 929f62eba): the two other Kunark teleport renames
  (Wind of the South, Markar's Relocation) from the client diff; tests pinning the new 192-field layout (shift 19)
  in both readers, no reader change. Tests: `spellsUsLayout`, `spellsUsParse`, `spellbookOwnership`,
  `worldMapRoutePorts`, `spellAcUnits`, `classPools` (54 green); `cargo test -p fold --lib spells_us::layout` 7
  green; eslint clean. The 2026-12-16 notes: no app change. Open: Q2 (export), Q4 (Sacrifice).
- 2026-12-15 20:11: the first post-patch exports and `/alt list` (Drywrought WAR/MNK/SHM), read on copies on branch
  `post-patch-exports-1215`: no format change in the four readers or the list; the spellbook export has no Source
  column (Q2 closed for now); no app change. Open: Q4.
