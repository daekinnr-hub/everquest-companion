// shared/quests/questYieldSplit.ts — ONE STEP, SEVERAL ITEMS: one node per item, or one for all (owner 2026-12-06, on
// the Magician Epic's "Kill A Magician" node titled with all four Torn Pages of Mastery: "when a single mob can drop
// more than 1 item, we need to track those separately. Give a toggle to combine them ... Malkil wants it split, but I
// want it combined, so show it split, and have a toggle where someone can combine items from single npc/source").
//
// SPLIT (the default): a step yielding several items draws one node per item a later step takes, each the step for
// that item (its kind, NPC, zone, words and step id: "Kill A Magician / Torn Page of Mastery Fire"), each with its own
// held count, state and Done box. The step's own node keeps its key and its first item (and any item no step takes,
// still named on it as before). A consumer's edge for item X moves to X's node; an order edge stays on the step's node.
// Each item node takes the step's own kids with a count of 0: nothing below is needed twice, and it is ready when the
// step is.
// COMBINED (the switch on): one node as before (owner 2026-12-03, Miragul's Robe and Head), titled with every item.
//
// TICKS NEVER MOVE (a tick is `<page>|<node key>`): the step's node has the same key in both modes; an item's own node
// is `i:<item>`, the key that item's leaf had before the 2026-12-05 kill-list rule, so those ticks come back. In
// combined mode the node carries `tickWith`, the item nodes' keys: its Done box writes every one of them too, and it
// reads ticked only when its own key and every item's are (questProgressStore.ts `nodeTickOf`), so a tick on one item
// in split mode never shows the whole step done; the items' ticks are no Old steps there (questGraphView.ts).
//
// Never split: a quest's root (its final hand-in: what it yields is the quest's reward), an item another step of the
// quest is keyed by (the two steps would merge), an item no later step takes, and a step whose own node would be left
// with nothing feeding on it (its first item untaken and no order edge).

import type { QuestGraphNode } from './questGraphTypes'
import { itemKey, type TEdge, type TNode } from './questTemplate'
import type { QuestItemNeed } from './types'

const lower = (s: string): string => s.toLowerCase()
const several = (t: { yields?: readonly string[] }): boolean => (t.yields?.length ?? 0) > 1

/** `parent` takes `item` (×n) from `src`, a step yielding several items: noted on the edge, so split mode moves it. */
export function noteYieldEdge(parent: TNode, src: TNode, item: string, n: number): void {
  if (!several(src)) return
  const e = parent.kids.find((k) => k.t === src) ?? parent.kids.find((k) => k.t.key === src.key)
  if (e === undefined) return
  const items = (e.items ??= [])
  const had = items.find((g) => lower(g.item) === lower(item))
  if (had === undefined) items.push({ item, count: n })
  else had.count = (had.count ?? 1) + n
}

/**
 * How often a step yielding several items is run: ONE run yields every item, so the most runs any one item is asked
 * for (the runs of the steps taking it summed: each edge's count times its step's need, as for any node), with the
 * steps waiting on it as an order (no item) as one more such item; never the sum over steps taking different items
 * (owner 2026-12-10, Shaman Epic Quest with the combine switch on: "Take Envy, Woe, and Marr's Promise to the Wandering
 * Spirit" yields Shield of Falsehood and Sparkling Gem, one step took each, and the 1 + 2 = 3 tripled Envy, Woe, Marr's
 * Promise and A Small Gem). An edge's item counts are not runs (one buy of "a Pick and two Dwarven Ales" yields both
 * ales). A hand-in that gave an item back (questCameBack.ts) yields it beside its own: Crusader's Tests shows Hierophant
 * Oxyn the Chunk of Tynnonium once, for his note and for the Chunk. `takes`: parent key -> the items that parent's edge
 * takes (`TEdge.items`); `runs`: a parent edge's ask. Undefined for any other node yielding one item, or one reached
 * through a planned quest's stand-in (questGraphStandIn.ts `parentsNeed` counts those).
 */
