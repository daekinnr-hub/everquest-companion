// shared/quests/questPlan.ts — what the plan page totals over its merged graph (the mockup's `planPage`),
// and the zone-grouped list (the travel plan) for any graph. Pure.
//
// Conflicts: a plan quest A that lowers faction F (QuestEntry.factions, or a hurt on one of A's own
// steps, plan D20) against a gate on F carried by
// another plan quest B's own steps. When A's root serves B (B needs A first) the loss is to be budgeted;
// otherwise B goes first. A stated loss under 5 is called minor.

import type { QuestEntry } from '../types'
import type { QuestGraph, QuestGraphNode } from './questGraphTypes'
import { factionSquash, isIgnored, NO_IGNORED } from './questMarks'
import { questOtherWayKeys, standingRank } from './questState'
import { standInName } from './questGraphStandIn'
import { questNeedLeft } from './questHeld'
import { itemSourceLine } from './questText'
import { questZonesShort } from './questZoneWords'
import type { QuestItemIndex } from './types'

export interface QuestPlanStats {
  /** nodes neither todo nor ready */
  stepsDone: number
  stepsTotal: number
  /** need minus have, summed over the items still to get (kill drops included) */
  itemsToGet: number
  itemKinds: number
  /** nodes (gates aside) serving 2+ plan quests */
  shared: number
  /** zones of the nodes still todo or ready */
  zonesToVisit: string[]
}

export interface QuestStillToGetRow {
  /** the row's own key: the node key, `#<item>` added for a kill's second drop */
  key: string
  /** the graph node it comes from (never parse `key`: an item name can hold a '#', "Bunker Cell #1") */
  node: string
  item: string
  need: number
  have: number
  /** still to get: need minus have, never below 0 */
  left: number
  zone?: string
  /** the zone (the first two of several), else the source line ("Dropped · a giant spider") */
  where: string
  /** plan quests it serves, in plan order */
  for: string[]
  /** an earlier step of the quest hands it to the player ("From this quest") */
  fromQuest: boolean
  /** done, held or covered: nothing left to do for it */
  settled: boolean
  /** why it is settled (present exactly when `settled`): the row's state tag (`QUEST_SETTLED_TAG`) */
  settledWhy?: QuestSettledWhy
}

/** Why an Items needed row has nothing left to do (owner 2026-12-17, "the dim is confusing, can we do more"):
 *  held: the count held covers the need; covered: a later step's item is held, so this one is not needed;
 *  done: its own step is done, or the step that used it is. */
export type QuestSettledWhy = 'held' | 'done' | 'covered'

/** The row's state tag beside Have, said once (QuestPlanParts.tsx). */
export const QUEST_SETTLED_TAG: Readonly<Record<QuestSettledWhy, string>> = { held: '✓ enough', done: 'done', covered: 'covered' }

/** A node's settled reason, from its state: held is held; done by a held parent (questState.ts `parentVerdict`) is
 *  covered; any other done (a hand-in, a tick, a kill, the step that used it done) is done. Open: undefined. */
export function questSettledWhy(n: Pick<QuestGraphNode, 'state' | 'why' | 'evidence'>): QuestSettledWhy | undefined {
  if (OPEN.has(n.state)) return undefined
  if (n.state === 'held') return 'held'
  return n.why === 'parent' && n.evidence?.source === 'held' ? 'covered' : 'done'
}

/** Items needed in two runs: the rows still needed first, then the settled ones, each in its own order (the table has no
 *  header sort; the settled rows stay listed under their own line, never hidden). */
export function questNeededFirst<R extends Pick<QuestStillToGetRow, 'settled'>>(rows: readonly R[]): { needed: R[]; settled: R[] } {
  return { needed: rows.filter((r) => !r.settled), settled: rows.filter((r) => r.settled) }
}

export interface QuestZoneGroup {
  /** undefined = "No fixed zone" (always last) */
  zone?: string
  /** nodes still todo or ready */
  open: number
  total: number
  /** node keys, leftmost column first */
  keys: string[]
}

