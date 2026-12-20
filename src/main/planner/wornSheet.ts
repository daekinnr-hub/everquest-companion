// planner/wornSheet.ts — the worn effect in force on one worn item of the Character tab (owner,
// 2026-12-14: worn-effect stats count, for gear and for worn exaltations), read main-side because the
// item corpus and the spell list live here. Electron-free so `tests/wornEffectStats.test.mts` drives it.
//
// The Worn socket decides (MEASURED.md "Exaltations": from +3 the item's own effect sits in that
// socket as its exaltation): an exaltation there gives ITS donor's worn effect, whole; a socket the dump
// states `Empty` gives none; no socket row (below +3, or a dump without one) leaves the item's own,
// less what its block already shows at the same value (`wornEffect.ts` rule 1).

import type { SheetSocket, SheetWornEffect } from '../../shared/characterSheet'
import type { ItemStatBlock } from '../../shared/itemStats'
import type { GearStats } from '../../shared/planner/gear'
import { gearWornOf } from '../../shared/planner/wornEffect'
import { readGearStats } from './gearIndex'
import type { SpellLinesOf } from './spellLines'

/** A block's worn effect line read off its spell: against `own` when it is the item's own, whole when socketed elsewhere. */
function wornOfBlock(block: ItemStatBlock, own: GearStats | undefined, linesOf: SpellLinesOf): SheetWornEffect | undefined {
  const effect = block.effects.find((e) => e.kind === 'worn')
  if (effect === undefined) return undefined
  const worn = gearWornOf(effect.name, linesOf(effect.name), own ?? {}, effect.reqLevel ?? 1)
  const stats = own === undefined ? (worn.all ?? worn.stats) : worn.stats
  return stats === undefined ? { name: worn.name } : { name: worn.name, stats }
}

/**
 * The worn effect in force on a worn item: its Worn socket's exaltation (`exaltationBlock` looks the donor up by
 * name), none for a stated `Empty`, else the item's own. An exaltation the item data does not know counts nothing.
 */
export function sheetWornEffect(
  block: ItemStatBlock,
  socket: Pick<SheetSocket, 'name'> | undefined,
  exaltationBlock: (name: string) => ItemStatBlock | undefined,
  linesOf: SpellLinesOf
): SheetWornEffect | undefined {
  if (socket === undefined) return wornOfBlock(block, readGearStats(block).stats, linesOf)
  if (socket.name === null) return undefined
  const exaltation = exaltationBlock(socket.name)
  const own = exaltation === undefined ? undefined : wornOfBlock(exaltation, undefined, linesOf)
  return { ...(own ?? { name: socket.name }), exaltation: socket.name }
}
