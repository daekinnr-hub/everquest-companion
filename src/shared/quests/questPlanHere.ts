// shared/quests/questPlanHere.ts — the Quests tab's "This zone" (owner, 2026-12-08: "need a ZONE I'M in filter
// here also", of the plan page beside the quest overlay's This zone; then of a quest page "where is the this
// zone thing???"). Pure, the same for the plan's graph and one quest's: the graph and the player's zone in, the graph of only the steps in that zone out, plus the nearest zone with
// open steps for the empty state.
//
// THE SAME ZONE RULE AS THE OVERLAY: a step's zones are the node's own, every one it can be done in, else its NPC's
// (questZone.ts `questStepZones`, as questOverlay.ts `rowOf` takes them), and it is "here" when for one of them both names resolve to one map stem through the zone
// table (questOverlayZones.ts `questZoneHere`, the overlay's hop count of 0: "Firiona Vie" and "Tomar's
// Terrorfields", "Cabilis East" and "Cabilis" are one zone), else when the names agree.
//
// THE GRAPH STAYS A GRAPH: the steps elsewhere leave the way Hide complete's do (questHide.ts
// `questHideGraph`: edges to them dropped, empty columns closed up), and a kept step whose every parent
// left becomes a root, so the List view's tree still reaches it.

import type { ZoneShort } from '../maps'
import { zoneHops, type ZoneGraph } from '../zoneTravel'
import { zoneShortName } from '../zones'
import type { QuestGraph, QuestGraphNode } from './questGraphTypes'
import { questHideGraph } from './questHide'
import { questNodeFinished } from './questLegend'
import { QUEST_OVERLAY_MAX_HOPS, questZoneHere } from './questOverlayZones'
import { questHereEmptyWords } from './questOverlayTree'
import { questStepPlace, questStepZones } from './questZone'
import type { QuestNpcIndex } from './types'

/** The one zone a step is filed under: the node's zone, else its NPC's main zone. */
export function questStepZone(n: Pick<QuestGraphNode, 'zone' | 'npc'>, npcs: QuestNpcIndex): string | undefined {
  return questStepPlace(n, npcs).zone
}

export interface QuestPlanHere {
  /** the graph of only the steps in the zone (the input itself when every step is there) */
  graph: QuestGraph
  /** how many steps are in the zone */
  shown: number
  /** steps with no zone at all (a faction gate, a coin), left out */
  noZone: number
}

/** The plan's steps in the player's zone `here` (questZoneHere), as a graph the Graph and List views draw. */
export function questPlanHere(g: QuestGraph, here: string, npcs: QuestNpcIndex): QuestPlanHere {
  const away = new Set<string>()
  let noZone = 0
  for (const n of g.nodes) {
    const zones = questStepZones(n, npcs)
    if (zones.length === 0) noZone++
    if (!zones.some((z) => questZoneHere(z, here))) away.add(n.key)
  }
  const cut = questHideGraph(g, away)
  if (cut === g) return { graph: g, shown: g.nodes.length, noZone }
  // a kept step whose parents all left starts its own branch
  const roots = cut.nodes.filter((n) => n.parents.length === 0).map((n) => n.key)
  return { graph: { ...cut, roots }, shown: cut.nodes.length, noZone }
}

/** The nearest zone, by the map files' zone lines, that holds an open step of the plan; undefined with no
 *  zone graph or none within the overlay's walk. */
export function questPlanNearestZone(g: Pick<QuestGraph, 'nodes'>, here: string, npcs: QuestNpcIndex, graph: ZoneGraph | null): string | undefined {
  const start = zoneShortName(here)
  if (start === null || graph === null) return undefined
  const dist: ReadonlyMap<ZoneShort, number> = zoneHops(graph, start, { maxHops: QUEST_OVERLAY_MAX_HOPS })
  let best: { zone: string; d: number } | undefined
  for (const n of g.nodes) {
    if (questNodeFinished(n.state)) continue
    for (const zone of questStepZones(n, npcs)) {
      const stem = zoneShortName(zone)
      const d = stem === null ? undefined : dist.get(stem)
      if (d !== undefined && d > 0 && (best === undefined || d < best.d)) best = { zone, d }
    }
  }
  return best?.zone
}

/** The plan page's line while the chip is on: "Steps in The Overthere: 4". */
export function questPlanHereLine(here: string, shown: number): string {
  return `Steps in ${here}: ${String(shown)}`
}

/** The empty state: the overlay's own words ("Nothing to do in X for your plan. Nearest: Y."); a quest page
 *  says "for this quest". */
export function questPlanHereEmpty(here: string, near: string | undefined, plan = true): string {
  return questHereEmptyWords(here, near, plan ? 'your plan' : 'this quest')
}
