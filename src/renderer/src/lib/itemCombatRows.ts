// itemCombatRows.ts — the item window's right column (AC, Base Dmg, Dmg Bonus, Delay, Backstab), split out of
// ItemWindow.tsx (file length). A weapon whose wiki page states no damage bonus gets the calculated one, marked as such
// (owner, 2026-12-16: "italic or something so they can see it's different with hover text").

import type { ItemStatBlock } from '@shared/itemStats'
import { windowDamageBonus } from '@shared/planner/meleeModel'

/** Right column = combat/defense numbers; a third entry is a calculated number's hover. */
export function combatRows(block: ItemStatBlock | undefined, level: number | null | undefined): [string, string, string?][] {
  const right: [string, string, string?][] = []
  const bonus = block === undefined ? null : windowDamageBonus(block, level)
  if (block?.ac !== undefined) right.push(['AC', String(block.ac)])
  if (block?.dmg !== undefined) right.push(['Base Dmg', String(block.dmg)])
  if (block?.dmgBonus !== undefined) right.push(['Dmg Bonus', String(block.dmgBonus)])
  if (bonus !== null) right.push(['Dmg Bonus', String(bonus), `Calculated, missing from the wiki (at your level, ${String(level)})`])
  if (block?.atkDelay !== undefined) right.push(['Delay', String(block.atkDelay)])
  if (block?.backstab !== undefined) right.push(['Backstab', String(block.backstab)])
  return right
}
