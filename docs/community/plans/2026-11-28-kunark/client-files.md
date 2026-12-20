# Kunark in the game client (research, 2026-12-02)

The owner's install already holds Rulers of Kunark data, shipped by the patch of 2026-11-30
(`eqstr_us.txt`, `dbstr_us.txt`, `Resources/Collection*.txt`, Kunark zone files all dated
2026-11-30). Read only, nothing copied into the repo. Install:
`C:\Users\Public\Daybreak Game Company\Installed Games\EverQuest Legends\`. This answers the
readiness plan's Q6 in part: the exact message text for the Auction House, Artes, the pet limits
and Collections exists before launch. What a message looks like in the log (prefix, timestamp,
whether it is logged at all) is still unseen until 2026-12-08.

Client data, not ruling: the live game wins. Re-read after each patch (dates above).

## Collections: the whole catalogue is in the client

`Resources/` (caret-separated, header row starting `#`):

| File | Columns | Rows |
| --- | --- | --- |
| `CollectionBooks.txt` | ID, TITLE, ACHIEVEMENT_ID, FEATURE_ID | 2: `EverQuest`, `Rulers of Kunark` |
| `CollectionChapters.txt` | ID, BOOK_ID, TITLE, ART_INDEX, ACHIEVEMENT_ID | 5 |
| `CollectionPages.txt` | ID, CHAPTER_ID, TITLE, ART_INDEX, ACHIEVEMENT_ID | 64 |
| `CollectionItemPages.txt` | ID, COLLECTION_ITEM_SLOT_ID, COLLECTION_PAGE_ID, LAYOUT_INDEX, ACHIEVEMENT_ID | 341 |
| `CollectionItems.txt` | SLOT_ID, ITEM_ID, SOURCE_GEOMETRY_ID, ITEM_NAME, SLOT_MASK | 341 |

- Chapters (pages): EverQuest book: The Planes of Hate and Fear (18), The Plane of Sky (16).
  Rulers of Kunark book: The Planes of Hate and Fear: Iksar (3), Kunark Class Armor (11), Class Epic
  Weapons (16, one page per class).
- Kunark Class Armor pages: Cobalt, Donal's Mourning, Deepwater, Tolan's Darkwood, Blood Ember,
  Elder Spiritist's, Singing Steel, Mrylokar's, Jaundiced Bone, Wild Lord's, Wrath.
- No item slot sits on two pages in this build (the FAQ allows it).
- `ITEM_ID` is the game's item id, the same id `/outputfile inventory` prints, so owned-where marks
  can join by id, not by name.
- Against `src/main/data/items.json` by name: 325 of 341 known. Missing: Wild Lord's (Beastlord) and
  Wrath (Berserker) armor, 7 each, and Claw of the Savage Spirit (Beastlord epic, 2 slots). The wiki
  has no pages for them yet.
- The window's art: `uifiles/default/collections/art/collection_art_NNNN.tga` (chapter and page
  `ART_INDEX`).
- Messages (`eqstr_us.txt`): 15870 `You have completed the collection page %1.`, 15871 `... the
  collection chapter %1.`, 15872 `... the collection book %1.`; 7690 (older) `Right click on this
  item to add it to a collection. Collections are achievements and can be viewed in the achievement
  window.`
- 2026-12-08: the three completion lines are READ from this text (branch `eqstr-pet-limit-1208`),
  unconfirmed by a log line yet: each files `Collections: <title>` in the `achievementLog` ledger
  (`fold/src/modules/achievement_log.rs`), and the Collections tab reads a chapter done from the dump's
  `C` OR that ledger (`shared/collections/view.ts chapterDoneOf`). Pages and books show no done state
  on the tab yet (owner question in the 2026-12-08 patch check). The client files of 2026-12-07 give
  pages and books achievements too (`CollectionPages.txt` ACHIEVEMENT_ID 20001101.., 48 of 64 pages;
  books 20001006-20001007, `Collections: EverQuest` / `Collections: Rulers of Kunark`); an epic page's
  achievement is `Collections: <class> Epic` while its title is `<class>`, and the 16 Kunark Class
  Armor pages have none.