export interface QuestConflict {
  /** the quest that lowers the faction (page) */
  a: string
  /** the quest whose gate needs it (page) */
  b: string
  faction: string
  amount?: number
  /** the highest standing B's own gates need */
  standing: string
  minor: boolean
  /** B needs A first (A's root serves B): budget the loss instead of reordering */
  bNeedsA: boolean
  text: string
}

const OPEN = new Set(['todo', 'ready'])
const isOpen = (n: QuestGraphNode): boolean => OPEN.has(n.state)

export function questPlanStats(g: QuestGraph, plan: readonly string[], items: QuestItemIndex = {}): QuestPlanStats {
  const still = questStillToGet(g, plan, items)
  const inPlan = (n: QuestGraphNode): number => n.qs.filter((q) => plan.includes(q)).length
  return {
    stepsDone: g.nodes.filter((n) => !isOpen(n)).length,
    stepsTotal: g.nodes.length,
    itemsToGet: still.reduce((s, r) => s + r.left, 0),
    itemKinds: still.length,
    shared: g.nodes.filter((n) => n.kind !== 'gate' && inPlan(n) > 1).length,
    zonesToVisit: [...new Set(g.nodes.flatMap((n) => (n.zone && isOpen(n) ? [n.zone] : [])))]
  }
}

/** Only another way to a copy a sibling step gives ("Or kill Brother Zephyl" beside the robe's combine): no second copy,
 *  so no row and no count of its own, or the plan would ask for two robes. */
function onlyOtherWay(n: QuestGraphNode, g: Pick<QuestGraph, 'byKey'>): boolean {
  const parents = n.parents.flatMap((k) => g.byKey.get(k) ?? [])
  return parents.length > 0 && parents.every((p) => questOtherWayKeys(p, (k) => g.byKey.get(k)).has(n.key))
}

/** A quest box a step takes the item of (the Purple Headband, the SoulFire): the item is needed, and from that quest. */
const boxGives = (n: QuestGraphNode, g: Pick<QuestGraph, 'byKey'>): boolean =>
  n.parents.some((k) => { const p = g.byKey.get(k); return p !== undefined && (p.kidCounts[p.kids.indexOf(n.key)] ?? 0) > 0 })

/** Whether an open box's row is held by the steps drawn under it: one of them gives the item. */
function heldBySteps(n: QuestGraphNode, g: Pick<QuestGraph, 'byKey'>, item: string): boolean {
  if (n.kind !== 'quest' || n.kids.length === 0) return false
  const is = (i: string | undefined): boolean => i !== undefined && standInName(i) === standInName(item)
  const seen = new Set<string>()
  const under = (key: string): boolean => {
    const k = g.byKey.get(key)
    if (k === undefined || seen.has(key)) return false
    seen.add(key)
    return (k.kind !== 'quest' && (is(k.item) || k.yields?.some(is) === true)) || k.kids.some(under)
  }
  return n.kids.some(under)
}

/** A node that stands for an item the graph needs: a leaf item, a kill that drops it, a step's yield a later step takes, or
 *  another quest's box a step takes the item of. */
function needsItem(n: QuestGraphNode, g: Pick<QuestGraph, 'byKey'>): boolean {
  if (!n.item || n.kind === 'gate' || n.kind === 'coin' || onlyOtherWay(n, g)) return false
  if (n.kind === 'quest') return boxGives(n, g)
  return n.kind === 'item' || n.kind === 'kill' || n.parents.length > 0
}

const byZoneThenName = (a: QuestStillToGetRow, b: QuestStillToGetRow): number =>
  Number(!a.zone) - Number(!b.zone) || (a.zone ?? '').localeCompare(b.zone ?? '') || a.item.localeCompare(b.item)

const whereGot = (n: QuestGraphNode, items: QuestItemIndex): string => {
  if (n.kind === 'quest') return `Quest: ${n.quest ?? ''}`
  return n.zone === undefined ? itemSourceLine(n, items) : questZonesShort(n)
}

