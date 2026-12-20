// maps/world/useMyPorts.ts — the ports the World map's route may take (shared/worldMap/routePorts.ts; owner
// 2026-12-04, K1): the character's spellbook dump (asked fresh each time the route wants ports: the player
// rewrites it on purpose), else the classes the log has seen it play at its stated level, plus the clickables
// it holds, and Gate to the bind the log saw when the book has Gate (M3). Asked for only while Plan quests, the
// route and Use my ports are all on.

import { useMemo } from 'react'
import type { ZonePort } from '@shared/zoneTravel'
import type { WorldNet } from '@shared/worldMap/net'
import { classesPlayed, myPorts, type MyPorts } from '@shared/worldMap/routePorts'
import { useSpellbookDump } from '../../../lib/useSpellbookDump'
import { useComboSnap, useCurrentClasses } from '../../profiles/ClassComboData'
import type { WorldBind } from './useWorldData'

/** The character's ports, or undefined while off or until the port table and the book have answered. */
export function useMyPorts(on: boolean, x: { rows: readonly ZonePort[] | undefined; net: WorldNet; owned: (item: string) => boolean; level: number | null; bind: WorldBind | null }): MyPorts | undefined {
  // No dump (null): the classes played answer.
  const bookNow = useSpellbookDump(on).book
  const intervals = useComboSnap().intervals
  const classes = useMemo(() => classesPlayed(intervals), [intervals])
  // a held clickable that must be worn needs a class of the loadout on now (routePorts.ts)
  const wearing = useCurrentClasses()
  const { rows, net, owned, level } = x
  const bindZone = x.bind === null ? undefined : x.bind.zone
  return useMemo(() => {
    if (!on || rows === undefined || bookNow === undefined) return undefined
    return myPorts(rows, { book: bookNow, classes, level, owned, wearing, open: (z) => net.byId.has(z), bind: bindZone === undefined ? null : { zone: bindZone } })
  }, [on, rows, bookNow, classes, level, owned, wearing, net, bindZone])
}
