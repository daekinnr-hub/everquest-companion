// maps/world/worldMarkKeys.ts — which marks the World map carries now, for its icon legend (WorldLegend.tsx). Pure, so
// tests/worldLegend.test.mts drives it.

import type { ZoneDraw } from '@shared/worldMap/scene'
import type { ZoneFit } from '@shared/zoneLevels'
import { PORT_CLASSES } from '../../../../../shared/worldMap/ports'
import { ITEM_PORT_KINDS } from '../../../../../shared/worldMap/itemPorts'

/** The marks the zones on the map carry now, as row keys. */
export type WorldMarkKey = 'quests' | 'start' | 'stop' | 'druid' | 'wizard' | 'click' | 'consumable' | 'owned' | 'wish' | `fit-${ZoneFit}` | 'best' | 'voidling' | 'voidling-told' | 'firepot' | 'bind'

function portKeys(z: ZoneDraw): WorldMarkKey[] {
  const { ports, items } = z
  const out: WorldMarkKey[] = []
  if (ports !== undefined) for (const c of PORT_CLASSES) if (ports[c].length > 0) out.push(c)
  if (items !== undefined) for (const c of ITEM_PORT_KINDS) if (items[c].length > 0) out.push(c, ...(items.owned[c] ? (['owned'] as const) : []))
  return out
}

function layerKeys(z: ZoneDraw): WorldMarkKey[] {
  const out = portKeys(z)
  if ((z.wish?.length ?? 0) > 0) out.push('wish')
  if (z.level !== undefined) out.push(`fit-${z.level.fit}`, ...(z.level.best === undefined ? [] : (['best'] as const)))
  if (z.voidling !== undefined) out.push(z.voidling.lastTs === undefined ? 'voidling-told' : 'voidling')
  if (z.firepot !== undefined) out.push('firepot')
  if (z.bind !== undefined) out.push('bind')
  return out
}

export function worldMarkKeys(zones: readonly ZoneDraw[]): ReadonlySet<WorldMarkKey> {
  const seen = new Set<WorldMarkKey>()
  for (const z of zones) {
    if (z.n > 0) seen.add('quests')
    if (z.start) seen.add('start')
    if (z.stops.length > 0) seen.add('stop')
    for (const k of layerKeys(z)) seen.add(k)
  }
  return seen
}