/** One row per item a node stands for: a kill dropping two items is two rows (the first keeps the node key). */
function rowsOf(n: QuestGraphNode, plan: readonly string[], items: QuestItemIndex): QuestStillToGetRow[] {
  const yields = n.yields && n.yields.length > 1 ? n.yields : [n.item ?? '']
  const where = whereGot(n, items)
  const why = questSettledWhy(n)
  return yields.map((item, i) => {
    const have = i === 0 ? n.have : (n.yieldsHave?.[i] ?? 0)
    // what the steps still open ask for: a copy a done step used up is not kept twice
    const need = n.yieldsNeed?.[i] ?? questNeedLeft(n)
    return {
      key: i === 0 ? n.key : n.key + '#' + item.toLowerCase(),
      node: n.key,
      item,
      need,
      have,
      left: Math.max(0, need - have),
      ...(n.zone === undefined ? {} : { zone: n.zone }),
      where,
      for: plan.filter((q) => n.qs.includes(q)),
      fromQuest: n.kind !== 'item' && n.kind !== 'kill' && n.kind !== 'quest',
      settled: why !== undefined,
      ...(why === undefined ? {} : { settledWhy: why })
    }
  })
}

/** "Items needed": every item the graph needs, with count and have, by zone then name (no zone last). THE ONE SUM of what a
 *  plan needs: the Keep lines and alert, the Sell warnings, the maps' loot list and the overlay read it (questLootWarn.ts
 *  `questPlanItemNeeds`), never a count of their own. */
export function questItemsNeeded(g: QuestGraph, plan: readonly string[], items: QuestItemIndex): QuestStillToGetRow[] {
  return g.nodes
    .filter((n) => needsItem(n, g))
    .flatMap((n) => rowsOf(n, plan, items).filter((r) => !heldBySteps(n, g, r.item)))
    .sort(byZoneThenName)
}

/** "Also mentioned": names the page only mentions, minus any the graph needs. */
export function questAlsoMentioned(mentioned: readonly string[] | undefined, needed: readonly QuestStillToGetRow[]): string[] {
  const have = new Set(needed.map((r) => r.item.toLowerCase()))
  return [...new Set(mentioned ?? [])].filter((m) => !have.has(m.toLowerCase()))
}

/** The "Still to get" table: items (kill drops too) still open, not handed over by the quest itself, need minus have. */
export function questStillToGet(g: QuestGraph, plan: readonly string[], items: QuestItemIndex): QuestStillToGetRow[] {
  return questItemsNeeded(g, plan, items).filter((r) => !r.fromQuest && !r.settled && r.left > 0)
}

/** A row's zone in the travel plan: its own, else (a coin has no place of its own) the zone of the step it feeds. */
export function questGroupZone(n: QuestGraphNode, g: Pick<QuestGraph, 'byKey'>): string | undefined {
  if (n.zone || n.kind !== 'coin') return n.zone
  return n.parents.map((k) => g.byKey.get(k)?.zone).find((z) => !!z)
}

/** The travel plan: nodes under zone headers ("N to do of M"), zones in the order the graph reaches them. */
export function questZoneGroups(g: QuestGraph): QuestZoneGroup[] {
  const groups = new Map<string, QuestGraphNode[]>()
  for (const n of g.nodes) {
    const zone = questGroupZone(n, g) ?? ''
    groups.set(zone, [...(groups.get(zone) ?? []), n])
  }
  const minCol = (ns: QuestGraphNode[]): number => Math.min(...ns.map((n) => n.col))
  return [...groups.entries()]
    .sort((a, b) => Number(a[0] === '') - Number(b[0] === '') || minCol(a[1]) - minCol(b[1]))
    .map(([zone, ns]) => ({
      zone: zone || undefined,
      open: ns.filter(isOpen).length,
      total: ns.length,
      keys: [...ns].sort((a, b) => a.col - b.col).map((n) => n.key)
    }))
}

interface Hit {
  a: string
  b: string
  faction: string
  amount?: number
  standing: string
  lv: number
}

