// shared/quests/questGraphFields.ts - what a graph node carries beyond its place, cut out of questGraph.ts at the file
// ceiling: the step fields copied from the tree, the droppers, the shared count of one item from several steps, and what
// each quest ends in. Pure.

import type { QuestEntry } from '../types'
import type { QuestGraphInput, QuestGraphNode } from './questGraphTypes'
import { questDropsToo, questKillSources } from './questKillSources'
import { questNeedLeft } from './questHeld'
import { questRaidMobs } from './questRaidMark'
import { settles } from './questState'
import { itemSourceWords } from './questText'
import { questZoneList } from './questZoneWords'
import type { TNode } from './questTemplate'
import type { QuestItemIndex, QuestNpcIndex } from './types'

/** Reverse post-order from the roots: every parent before its kids. */
export function parentsFirst<T extends { key: string; kidKeys: readonly string[] }>(roots: readonly T[], map: ReadonlyMap<string, T>): T[] {
  const post: T[] = []
  const seen = new Set<string>()
  const visit = (n: T | undefined): void => {
    if (n === undefined || seen.has(n.key)) return
    seen.add(n.key)
    for (const k of n.kidKeys) visit(map.get(k))
    post.push(n)
  }
  roots.forEach(visit)
  return post.reverse()
}

/** The quests a step is the whole of, and whether it is the page's quicker way or one of a run of kills (questPrereqPlace.ts,
 *  questShortcut.ts, questOneOf.ts). */
export function placeFields(t: TNode): Pick<QuestGraphNode, 'folds' | 'shortcut' | 'oneOf'> {
  return { ...(t.folds === undefined ? {} : { folds: t.folds }), ...(t.shortcut === true ? { shortcut: true } : {}), ...(t.oneOf === undefined ? {} : { oneOf: t.oneOf }) }
}

/** A step this many feed is longer than the screen in page order. */
const WIDE = 16

/**
 * The longest run first among the many steps of a wide box, so the graph's first column starts at the top of the screen:
 * the Beastlord Epic's last step takes 36, and in page order the run it all leads to began 30 rows down, under an empty
 * first screen (2026-12-16). Page order otherwise, and everywhere else.
 */
export function longestRunFirst(nodes: QuestGraphNode[]): QuestGraphNode[] {
  const wide = nodes.filter((n) => n.kids.length > WIDE)
  if (wide.length === 0) return nodes
  const runs = new Map<string, number>()
  // kids before parents: the nodes come parents first
  for (const n of [...nodes].reverse()) runs.set(n.key, 1 + Math.max(0, ...n.kids.map((k) => runs.get(k) ?? 0)))
  for (const n of wide) {
    const top = n.kids.reduce((a, b) => ((runs.get(b) ?? 0) > (runs.get(a) ?? 0) ? b : a))
    const i = n.kids.indexOf(top)
    if (i <= 0) continue
    n.kids = [top, ...n.kids.filter((k) => k !== top)]
    n.kidCounts = [n.kidCounts[i], ...n.kidCounts.filter((_, j) => j !== i)]
  }
  return nodes
}

/** Whom the step spawns, and the steps spawning its NPC (by key, read once the tree is keyed). */
export function spawnFields(t: TNode, keyOf: (x: TNode) => string): Pick<QuestGraphNode, 'spawns' | 'spawnedBy'> {
  return { ...(t.spawns === undefined ? {} : { spawns: t.spawns }), ...(t.spawnedBy === undefined ? {} : { spawnedBy: t.spawnedBy.map(keyOf) }) }
}

/** A step yielding several items: what split or combined mode left on its nodes (questYieldSplit.ts); a step whose item
 *  has another form, all held together (questSwap.ts). */
export function yieldSplitFields(t: TNode): Pick<QuestGraphNode, 'tickWith' | 'splitOf' | 'splitInto' | 'swapWith'> {
  return {
    ...(t.tickWith === undefined ? {} : { tickWith: t.tickWith }),
    ...(t.splitOf === undefined ? {} : { splitOf: t.splitOf }),
    ...(t.splitInto === undefined ? {} : { splitInto: t.splitInto }),
    ...(t.swapWith === undefined ? {} : { swapWith: t.swapWith })
  }
}

