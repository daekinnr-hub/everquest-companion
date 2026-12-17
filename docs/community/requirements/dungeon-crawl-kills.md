# dungeon-crawl-kills: what was asked for

The Dungeon Crawl kill tracker: how many kills a crawl has, out of how many it needs, with the
crawl's zone and tier. Newest at the bottom. Nothing listed here is removed or narrowed without the
owner's word (RULES.md, rule 19). Code: engine `fold/src/modules/crawl_kills.rs` (the runs) and
`crawl_kills_rules.rs` (which kills count), `shared/crawlKills.ts` (the needed count, the line,
the rows); laws in BRANCH_NOTES.md "Dungeon Crawl kill tracker"; counts in MEASURED.md "Dungeon
Crawl kill counts".

| Date | Asked by | The ask | Status |
| --- | --- | --- | --- |
| 2026-12-04 | owner | "Build out a kill tracker for DC (Dungeon Crawls) that shows how many kills out of how many required." | partly built (branch `dc-kill-tracker-1204`): the engine counts each instance's kills and keeps the completed runs; the needed count is the one a zone's completed runs most often finished at (the owner's 95 measured runs, then the player's own); a zone never finished shows "? (learning)" until its first completion. Merged 2026-12-04 with the overlay (slice 1); the Overview line and past runs on the same branch (slice 2). Not yet seen on screen. |
| 2026-12-04 | owner | "Make sure that GUARD KILLS count." | built (same branch): kills by `Trooper <Name>` / `Crusader <Name>` and their pets count as Guards. Measured: the six New Sebilis 4 runs with guard kills reach 37 only with them (4 of 6 exactly). |
| 2026-12-04 | owner | "(Pets of NPCs killed don't count)" | built (same branch): a slain `<mob> pet`, `<Name>`s warder` or `<Name>'s familiar` is never counted; the hover shows how many were left out. Measured: 21 such kills in 17 of the 39 New Sebilis 4 runs, and the completion still came at the 37th other kill. |
| 2026-12-04 | owner (via the coordinator) | Show it as "Dungeon Crawl: 23 / 37 kills" with the zone and tier, on an overlay (toggled in Overlays settings) and a line on Overview; the hover lists the breakdown (you / pet / group / guards, pets excluded N). Past runs as a small table (zone, tier, instance, kills, time taken). Tables sortable, popups on screen, no em dashes. | built (same branch): the Dungeon Crawl overlay (Overlays settings, off by default) shows count / needed, a bar, zone and tier, the done time, and the breakdown as two lines on its face, since overlays carry no tooltip (JOS-358). The Overview zone strip says `Dungeon Crawl: 23 / 37 kills, <zone> (<tier>)` inside a crawl, with the hover breakdown; outside one, a Crawl runs button once a crawl was finished. Both open the past runs: a sortable table of zone, tier, instance, kills / needed, time, finished. e2e `tests/e2e/dungeon-crawl.e2e.mts`. |
| 2026-12-16 | Krieg | Show fragments acquired and time in the zone for each Dungeon Crawl. In the XP overlay show the total gained and latest pickup for each tier. | Krieg.4 tracks stacks from Reward Chests and other drops separately. Zone time runs from entry to completion and excludes time in other zones. The XP overlay keeps the selected scope and hourly rate. |
