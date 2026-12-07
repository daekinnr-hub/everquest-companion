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

import { zoneDisplay } from './questZone'
import type { QuestGraphNode } from './questGraphTypes'
import type { QuestItemIndex, QuestItemSourceRow, QuestLoc, QuestNpcIndex } from './types'

type StepNode = Pick<QuestGraphNode, 'item' | 'zone' | 'npc' | 'from' | 'how'>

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

/** The one zone the rows agree on, or undefined (none, or two different zones). */
function agreedZone(rows: readonly QuestItemSourceRow[]): string | undefined {
  const zones = new Set(rows.flatMap((r) => (r.zone === undefined ? [] : [zoneDisplay(r.zone) ?? r.zone])))
  return zones.size === 1 ? [...zones][0] : undefined
}

/** The zone an item step happens in: the quest page's (the step's own, its NPC's first), else the item data's. */
export function itemStepZone(n: StepNode, items: QuestItemIndex, npcs: QuestNpcIndex): string | undefined {
  const npc = n.npc === undefined ? undefined : npcs[n.npc]
  const page = n.zone ?? zoneDisplay(npc?.zones?.[0])
  if (page !== undefined && page !== '') return page
  return agreedZone(answeringRows(n, items))
}

/** How an item step is got, as its node's kind line says it: the step's own `how`, else the item's first row's kind. */
function stepKind(n: StepNode, items: QuestItemIndex): QuestItemSourceRow['kind'] | undefined {
  if (n.how === 'Buy') return 'purchased'
  if (n.how === 'Loot') return 'dropped'
  return n.item === undefined ? undefined : items[n.item]?.sources[0]?.kind
}

/** The source the step's card names: the step's own (`from`, the page's), else the item's first row of the step's kind. */
export function itemStepSource(n: StepNode, items: QuestItemIndex, npcs: QuestNpcIndex): { who?: string; zone?: string } {
  const kind = stepKind(n, items)
  const first = n.item === undefined ? undefined : items[n.item]?.sources.find((r) => r.kind === kind && r.from !== undefined)
  const who = n.from ?? first?.from
  const zone = itemStepZone(n, items, npcs) ?? (n.from === undefined ? zoneDisplay(first?.zone) : undefined)
  return { ...(who === undefined ? {} : { who }), ...(zone === undefined ? {} : { zone }) }
}

/** Where on the zone's map, from the item's data: the answering row's loc when exactly one row states one. */
export function itemStepLoc(n: StepNode, items: QuestItemIndex): QuestLoc | undefined {
  const locs = answeringRows(n, items).flatMap((r) => (r.loc === undefined ? [] : [r.loc]))
  return locs.length === 1 ? locs[0] : undefined
}
