// loot/useItemDropChance.ts — the Dropped by column's drop chance per mob (owner, 2026-12-06: "not just times seen,
// but also drop chance (times killed vs times seen)"). The rule and the measurement behind it live in
// shared/moteDropTiers.ts; this hook only joins the item's loot rows (already in the window) with the kills
// module's per-mob record, keyed the way the kill map is (`mobKey`). One pass over this item's rows and one map of
// the kill records per kills snapshot: no walk over the whole loot history.
//
// BOTH SIDES OVER THE SAME SPAN: K is the kills module's whole record (it keeps no per-kill times to cut), so the
// rows given here must be the item's WHOLE loot record too, never the Loot tab's timeslice (ItemDetailProps
// `chanceEvents`): 10 drops in the last hour over 400 kills of all time read 2.5% for a 50% drop.

import { useMemo } from 'react'
import type { KillInfo, KillsSnap } from '../../../../shared/kills'
import { isAcquisition } from '../../../../shared/lootDisposition'
import { mobKey } from '../../../../shared/mobKey'
import { sourceMobId } from '../../../../shared/itemSources'
import { dropChance, killsThatCount, type DropChance, type DropSeen } from '../../../../shared/moteDropTiers'
import type { LootEvent } from '../../../../shared/types'
import { useModule } from '../../lib/useModule'

/** A mob's drop chance for this item, by the loot line's source name; undefined when the kills can't say. */
export type DropChanceOf = (source: string) => DropChance | undefined

/** The kill records by every key a loot line's source can name them by (the canonical key and the display). */
export function killsByMobKey(kills: KillsSnap | null): Map<string, KillInfo> {
  const m = new Map<string, KillInfo>()
  for (const [k, info] of Object.entries(kills?.mobs ?? {})) {
    m.set(mobKey(k), info)
    if (info.display) m.set(mobKey(info.display), info)
  }
  return m
}

/** The item's loot lines by source mob, each with its time (the corpse) and zone. A destroy is no drop. */
export function dropsBySourceOf(looted: readonly LootEvent[]): Map<string, DropSeen[]> {
  const m = new Map<string, DropSeen[]>()
  for (const e of looted) {
    if (e.source === undefined || !isAcquisition(e)) continue
    const list = m.get(e.source)
    if (list === undefined) m.set(e.source, [{ ts: e.ts, zone: e.zone }])
    else list.push({ ts: e.ts, zone: e.zone })
  }
  return m
}

/** The chance lookup over one item's whole loot record and the kills' records, cached per source. */
export function dropChanceOf(item: string, dropsBySource: Map<string, DropSeen[]>, killsByKey: Map<string, KillInfo>): DropChanceOf {
  const cache = new Map<string, DropChance | undefined>()
  return (source: string) => {
    if (cache.has(source)) return cache.get(source)
    // K is every kill the kills module saw, the group's kills too: owner, 2026-12-06, "every group member has
    // their complete own loot table", so a groupmate's kill is a full roll for the player
    const c = dropChance(item, dropsBySource.get(source) ?? [], killsByKey.get(mobKey(source)))
    cache.set(source, c)
    return c
  }
}

/** A mob's kills that could have dropped the item (in one zone only, with `inZone`): 0 for one never killed, undefined when the
 *  record cannot say (a mote's mob killed only at other difficulties: killed, but never where it drops). A wiki page may
 *  leave out the article the log prints. */
export type MobKillsOf = (mob: string, inZone?: (zone: string | undefined) => boolean) => number | undefined

export function mobKillsOf(item: string, killsByKey: ReadonlyMap<string, KillInfo>): MobKillsOf {
  const byId = new Map<string, KillInfo>()
  for (const [key, info] of killsByKey) if (!byId.has(sourceMobId(key))) byId.set(sourceMobId(key), info)
  return (mob, inZone) => {
    const info = killsByKey.get(mobKey(mob)) ?? byId.get(sourceMobId(mob))
    if (info === undefined) return 0
    const n = killsThatCount(item, info, inZone)
    return n === 0 && inZone === undefined && info.count > 0 ? undefined : n
  }
}

/** Both joins over the one kill record: each seen mob's chance, and the kills of the mobs only the wiki names. */
export function useItemDropChance(item: string, looted: readonly LootEvent[]): { chanceOf: DropChanceOf; killsOf: MobKillsOf } {
  const kills = useModule<KillsSnap>('kills')
  const killsByKey = useMemo(() => killsByMobKey(kills), [kills])
  const dropsBySource = useMemo(() => dropsBySourceOf(looted), [looted])
  const chanceOf = useMemo(() => dropChanceOf(item, dropsBySource, killsByKey), [item, dropsBySource, killsByKey])
  const killsOf = useMemo((): MobKillsOf => (kills === null ? () => undefined : mobKillsOf(item, killsByKey)), [item, kills, killsByKey])
  return useMemo(() => ({ chanceOf, killsOf }), [chanceOf, killsOf])
}
