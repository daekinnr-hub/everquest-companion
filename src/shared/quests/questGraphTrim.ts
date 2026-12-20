// shared/quests/questGraphTrim.ts - what a quest graph leaves out, and how: the ways not shown to an item a quest offers
// two ways to (questOtherWays.ts) and the steps the page calls optional (questOptionalSteps.ts). Pure.
//
// THE WHOLE GRAPH IS BUILT FIRST, every way and every optional step in it (`QuestGraph.full`): the choice reads its states,
// so the rules of a step stay questState.ts's. Then lines are cut, what no final step reaches any more is gone, and the
// rest is settled again as a graph of its own. Counts, Next, the overlay, the tables and Grab from bank read that graph
// and know nothing of ways. What must still see everything reads `full`: the old-steps list (a tick on a way not shown is
// no old step), the Sell warnings (an item held for a way not shown is in use), the reuse check (questGraphReuse.ts).

import type { QuestGraph, QuestGraphInput, QuestGraphNode } from './questGraphTypes'
import { questHideOptional } from './questOptionalSteps'
import { questPickWays, type QuestWaysPicked } from './questOtherWays'
import type { TNode } from './questTemplate'
import { EMPTY_QUEST_PROGRESS } from './types'

/** The lines of a graph, as they are cut and hung: kid -> count under each step, in the step's order. */
export class QuestLinks {
  private readonly down = new Map<string, Map<string, number>>()
  private readonly up = new Map<string, Set<string>>()
  private live: Set<string> | undefined

  constructor(
    private readonly byKey: ReadonlyMap<string, QuestGraphNode>,
    private readonly roots: readonly string[]
  ) {
    for (const n of byKey.values()) this.up.set(n.key, new Set(n.parents))
    for (const n of byKey.values()) this.down.set(n.key, new Map(n.kids.map((k, i) => [k, n.kidCounts[i] ?? 1])))
  }

  /** The lines as they are now, to cut further without touching these. */
  copy(): QuestLinks {
    const out = new QuestLinks(this.byKey, this.roots)
    for (const key of this.byKey.keys()) {
      for (const [k] of out.kids(key)) if (!this.down.get(key)?.has(k)) out.cut(key, k)
      for (const [k, n] of this.kids(key)) out.link(key, k, n)
    }
    return out
  }

  node(key: string): QuestGraphNode | undefined {
    return this.byKey.get(key)
  }
  kids(key: string): [string, number][] {
    return [...(this.down.get(key) ?? [])]
  }
  parents(key: string): string[] {
    return [...(this.up.get(key) ?? [])]
  }
  count(parent: string, kid: string): number {
    return this.down.get(parent)?.get(kid) ?? 0
  }
  cut(parent: string, kid: string): void {
    this.live = undefined
    this.down.get(parent)?.delete(kid)
    this.up.get(kid)?.delete(parent)
  }
  link(parent: string, kid: string, count: number): void {
    const kids = this.down.get(parent)
    if (parent === kid || kids === undefined) return
    this.live = undefined
    kids.set(kid, Math.max(count, kids.get(kid) ?? 0))
    this.up.get(kid)?.add(parent)
  }
  /** Every step reached from `from`, itself included; a quest's box is one step, open or shut (`boxes`). */
  under(from: readonly string[], boxes = false): Set<string> {
    const out = new Set<string>()
    const todo = [...from]
    for (let key = todo.pop(); key !== undefined; key = todo.pop()) {
      if (out.has(key) || !this.down.has(key)) continue
      out.add(key)
      if (!(boxes && this.node(key)?.kind === 'quest')) todo.push(...this.kids(key).map(([k]) => k))
    }
    return out
  }
  drawn(key: string): boolean {
    this.live ??= this.under(this.roots)
    return this.live.has(key)
  }
}

/** What the trim reads and writes of the builder's own record of a step (questGraph.ts `Acc`). */
export interface TrimAcc {
  t: TNode
  kidKeys: string[]
  kidCounts: number[]
  parentKeys: string[]
  /** by parent key */
  mergedFrom: Map<string, unknown>
}

