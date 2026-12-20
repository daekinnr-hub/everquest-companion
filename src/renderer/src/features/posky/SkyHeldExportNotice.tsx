// posky/SkyHeldExportNotice.tsx — the inventory export note on the Plane of Sky tab (a short box with no export, one muted line for items after it)
// (owner, 2026-12-06: held items count from the export only; components/HeldExportNotice.tsx). Under
// the export-only count source: no export loaded, or Sky quest items the log shows looted after the
// export. The quiet freshness line already hangs under "Count items from", so nothing when all is well.

import { type JSX, useMemo } from 'react'
import type { CountSource, LootSnap, ProgressionSnap, ProgressState } from '@shared/types'
import { acquiredFromCrafting, lootedSinceExport } from '@shared/outputs/heldExport'
import { CRAFTING_MODULE, type CraftingSnap } from '@shared/crafting'
import HeldExportNotice from '../../components/HeldExportNotice'
import { useModule } from '../../lib/useModule'
import { rebaselineInstant } from '../inventory/countSource'
import { isQuestItem } from '../loot/lootItemData'

const NO_LOOT: LootSnap = []

export function SkyHeldExportNotice({ countSource, inventoryInfo }: { countSource: CountSource; inventoryInfo: ProgressState['inventorySource'] }): JSX.Element | null {
  const loot = useModule<LootSnap>('loot') ?? NO_LOOT
  const crafting = useModule<CraftingSnap>(CRAFTING_MODULE)
  const progression = useModule<ProgressionSnap>('progression')
  const at = rebaselineInstant(inventoryInfo) ?? undefined
  const acquired = useMemo(() => acquiredFromCrafting(crafting, progression), [crafting, progression])
  const lootedSince = useMemo(() => lootedSinceExport(loot, at, isQuestItem, acquired), [loot, at, acquired])
  if (countSource !== 'inventory') return null
  return <HeldExportNotice loadedAt={inventoryInfo?.readAt ?? null} lootedSince={lootedSince} freshLine={false} testId="posky-held-export" />
}