/** The droppers less the mobs the hand-in's other copies come from: each of the two Metal Pipes is its own mob's. */
function ownSources(n: QuestGraphNode, nodes: readonly QuestGraphNode[], s: QuestGraphNode['sources']): QuestGraphNode['sources'] {
  if (s === undefined || (n.sameItemNeed ?? 0) < 2) return s
  const others = new Set(nodes.flatMap((k) => (k !== n && k.kind === 'kill' && k.item === n.item && k.npc !== undefined ? [k.npc.toLowerCase()] : [])))
  const shown = s.shown.filter((x) => !others.has(x.name.toLowerCase()))
  const total = s.total - (s.shown.length - shown.length)
  return total <= 1 ? undefined : { shown, total }
}

/** Each one-item kill's droppers (questKillSources.ts), once the nodes' zones are known; then the raid targets the
 *  step fights (questRaidMark.ts), which read those droppers. */
export function addKillSources(nodes: readonly QuestGraphNode[], input: QuestGraphInput, usedHere: (n: QuestGraphNode) => boolean): void {
  for (const n of nodes) {
    const sources = n.kind === 'quest' ? (usedHere(n) ? questDropsToo(n, input.items) : undefined) : questKillSources(n, input.items, input.npcs)
    const own = ownSources(n, nodes, sources)
    if (own !== undefined) n.sources = own
    // the mob's zones are the box's too: "This zone" showed the loot step there before the quest took its place
    const there = n.kind === 'quest' ? [...new Set((own?.shown ?? []).flatMap((s) => questZoneList(s)))] : []
    if (there.length > 0) n.otherZones = there
    const raid = questRaidMobs(n, input.npcs)
    if (raid.length > 0) n.raid = raid
  }
}

/** A talk's sub-quests it starts, NPCs it hails (questTalk.ts) and the page's say lines (questSayChain.ts), when it has them. */
export function talkFields(t: TNode): Pick<QuestGraphNode, 'starts' | 'hails' | 'sayChain' | 'afterLead' | 'pageWarns' | 'waitRun' | 'observed'> {
  return {
    ...(t.starts === undefined ? {} : { starts: t.starts }),
    ...(t.hails === undefined ? {} : { hails: t.hails }),
    ...(t.sayChain === undefined ? {} : { sayChain: t.sayChain }),
    ...(t.afterLead === undefined ? {} : { afterLead: t.afterLead }),
    ...(t.pageWarns === undefined ? {} : { pageWarns: t.pageWarns }),
    ...(t.waitRun === undefined ? {} : { waitRun: t.waitRun }),
    ...(t.observed === undefined ? {} : { observed: t.observed })
  }
}

/**
 * Two or more steps a hand-in takes the same item from (Monk Epic Quest: Brother Balatin takes A Metal Pipe from the
 * iksar betrayer's kill and from the drolvarg pawbuster's, owner 2026-12-08): the held count is by name and cannot tell
 * the copies apart, so each of those steps reads held only at the hand-in's whole count (`sameItemNeed`). An edge of 0
 * (another way to the one copy, questStepTree `sources`) adds no copy.
 */
export function shareSameItem(nodes: readonly QuestGraphNode[], byKey: ReadonlyMap<string, QuestGraphNode>): void {
  for (const p of nodes) {
    const given = new Set((p.gives ?? []).map((g) => g.item.toLowerCase()))
    if (given.size === 0) continue
    const by = new Map<string, { k: QuestGraphNode; n: number }[]>()
    p.kids.forEach((key, i) => {
      const k = byKey.get(key)
      const item = k?.item?.toLowerCase()
      if (k === undefined || item === undefined || k.kind === 'coin' || k.kind === 'gate' || !given.has(item)) return
      by.set(item, [...(by.get(item) ?? []), { k, n: (p.kidCounts[i] ?? 1) * p.need }])
    })
    for (const list of by.values()) {
      if (list.length < 2) continue
      const total = list.reduce((t, e) => t + e.n, 0)
      for (const { k } of list) k.sameItemNeed = Math.max(k.sameItemNeed ?? 0, total)
    }
  }
}