- `/outputfile achievements` (the owner's file of 2026-12-02 20:17) already lists `EverQuest:
  Collections` and `Rulers of Kunark: Collections` with one line per chapter, `I` (incomplete) or `C`
  (complete). Chapter level only: no page or item state.
- `/outputfile inventory` has no collection location yet (locations seen: Bank, General, Hoard,
  Personal-Depot, Equipment, worn slots, SharedBank). Check on launch day whether collected items
  get one.
- Edition gating (rulers page): Premium has the Kunark book, Deluxe Kunark + Classic; the FAQ says
  both books are also sold in the Marketplace.

What can be built before launch (plan item 16): the browser (books, chapters, pages, items with
the item card on hover) and Wearing / In bag / In bank / On pet / Missing from the inventory output
by item id; chapter done from the achievements output. "In collection" per item needs a source
that only launch shows (an inventory location, a log line on adding an item, or none); the page
and chapter completion lines give a partial witness.

## Auction House: the message set is in the client

`eqstr_us.txt` 15140-15183 (window text and messages). The ones a log or the app could use:

- 15143 `Listings: %1 of %2 slots used`; 15161 `You have reached your Auction House slot limit. You
  can purchase more slots to list additional items.`
- 15144 `You receive %1 platinum for each one sold, after the %2 percent commission.`
- 15145 / 15159: a price cap, `the price times the quantity no more than %1 platinum`; price at
  least 1 platinum. Prices are whole platinum.
- 15142 `%1 days`, 15160 `Choose how long to list the item for.`, 15141 `Forever`.
- 15149 `Your item is now listed at the Auction House.`; 15150 `Your listing has been taken down. The
  item is on its way to your parcels.`; 15151 `Your listing's price has been changed.`
- 15176 `Your Auction House listing of %1 x%2 sold for %3 platinum. After commission, %4 platinum
  has been sent to your parcels.` (15183: the same, `sent to %5's parcels`: a sale made for another
  character on the account). The seller's sale line names item, count, gross and net.
- 15169 `There are currently %1 sellers with %2 items listed at the Auction House.`
- 15174 `You can't buy a listing made by a character on your own account.`; 15175 the buyer must
  carry the platinum in platinum coins (no gold, silver, copper or bank).
- 15180 `Players can no longer sell as traders. To sell an item, list it with an Auction House
  merchant.`
- 15157 listable only if tradeable, not temporary, allowed in storage; 15158 containers empty.
- Search: 15171 at least 3 letters of an item or seller name, or a slot, stat, race, class or type;
  15172 `Search Results (cheapest first)`.
- Delivery: dbstr 26^17 `Expedient Delivery Voucher`, 26^47 "Currency for having items purchased
  through the Auction House sent to you directly, rather than parceled to you for platinum.
  Obtained from the Marketplace." So a parcel delivery costs platinum without a voucher. eqstr 7729
  `You don't have enough Expedient Delivery Vouchers to deliver the %2.`
- No Auction House buyer line in 15140-15183. The older Bazaar remote-buy line is 15070 `You
  purchased %1 %2 from %3 for %4.` (15073 names the bazaar); the AH may reuse it. Searched the full
  eqstr for "purchased", "bought", "purchase" (2026-12-02); look again after the next patch.
- Older parcel lines (6465 `You have received a new parcel delivery %1!`, 5433-5435 parcel limits)
  stay in use.

What can be built before launch (plan item 20): a parser for the sale line 15176 / 15183 into the
player's own sales (item, count, price each, net), the listed / taken down / price change lines, and
the Bazaar tab's own-sales view. Prices from the sale line are real AH prices, unlike trade chat.
Wait for one logged line before shipping the regex (the log prefix and whether these are logged at
all).

## Artes and several pets: names and limit lines are in the client

- `eqstr_us.txt` 15638-15647: `You cease the arte.`, `You cannot switch artes while casting!`, `You
  begin to change your arte.`, `You cannot change artes yet.`, and three named Artes:
  `You enact the triumvirate arte.` (Triumvirate), `You enact the summoner arte.` (Summoner),
  `You enact the unyielding defensive arte.` (Unyielding). The news pages name only Summoner.
- Bifurcation is an invocation, not an Arte: 15788 `You begin reciting the bifurcation
  invocation.`; 15787 `You cannot charm while Bifurcation is active.` Also new: 15650 `You begin
  reciting the anchored invocation.` (Anchored), 15648 `You assume a weapon affinity stance.`
- Pet limits: 15785 `You already have an active pet from that spell.`; 15786 `You cannot summon a pet
  while in combat.`; 15790-15794 `You cannot have more pets: you have %1, and the Summoner Arte
  allows %2.` (and the Bifurcation, spells-and-abilities and combined forms); 15795 `You cannot have
  more than one charmed pet at a time.`
- The effects are not in the client text (server side).
- 2026-12-08: the pet-limit lines (15785, 15786, 15790-15795) and the Arte lines (15638, 15642, 15644,
  15646) are PARSED from this text (branch `eqstr-pet-limit-1208`), unconfirmed by a log line yet:
  `petLimit` (`reason` pets/spell/combat/charmed; the pets form's `nowHave`, `allowed`, `via`, and the
  combined forms' `viaAllows`, `abilitiesAllow`) and `arteChange` (`arte`, none on cease). Your own
  limit line's `allowed` is your summoned-pet cap in the engine until a stance, invocation or Arte line.

What can be built before launch (plan item 18): the arte and invocation lines as stance-like state
(the app already reads stance lines), and Triumvirate / Summoner / Unyielding as evidence of the
class mix once their class requirements are known. Numbered pet names and how commands print stay
unknown (item 17).

## Merging and +11

- `eqstr_us.txt` 15519-15522 and 15571: item modifier levels `0 (Normal)`, `1 (Awakened)`,
  `2 (Adaptive)`, `3 (Fused)`, `4 (Refined)`. 15534 `, further upgrades require a beyond potential
  mote.`; 15535 `, the item needs to be further upgraded before it can be combined with this powerful
  mote.`; 15506 `, the target item is at max tier.` The +11 raid item is likely a "beyond potential
  mote" (15534); its item name is not in the strings searched.
- `dbstr_us.txt` exaltation kinds: 24^16 Amplification, 26^16 Focus, 27^16 Click, 28^16 Worn,
  29^16 Proc. Whether the +11 slot is a new kind is not stated.

## Zones and other

- Kunark zone files updated 2026-11-30 include `cabeast` (with a new `.eqg`), `cabwest`,
  `chardok`, `chardokb`, `charasis`, `citymist`, `dalnir`, `dreadlands`, `droga`, `emeraldjungle`,
  `fieldofbone`, `burningwood` and more. A file named for Tomar's Terrorfields was not seen in that
  listing; dbstr 5089^31 names Cabilis, Overthere and Tomar's Terrorfields in an event text, and
  36787^28 `Teleport to Tomar's Terrorfields`. The short name still comes from the zone line.
- `eqstr_us.txt` 15600-15605 and nearby: raid lines (`You receive no experience/loot for defeating
  this creature as you are in a raid.`) are older; not Kunark.
</content>
</invoke>

## Edition items and achievements (added 2026-12-02)

- `dbstr_us.txt` type 41, 2158261-2158268, "Rulers of Kunark Bundle" items: 40-slot 100% weight
  reduction container (Kunark Curio Crate); a token to choose a primary class to unlock; a token to
  choose a race to unlock; a token to choose one class epic weapon as an ornamentation; AA XP potion
  "grants a bonus AA point for every AA you earn, for a limited number of AAs"; the Delivery Voucher.
- `Resources/Achievements/AchievementsClient.txt`: one achievement per collection chapter,
  20001001-20001005, `Collections: <chapter>`, "Complete every page of <chapter> in the <book>
  Collections book." No reward column. `CollectionPages.txt` gives pages no achievement.
- Pet items: `/pet inventory check` (eqstr 10034) lists the pet's equipped items; 10032 is the empty
  reply. Not in the owner's log yet.