/** What a plan quest lowers: its catalog hits and the hurts its own steps carry (plan D20), each faction once. */
function lowersOf(q: QuestEntry, g: QuestGraph): { name: string; amount?: number }[] {
  const out = new Map<string, { name: string; amount?: number }>()
  for (const f of q.factions ?? []) if (!f.up) out.set(factionSquash(f.name), { name: f.name, ...(f.amount === undefined ? {} : { amount: f.amount }) })
  for (const n of g.nodes) {
    if (!n.own.includes(q.page)) continue
    for (const f of n.factions ?? []) if (!f.up && !out.has(factionSquash(f.faction))) out.set(factionSquash(f.faction), { name: f.faction, ...(f.amount === undefined ? {} : { amount: f.amount }) })
  }
  return [...out.values()]
}

function conflictHits(g: QuestGraph, plan: readonly QuestEntry[], ignored: ReadonlySet<string>): Map<string, Hit> {
  const pages = plan.map((q) => q.page)
  const hits = new Map<string, Hit>()
  const gates = g.nodes.filter((n) => n.kind === 'gate' && n.faction)
  const all = plan.flatMap((q) =>
    lowersOf(q, g)
      // a loss on a faction the player marked don't care is no conflict (plan D32)
      .filter((f) => !isIgnored(ignored, f.name))
      .flatMap((f) =>
        gates
          // one faction past spelling and the alias table (`Temple Of Sol Ro` is `Temple of Solusek Ro`)
          .filter((n) => n.faction !== undefined && factionSquash(n.faction) === factionSquash(f.name))
          .flatMap((n) => n.own.filter((b) => b !== q.page && pages.includes(b)).map((b) => ({ q, f, n, b })))
      )
  )
  for (const { q, f, n, b } of all) {
    const k = q.page + '|' + f.name + '|' + b
    const lv = standingRank(n.standing)
    const old = hits.get(k)
    if (!old || lv > old.lv) hits.set(k, { a: q.page, b, faction: f.name, amount: f.amount, standing: n.standing ?? '', lv })
  }
  return hits
}

/** "A lowers F (-25); B needs F Warmly: do B first." for every plan quest pair the data puts at odds. */
export function questPlanConflicts(g: QuestGraph, plan: readonly QuestEntry[], ignored: ReadonlySet<string> = NO_IGNORED): QuestConflict[] {
  const name = (page: string): string => plan.find((q) => q.page === page)?.name ?? page
  return [...conflictHits(g, plan, ignored).values()].map((h) => {
    const root = g.byKey.get(g.questRoots[h.a] ?? '')
    const bNeedsA = !!root?.qs.includes(h.b)
    const minor = h.amount !== undefined && Math.abs(h.amount) < 5
    const advice = bNeedsA ? `${name(h.b)} needs ${name(h.a)} first, so budget the loss` : `do ${name(h.b)} first`
    const amt = h.amount !== undefined ? ` (${h.amount})` : ''
    const text = `${name(h.a)} lowers ${h.faction}${amt}; ${name(h.b)} needs ${h.faction} ${h.standing}: ${minor ? 'minor, ' : ''}${advice}.`
    return { a: h.a, b: h.b, faction: h.faction, amount: h.amount, standing: h.standing, minor, bNeedsA, text }
  })
}

export interface QuestPlanSummary {
  stats: QuestPlanStats
  stillToGet: QuestStillToGetRow[]
  zones: QuestZoneGroup[]
  conflicts: QuestConflict[]
}

/** Everything the plan page shows beside the graph, for the plan's quests in plan order. */
export function questPlanSummary(g: QuestGraph, plan: readonly QuestEntry[], items: QuestItemIndex, ignored: ReadonlySet<string> = NO_IGNORED): QuestPlanSummary {
  const pages = plan.map((q) => q.page)
  return {
    stats: questPlanStats(g, pages, items),
    stillToGet: questStillToGet(g, pages, items),
    zones: questZoneGroups(g),
    conflicts: questPlanConflicts(g, plan, ignored)
  }
}
