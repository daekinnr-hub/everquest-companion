# Developer text players can see: scan of 2026-12-06

Owner, 2026-12-06, on the Pets tab's "Rules the tab leans on" table: "These feel like developer messages that no one
cares about"; then "shrink or remove it if it's 'Dev' info" (AF1) and "yeah" to listing the same kind of text on the
other tabs before anything changes (AF2). The Pets table is done (merge `87aa5b3ff`: a closed "How this tab works"
fold of plain sentences, its evidence moved to MEASURED.md). Everything below is a LIST ONLY: nothing here is changed
yet.

**Method.** A script over `src/renderer/src` and `src/shared` with comments stripped, keeping only string literals and
JSX text of six words or more that hold a developer marker (evidence dates, "measured", "owner", JOS numbers, plan or
doc paths, log line counts, "engine", "fold", "witness", "nobody has measured"), then each hit read by hand to drop
code, testids and text no player sees (alert `unverifiedReason`, Sky reward `evidence`, comments). Release notes and
the Performance panel (an opt-in diagnostic) are left out on purpose. A heuristic: text built from pieces at runtime
can slip past it.

| # | Tab | Where | Text (short) | Proposed fix |
|---|---|---|---|---|
| 1 | Spells | `features/spells/SpellUpgradePanel.tsx:183` (confidence chip tooltip) | "measured: this app fitted it to the owner's own combat log. reported: a community model's tooltip captures. inferred: that model's own extrapolation..." | Shrink: "Measured from real combat logs / From community tooltips / Estimated from those". No "owner". |
| 2 | Pets | `features/pets/PetsPlan.tsx:44` (off-hand switch tooltip) | "...where a log measured that pet spell and rank (air pets at Greater Conjuration X: 89% against the guide's 69%). Pet facts shows both." | Shrink: "Ticked, uses how often pets really swung the off hand in logs, instead of the Pet Guide's %." Drop the example numbers. |
| 3 | Loot | `features/loot/EngineLootLedger.tsx:162` (empty state) | "Waiting for the engine's ledger. A fresh world (a character switch, an engine restart) takes a full fold before the first rows land." | Shrink: "Reading your log... loot appears in a moment." |
| 4 | Leveling | `features/leveling/BestSpellsCatalogue.tsx:209` | "searching by type needs the engine - it is not answering yet" | Shrink: "Still reading your log; try again in a moment." |
| 5 | Leveling (Guide) | `features/leveling/guide/GuideTokenCard.tsx:63` | "...(this part of your log was read before the engine kept completions)." | Remove the parenthesis; if it matters, "older log: crawl completions not recorded". |
| 6 | Leveling (zone stats) | `features/leveling/rangeStatsRows.ts:457` (`MEMBERSHIP_TITLE` hover) | "These numbers cover only the visits this slice admits, so the elapsed span is shorter than the range it was measured over. Time spent in another zone - or in another tier..." | Shrink: "Counts only time in this zone (and tier, if picked)." |
| 7 | Gear (Plan) | `features/plan/planBlurb.ts:36` (Ranged role blurb) | "...STR and ATK score nothing here - players report neither moves bow damage, this app has not measured it, and a ranged build can fire at melee range so it never has to swing. Archery buffs and ranged focus effects are not scored: no item in the data carries one..." | Shrink to the rule: "Ranged scores DEX, then the bow's damage per delay and haste." Move the reasoning to docs. |
| 8 | Alt. Adv. | `features/aa/AaRowDetail.tsx:21`, `shared/aaBoard.ts:208` | "May apply: measured only beside Warrior and Monk." | Shrink: "May apply (not confirmed for your classes)." |
| 9 | Tradeskills | `shared/tradeskillRoute.ts:113`, `tradeskillRouteHeld.ts:278`, `tradeskillRouteFaction.ts:427`, `tradeskillPlanLevels.ts:206`, `tradeskillPlanGather.ts:201` | Five versions of "Nobody has measured how often a combine fails or raises the skill in this game, so no chance, no number of combines and no total is shown..." | Say it once per screen, short: "Combine success rates are unknown, so counts assume every combine works." |
| 10 | Plane of Sky / Quests | `features/posky/dumpBlindItems.ts:46` and `:56` (currency notes) | "Wind Runes, Motes and Fragments sit in the currency window, and the game never puts those in an /outputfile inventory dump - re-exporting cannot help. A rune counts from your loot and hand-ins..." (two long variants) | Shrink to one line: "Currency isn't in /outputfile inventory: runes count from your log; paste a Currencies screenshot for motes." |
| 11 | Leveling (Guide) | `features/leveling/guide/LevelingGuide.tsx:192` (source line) | "From your log since ...: N levels measured, X active hours. Archived logs are included while Summarize and archive log (Preferences) is on." | Keep the numbers; drop the archive sentence or move it into a hover. |
| 12 | Maps | `features/maps/zoneAdviceUi.ts:40` (hover) | "Motes per 100 kills at this con, measured from this app's own logged fights. A rate, not a total: it says nothing about how fast you clear a zone." | Fine as a hover; optional shrink to "Motes per 100 kills at this con, from logged fights." |
| 13 | Gear (Plan run tile) | `features/plan/PlanRunTile.tsx:171` (`witnessText`) | the "witness" wording the target line falls back to | Check the words it prints; replace any "witness" with plain "seen in your log". |
| 14 | App (startup) | `components/EngineLaunchBanner.tsx:275` | "Data engine did not start: ${fault.kind}" | Keep (an error a player must report), but say "The log reader did not start" and put the code after it. |

**Already plain, left alone:** the Macros tab's rule sources ("Checked in game", "From guides for the older
EverQuest"), the zone-size hovers ("Not measured: walk without stopping, type /loc..."), the combat and preference
help texts, and every alert's `unverifiedReason` (never drawn).

**Worst five, by how developer-ish and how visible:** 1 (names "the owner" on the Spells tab), 3 (an empty Loot
ledger speaks of folds and worlds), 7 (a paragraph of reasoning in a role blurb), 9 (the same disclaimer five times
across Tradeskills), 6 (a hover that explains slices and tiers).
