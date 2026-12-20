# Silent hides: every list that drops rows by a rule, and its way back (2026-12-15)

Owner, 2026-12-15, after the Gear tab hid Blessed Guardian and Champion Arrows for his Cazic Thule character with no
filter on screen: "we need to make sure nothing is ever hidden if we don't have a filter to bring it back". The law is
in AGENTS.md "UI conventions" ("NOTHING IS HIDDEN WITHOUT A WAY BACK"); requirements/ui-consistency.md has the row.

Round 1 built on branch `no-silent-hides-1215`, round 2 on `no-silent-hides-2-1215`. Shared pieces: `components/HiddenByFiltersNote.tsx` (`reason` + `onShow` give
"N hidden: <reason> · Show"), `planner/bisHidden.ts`, `planner/planDeityHidden.ts`, `pets/usePetEra.ts`.

Verdicts: VIOLATION = no control and no count; PARTIAL = a control but no count (or the reverse); OK = both;
DATA-REMOVAL = out of the game by an owner ruling, allowed to stay out.

## Fixed on this branch

| Screen | Rule | Control | Count |
| --- | --- | --- | --- |
| Gear | deity (`gearFilter.matchesIdentity`, `GearFilters.deityOn`) | "Deity: X" chip (`gear-deity-toggle`), stored in the form, reset by Clear filters | `gear-deity-hidden`, empty-list line |
| Best in slot | deity (`bisAdmits` -> `usableBy`) | "Deity: X" switch (`bis-deity`, prefs `deityOn`) | `bis-deity-hidden` |
| Plan | deity (`wearable`, route and equip advisory) | "Deity: X" chip (`plan-deity-toggle`, `eq.plan.deityOn`) | `plan-deity-hidden` |
| Pets > Pet wishlist | not out yet (chip read "Era: all") | the chip's "Also show what is not out yet" row (`eq.pets.bisEra`, shared with Pets BiS) | `pets-wish-not-out-hidden` |
| Pets > Proc Exaltations to go get | not out yet | same | `pets-exalt-wish-not-out-hidden` |

Taken back out the same night: the "Hide replaced items" switches and counts on Best in slot and the Pet Den's sheet
(owner, 2026-12-15: "we don't need a filter and we never want to see replaced items"). Replaced items are DATA-REMOVAL: never offered, no
switch, no count; one the player holds still shows where worn or held, tagged "replaced by X" (branch `bis-speed-1215`).

Checked and left: BiS "Lore placed once" is a rule of the set, not a hide; BiS era and Excluded already had chips
("Excluded (N)"); the Gear Era menu and Owned toggle already had chips and empty-list counts.

## Fixed in round 2 (branch `no-silent-hides-2-1215`, 2026-12-16): every list now has a control and a count

| Screen | List | Rule | Control | Count (testid) |
| --- | --- | --- | --- | --- |
| Mobs | zone roster | not out yet | Era chip's "Also show what is not out yet" (`eq.mobs.rosterEra`, Clear filters) | `mobs-roster-not-out-hidden` |
| Mobs | search | unticked releases | Era chip | `mobs-search-era-hidden` (always, not only at zero hits) |
| Maps | mob pane "Named mobs" and pins | "a"/"an" commons (rule kept) | "Hide unnamed" chip (`maps-hide-unnamed`, `eq.maps.hideUnnamed`, on) | `maps-pane-unnamed-hidden` |
| Maps | mob pane | not out yet, unticked releases | Era chip | `maps-pane-not-out-hidden`, `maps-pane-era-hidden` |
| Maps | zone picker, Voidlings table | unticked releases | Era chip | `maps-zone-era-hidden`, `voidlings-era-hidden` |
| Bosses | board | mini bosses; unticked releases | Show mini bosses (now in Clear filters); Era chip | `boss-minis-hidden`, `boss-era-hidden` |
| Tradeskills | Route (Explore) | Hide trivial | the same stored switch on the Route (`tradeskill-route-hide-trivial`) | `tradeskill-route-trivial-hidden` |
| Gaps | Mobs, own names | Mark as player | Unmark in the marked-names list (`gaps-players-list`) | `gaps-players-hidden` |
| Gaps | all domains | Days back | field; Show widens it just enough | `gaps-days-hidden` (close count: no second derivation) |
| Gaps | Spell vendor updates | done | "Show done (n)" chip | in the chip label |
| Buffs | message-overlay diagnostics | unknown verdict; first 200 | "Hide unknown" switch (`eq.buffs.diagHideUnknown`) | `buff-messages-unknown-hidden`, `buff-messages-more` |
| Bazaar | items | Hide No Drop (on) | switch | `bazaar-notrade-hidden` |
| Combat | damage and heal meters (Combat tab) | You / Group scope | toggle; Show = Everyone | `meter-scope-hidden` |
| Quests | browse | not out yet; unticked releases | Era chip's not-out-yet row (`QuestFilters.later`, Clear filters) | `quests-not-out-hidden`, `quests-releases-hidden` |
| Plan | route | not out yet or undated; Era chip | Era chip (Current era) | `plan-era-not-out-hidden`, `plan-era-releases-hidden` |
| Pets | Best in slot | Current era; Era menu | Era chip | `pets-bis-not-out-hidden`, `pets-bis-releases-hidden` |
| Pets | Storage | items the pets cannot wear | `pets-storage-all` switch (`eq.pets.storageAll`), rows marked | `pets-storage-cannot-wear-hidden` |
| Exaltations | donor list | not out yet, releases, non-equippable, Usable by me, class | chips (now in Clear filters) | `planner-era-not-out-hidden`, `planner-era-releases-hidden`, `planner-nonequip-hidden`, `planner-unusable-hidden`, `planner-class-hidden` |
| Leveling | Guide | era, wishlist, raids, minimums, Best only | switches, fields, Era chip | `guide-*-hidden` in `guide-hidden-notes` |
| Leveling | Best spells catalogue | other classes | toggle | `best-spells-catalogue-others-hidden` |
| Collections | chapter rail; pages | completed | Show completed (now in Clear filters) | `collections-chapters-hidden`, `collections-completed-hidden` |
| AA | sub-tabs, search | Usable by these classes | toggle; Show = All AAs | `aa-scope-hidden` |
| Achievements | Slayer plan | level cap, No faction hits, not out yet, releases | box, switch, Era chip | `slayer-level-hidden`, `slayer-faction-hidden`, `slayer-not-out-hidden`, `slayer-era-hidden` |

