// IPC: the CHARACTER SHEET's door (JOS-45) — the armory grid, the gear sum, and the carry-all.
//
// IT WAS GATED, AND SINCE JOS-327 IT IS NOT. This handler used to be registered only when
// the old `UNRELEASED` review gate said so (dev builds only), because the surface had not passed
// the owner's review; in a packaged build the channel did not exist and
// `window.eq.characterSheet()` rejected with Electron's own "No handler registered". The owner
// released the tab (2026-08-13) as the gear area's last face, so the registration is
// unconditional now and the promise the gate protected is simply no longer being made. What did
// NOT change is the file boundary below, or the shape of the answer.
//
// It lives in its own file rather than in `character.ts` because that domain is the ACTIVE
// CHARACTER (log tail, EQ dir, progress). It stayed its own file after the gate came off because
// the reason had always been two reasons: a gate wants its own registration site, and a handler
// that inlines an 8.6 MB item corpus wants to be readable on its own.
//
// WHY MAIN DOES THE JOIN. `items.json` is 8.6 MB and already inlined in this bundle (itemLookup.ts
// owns the import; ipc/planner.ts imports the same module so it is inlined exactly once). Shipping
// the corpus to the renderer to sum twenty-two items would be absurd, so main reads the dump,
// looks each worn item up, sums the blocks and answers with one small object — the same division
// of labour `planner:inventory` already uses.
//
// NOT CACHED, for the same reason `planner:inventory` is not: the dump is a file the player
// rewrites mid-session on purpose, and a cache would hand the renderer the answer from before
// they typed the command. No dump ⇒ `null`, which is the instructions card, never an error.

import { ipcMain } from 'electron'
import { appSpellDb } from '../appSpellDb'
import { clientSpellsNamed, idsBySpellName } from '../spellIds'
import { carriedSpells, isSpellCopytextFilters, spellCopytextRows, type SpellCopytextResult } from '../../shared/spellCopytext'
import { IPC } from '../../shared/ipc'
import { carryAll } from '../../shared/carryAll'
import {
  ownedExaltations,
  sheetCells,
  sumGear,
  type CharacterSheet,
  type SheetCell,
  type SheetCellView,
  type SheetItemView,
  type WornItemBlock
} from '../../shared/characterSheet'
import { committedSpellLines } from '../planner/spellLines'
import { sheetWornEffect } from '../planner/wornSheet'
import { withPenaltyRule } from '../../shared/itemUpgrade'
import { withUpgradeRule } from '../../shared/itemNotUpgradeable'
import { penaltiesGrowFor } from '../itemLaunchClass'
import { loadInventoryDump } from '../outputs'
import { getActiveCharacter } from '../session'
import { itemKey, type ItemDbEntry } from '../itemsDb'
// The COMMITTED wiki item database's lookup index, the one itemLookup.ts builds on first use: this
// file built an identical second copy of it (audit item 7).
import { itemDb } from '../itemLookup'

/** The name→record index, built on first use and kept for the process's life (planner precedent). */
function itemIndex(): Map<string, ItemDbEntry> {
  return itemDb()
}

/** One cell's item, joined to the committed DB. A miss is RECORDED, never smoothed over (law 12). */
function joinCell(cell: SheetCell): SheetCellView {
  if (!cell.item) return { ...cell, item: null }
  const record = itemIndex().get(itemKey(cell.item.baseName))
  const item: SheetItemView = { ...cell.item, known: record !== undefined }
  if (record?.iconId !== undefined) item.iconId = record.iconId
  return { ...cell, item }
}

/**
 * A joined cell, as the gear sum reads it: the DB's block and the ` +N` the dump's name stated.
 *
 * BOTH HALVES, ALWAYS (JOS-416). The tier travels with the block because `sumGear` scales by it —
 * this handler states what is worn and at what level, and the shared fold owns the arithmetic. An
 * empty cell or an item the corpus does not know contributes no block; the sum counts it.
 */
function wornOf(cell: SheetCellView): WornItemBlock {
  if (!cell.item) return {}
  const entry = itemIndex().get(itemKey(cell.item.baseName))
  // The item's penalty rule rides on the block (itemUpgrade.ts PENALTIES: new since the launch): `sumGear` scales by it.
  // An exaltation in its +11 Amplification slot (the dump's `-Slot11` row) makes it read amplified (itemUpgrade.ts "+11").
  const amplified = typeof cell.item.amplification === 'string'
  // Its worn effect (owner, 2026-12-14): the Worn socket's exaltation, none for an emptied socket, else its own.
  const socket = cell.item.sockets.find((s) => s.type === 'Worn')
  const wornEffect = entry?.stats === undefined ? undefined : sheetWornEffect(entry.stats, socket, (name) => itemIndex().get(itemKey(name))?.stats, committedSpellLines)
  return {
    tier: cell.item.tier,
    amplified,
    ammo: cell.id === 'ammo',
    item: cell.item.name,
    block: entry?.stats && withUpgradeRule(withPenaltyRule(entry.stats, penaltiesGrowFor(cell.item.baseName, entry.page, entry.stats)), cell.item.baseName),
    ...(wornEffect === undefined ? {} : { wornEffect })
  }
}


/** The spell scrolls the active character carries, from the latest /outputfile inventory, with the game's ids (PR #35). */
async function currentSpellCopytext(filters: unknown): Promise<SpellCopytextResult> {
  if (!isSpellCopytextFilters(filters)) return { status: 'error', rows: [], loadedAt: null }
  try {
    const character = getActiveCharacter()
    const loaded = character ? loadInventoryDump(character.name, character.server) : null
    if (!loaded) return { status: 'missing', rows: [], loadedAt: null }
    const carried = carryAll(loaded.dump).rows
    const rows = spellCopytextRows(carried, appSpellDb().spells, filters, await clientSpellsNamed(carriedSpells(carried)))
    const ids = await idsBySpellName(rows.map((r) => r.name))
    return { status: 'ready', rows: rows.map((r) => (ids[r.name] === undefined ? r : { ...r, id: ids[r.name] })), loadedAt: Date.now() }
  } catch {
    return { status: 'error', rows: [], loadedAt: null }
  }
}

export function registerCharacterSheetIpc(): void {
  ipcMain.handle(IPC.spellCopytext, (_e, filters: unknown) => currentSpellCopytext(filters))
  ipcMain.handle(IPC.characterSheet, (): CharacterSheet | null => {
    const character = getActiveCharacter()
    const loaded = loadInventoryDump(character?.name, character?.server)
    if (!loaded) return null

    const { cells, unplaced } = sheetCells(loaded.dump)
    const joined = cells.map(joinCell)
    const joinedUnplaced = unplaced.map(joinCell)
    // Only the cells that hold something feed the sum — an empty slot is not an unknown item.
    const worn = [...joined, ...joinedUnplaced].filter((c) => c.item !== null)

    return {
      path: loaded.path,
      loadedAt: loaded.loadedAt,
      cells: joined,
      unplaced: joinedUnplaced,
      totals: sumGear(worn.map(wornOf)),
      // …and the SAME parse, flattened (JOS-327). No DB join and no second read of the file: the
      // ledger the carry-all table draws is by construction the same bytes the grid above it drew.
      carry: carryAll(loaded.dump),
      // …and the same parse's `(Exaltation)` rows, for the renderer's cleanup advisor.
      exaltations: ownedExaltations(loaded.dump)
    }
  })
}
