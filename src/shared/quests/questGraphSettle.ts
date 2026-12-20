// shared/quests/questGraphSettle.ts - a built graph's depths, the quests each node serves, its state, and what its open
// steps still need of it. Split out of questGraph.ts at the file ceiling. Pure.

import { setSourceWords, shareApartLeft } from './questGraphFields'
import type { QuestNeeds } from './questGraphNeeds'
import type { QuestGraphNode } from './questGraphTypes'
import { nodeTickOf } from './questProgressStore'
import { heldCount, nodeVerdict, readyPass, settles, type StateCtx } from './questState'
import { questTakes } from './questTakes'
import { nodeLines, nodeVerb, type TextCtx } from './questText'
import type { QuestItemNeed } from './types'

/** A key the graph itself produced; missing means a builder bug, not bad data. */
export function must<T>(map: ReadonlyMap<string, T>, key: string): T {
  const v = map.get(key)
  if (v === undefined) throw new Error('quest graph: no node ' + key)
  return v
}

export interface SettleInput {
  /** the pages in view, in the order they were given */
  order: readonly string[]
  /** what a node's step hands over */
  gives: (key: string) => readonly QuestItemNeed[] | undefined
  sc: StateCtx
  needs: QuestNeeds
  /** the keys of the steps drawn apart under one item name (questGraphApart.ts) */
  apart: readonly (readonly string[])[]
}

function orderQs(qs: Set<string>, order: readonly string[]): string[] {
  const rank = (p: string): number => (order.includes(p) ? order.indexOf(p) : order.length)
  return [...qs].sort((a, b) => rank(a) - rank(b))
}

/** Depth, columns, quests served, states (parents first) with what their open parents still need, then ready (kids first). */
function settle(nodes: readonly QuestGraphNode[], byKey: ReadonlyMap<string, QuestGraphNode>, x: SettleInput): number {
  const { order, sc, needs } = x
  const get = (k: string): QuestGraphNode => must(byKey, k)
  for (const n of nodes) {
    const parents = n.parents.map(get)
    n.depth = parents.length ? Math.max(...parents.map((p) => p.depth)) + 1 : 0
    n.qs = orderQs(new Set([...n.own, ...parents.flatMap((p) => p.qs)]), order)
    const left = needs.left(n, settles)
    if (left < n.need) n.needLeft = left
    else delete n.needLeft
    if (nodeTickOf(n, sc.ticks) === false) n.undone = true
    n.have = heldCount(n.item, sc)
    if (n.yields) n.yieldsHave = n.yields.map((y) => heldCount(y, sc))
    if (n.swapWith) n.swapHave = n.swapWith.map((y) => heldCount(y, sc))
    const v = nodeVerdict(n, parents, x.gives(n.key), sc)
    n.state = v.state
    n.why = v.why
    n.evidence = v.evidence
  }
  // an NPC step waits on the step that spawns its NPC too, even past a step between them (questSpawn.ts)
  for (let i = nodes.length - 1; i >= 0; i--) readyPass(nodes[i], nodes[i].kids.map(get), (nodes[i].spawnedBy ?? []).flatMap((k) => byKey.get(k) ?? []))
  return Math.max(0, ...nodes.map((n) => n.depth))
}

/** The graph's states, twice when one of two quests' items of one name was handed over: the other then reads held at its
 *  own count (questGraphApart.ts). The deepest depth. */
export function settleGraph(nodes: readonly QuestGraphNode[], byKey: ReadonlyMap<string, QuestGraphNode>, x: SettleInput): number {
  const depth = settle(nodes, byKey, x)
  if (shareApartLeft(x.apart, byKey)) settle(nodes, byKey, x)
  return depth
}

/** Each node's three lines, its verb, its source in words and what it takes, once the states are known. */
export function wordNodes(nodes: readonly QuestGraphNode[], byKey: ReadonlyMap<string, QuestGraphNode>, ctx: TextCtx): void {
  const get = (k: string): QuestGraphNode => must(byKey, k)
  for (const n of nodes) {
    const kids = n.kids.map(get)
    n.lines = nodeLines(n, ctx, kids)
    setSourceWords(n, ctx.items, ctx.npcs)
    n.verb = nodeVerb(n, kids, n.parents.map(get), ctx.items)
    const takes = questTakes(n, byKey)
    if (takes.length > 1) n.takes = takes
  }
}
