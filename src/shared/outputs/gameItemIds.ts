// shared/outputs/gameItemIds.ts — the game's item ID (the inventory export's ID column) of an item the game NAMES ALIKE
// with another, mapped to its own wiki page. Pure; read by `heldCountsFromDump` (inventory.ts) and the quest pack's
// game-name step (scripts/sources/questItemPack.ts).
//
// WHY A TABLE (2026-12-17, owner's report: the Quests tab read 0 of 4 `A Sarnak War Braid` while his export held five
// `Sarnak War Braid`, ID 12982). The wiki's `{{Itempage}}` carries no item ID: over the 11,943 cached item pages the
// template's fields are `itemname`, `lucy_img_ID` (the ICON, not the item), `statsblock`, `notes` and the rest, and no
// page states the game's ID in a field. So the export's ID can be matched to a page only where a page's NOTES state it.
// Everywhere else an export row is matched by its name, as before; the in-game name each page states (`|itemname`,
// items.json `name`) is how the quest pack meets it (questItemPack.ts `gameName`).
//
// A ROW HERE IS A PAIR THE NAME CANNOT TELL APART: two wiki pages whose `|itemname` is the same string, for two items
// the game keeps apart by ID. Both Monk Epic pipes are `A Metal Pipe` in the game and in the export; page `Metal Pipe`
// is the Fi version, page `A Metal Pipe` the Zan version ("Fi pipe = 12980, Zan pipe = 12979 via /outputfile inventory
// command", the `A Metal Pipe` page's notes). Never a page whose twin is the same item under one ID (`A Sarnak War
// Braid` and `Sarnak War Braid` are both ID 12982): those meet by name.

/** The game's item ID -> the wiki page of that item, for items another item shares the in-game name with. */
export const GAME_ITEM_PAGES: ReadonlyMap<number, string> = new Map([
  [12980, 'Metal Pipe'],
  [12979, 'A Metal Pipe']
])

const ID_PAGES = new Set(GAME_ITEM_PAGES.values())

/** True when the page is told from a same-named item by the export's ID alone: its in-game name stands for no one page. */
export function pageNamedByIdOnly(page: string): boolean {
  return ID_PAGES.has(page)
}

/**
 * The name an export row is counted under: its wiki page when the ID names one (`GAME_ITEM_PAGES`), with the row's
 * ` +N` kept, else the row's own name. The ID beats the name; a row whose ID is unknown reads as it always has.
 */
export function exportRowName(name: string, itemId: number): string {
  const page = GAME_ITEM_PAGES.get(itemId)
  if (page === undefined) return name
  return page + (/ \+\d+$/.exec(name)?.[0] ?? '')
}
