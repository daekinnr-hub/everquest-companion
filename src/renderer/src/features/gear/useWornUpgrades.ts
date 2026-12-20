// gear/useWornUpgrades.ts — "IS THIS AN UPGRADE FOR ME?" for any item, from the Best in slot board (owner, 2026-12-14,
// the Zone page's mob cards and Loot here; requirements/map-improvements.md).
//
// It reads the Best in slot tab's own sheet (useBisSheet.ts: the board, classes, level, caps, buffs, the upgrade slider,
// the worn join) and asks `planner/bisUpgrade.wornUpgrade` of each item: its score in a cell it fits against what is
// worn there, beside the sheet's cell. So "+12.3 Chest" here is the same number the Best in slot tab's hover would give.
//
// WHO MAY HAVE IT is the sheet's own row gate (`sheetUpgrade` -> `bisAdmits`, over the options the sheet is searched
// with): the picked classes and deity, the excluded list, the Era menu, Obtainable and Owned only. So Loot here never
// calls an item an upgrade that the Best in slot sheet would hide (coordinator, 2026-12-15).
//
// NO DUMP, NO UPGRADES. Without `/outputfile inventory` nothing is known to be worn, and every item would beat a bare
// slot; `hasDump` false makes `of` answer nothing and the caller say which command fills it.

import { useMemo } from 'react'
import type { LootUpgrade } from '@shared/lootHere'
import { sheetUpgrade, type UpgradeAsk } from '@shared/planner/bisUpgrade'
import type { GearRow } from '@shared/planner/gear'
import { planSlotLabel } from '@shared/planner/types'
import { useExcludedItems } from './excludedItems'
import { useLockedItems } from './lockedItems'
import { useBisPrefs } from './useBisData'
import { useBisInputs, useBisSheet } from './useBisSheet'

export interface WornUpgrades {
  /** the item (by `itemKey`) beats what is worn: by how much and where; undefined when it does not, or cannot be told */
  of: (key: string) => LootUpgrade | undefined
  /** this character has an inventory export; false: nothing is known to be worn */
  hasDump: boolean
  /** the item data has been read */
  ready: boolean
}

/** The board's answer for every item, worked out on first ask and kept until the sheet moves. */
export function useWornUpgrades(): WornUpgrades {
  const [prefs] = useBisPrefs()
  const inputs = useBisInputs(prefs)
  const excluded = useExcludedItems().keys
  const locked = useLockedItems().locks
  const { classes, deity, model, plus, statCaps, outside, ready } = inputs
  const bis = useBisSheet(inputs.rows, prefs, { classes: classes.classes, deity, model, state: plus, statCaps, outside, excluded, locked })
  const { sheet, worn, ranked, hasteRoom, scaled, options, hasDump, model: sided } = bis
  const byKey = useMemo(() => new Map<string, GearRow>(scaled.map((r) => [r.key, r])), [scaled])
  return useMemo(() => {
    const ask: UpgradeAsk = {
      cells: sheet.cells,
      wornIn: (cell) => worn.cells.get(cell)?.row,
      opts: { setup: ranked, model: sided, classes: classes.classes, hasteRoom }
    }
    const kept = new Map<string, LootUpgrade | null>()
    const answer = (key: string): LootUpgrade | null => {
      const row = byKey.get(key)
      const up = row === undefined ? undefined : sheetUpgrade(row, options, ask)
      return up === undefined ? null : { gain: up.gain, slot: planSlotLabel(up.cell), ...(up.worn === undefined ? {} : { worn: up.worn }) }
    }
    const of = (key: string): LootUpgrade | undefined => {
      if (!hasDump) return undefined
      let hit = kept.get(key)
      if (hit === undefined) {
        hit = answer(key)
        kept.set(key, hit)
      }
      return hit ?? undefined
    }
    return { of, hasDump, ready }
  }, [sheet, worn, ranked, sided, classes.classes, hasteRoom, byKey, options, hasDump, ready])
}
