// loot/useItemDropChance.ts — the Dropped by column's drop chance per mob (owner, 2026-12-06: "not just times seen,
// but also drop chance (times killed vs times seen)"). The rule and the measurement behind it live in
// shared/moteDropTiers.ts; this hook only joins the item's loot rows (already in the window) with the kills
// module's per-mob record, keyed the way the kill map is (`mobKey`). One pass over this item's rows and one map of
// the kill records per kills snapshot: no walk over the whole loot history.

import { useMemo } from 'react'
import type { KillInfo, KillsSnap } from '@shared/kills'
import { mobKey } from '@shared/mobKey'
import { dropChance, type DropChance } from '@shared/moteDropTiers'
import type { LootEvent } from '@shared/types'
import { useModule } from '../../lib/useModule'

/** A mob's drop chance for this item, by the loot line's source name; undefined when the kills can't say. */
export type DropChanceOf = (source: string) => DropChance | undefined

export function useItemDropChance(item: string, looted: readonly LootEvent[]): DropChanceOf {
  const kills = useModule<KillsSnap>('kills')
  const killsByKey = useMemo(() => {
    const m = new Map<string, KillInfo>()
    for (const [k, info] of Object.entries(kills?.mobs ?? {})) {
      m.set(mobKey(k), info)
      if (info.display) m.set(mobKey(info.display), info)
    }
    return m
  }, [kills])
  const dropsBySource = useMemo(() => {
    const m = new Map<string, { zone?: string }[]>()
    for (const e of looted) {
      if (e.source === undefined) continue
      const list = m.get(e.source)
      if (list === undefined) m.set(e.source, [{ zone: e.zone }])
      else list.push({ zone: e.zone })
    }
    return m
  }, [looted])
  return useMemo(() => {
    const cache = new Map<string, DropChance | undefined>()
    return (source: string) => {
      if (cache.has(source)) return cache.get(source)
      // K is every kill the kills module saw, the group's kills too: owner, 2026-12-06, "every group member has
      // their complete own loot table", so a groupmate's kill is a full roll for the player
      const c = dropChance(item, dropsBySource.get(source) ?? [], killsByKey.get(mobKey(source)))
      cache.set(source, c)
      return c
    }
  }, [item, dropsBySource, killsByKey])
}