export function questYieldsNeed(
  n: Pick<QuestGraphNode, 'key' | 'item' | 'gives' | 'yields' | 'parents' | 'mergedParents'>,
  byKey: ReadonlyMap<string, Pick<QuestGraphNode, 'kids' | 'kidCounts' | 'need'>>,
  takes: ReadonlyMap<string, readonly QuestItemNeed[]> | undefined,
  runs: (parent: string) => number = (pk) => edgeRuns(n.key, byKey.get(pk))
): number | undefined {
  if (!yieldsApart(n, takes)) return undefined
  // a step yielding one item: an edge naming none takes that one
  const own = several(n) ? '' : lower(n.item ?? '')
  const asked = new Map<string, number>()
  for (const pk of n.parents) {
    if (!byKey.has(pk)) return undefined
    for (const item of takenItems(takes?.get(pk), own)) asked.set(item, (asked.get(item) ?? 0) + runs(pk))
  }
  return Math.max(0, ...asked.values())
}

/** A parent edge's ask: how many it takes times how often that parent is done. */
export const edgeRuns = (key: string, p: Pick<QuestGraphNode, 'kids' | 'kidCounts' | 'need'> | undefined): number => (p === undefined ? 0 : (p.kidCounts[p.kids.indexOf(key)] ?? 1) * p.need)

/** Its takers take different things from one run of it, and none came through a stand-in. */
const yieldsApart = (n: Pick<QuestGraphNode, 'gives' | 'yields' | 'mergedParents'>, takes: ReadonlyMap<string, readonly QuestItemNeed[]> | undefined): boolean =>
  (n.mergedParents?.length ?? 0) === 0 && (several(n) || gaveBack(n, takes))

/** A later step takes an item this hand-in took and gave back. */
function gaveBack(n: Pick<QuestGraphNode, 'gives'>, takes: ReadonlyMap<string, readonly QuestItemNeed[]> | undefined): boolean {
  const gives = new Set((n.gives ?? []).map((g) => lower(g.item)))
  return gives.size > 0 && [...(takes?.values() ?? [])].some((items) => items.some((g) => gives.has(lower(g.item))))
}

/** How many of each item a step yields its takers use up, each edge's count of it times that step's need; an item nobody
 *  takes is asked as often as the step runs (`runs`). Undefined for a step yielding one item. */
export function questYieldsAsked(
  n: Pick<QuestGraphNode, 'yields' | 'parents'>,
  byKey: ReadonlyMap<string, Pick<QuestGraphNode, 'need'>>,
  takes: ReadonlyMap<string, readonly QuestItemNeed[]> | undefined,
  runs: number
): number[] | undefined {
  if (n.yields === undefined || n.yields.length < 2 || takes === undefined) return undefined
  return n.yields.map((y) => {
    const asked = n.parents.reduce((sum, pk) => sum + (takes.get(pk) ?? []).filter((g) => lower(g.item) === lower(y)).reduce((a, g) => a + (g.count ?? 1), 0) * (byKey.get(pk)?.need ?? 1), 0)
    return asked > 0 ? asked : runs
  })
}

/** The items an edge takes, once each, lower-cased; an edge naming none counts as the one item `none`. */
function takenItems(items: readonly QuestItemNeed[] | undefined, none: string): string[] {
  const out = new Set((items ?? []).map((g) => lower(g.item)))
  return out.size > 0 ? [...out] : [none]
}

interface ParentEdge {
  p: TNode
  e: TEdge
}

/** Every node of a quest's tree (its roots, each piece of an armour set, and all below), once. */
function treeNodes(root: TNode): TNode[] {
  const seen = new Set<TNode>()
  const visit = (t: TNode): void => {
    if (seen.has(t)) return
    seen.add(t)
    for (const e of t.kids) visit(e.t)
  }
  for (const r of [root, ...(root.alsoRoots ?? [])]) visit(r)
  return [...seen]
}