"Show" of an unticked-releases line ticks every release on that tab (`lib/useEraFilter.useEraShowAll`); where no single
setter exists the line names the Era chip in its hover instead.

Known limits (owner may rule): a row two rules refuse counts under neither; the Quests not-out-yet switch resets at
launch like the tab's other filters (`lib/searchReset.ts`); the Leveling Guide has no Clear filters; Guide minimums
count whole zones only; Plan counts are candidate-pool items; Spell vendor "Show done" is session state; the Combat
count is on the Combat tab only (Overview card and overlays have no scope control); Exaltations' owned/missing chips
and "No charges" were not audited.

## Loot's tradeskill rule (branch `filter-chips-1216`, 2026-12-16)

| Screen | List | Rule | Control | Count (testid) |
| --- | --- | --- | --- | --- |
| Loot | ledger, inventory-only rows, Notable pickups | Hide tradeskill items (off by default; it hid them in the strip alone, by default, before) | "Hide tradeskill items" chip (`loot-hide-tradeskill`, `eq.loot.showTradeskill`, Clear filters) | `loot-tradeskill-hidden` |

## Fixed in round 3 (branch `maps-review-fixes-1216`, 2026-12-16): the Maps zone view's loot lists

A review of the Maps zone view found its newer lists (Drops by mob, Loot here, the mob card, Closest port) hiding by
rules with no count or no Show. Every switch below is now also reset by the zone view's "Clear filters"
(`maps-clear-filters`, on the sidebar's chip row; `features/maps/MapsClearFilters.tsx`).

| Screen | List | Rule | Control | Count (testid) |
| --- | --- | --- | --- | --- |
| Maps | Drops by mob | Hide unnamed, Named only (the list followed only the Era chip before) | the sidebar's chips | `maps-drops-unnamed-hidden`, `maps-drops-named-hidden` |
| Maps | Drops by mob | Era chip (mobs it skips were uncounted) | Era chip; Show ticks every release and lists what is not out yet | `maps-drops-era-hidden` |
| Maps | Drops by mob | Raid / Normal view | toolbar toggle; Show = All | `maps-drops-view-hidden` |
| Maps | Drops by mob | Hide junk | "Hide junk" chip | `maps-drops-junk` (now with Show) |
| Maps | Loot here | Raid / Normal view (dropped uncounted) | toolbar toggle; Show = All | `maps-loot-view-hidden` |
| Maps | Loot here | Era chip | Era chip (Show added) | `maps-loot-hidden` |
| Maps | mob pane | Raid / Normal view | toolbar toggle; Show = All (added to the note) | `maps-place-note-show` |
| Maps | mob card (pinned) | Hide junk | "Hide junk" chip | `mob-card-hidden` with `mob-card-hidden-show` (the quick card takes no pointer: count only) |
| Maps | Closest port | Can use (folded head named routes it hid) | "Can use" chip, now in Clear filters | `map-travel-hidden`; folded head `map-travel-folded` says "N hidden by Can use" |

## Data removals (allowed to stay out; said where made)

- Spells taken out of play (`ownersKeep`, `applySpellRemovals`): shown only if your book has them.
- Voidlings the game removed (`shared/voidlings.ts VOIDLINGS_REMOVED`).
- BiS and Plan: unobtainable, Temporary/Summoned and `Class: NONE` rows (`bisSheet.neverPlaced`, `gear.isRecommendable`); a held copy still counts.

## Already OK (patterns to copy)

Loot ledger (Era chip + `HiddenByFiltersNote`), Wish list, Tradeskills recipes, Maps Loot here, Gaps ShownLine (done,
uncertain), Bosses "Hidden (n)", Factions "Hide maxed (n)", Chat "Noise filter (N hidden)", Quests "Show not in game (N)",
Unlocks "Hide what is open", Spells suggested set "Show left out, and why (N)", Pets BiS "Excluded (N)".
