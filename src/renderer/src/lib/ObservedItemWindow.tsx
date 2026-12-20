// ObservedItemWindow — an ItemWindow that knows YOUR item levels (Task #60) and your own level (the damage bonus a
// weapon's page does not state, 2026-12-16).
//
// ItemWindow itself stays PURE (props only): it is also rendered by the overlay bundle,
// which has the minimal `eqOverlay` bridge and no `window.eq` module transport, and it must
// keep working there with nothing but the name in front of it. So the module lookup lives
// in this thin wrapper, which the two MAIN-WINDOW surfaces use — the loot detail dialog and
// the posky hover tooltip.
//
// MOUNT COST: the wrapper subscribes via useModule, so it must only be mounted where an item
// window is actually on screen. MUI renders a Tooltip's `title` node only while the tooltip
// is open, so putting the wrapper INSIDE the tooltip body (not around it) keeps this to one
// subscription at a time even in a list of hundreds of item rows.

import type { JSX } from 'react'
import { ItemWindow, type ItemWindowProps } from './ItemWindow'
import { useModule } from './useModule'
import { itemTierKey } from '@shared/itemStats'
import type { ItemTiersSnap, ProgressionSnap } from '@shared/types'
import { EMPTY_PROGRESSION } from '../features/leveling/progressionDelta'
import { useStatedLevel } from '../features/leveling/useStatedLevel'

/** The whole observed-tier map for the current character, or null before hydration. */
export function useItemTiers(): ItemTiersSnap | null {
  return useModule<ItemTiersSnap>('itemTiers')
}

/**
 * The tier THIS character was observed to merge `name` to, or undefined when we've never
 * seen it merged. Undefined means UNKNOWN — the caller must not substitute 0.
 */
export function observedTierOf(tiers: ItemTiersSnap | null, name: string): number | undefined {
  return tiers?.[itemTierKey(name)]?.tier
}

/** ItemWindow + the observed item level for the item it is describing, and the level your log states. */
export function ObservedItemWindow(props: ItemWindowProps): JSX.Element {
  const tiers = useItemTiers()
  const level = useStatedLevel(useModule<ProgressionSnap>('progression') ?? EMPTY_PROGRESSION).level
  return <ItemWindow {...props} level={props.level ?? level} observedTier={props.observedTier ?? observedTierOf(tiers, props.name)} />
}