function parentEdges(all: readonly TNode[]): Map<TNode, ParentEdge[]> {
  const out = new Map<TNode, ParentEdge[]>()
  for (const p of all) for (const e of p.kids) out.set(e.t, [...(out.get(e.t) ?? []), { p, e }])
  return out
}

/** The items of `c` drawn apart in split mode (nothing for a step that stays one node). `keyed`: node keys steps hold. */
export function itemsApart(c: TNode, ps: readonly ParentEdge[], keyed: ReadonlySet<string>): string[] {
  const ys = c.yields ?? []
  if (!several(c) || c.kind === 'quest' || c.stepId === undefined || c.key.startsWith('r:') || ps.length === 0) return []
  const taken = new Set(ps.flatMap(({ e }) => (e.items ?? []).map((g) => lower(g.item))))
  const seen = new Set([lower(ys[0])])
  const out: string[] = []
  for (const y of ys.slice(1)) {
    if (seen.has(lower(y))) continue
    seen.add(lower(y))
    if (taken.has(lower(y)) && !keyed.has(itemKey(y))) out.push(y)
  }
  const apart = new Set(out.map(lower))
  // the step's own node keeps something feeding on it: an order edge, or an edge taking an item it keeps
  const kept = ps.some(({ e }) => (e.items ?? []).length === 0 || (e.items ?? []).some((g) => !apart.has(lower(g.item))))
  return kept ? out : []
}

/** Item `item`'s own node: the step `c` for that one item; its kids are the step's, each with a count of 0. */
function itemNode(c: TNode, item: string): TNode {
  const { yields: _yields, tickWith: _tickWith, splitInto: _splitInto, alsoRoots: _alsoRoots, ...step } = c
  return { ...step, key: itemKey(item), item, splitOf: c.key, kids: c.kids.map((e) => ({ t: e.t, n: 0 })) }
}

/** Draw `apart` as their own nodes: each consumer's edge for one of them moves there, beside the edge it came from. */
function splitStep(c: TNode, apart: readonly string[], ps: readonly ParentEdge[]): void {
  const own = new Map(apart.map((y) => [lower(y), itemNode(c, y)]))
  const rest = (c.yields ?? []).filter((y) => !own.has(lower(y)))
  if (rest.length > 1) c.yields = rest
  else delete c.yields
  c.splitInto = apart.map(itemKey)
  for (const { p, e } of ps) {
    const moved = (e.items ?? []).filter((g) => own.has(lower(g.item)))
    if (moved.length === 0) continue
    const adds = moved.flatMap((g) => {
      const t = own.get(lower(g.item))
      return t === undefined ? [] : [{ t, n: g.count ?? 1 }]
    })
    const left = (e.items ?? []).filter((g) => !own.has(lower(g.item)))
    const at = p.kids.indexOf(e)
    if (left.length === 0) {
      p.kids.splice(at, 1, ...adds)
      continue
    }
    e.items = left
    e.n = left.find((g) => lower(g.item) === lower(c.item ?? ''))?.count ?? e.n
    p.kids.splice(at + 1, 0, ...adds)
  }
}

/**
 * Every step of the tree yielding several items: split (each item a later step takes gets its own node), or with
 * `combine` one node that carries the item nodes' keys as `tickWith`. Runs on the finished tree (roots keyed).
 */
export function splitYields(root: TNode, combine: boolean): void {
  const all = treeNodes(root)
  const parents = parentEdges(all)
  const keyed = new Set(all.flatMap((t) => (t.stepId === undefined ? [] : [t.key])))
  for (const c of all) {
    const ps = parents.get(c) ?? []
    const apart = itemsApart(c, ps, keyed)
    if (apart.length === 0) continue
    for (const y of apart) keyed.add(itemKey(y))
    if (combine) c.tickWith = apart.map(itemKey)
    else splitStep(c, apart, ps)
  }
}
