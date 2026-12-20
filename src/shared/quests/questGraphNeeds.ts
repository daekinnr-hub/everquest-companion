// shared/quests/questGraphNeeds.ts - how many of each node the graph needs, in all and still (questGraph.ts asks it once
// the nodes are made, then while their states are worked out). Pure.
//
// IN ALL (`need`): a kid's need is, over every parent edge, the edge's count times that parent's need (SoulFire x2 in a
// plan makes Drom's Champagne 4 x 2 = 8). Three edges differ:
//   - a step yielding several items is run as often as its most-asked item needs (`questYieldsNeed`);
//   - an input shared by the options of a list of options is asked the most one option asks (`optionAsked`);
//   - an edge asked `once` (TEdge.once) is asked once per run of its quest: the hammer that comes before grinding bones
//     seven times, and the mortar they are ground in (The Penance asked for 28 of each, 2026-12-16).
// STILL (`needLeft`): the same over the parents whose work is not done. A Dufrenite a finished step used up is not needed
// any more, so seven left for seven steps read held, and the plan's Keep line asks for seven, not eight.

import { optionAsked, optionOwners } from './questGraphOptions'
import { parentsNeed } from './questGraphStandIn'
import type { QuestGraphNode } from './questGraphTypes'
import { rootKey } from './questTemplate'
import { questYieldsAsked, questYieldsNeed } from './questYieldSplit'
import type { QuestItemNeed } from './types'

/** What a node's parent edges carry beyond their counts (questGraph.ts walks them). */
export interface QuestNodeAsks {
  /** parent key -> the items that edge takes (`TEdge.items`) */
  takes: ReadonlyMap<string, QuestItemNeed[]>
  /** parent key -> the quest the edge is asked once per run of (`TEdge.once`) */
  once: ReadonlyMap<string, string>
  /** parent key -> the one quest whose page hangs the node there, when the parent is several quests' step */
  onlyFor: ReadonlyMap<string, string>
}

type ByKey = ReadonlyMap<string, QuestGraphNode>

export class QuestNeeds {
  private readonly owner: ReadonlyMap<string, string | null>

  constructor(
    private readonly byKey: ByKey,
    private readonly asksOf: (key: string) => QuestNodeAsks | undefined,
    optionRoots: ReadonlySet<string>
  ) {
    this.owner = optionOwners(optionRoots, byKey)
  }

  /** Every node's `need` (and `yieldsNeed`), parents first. */
  fill(nodes: readonly QuestGraphNode[]): this {
    for (const n of nodes) {
      if (!counted(n)) continue
      n.need = this.of(n, (p) => p.need)
      const each = questYieldsAsked(n, this.byKey, this.asksOf(n.key)?.takes, n.need)
      if (each?.some((c) => c !== n.need) === true) n.yieldsNeed = each
    }
    return this
  }

  /** How many the steps not `closed` still ask for; `need` when every one of them is open. */
  left(n: QuestGraphNode, closed: (p: QuestGraphNode) => boolean): number {
    if (!counted(n)) return n.need
    const parents = n.parents.filter((k) => !closed(this.node(k)))
    return parents.length === 0 ? n.need : Math.min(n.need, this.of({ ...n, parents }, (p) => p.needLeft ?? p.need))
  }

  private node(key: string): QuestGraphNode {
    const p = this.byKey.get(key)
    if (p === undefined) throw new Error(`questGraph: no node ${key}`)
    return p
  }

  /** How often `page`'s own steps have `p` done, of all that ask it. */
  private share(p: QuestGraphNode, page: string, times: (p: QuestGraphNode) => number): number {
    const own = p.parents.map((k) => this.node(k)).filter((x) => x.own.includes(page))
    return own.length === 0 ? times(p) : own.reduce((sum, x) => sum + (x.kidCounts[x.kids.indexOf(p.key)] ?? 1) * times(x), 0)
  }

  /** `times`: how often a parent is done. */
  private of(n: QuestGraphNode, times: (p: QuestGraphNode) => number): number {
    const asks = this.asksOf(n.key)
    const runs = (pk: string): number => {
      const p = this.node(pk)
      const page = asks?.once.get(pk)
      const root = page === undefined ? undefined : this.byKey.get(rootKey(page))
      const only = asks?.onlyFor.get(pk)
      const done = only === undefined ? times(p) : Math.min(times(p), this.share(p, only, times))
      return (p.kidCounts[p.kids.indexOf(n.key)] ?? 1) * (root === undefined ? done : Math.min(done, times(root)))
    }
    // a quest's link to a planned quest and its copied hand-in ask once (questGraphStandIn.ts parentsNeed)
    const one = (pk: string): number => parentsNeed({ ...n, parents: [pk] }, runs)
    return Math.max(1, questYieldsNeed(n, this.byKey, asks?.takes, runs) ?? optionAsked(n, this.owner, one) ?? parentsNeed(n, runs))
  }
}

/** A standing or a coin cost is one requirement however many steps ask for it. */
const counted = (n: QuestGraphNode): boolean => n.parents.length > 0 && n.kind !== 'gate' && n.kind !== 'coin'