/** Two quests' steps giving items of one name, drawn apart (questGraphApart.ts): the held count is by name, so each reads held
 *  only at what they all need, as the two Metal Pipes do. */
export function shareApart(groups: readonly (readonly string[])[], byKey: ReadonlyMap<string, QuestGraphNode>): void {
  for (const keys of groups) {
    const all = keys.flatMap((k) => byKey.get(k) ?? [])
    const total = all.reduce((sum, n) => sum + n.need, 0)
    for (const n of all) n.sameItemNeed = Math.max(n.sameItemNeed ?? 0, total)
  }
}

/** Why a step is settled is the item itself, held: a second letter of the name further on covers the steps before it, and
 *  proves nothing handed over. */
function settledByHeld(p: QuestGraphNode, item: string, byKey: ReadonlyMap<string, QuestGraphNode>, seen = new Set<string>()): boolean {
  if (p.state === 'held') return [p.item, ...(p.yields ?? [])].some((i) => i?.toLowerCase() === item.toLowerCase())
  if (p.why !== 'parent' || seen.has(p.key)) return false
  seen.add(p.key)
  return p.parents.some((k) => { const x = byKey.get(k); return x !== undefined && settledByHeld(x, item, byKey, seen) })
}

/** The same once the states are known: a step whose item every taker has had asks for no copy any more, so the others read
 *  held at what is still needed (a letter handed in left the other quest's at "1 / 2" for good, 2026-12-16). True when a
 *  count moved, and the states are to be worked out again. */
export function shareApartLeft(groups: readonly (readonly string[])[], byKey: ReadonlyMap<string, QuestGraphNode>): boolean {
  let moved = false
  for (const keys of groups) {
    const all = keys.flatMap((k) => byKey.get(k) ?? [])
    const used = (n: QuestGraphNode): boolean => (n.parents.length === 0 ? n.state === 'done' : n.parents.every((p) => { const x = byKey.get(p); return x !== undefined && settles(x) && !settledByHeld(x, n.item ?? '', byKey) }))
    const open = all.filter((n) => !used(n))
    const total = open.reduce((sum, n) => sum + questNeedLeft(n), 0)
    for (const n of open) {
      if (n.sameItemNeed === total) continue
      n.sameItemNeed = total
      moved = true
    }
  }
  return moved
}

/** A get step's hover words for its other sources ("Dropped by X and 123 other mobs", questText.ts). */
export function setSourceWords(n: QuestGraphNode, items: QuestItemIndex, npcs: QuestNpcIndex): void {
  const words = n.kind === 'item' ? itemSourceWords(n, items, npcs) : undefined
  if (words !== undefined) n.sourceWords = words
}

/** What each quest ends in: its last step's rewards, or each piece of a set (questFinalReward.ts). */
export function finalsOf(rootKeys: Record<string, string[]>, byKey: ReadonlyMap<string, QuestGraphNode>, quests: readonly QuestEntry[] = []): Record<string, string[]> {
  const listed = (page: string): string[] => (quests.find((q) => q.page === page)?.rewards ?? []).map((r) => r.name)
  const rewards = (k: string): string[] => {
    const n = byKey.get(k)
    return n?.rewards ?? (n?.item === undefined ? [] : [n.item])
  }
  const given = (n: QuestGraphNode): string[] => [n.item, ...(n.yields ?? []), ...(n.rewards ?? [])].flatMap((i) => (i === undefined ? [] : [i.toLowerCase()]))
  const ends = (page: string, keys: readonly string[]): string[] => {
    const own = keys.flatMap(rewards)
    if (keys.length < 2) return own
    // several last steps name their own rewards; what the page pays and no step names (Mining Caps' gems) is an end too
    const said = new Set([...byKey.values()].filter((n) => n.qs.includes(page)).flatMap(given))
    return [...own, ...listed(page).filter((r) => !said.has(r.toLowerCase()))]
  }
  return Object.fromEntries(Object.entries(rootKeys).map(([page, keys]) => [page, [...new Set(ends(page, keys))]]))
}
