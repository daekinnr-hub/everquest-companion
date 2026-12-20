# Requirements: what the owner and players asked for

Rule 19 (`../RULES.md`): every feature keeps a list of what was asked for, one file per feature
area, one row per request with the date, who asked, the ask in plain words and a status. A request
is added the moment it arrives, before any code. Before changing a feature, read its file and check
the change against every row. The ask text is never rewritten or deleted without the owner's word;
only the status and notes change. A file named after a retired branch is that feature's list.

Status words used in the files (the wording varies; these are the meanings):

- **planned / open / waiting**: not built. "waiting" names who or what it waits on.
- **partly built**: some of the row is built; the row says what is left.
- **built**: in the code. "not yet seen on screen" means no one has looked at it in the running app.
- **merged**: built and merged into `main_community` (rows often name the branch).
- **fixed / answered / done**: a bug fixed, a question answered, or a research or process ask done.
- **declined (decided <date>)**: measured or rejected on purpose; not open work.
- **superseded**: replaced by a later row or another file (the row names it).
- **standing**: a rule that keeps binding rather than a task.

Where the app code lives: `src/renderer/src/features/<folder>`. A dash means the file has no
folder of its own (a cross-cutting, engine, main-process, build or documentation area).

## Files

| File | Covers | Feature folder |
| --- | --- | --- |
| alert-presets.md | Alerts tab: the ready-made presets (Suggest alerts) and the migrations that move a stored copy | `alerts` |
| alt-advancement.md | Alt. Advancement tab | `aa` |
| auto-update-toggle.md | "Update automatically" switch in Preferences | `preferences` |
| back-navigation.md | Back and Forward across tabs (mouse buttons, Alt+Left / Alt+Right): each tab put back as it was left; searches and filters kept by every door, with one Clear filters button | - (shell: `appRouting.ts`, `navOrigin.ts`, `lib/viewHistory.ts`) |
| bazaar-tab.md | Auction House tab (the Bazaar tab until 2026-12-16; view id `bazaar`) and the trade chat watchlist | `bazaar` |
| bis-sheet.md | Best in slot tab (tier board) | `gear` (Bis*.tsx) |
| branding.md | The Community Edition's logo (the compass; every icon file, `npm run gen:icon`) and the credit to the original author | - (`build/logo/`, `scripts/gen-icon.mts`, `preferences` ThanksSetting, README, `site/`) |
| buff-conflicts.md | Buffs tab: conflicting buffs | `buffs` |
| buff-durations.md | Buffs tab: durations table | `buffs` |
| buff-tracking.md | Buffs tab and timer windows: which landings are drawn (whose casts, unknown sources) | `buffs` |
| chat-tab.md | Chat tab: every chat message, searchable, the docked conversation panel, the noise and profanity filters | `chat` |
| catch_all.md | Early mixed asks (installer prompt, scraper fixes, lag sweeps) | - |
| class-detection.md | The character's classes (loadout) the app works out from the log: /who rows, casts, stances, skill-ups; what is not evidence | - (engine `combo` module) |
| coin-and-deaths.md | Leveling range stats: coin and deaths | `leveling` |
| collections.md | Collections tab (built from the client's files; in-collection marks wait on 2026-12-08) | `collections` |
| code-signing.md | Signing the installer and what it ships (Azure Artifact Signing; the release workflow signs once the owner's secrets exist) | - (build, `.github/workflows/community-release.yml`) |
| colorblind-mode.md | Colorblind-friendly colours: the Preferences > Appearance switch, the good / bad palette swap | `preferences`, - (`theme`, `shared/goodBad.ts`) |
| owned-items.md | What counts as owned on every screen and where it is ("In collection" on Gear, BiS, Plan, Pets, Gaps, Quests, Sky) | - (`shared/planner/ownership.ts`, several tabs) |
| pets.md | Pets tab (Pet Den): pet gear from your own storage, `/pet inventory check` | `pets` |
| combat-procs.md | Proc counting on the Combat tab (procs list, PPM) | `combat` |
| combat-skill-names.md | The names your swings get on the Combat tab: the special-attack lanes (Round Kick, Dragon Punch) and the loadout they hold to | - (engine `combat/others.rs`) |
| competitor-quick-wins.md | Death recap, friends online, map heading arrow, swing timer | `combat`, `maps`, `overlays` |
| con-card-standing.md | The /con card: colour, faction, resists | `mobs` |
| cursor-ring.md | Cursor ring overlay | `preferences`, `overlays` |
| deps-refresh.md | Dependency updates | - |
| drop-db-submit.md | Sending drops to the drop database | `mobs` (and `src/main/dropObs`) |
| dungeon-crawl-kills.md | Dungeon Crawl kill tracker: kills out of the count needed, guards counted, NPC pets not | - (engine `crawl_kills.rs`, `shared/crawlKills.ts`), `overlays`, `overview` |
| engine-checkpoint.md | The engine resumes the log read from a saved fold state instead of reading the whole log at launch | - (engine `fold/src/checkpoint.rs`, `persist.rs`) |
| engine-state-files.md | How the engine keeps `resist-ledger.json` and `message-overlay.json` on disk: the journal beside each, what a launch and play write, every reader seeing the file with its journal | - (engine `engined/src/state*.rs`; main `dataServer/stateJournal.ts`) |
| exaltation-clarity.md | Socket and exaltation rows | `character` |
| expansions-era.md | Expansions the player chooses; the era | `unlocks`, `preferences` |
| faction-tab.md | Faction tab | `factions` |
| feedback-and-analytics.md | Issue links and analytics | `preferences` |
| fix-combat-reading-log.md | Combat "Reading log..." and log-loading failures | `combat` |
| find-in-page.md | Ctrl+F: find text on the page in the app window | - (components, app shell) |
| fix-engine-read-latency.md | How fast the engine answers reads | - (engine, main) |
| fix-sky-turnin-undo.md | Sky turn-in undo, reset and crediting | `posky` |
| fix-spells-us-column-shift.md | `spells_us.txt` column layout | `spells` |
| gaps-overlay.md | Wiki Gaps overlay | `gaps`, `overlays` |
| gaps-tab.md | Gaps tab (Items, Mobs, Spells, Quests, publish) | `gaps` |
| gear-progression-plan.md | Gear scoring and the survivability dial | `gear` |
| gear-tab-improvements.md | Gear tab columns, filters and sockets | `gear` |
| healing-meter.md | Healing on the meter | `combat` |
| installer-size.md | Installer and download size | - (build) |
| inventory.md | What the character holds and what each item is for (asked in fork #34; today "Everything you carry" on the Character tab) | `character`, `loot` |
| install-help.md | Player guide to the browser and Windows warnings at install (`docs/INSTALL.md`, the README step, the release body) | - (documentation) |
| item-hover-cards.md | Item hover cards | `loot` (shared item card) |
| item-page.md | The Loot tab's page for one item, and the same page as a dialog (Mobs tab, Loot > Currencies) | `loot` (`itemPage/`, ItemDetailDialog, ItemDetailPane) |
| item-icons-pack.md | Item icons pack | - (shared, main) |
| leveling-zones.md | Leveling guide and zones | `leveling` |
| licensing.md | Licence questions | - |
| log-archive.md | Log archive | `preferences` |
| loot-currencies.md | Loot tab Currencies section: the currency window, tokens, void motes; no log guess for motes | `loot` |
| loot-epic-items.md | Loot tab epic chip (which epic takes a looted item) and the Only epic items switch | `loot` |
| loot-era-filter.md | Loot tab era filter and era chip (Kunark items apart from classic ones) | `loot` |
| loot-place.md | Where an item drops: Open world, Dungeon Crawl, Instance or Raid chips on source lines and "You looted it" lines (every item hover, Best in slot, Gear Source card, Loot drill-down, wish list) | `gear`, `loot`, `wishlist`, `lib` (lootedByYou, mobPlaces, PlaceChips) |
| loot-search.md | Loot search: several words as chips, Any / All (Loot tab and the Overview widget) | `loot`, `overview` |
| loot-sort-headers.md | Sortable Loot columns | `loot` |
| macro-editor.md | Macros tab | `macros` |
| map-improvements.md | Maps tab | `maps` |
| mote-calculator.md | Loot tab Motes section: the mote and fragment calculator, its overlay and Read screen | `loot/motes` |
| map-waypoints.md | Waypoint copy buttons on the map | `maps` |
| meter-cadence.md | Meter refresh rate | `combat` |
| meter-dps-clock.md | Meter DPS clock | `combat` |
| meter-pet-split.md | Meter pet split | `combat` |
| meter-scope.md | Meter scope (You, Group, Everyone) | `combat` |
| overlay-reset.md | Reset overlay positions | `overlays` |
| overview.md | Overview tab cards | `overview` |
| perf-main-stall.md | Main-process stalls | - (main) |
| perf-tab-switch.md | Tab switch speed | - (cross-cutting) |
| performance-leftovers.md | Remaining performance items | - (cross-cutting) |
| pet-rules.md | Which mobs are pets and group members | `combat` |
| preferences.md | Preferences screens | `preferences` |
| quest-wiki-links.md | Wiki links for quests | `posky`, `loot`, `mobs` |
| quests.md | Quests area (Quests tab, epics, steps, quest overlay) | `quests` |
| raid-targets.md | Raid Targets tab | `bosses` |
| reincarnation-leveling.md | Reincarnation stats in Leveling | `leveling` |
| respawn-alert.md | Alert before respawn | `alerts` |
| respawn-first-sight.md | Respawn timing from first sight | `alerts`, `mobs` |
| roster-who-classes.md | Group roster classes from /who | `combat` |
| scrape-delta-tool.md | Wiki delta scrape tool | - (scripts) |
| screenshot-to-wiki.md | Screenshots turned into wiki pages | `gaps` |
| sidebar-groups.md | Sidebar groups and tab placement | - (shell) |
| skills-tab.md | Skills tab and Tradeskills tab | `skills`, `tradeskills` |
| sky-cleanup-count.md | Sky Cleanup list counts | `posky` |
| sky-quest-overlay.md | Sky quest overlay | `posky`, `overlays` |
| sky-rune-count.md | Sky item count sources | `posky` |
| sky-rune-names.md | How a wind rune is named on screen | `posky`, `loot`, `overview`, `mobs`, `quests`, `overlays` |
| slayer-tab.md | Slayer tab | `slayer` |
| spell-copytext.md | Spells > Spells to share: the message made from carried scrolls, and other players' offers (PR #35) | `spells` |
| spell-sets.md | Spells > Spell sets (includes the old Loadout) | `spells` |
| spell-upgrades.md | Upgrades, Spellbook, New at this level | `spells` |
| test-hygiene.md | Test census floors | - (tests) |
| test-neutering.md | Tests that stopped testing | - (tests) |
| timers-clear-all.md | Timers: Clear all | `timers` |
| unlocks-tab.md | Unlocks tab | `unlocks` |
| unreleased-gate.md | The UNRELEASED gate | - (shell) |
| voidlings.md | Maps: where the voidlings are (log and wiki), the wiki export | `maps` |
| whats-new.md | What's new page | `whatsnew` |
| wiki-scraper-fixes.md | Wiki scraper corrections | - (scripts) |
| wiki-traffic.md | The app never reads the wiki on its own | - (main) |
| xp-overlay.md | XP overlay (and the New session press it shares) | `overlays`, `timeslice` |
| zone-history.md | Maps: your best zones | `maps` |
| zone-loot-overlay.md | Zone and loot overlay | `overlays`, `loot` |

## Feature folders without their own file

A folder here is covered by the file named, or has no recorded asks. Folders already named in the
table above are not repeated. The mappings above are by topic, not a full audit of every row.

- `achievements`: no recorded asks of its own; the achievements dump is mentioned in slayer-tab.md, faction-tab.md and skills-tab.md.
- `favorites`: no recorded asks of its own; the starred Sky quests are in sky-quest-overlay.md.
- `inventory`: no recorded asks of its own; inventory-dump rows are in gaps-tab.md, gear-tab-improvements.md and sky-rune-count.md.
- `plan`: no recorded asks of its own (the Plan view); see leveling-zones.md for the guide it sits beside.
- `planner`: no recorded asks of its own; see gear-tab-improvements.md and exaltation-clarity.md.
- `profiles`: no recorded asks.
- `resists`: covered by con-card-standing.md.
- `timeslice`: no recorded asks of its own; the shared slice control is mentioned in loot-sort-headers.md.
- `wishlist`: no recorded asks of its own; wish-list rows are in bazaar-tab.md, bis-sheet.md and skills-tab.md.
