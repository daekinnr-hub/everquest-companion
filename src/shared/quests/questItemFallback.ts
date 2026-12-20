// shared/quests/questItemFallback.ts — what a quest step's own page leaves out, filled from the ITEM's data
// (owner, 2026-12-06: "We should be looking up the item if we can to get details from them, in case they are
// missing from the quest extraction right?"). Pure. ONE RULE, read by the node's place line and the panel:
// the quest page's value wins where both exist (its step zone, its NPC's zone); the item's data
// (questItems.json: its `|dropsfrom` / `|soldby` / ground-spawn rows, built from the item page and the mob
// catalog) answers only what the page did not say.
//
// The row that answers is the one naming the step's own source (`from`: the mob or merchant the node says);
// with no such row, a zone the item's rows all agree on (one zone, never a guess between two); a ground spawn's
// own row for a step with no source name.

import { questConfirmedDrops } from './questDropWitness'
import { questSourceZones, questStepPlace } from './questZone'
import { questZoneList, questZonesOf, type QuestZoneNames } from './questZoneWords'
import type { QuestGraphNode } from './questGraphTypes'
import type { QuestItemIndex, QuestItemSourceRow, QuestNpcIndex } from './types'

type StepNode = Pick<QuestGraphNode, 'item' | 'zone' | 'zones' | 'zonesMore' | 'npc' | 'from' | 'how'>

const fold = (s: string): string => s.toLowerCase().replace(/[`’´‘]/g, "'").replace(/\s+/g, ' ').trim()

/** The item's rows that could answer for this step: its own source's, else its ground-spawn rows. */
function answeringRows(n: StepNode, items: QuestItemIndex): QuestItemSourceRow[] {
  const rows = n.item === undefined ? [] : (items[n.item]?.sources ?? [])
  if (n.from !== undefined) {
    const own = rows.filter((r) => r.from !== undefined && fold(r.from) === fold(n.from ?? ''))
    if (own.length > 0) return own
    // the step's source names a mob the item's rows do not: the rows of the same kind, for a zone they all agree on
    return rows.filter((r) => r.kind === (n.how === 'Buy' ? 'purchased' : 'dropped'))
  }
  const ground = rows.filter((r) => r.kind === 'groundSpawn')
  return ground.length > 0 ? ground : rows
}

/** The one zone the rows agree on (each row's first), with every other zone they name beside it, or none (no row says, or
 *  two differ). */
function agreedPlace(rows: readonly QuestItemSourceRow[]): QuestZoneNames {
  const places = rows.map(questSourceZones).filter((p) => p.zone !== undefined)
  if (new Set(places.map((p) => p.zone)).size !== 1) return {}
  const zones = [...new Set(places.flatMap(questZoneList))]
  const more = places.some((p) => p.zonesMore === true)
  return { zone: zones[0], ...(zones.length > 1 || more ? { zones } : {}), ...(more ? { zonesMore: true as const } : {}) }
}

/** The place an item step happens in: the quest page's (the step's own, its NPC's first), else the item data's. No one
 *  zone (`zone` absent) for an item several sources have: the first of them is not the step's. */
export function itemStepPlace(n: StepNode, items: QuestItemIndex, npcs: QuestNpcIndex): QuestZoneNames {
  const page = questStepPlace(n, npcs)
  if (page.zone !== undefined && page.zone !== '') return page
  const at = agreedPlace(answeringRows(n, items))
  return at.zones !== undefined && n.zonesMore === true ? { ...at, zonesMore: true } : at
}

/** Its one zone, the first of several. */
export function itemStepZone(n: StepNode, items: QuestItemIndex, npcs: QuestNpcIndex): string | undefined {
  return itemStepPlace(n, items, npcs).zone
}

/** How an item step is got, as its node's kind line says it: the step's own `how`, else the item's first row's kind. */
function stepKind(n: StepNode, items: QuestItemIndex): QuestItemSourceRow['kind'] | undefined {
  if (n.how === 'Buy') return 'purchased'
  if (n.how === 'Loot') return 'dropped'
  return n.item === undefined ? undefined : items[n.item]?.sources[0]?.kind
}

/** The source the step's card names: the step's own (`from`, the page's), else the item's first row of the step's kind
 *  (a confirmed dropper first: questDropWitness.ts). */
export function itemStepSource(n: StepNode, items: QuestItemIndex, npcs: QuestNpcIndex): QuestZoneNames & { who?: string } {
  const kind = stepKind(n, items)
  const info = n.item === undefined ? undefined : items[n.item]
  const sure = kind === 'dropped' ? questConfirmedDrops(info)?.find((r) => r.from !== undefined) : undefined
  const first = sure ?? info?.sources.find((r) => r.kind === kind && r.from !== undefined)
  const who = n.from ?? first?.from
  const own = itemStepPlace(n, items, npcs)
  const at = own.zone !== undefined || n.from !== undefined || first === undefined ? own : questSourceZones(first)
  return { ...(who === undefined ? {} : { who }), ...questZonesOf(at) }
}
