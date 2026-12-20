# Collections: items in the collection still count as owned (2026-12-08)

Status (2026-12-08): S0, S1 (pages and chapters under Show completed), S2, S4 and S5 built. The seam
is in the renderer, not main: `collectedItems` (view.ts, with the +N remembered from the newest older
export that named the piece, `collections/tierSeen.ts`, Q6 ruled) -> `withCollection`
(`shared/owned.ts`) inside `useGearOwnership`; `collectionCarryRows` for Pets; one wording helper
`ownedNote`. Gear, BiS, Plan, Pets, Gaps (screenshot line) and Collections say "In collection" / "take
it out of the collection window". `tests/ownedSeam.test.mts` guards it. S3 built in the renderer
(`useOwnedProgress`; the +N from main's snapshots, `tiersSeen`). Left: Factions turn-ins, `gapsCharacters`
and Skills (skipped by the coordinator, on the guard's lists with reasons), S6 (Q3 ruled: leave it).
Q1, Q2, Q4 (ruled "sure"), Q5 (the achievement stays) as before.

## Owner decisions (2026-12-08, Rulers of Kunark patch; relayed by the coordinator chat)

- "the game has a Collections window. A player physically moves items into it from bags, bank,
  Dragon Hoard and the Equipment key ring; nothing is pulled in automatically."
- Items in a collection "can be taken out and put back in at will", so they are still owned and
  usable.
- "Items inside a collection do NOT appear in the /outputfile inventory export."
- The app learns a page is complete from the Achievements export ("Collections: Rune Etched
  Armor" marked C) and the log line "You have completed the collection page <name>."
- The collections page list is read at run time from the install's
  `Resources/CollectionPages.txt`.

Goals:

1. "Collections tab: completed pages hidden by default, with a "Show completed" button."
2. "For a missing collection item the player holds somewhere, a hint like "In your Dragon Hoard:
   move it into the collection window" (also Equipment key ring, bank, shared bank, bags)."
3. "Recommendations across the app (Pets "Best gear from your storage", the Gear tab, Gaps,
   anything that tells the player "you own X, use it") must count items on a completed collection
   page as owned, source "In collection", with the action "take it out of the collection window".
   Example: a Sky epic item turned into a collection is still better than what you wear, so the
   app should say so."
4. "Make sure no screen is missed now or later."

## What the other chat builds (branch `eqstr-pet-limit-1208`, not merged when this was written)

Not built or changed here. The names this plan uses:

- `src/shared/collections/view.ts`: `pageDoneOf(pages, book, logged): Map<pageId, boolean>`;
  `withCollected(catalogue, held, pageDone)` puts a `{ place: 'collection' }` copy first on every
  item of a done page, other copies stay; `PageView.complete: boolean`; `chapterDoneOf`.
- `src/shared/collections/held.ts`: `HeldPlace` gains `'collection'` (label "In collection",
  first in `HELD_ORDER`; `PLACE_COLOR` too).
- `src/shared/collections/catalogue.ts`: `CollectionPage.achievementId` / `achievementName`.
- `useCollections()` returns `held` with the collection copies folded in.
- Known gap: a piece taken back out still reads In collection plus its new place (no take-out line
  is read). A page filled in part loses its moved pieces from the export, so they read Missing until
  the page completes. The log has a new line "Added N items to your collections." (patch check).

## A. Audit: every reader of what the character owns

Every path starts at `loadInventoryDump` (`src/main/outputs/index.ts:138`), called from six places
in main. Four read paths fan out from it:

- **A, ownership index**: `ownershipIndex` / `ownershipPayload` (`shared/planner/ownership.ts:278`,
  `:372`), rows with a place each, served by IPC `gearOwnership` (`main/ipc/planner.ts:115-145`,
  cached by path and mtime); renderer `useGearOwnership` (`features/gear/gearData.ts:255`).
- **B, held counts**: `heldCountsFromDump` then `countsByStorage` / `mergeStorageSnapshots` in
  `loadInventory` (`main/inventory/parseInventory.ts:75-103`), into `ProgressState.inventory` and
  `inventoryStorages` (`main/ipc/character.ts:130`, `main/session.ts:572`), reconciled with the log
  in `features/inventory/reconcile.ts`. Counts per storage, no rows.
- **C, character sheet**: IPC `characterSheet` (`main/ipc/characterSheet.ts:75`) walks the dump
  itself: `sheetCells`, `carryAll` (`shared/carryAll.ts:254`), `ownedExaltations`
  (`shared/characterSheet.ts:261`).
- **D, planner inventory**: IPC `plannerInventory` (`main/ipc/planner.ts:160`: `equippedHosts`,
  `focusBearers` in `shared/planner/inventorySlots.ts`) and `main/planner/wornFocusCurrent.ts:37`.

"Needs In collection": yes = it recommends or counts an owned item, so a piece on a done page must
count, with the source "In collection" and the action "take it out of the collection window".

| # | file:line | Screen | What it tells the player | Path | Needs In collection |
| --- | --- | --- | --- | --- | --- |
| 1 | `renderer/src/features/gear/gearData.ts:255,309` (`useGearOwnership`, `gearOwnershipMap`) | Gear, BiS, Plan, Effects | the shared hook for A | A | yes: the root every A screen reads |
| 2 | `features/gear/GearView.tsx:206,353,640-645`; `GearTable.tsx:331` | Gear | Owned column, owned-or-looted filter, sort marks | A | yes: counts owned |
| 3 | `features/gear/GearView.tsx:519,641` (`equippedHaste`) | Gear | haste you already wear | A | no: worn only |
| 4 | `features/gear/BisView.tsx:210-246` (`ownedCopies`, `buildBisSheet` owned/held) | Best in slot | "Owned only", owned items always admitted | A | yes: recommends owned |
| 5 | `features/plan/PlanView.tsx:334-358`; `planOwned.ts:71,213` | Plan | owned upgrades, owned left out of the route | A | yes: recommends owned (the Sky epic example) |
| 6 | `features/planner/EffectBrowser.tsx:366-374` | Planner effects | owned filter and marks | A | yes: counts owned |
| 7 | `features/gaps/useHeld.ts:15-20` then `shared/gapHeld.ts:144` `heldIndex` | Gaps | "held by", held chip, held-only filter, extra rows | A | yes, with Q4: "screenshot it now" needs it taken out |
| 8 | `main/gapsCharacters.ts:211` | Gaps, All characters | other characters' holdings | A | yes (each character's own pages) |
| 9 | `features/collections/useCollections.ts:56,77`; `shared/collections/held.ts`, `view.ts` | Collections | where each copy is, Missing / Have it / Spare | A | the source itself (other chat's `withCollected`) |
| 10 | `features/tradeskills/tradeskillData.ts:217-222`; `shared/tradeskillBook.ts:436`; `tradeskillMaterials.ts:37`; `tradeskillPlanGather.ts:39` | Skills (Have, makeable now, route, shopping, MaterialWhere, SkillGearPanel) | material counts, combines held | A | maybe: only if a collection piece is a material |
| 11 | `features/posky/progressFolds.ts:176-234` (`heldItemsOf`) | Sky quests | held and needed counts | B | yes: counts owned |
| 12 | `features/posky/derivedCompletions.ts:52` (`rewardInferredQuests`) | Sky quests | a quest done when its reward is in the export | B raw | yes: a Sky reward in a collection would undo the quest |
| 13 | `features/quests/questEvidenceStore.ts:130-154`; `shared/quests/questEvidence.ts:269` `heldFromRows`; `questState.ts:167` | Quests tab, quest overlay, FactionPlannerPage, QuestToMaxBox | marks a quest item held, step state | B | yes: counts held |
| 14 | `features/quests/QuestItemWatcher.tsx:140`; `shared/quests/questLootWarn.ts` | quest loot warning | warns before you lose a needed item | B | yes |
| 15 | `features/maps/world/useWorldData.ts:77` | World map | "you have it" ring on ports | B | yes |
| 16 | `features/factions/useFactionRows.ts:299`; `FactionWorkPanel.tsx:163` | Factions | "you have N of M" turn-ins | B raw | maybe: a turn-in item is rarely a collection piece |
| 17 | `features/planner/plannerProgress.ts:105` | Planner Inventory / Farm | donor-extract progress | B raw | yes: counts owned |
| 18 | `features/loot/useTokenStatus.ts:41`; `CurrenciesView.tsx:73` | Loot, Currencies, token pills | token and currency counts | B raw | no: currency |
| 19 | `features/loot/ownedItems.ts:96`; `lootRows.tsx:92` | Loot ledger | inventory-only rows, held count | B | maybe: a display count, should read "In collection" |
| 20 | `features/inventory/useHeldWhere.ts:28`; `shared/outputs/heldWhere.ts:27`; `questHeldUi.ts:25` | Loot and quest hovers, WhereTip | where the copies are | B storages | yes: needs an "In collection" place label |
| 21 | `components/ExportsMenu.tsx:83`, HeldExportNotice, OutputKindLine, SkyHeldExportNotice | header, menus | export freshness | B registry | no: display only |
| 22 | `main/dataServer/appKnowledge.ts:62`; `main/itemClickies.ts:208` `heldProcSpells` | buff engine | trusts procs from held items | B raw | no: a collected piece is not worn |
| 23 | `features/character/CharacterView.tsx:120` (SlotGrid, CarryAll, GearStats) | Character | worn grid, carry-all ledger, gear totals | C | no: display only (a collection lane would be a nice-to-have) |
| 24 | `features/character/useSocketAdvice.ts:87-90` | Character, Exaltation audit | socket layout from owned exaltations | C | maybe: only if a collection holds exaltations |
| 25 | `features/pets/usePets.ts:154,187-188`; `shared/pets/petPlan.ts:121` `storageCandidates`; `petProcs.ts:115` `ownedProcExaltations`; `petExalt.ts:156` | Pets: "Best gear from your storage", procs you own | recommends owned gear and gems | C (CarryRow) | yes: the owner's named case |
| 26 | `features/pets/PetSocketsRead.tsx:40`; `usePetSockets.ts:48` | Pets | bag readout | C | no |
| 27 | `features/posky/CleanupList.tsx:383`; `features/posky/cleanup.ts:396` | Sky cleanup | where to destroy from | C | no: a collected piece must never be offered for destruction (it is not in the export, so it is not) |
| 28 | `features/gear/gearData.ts:356` (`useGearCompare`); `shared/planner/voidMotes.ts` | Gear compare, void motes | against what you wear | D | no: worn only |
| 29 | `renderer/src/lib/useWornFocus.ts:22`; `main/planner/wornFocusCurrent.ts:37` | Leveling best spells | worn focus | D | no |

Not readers: `lib/itemMarks` (`shared/itemKnowledge.ts`) carries no ownership; KnownItemTooltip has
no "you own" line; Overview widgets and the Wishlist read none of these paths.

## B. The seam: one "what does this character own and where"

Does it exist? In part. `ownershipIndex` / `OwnershipPayload` is the only reader with a place per
row, and rows 1-10 go through it. Path B (rows 11-22) carries counts per storage and no rows;
paths C and D walk the dump again for their own shapes (carry lanes, sheet cells, worn hosts).
Collections keeps its own copy of "where" for catalogue items (`heldByItem`).

Design:

1. **One place type.** `OwnershipPlace` gains `'collection'`. A collection row:
   `{ place: 'collection', location: 'Collection: <page title>', section: 'Collection', count: 1,
   containment: 'top', itemId, line: 0 }`. No `+N` (the export never sees the piece; Q6).
2. **One pure builder.** `collectedItems(catalogue, pageDone)` in `shared/collections/view.ts`
   (beside `pageDoneOf` / `withCollected`): every item of a done page, with its page.
   `ownershipPayload(dump, collected)` appends one collection row per item. Pure, in `shared/`.
3. **One loader in main.** `src/main/owned/ownedFor.ts`: `ownedFor(character)` loads the dump once
   (`loadInventoryDump`), works out the done pages (catalogue from `Resources/Collection*.txt`,
   the achievements export, the `achievementLog` ledger), and returns
   `{ dump, collected, index }`, cached by dump mtime + achievements mtime + ledger revision.
   Every main caller of `loadInventoryDump` goes through it:
   - `gearOwnership` and `gapsCharacters` take `index` (path A gets "In collection" for free);
   - `loadInventory` adds a `collection` storage to `inventoryStorages` and its counts to
     `inventory` (path B; `heldWhere` gets the label "In collection");
   - `characterSheet` hands `carryAll` a collection lane (path C), so Pets' `storageCandidates`
     and `ownedProcExaltations` see the pieces with the lane "In collection";
   - `plannerInventory` and `wornFocusCurrent` take `dump` only (worn only: no collection rows).
   Step 0 of S2 checks that main can read the `achievementLog` ledger; if it cannot, the renderer
   sends the done page ids to main over one IPC and main keeps them per character.
4. **One wording.** `ownedSource(place)` and `ownedAction(place)` in `shared/owned.ts`:
   "In collection" / "take it out of the collection window", next to the existing place labels,
   so Gear, BiS, Plan, Pets, Gaps and the hovers say it the same way (RULES.md rule 21).
5. **Collections' own copy** (`heldByItem` + `withCollected`) stays as the tab's view, fed from the
   same index once S2 lands (the index rows then already carry the collection copies).

## The test that keeps it whole: `tests/ownedSeam.test.mts`

Shaped like `tests/noChildProcess.test.mts` (a walk of `src/` with an allow list) and
`tests/domainMunging.test.mts` (registered carve-outs that must exist on disk, a cap that only goes
down):

1. Walk `src/main`, `src/shared`, `src/renderer` (`.ts`, `.tsx`).
2. Fail when a file outside the allow list calls `loadInventoryDump(` (allowed:
   `main/outputs/index.ts`, `main/owned/*`).
3. Fail when a file outside the allow list imports `heldCountsFromDump`, `walkEntries`,
   `parseInventoryDump`, `ownershipIndex` or `ownershipPayload` (allowed: `shared/outputs/*`,
   `shared/planner/ownership.ts`, `main/owned/*`, plus named display-only readers, each with a
   one-line reason: `shared/carryAll.ts`, `shared/characterSheet.ts`,
   `shared/planner/inventorySlots.ts`, `main/outputs/inventoryParse.ts`).
4. Fail when renderer code calls `window.eq.gearOwnership(`, `characterSheet(` or
   `plannerInventory(` outside the named hooks (`useGearOwnership`, `useCollections`,
   `useCharacterSheet`, ...).
5. Every allow-list entry must exist on disk (a stale entry is red), and the list's length is
   capped at its size on the day it lands.
6. A positive pin: `ownershipPayload(dump, collected)` puts a collection row in the index, and
   `storageCandidates` over a carry with a collection lane names the source "In collection".

A new screen that reads the export directly turns this red; the fix is to read through the seam or
to add an allow-list row with its reason, which a reviewer sees.

## Build order

| Step | What | Depends on |
| --- | --- | --- |
| S0 | Goal 2: `moveInHint(copies)` in `shared/collections/held.ts`; the key ring as its own place (`keyring`, "On key ring", was "Held"); the hint in the case hover and under the Simple list row. Built, `tests/collectionsMoveIn.test.mts`. | nothing |
| S1 | Goal 1: "Show completed" button on the Collections tab, off by default and remembered (`collectionsPrefs`); `visiblePages(pages, filter, showCompleted)` drops `pv.complete` pages; one line "N completed pages hidden". | `PageView.complete` (other chat) |
| S2 | Seam: `OwnershipPlace 'collection'`, `collectedItems`, `ownershipPayload(dump, collected)`, `main/owned/ownedFor.ts`, `gearOwnership` and `gapsCharacters` through it; `ownedSource` / `ownedAction`. Gear, BiS, Plan, Effects, Gaps, Skills pick it up (rows 1-10). The Sky epic example as a test: a collected epic outranks the worn piece on Plan and BiS with "In collection: take it out of the collection window". | `pageDoneOf`, `CollectionPage.achievementId` (other chat) |
| S3 | Path B: a `collection` storage in `inventoryStorages`; `heldWhere` label; Quests, Sky (incl. `rewardInferredQuests`), World map, planner progress (rows 11-20). | S2 |
| S4 | Path C: a collection lane in `carryAll`; Pets "Best gear from your storage" and procs with the source "In collection" and the action (row 25). | S2 |
| S5 | `tests/ownedSeam.test.mts` with the allow list; the moved callers drop off it. | S2-S4 |
| S6 | Pieces moved in before the page completes (Missing today) and pieces taken out (still In collection): the log line "Added N items to your collections." and any take-out line, once the log shows them. | logs, Q3 |

S0's hint needs no page-done state: a piece the export still names is either not in the book or a
spare. Once `withCollected` lands, a done page's pieces get an `In collection` copy first in
`HELD_ORDER`, and `moveInHint` returns nothing for them (it stops at the first place that is not
storage), so the two compose without a change.

Merge note for the other branch: S0 and `eqstr-pet-limit-1208` both edit the `HeldPlace` union and
`HELD_ORDER` lines in `held.ts`; the merge keeps both (`'collection'` first, `'keyring'` before
`'other'`), and both add rows at the end of `requirements/collections.md` (keep both).

## Owner questions

- Q1. A collection piece you only wear: say nothing (today), or "Wearing it: it can go into the
  collection window and come back out"?
- Q2. Can the collection window take a piece straight from the tradeskill depot? The hint says "take
  it out, then move it in" until we know.
- Q3. Pieces moved into a page that is not complete leave the export and read Missing. Read the new
  "Added N items to your collections." line to mark them, or wait for a full-page signal?
- Q4. Gaps tells you to screenshot a held item for the wiki. Count a collected piece as held there
  too ("take it out of the collection window to screenshot it")?
- Q5. If a piece is taken out of a complete page, does the page stay complete (achievement kept)?
  The "take it out" advice assumes taking it out costs nothing.
- Q6. A collected piece's `+N` is not in the export. Use the tier last seen in an older export, or
  show it as unknown?