/** Writes the lines back: steps no final step reaches go, and no step names one that went. The way shown to an item
 *  (`ways`) is a step to do, whatever the page called it beside the others. */
function writeBack(map: Map<string, TrimAcc>, links: QuestLinks, ways: ReadonlyMap<string, unknown>): void {
  for (const [key, a] of [...map]) {
    if (!links.drawn(key)) {
      map.delete(key)
      continue
    }
    if (ways.has(key) && a.t.optional === true) a.t = { ...a.t, optional: undefined }
    const kids = links.kids(key)
    a.kidKeys = kids.map(([k]) => k)
    a.kidCounts = kids.map(([, n]) => n)
    a.parentKeys = links.parents(key).filter((p) => links.drawn(p))
    for (const p of [...a.mergedFrom.keys()]) if (!a.parentKeys.includes(p)) a.mergedFrom.delete(p)
  }
}

/** The planned quests that only serve a way not shown: the quest each is optional for, and what does its work. */
function optionalQuests(full: QuestGraph, links: QuestLinks, picked: QuestWaysPicked): Record<string, { page: string; instead: string }> {
  const out: Record<string, { page: string; instead: string }> = {}
  for (const [page, keys] of Object.entries(full.questRootKeys)) {
    const root = keys[0]
    const gone = picked.hidden.find((h) => h.under.has(root))
    if (gone === undefined) continue
    const still = full.nodes.filter((n) => !keys.includes(n.key) && n.parents.length === 0 && n.own.length > 0).some((r) => links.under([r.key]).has(root))
    const serves = full.byKey.get(root)?.qs.find((q) => q !== page && full.questRootKeys[q] !== undefined && !links.under(full.questRootKeys[q]).has(root))
    if (!still && serves !== undefined) out[page] = { page: serves, instead: gone.instead }
  }
  return out
}

/** The graph as it is shown: `draw` settles what `map` holds. */
export function questTrimmed(draw: () => QuestGraph, map: Map<string, TrimAcc>, input: QuestGraphInput): QuestGraph {
  const full = draw()
  const { everyWay, optionalSteps } = input.options ?? {}
  if (everyWay === true) return full
  const roots = Object.values(full.questRootKeys).flat()
  const links = new QuestLinks(full.byKey, roots)
  const picked = questPickWays(full, links, { npcs: input.npcs, details: input.details, progress: input.progress ?? EMPTY_QUEST_PROGRESS, ignored: input.ignored })
  // counted either way: the switch says how many there are
  const off = questHideOptional(full.nodes, optionalSteps === true ? links.copy() : links, new Set(roots), input.details)
  if (picked.ways.size === 0 && off.size === 0) return full
  // on, every way is drawn as well, done or not, and none needs offering on a box (owner 2026-12-18)
  if (optionalSteps === true) return { ...full, optionalSteps: optionalCount(off, picked) }
  writeBack(map, links, picked.ways)
  return withWays(draw(), full, { picked, off, links })
}

/** What "Optional steps" brings: the steps the page calls optional and those of every way not shown, each once (owner
 *  2026-12-18: "to me both are 'optional'"). */
const optionalCount = (off: ReadonlySet<string>, picked: QuestWaysPicked): number => new Set([...off, ...picked.hidden.flatMap((h) => h.own)]).size

/** The trimmed graph with its words: the ways on their boxes, the quests that are optional now, the optional count. */
function withWays(g: QuestGraph, full: QuestGraph, x: { picked: QuestWaysPicked; off: ReadonlySet<string>; links: QuestLinks }): QuestGraph {
  for (const [key, ways] of x.picked.ways) Object.assign(g.byKey.get(key) ?? {}, { ways })
  const optional = optionalQuests(full, x.links, x.picked)
  for (const [page, why] of Object.entries(optional)) for (const k of g.questRootKeys[page] ?? []) Object.assign(g.byKey.get(k) ?? {}, { optionalFor: why })
  const steps = optionalCount(x.off, x.picked)
  return { ...g, full, ...(steps === 0 ? {} : { optionalSteps: steps }), ...(Object.keys(optional).length === 0 ? {} : { optionalQuests: optional }) }
}
