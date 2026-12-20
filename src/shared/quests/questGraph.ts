// shared/quests/questGraph.ts — one DAG for a single quest or a plan of several (the mockup's buildDag).
//
// Each quest's step tree (questStepTree.ts) is walked from its root; nodes merge by key (an item by name,
// a gate by faction + standing, a quest by page), so a step two quests share appears once with its count
// summed over every parent edge. A sub-quest node expands in place when open, or merges inline when that
// quest is in the plan. Guards: a cycle stops at the node already on the path; nested sub-quest / recipe
// expansions stop at the depth limit (marked `more`); a node shows at most `fanOut` kids.

import type { QuestEntry } from '../types'
import type { QuestGraph, QuestGraphInput, QuestGraphNode, QuestNodeMore } from './questGraphTypes'
import { pinLogHits } from './questLogHits'
import { questTickKey } from './questProgressStore'
import { markAway, markFetch } from './questAway'
import { gateReading, makeStateCtx } from './questState'
import { questGateYouLine } from './questFactionCon'
import { addKillSources, finalsOf, longestRunFirst, parentsFirst, placeFields, shareApart, shareSameItem, spawnFields, talkFields, yieldSplitFields } from './questGraphFields'
import { questTreeNodes } from './questFinalReward'
import { questGivenItems } from './questPrereqPlace'
import { questTemplate } from './questStepTree'
import { gateMerged, itemKey, leafNode, stepMarkFields, type TEdge, type TemplateCtx, type TNode } from './questTemplate'
import { questApartKey, questChainOnly, questGivenApart, questTicksApart } from './questGraphApart'
import { boxRoots, boxStandsFor, boxTakes, boxWith, joinedStep, otherPagesStep, pieceOf, plannedBoxEdges, StandIns, standInItem, standInStep, takenBy } from './questGraphStandIn'
import { QuestNeeds } from './questGraphNeeds'
import { optionQuests } from './questGraphOptions'
import { must, settleGraph, wordNodes } from './questGraphSettle'
import { questTrimmed } from './questGraphTrim'
import { assignZones } from './questZone'
import { EMPTY_QUEST_EVIDENCE, EMPTY_QUEST_PROGRESS } from './types'
import type { QuestItemNeed } from './types'

export { must }
export const DEFAULT_DEPTH_LIMIT = 3
/** A guard against a runaway page, never a limit a real one meets: at 16 the Beastlord Epic's last 19 steps, the Coldain
 *  shawls' last 65 and 80 of The Worldly Path's were in no graph, no list and no Keep line, and nothing brought them back
 *  (2026-12-16). The largest page has 96. */
export const DEFAULT_FAN_OUT = 250

/** The renderer's `itemCountKey` rule (lower-cased, a trailing ` +N` variant folded); pass the real one. */
export const defaultCountKey = (name: string): string => name.replace(/ \+\d+$/, '').toLowerCase()

interface Acc {
  key: string
  t: TNode
  kidKeys: string[]
  kidCounts: number[]
  parentKeys: string[]
  own: Set<string>
  /** `<page>|q:<quest>` tick keys of the sub-quest nodes this planned quest's root stands in for */
  alsoTicks: Set<string>
  /** tick keys of this key that another page gave another step (`lendCopy`): never read here */
  notTicks: Set<string>
  /** parent key -> the page whose step reached this node through a stand-in, and which: a quest node (`mergedRoot`)
   *  or a copied hand-in (`plannedRootFor`) */
  mergedFrom: Map<string, { page: string; via: 'quest' | 'hand' }>
  /** parent key -> the items that parent takes from this node, when it yields several (`TEdge.items`) */
  takes: Map<string, QuestItemNeed[]>
  /** parent key -> the quest that edge is asked once per run of (`TEdge.once`) */
  once: Map<string, string>
  /** parent key -> the quest whose page alone hangs this node there (`joinKids`): only its share of that parent asks */
  onlyFor: Map<string, string>
  /** the copies of this step other pages wrote, already lent to it (`lendCopy`) */
  lent: Set<TNode>
  need: number
  more?: QuestNodeMore
}

const rich = (t: TNode): boolean => t.kind !== 'item' || t.kids.length > 0

class Walker {
  readonly map = new Map<string, Acc>()
  readonly stack = new Set<string>()
  readonly templates = new Map<string, TNode | undefined>()
  /** item key -> the step in view yielding that item among others (`collectYieldSteps`) */
  readonly yieldSteps = new Map<string, TNode>()
  readonly standIns: StandIns
  /** item key -> the steps of that name drawn apart from the first (questGraphApart.ts) */
  readonly apart = new Map<string, Acc[]>()
  private boxes: readonly string[] | undefined
  readonly ctx: TemplateCtx
  readonly open: Partial<Record<string, boolean>>
  readonly inPlan: ReadonlySet<string>
  readonly depthLimit: number
  readonly fanOut: number

  constructor(readonly input: QuestGraphInput) {
    const rewardPages = new Map<string, string>()
    for (const q of input.quests) for (const r of q.rewards ?? []) rewardPages.set(r.name.toLowerCase(), q.page)
    this.ctx = { items: input.items, catalog: input.catalog, rewardPages, combine: input.options?.combineYields === true, gives: (page) => questGivenItems(input.details[page]) }
    this.open = input.open ?? {}
    this.inPlan = input.inPlan ?? new Set()
    this.standIns = new StandIns(this.inPlan, (page) => this.template(page), input.items, () => this.openedBoxes())
    this.depthLimit = input.options?.depthLimit ?? DEFAULT_DEPTH_LIMIT
    this.fanOut = input.options?.fanOut ?? DEFAULT_FAN_OUT
  }

  /** The quests opened in place, less those whose steps a quest in view writes out itself: they have no box to open (a
   *  stale mark of one opened before 2026-12-16). */
  openedBoxes(): readonly string[] {
    if (this.boxes === undefined) {
      const roots = this.input.quests.flatMap((q) => this.templates.get(q.page) ?? [])
      const written = new Set(roots.flatMap((r) => questTreeNodes(r).flatMap((t) => t.folds ?? [])))
      this.boxes = Object.keys(this.open).flatMap((k) => (this.open[k] === true && k.startsWith('q:') && !written.has(k.slice(2)) ? [k.slice(2)] : []))
    }
    return this.boxes
  }

  template(page: string, entry?: QuestEntry): TNode | undefined {
    if (!this.templates.has(page)) {
      const q = entry ?? this.input.quests.find((x) => x.page === page) ?? this.input.catalog(page)
      this.templates.set(page, q ? questTemplate(q, this.input.details[page], this.ctx) : undefined)
    }
    return this.templates.get(page)
  }

  /**
   * A step that yields several items is the node for all of them (owner 2026-12-03, The Fiery Avenger: "why is
   * head and robe split"): a plain item leaf any tree in view names is walked as the step of a quest in view
   * that yields it, unless some step is keyed by that item itself. Built once, before the walk.
   */
  collectYieldSteps(roots: readonly TNode[]): void {
    const steps = new Map<string, TNode>()
    const keyed = new Set<string>()
    const seen = new Set<TNode>()
    const visit = (t: TNode): void => {
      if (seen.has(t)) return
      seen.add(t)
      if (rich(t) || t.stepId !== undefined) keyed.add(t.key)
      if (t.kind !== 'quest' && t.yields && t.yields.length > 1) for (const y of t.yields) if (!steps.has(itemKey(y))) steps.set(itemKey(y), t)
      for (const e of t.kids) visit(e.t)
      for (const r of t.alsoRoots ?? []) visit(r)
    }
    roots.forEach(visit)
    for (const [k, t] of steps) if (k !== t.key && !keyed.has(k)) this.yieldSteps.set(k, t)
  }

  /** The step a plain item leaf stands for when a step in view yields its item among others. */
  yieldStep(t: TNode): TNode | undefined {
    if (t.kind !== 'item' || t.kids.length > 0 || t.stepId !== undefined) return undefined
    const s = this.yieldSteps.get(t.key)
    return s === t ? undefined : s
  }

  /** The step of an in-plan quest a quest node stands for: the one giving its item, else the first root. */
  mergedRoot(t: TNode): TNode | undefined {
    const root = t.kind === 'quest' && t.quest && this.inPlan.has(t.quest) ? this.template(t.quest) : undefined
    return root && boxStandsFor(root, t.item)
  }

  /** The planned quest's own final hand-in a copied hand-in stands for (questGraphStandIn.ts). */
  plannedRootFor(t: TNode): TNode | undefined {
    return this.standIns.rootFor(t)
  }

  /** A quest's final hand-in (its tree's root, the piece yielding `item`): what a sub-quest node's log check reads. */
  finalHandIn(page: string, item: string | undefined): Pick<TNode, 'npc' | 'gives'> | undefined {
    const root = this.template(page)
    const r = root && pieceOf(root, item)
    return r?.kind === 'hand' ? { npc: r.npc, gives: r.gives } : undefined
  }

  /**
   * After a copied hand-in gave way to the planned quest's own (`plannedRootFor`), the copy's kids:
   *  - an item the planned hand-in takes is the planned page's (its name, its step). Named bare there while the
   *    copy says how to make it, it keeps the copy's steps (the Monk Epic combines the Robe of the Lost Circle;
   *    the Lost Circle page only names it). A bare kill of the copy is no richer, and its name may be the copy's
   *    mistake (its "A Metal Pipe (Fi)").
   *    A step both pages write is one step: the copy's ticks are its too, and what only the copy names under it (the
   *    Monk Epic's Spell: Gather Shadows for the Shadow Silk) hangs there (`lendCopy`).
   *  - anything else (the copying quest's own chain before the hand-in: Armor of Ro's mold asks and faction gates
   *    hang under its Soil of Underfoot hand-in) is still needed: it hangs under the planned hand-in instead.
   */
  adoptCopyKids(copy: TNode, root: Acc, sub: number): void {
    const taken = takenBy(root.t)
    for (const e of copy.kids) {
      const item = e.t.item === undefined ? undefined : standInItem(e.t.item)
      if (item !== undefined && taken.has(item) && e.t.shortcut !== true) {
        this.lendCopy(e.t, root, item, sub)
        continue
      }
      const kn = this.walk(e.t, sub)
      if (!kn || kn === root || this.leads(kn, root.key)) continue
      if (!root.kidKeys.includes(kn.key)) {
        root.kidKeys.push(kn.key)
        root.kidCounts.push(e.n)
        kn.parentKeys.push(root.key)
      }
      kn.need += e.n
    }
  }

  /** The copy's step for an item `root` takes, lent to the node `root` takes it from (`adoptCopyKids`). */
  lendCopy(copy: TNode, root: Acc, item: string, sub: number): void {
    const named = this.map.get(copy.key)
    if (named && !rich(named.t) && copy.kids.length > 0) {
      this.walk(copy, sub)
      return
    }
    const kids = root.kidKeys.flatMap((k) => this.map.get(k) ?? [])
    const known = standInStep(kids, copy, item)
    // the node under the copy's key is another mob's: a tick made on the copy is not its
    const other = this.map.get(copy.key)
    if (other !== undefined && other !== known) other.notTicks.add(questTickKey(copy.page, copy.key))
    if (known === undefined || known.lent.has(copy)) return
    known.lent.add(copy)
    this.takeTicks(known, copy)
    this.adoptCopyKids(copy, known, sub)
  }

  /** `t`'s stored ticks are read and written with the node it became: its own key there, and the keys it took in. */
  takeTicks(n: Acc, t: TNode): void {
    if (n.key === t.key) n.own.add(t.page)
    else n.alsoTicks.add(questTickKey(t.page, t.key))
    for (const k of t.alsoKeys ?? []) n.alsoTicks.add(questTickKey(t.page, k))
  }

  /** A path leads from `n` down to the node `key`. */
  leads(n: Acc, key: string, seen = new Set<string>()): boolean {
    if (n.key === key) return true
    if (seen.has(n.key)) return false
    seen.add(n.key)
    return n.kidKeys.some((k) => {
      const kid = this.map.get(k)
      return kid !== undefined && this.leads(kid, key, seen)
    })
  }

  /** A node a planned quest's root stands for, walked as that root; undefined when nothing stands in. */
  walkStandIn(t: TNode, sub: number): Acc | null | undefined {
    const asked = this.mergedRoot(t)
    const stood = asked === undefined ? this.plannedRootFor(t) : undefined
    const merged = asked ?? stood
    if (!merged) {
      // an item another planned quest's last step gives: that step, unless this step leads to it (the item stays a thing to get)
      const giver = this.standIns.giverOf(t)
      const given = giver === undefined ? null : this.walk(giver, sub)
      if (given !== null) this.takeTicks(given, t)
      return given ?? undefined
    }
    // the sub-quest node is gone from the plan graph: its tick (`<page>|q:<quest>`) rides on the root
    const m = this.walk(merged, sub)
    if (m) this.takeTicks(m, t)
    if (stood && m) this.adoptCopyKids(t, m, sub)
    return m
  }

  /** The node `t` is drawn as: its key's, or with another quest's step of the same item name from someone else there, one
   *  of its own (questGraphApart.ts). */
  keyOf(t: TNode): string {
    const first = this.map.get(t.key)
    if (first === undefined || !questGivenApart(first.t, t)) return t.key
    return this.apart.get(t.key)?.find((a) => !questGivenApart(a.t, t))?.key ?? questApartKey(t)
  }

  walk(t: TNode, sub: number): Acc | null {
    const standIn = this.walkStandIn(t, sub)
    if (standIn !== undefined) return standIn
    const step = this.yieldStep(t)
    // a leaf the step itself takes (handed over and handed back) stays a leaf: the step is on the path
    const made = step === undefined ? null : this.walk(step, sub)
    if (made) return made
    const key = this.keyOf(t)
    if (this.stack.has(key)) return null
    const known = this.map.get(key)
    const n = known ?? this.fresh(key, t)
    const expand = known === undefined || this.meetAgain(known, t)
    this.takeTicks(n, t)
    if (key !== t.key) {
      // ticked and unticked under the key it has on its own page, never under this one
      n.own.add(t.page)
      n.notTicks.add(questTickKey(t.page, key))
    }
    if (expand) {
      this.stack.add(key)
      this.expand(n, sub)
      this.stack.delete(key)
    } else this.joinKids(n, t, sub)
    return n
  }

  /**
   * Another quest's step for the same item, merged into the one drawn first: what only its page hangs under it hangs there
   * too. The Bar of Ronium is one node of Ivy Etched Armor and Armor of Ro, and the seven Ro molds (or Ivy's Platinum Bars,
   * planned the other way round) were in no graph and no Keep line (2026-12-16). What both name is asked once per step.
   */
  joinKids(n: Acc, t: TNode, sub: number): void {
    if (!otherPagesStep(n.t, t) || n.lent.has(t) || this.stack.has(n.key)) return
    n.lent.add(t)
    this.stack.add(n.key)
    for (const e of t.kids) {
      const kids = n.kidKeys.flatMap((k) => this.map.get(k) ?? [])
      const had = kids.find((k) => k.key === e.t.key) ?? joinedStep(kids, e.t)
      if (had !== undefined && had.key !== e.t.key) {
        this.takeTicks(had, e.t)
        this.joinKids(had, e.t, sub)
        continue
      }
      const kn = this.walk(e.t, sub)
      if (kn && had === undefined) this.hang(n, kn, e, t.page)
    }
    this.stack.delete(n.key)
  }

  /** Adds `kn` under `n` by edge `e` of `page`'s tree. */
  hang(n: Acc, kn: Acc, e: TEdge, page: string): void {
    if (kn === n || n.kidKeys.includes(kn.key) || this.leads(kn, n.key)) return
    n.kidKeys.push(kn.key)
    n.kidCounts.push(e.n)
    kn.parentKeys.push(n.key)
    if (e.items !== undefined) kn.takes.set(n.key, e.items)
    kn.onlyFor.set(n.key, page)
    if (e.once === true) kn.once.set(n.key, page)
    kn.need += e.n
  }

  fresh(key: string, t: TNode): Acc {
    const n: Acc = { key, t: this.named(t), kidKeys: [], kidCounts: [], parentKeys: [], own: new Set(), alsoTicks: new Set(), notTicks: new Set(), mergedFrom: new Map(), takes: new Map(), once: new Map(), onlyFor: new Map(), lent: new Set(), need: 0 }
    this.map.set(key, n)
    if (key !== t.key) this.apart.set(t.key, [...(this.apart.get(t.key) ?? []), n])
    return n
  }

  /** A node met again as `t`: what `t` adds to it. True when `t` takes its place, and its kids are to be walked. */
  meetAgain(n: Acc, t: TNode): boolean {
    if ((!rich(n.t) && rich(t)) || questChainOnly(n.t, t)) {
      n.t = t
      return true
    }
    // one gate node for a faction and standing, whichever quest or line named it: keep the weaker source
    if (n.t.kind === 'gate' && t !== n.t) n.t = { ...n.t, ...gateMerged(n.t, t) }
    else if (n.t.kind === 'quest') n.t = boxWith(n.t, t)
    return false
  }

  /** A quest to do first whose reward no step uses: its box names what it ends in (questPrereqPlace.ts). */
  named(t: TNode): TNode {
    if (t.prereq !== true || t.quest === undefined) return t
    const root = this.template(t.quest)
    const item = root?.rewards?.[0]
    return item === undefined ? t : { ...t, item }
  }

  expand(n: Acc, sub: number): void {
    const [edges, next] = this.kidsOf(n, sub)
    let list = edges
    if (list.length > this.fanOut) {
      n.more = { reason: 'fanOut', hidden: list.length - this.fanOut }
      list = list.slice(0, this.fanOut)
    }
    for (const e of list.flatMap((x) => this.boxEdges(x))) {
      const via = this.mergedRoot(e.t) !== undefined ? 'quest' : this.plannedRootFor(e.t) !== undefined ? 'hand' : undefined
      const kn = this.walk(e.t, next)
      if (!kn) continue
      if (via !== undefined) kn.mergedFrom.set(n.key, { page: e.t.page, via })
      if (!n.kidKeys.includes(kn.key)) {
        n.kidKeys.push(kn.key)
        n.kidCounts.push(e.n)
        kn.parentKeys.push(n.key)
        const items = e.items ?? (kn.t.kind === 'quest' ? boxTakes(e) : [])
        if (items.length > 0) kn.takes.set(n.key, items)
        if (e.once === true) kn.once.set(n.key, n.t.page)
      }
      kn.need += e.n
    }
  }

  /** An edge to a planned quest's box, one per reward it takes (`plannedBoxEdges`); any other as it is. */
  boxEdges(e: TEdge): TEdge[] {
    const root = e.t.kind === 'quest' && e.t.quest !== undefined && this.inPlan.has(e.t.quest) ? this.template(e.t.quest) : undefined
    return root === undefined ? [e] : plannedBoxEdges(e, root)
  }

  /** A node's kids: its step tree's, an open sub-quest's root, or an open crafted item's one recipe level. */
  kidsOf(n: Acc, sub: number): [readonly TEdge[], number] {
    const t = n.t
    if (t.kind === 'quest') {
      if (!this.open[n.key] || !t.quest) return [[], sub]
      if (sub >= this.depthLimit) return this.cut(n, sub)
      const root = this.template(t.quest)
      return [root ? boxRoots(root, t).map((r) => ({ t: r, n: 1 })) : [], sub + 1]
    }
    const recipe = t.kind === 'item' && t.item && this.open[n.key] ? this.input.items[t.item]?.recipe : undefined
    if (!recipe?.ingredients.length) return [t.kids, sub]
    if (sub >= this.depthLimit) return this.cut(n, sub)
    return [recipe.ingredients.map((g) => ({ t: leafNode(g.item, t.page, this.ctx), n: g.count ?? 1 })), sub + 1]
  }

  cut(n: Acc, sub: number): [readonly TEdge[], number] {
    n.more = { reason: 'depth', hidden: 0 }
    return [[], sub]
  }
}

/** Ticks stored under other keys that are the node's, and those under its own key that are another step's. */
function tickFields(a: Acc): Pick<QuestGraphNode, 'alsoTicks' | 'notTicks'> {
  return { ...(a.alsoTicks.size ? { alsoTicks: [...a.alsoTicks] } : {}), ...(a.notTicks.size ? { notTicks: [...a.notTicks] } : {}) }
}

function toNode(a: Acc, w: Walker): QuestGraphNode {
  const t = a.t
  const recipe = t.kind === 'item' && !!t.item && !!w.input.items[t.item]?.recipe?.ingredients.length
  return {
    key: a.key,
    kind: t.kind,
    item: t.item,
    npc: t.npc,
    quest: t.quest,
    faction: t.faction,
    standing: t.standing,
    ...(t.factionFrom === undefined ? {} : { factionFrom: t.factionFrom }),
    ...(t.factionNpc === undefined ? {} : { factionNpc: t.factionNpc }),
    coin: t.coin,
    container: t.container,
    say: t.say,
    text: t.text,
    gives: t.gives,
    rewards: t.rewards,
    ...placeFields(t),
    notes: t.notes,
    yields: t.yields,
    ...yieldSplitFields(t),
    factions: t.factions,
    warn: t.warn,
    ...stepMarkFields(t),
    ...spawnFields(t, (x) => w.keyOf(x)),
    ...talkFields(t),
    step: t.stepId ? { page: t.page, id: t.stepId } : undefined,
    optional: t.optional,
    state: 'todo',
    depth: 0,
    col: 0,
    need: Math.max(1, a.need),
    have: 0,
    zone: t.zone,
    how: t.how,
    from: t.from,
    qs: [],
    own: [...a.own],
    ...tickFields(a),
    ...(a.mergedFrom.size ? { mergedParents: [...a.mergedFrom].map(([parent, m]) => ({ parent, ...m })) } : {}),
    kids: a.kidKeys,
    kidCounts: a.kidCounts,
    parents: a.parentKeys,
    missing: 0,
    more: a.more,
    expandable: t.kind === 'quest' || recipe,
    open: !!w.open[a.key],
    sparse: t.sparse,
    lines: ['', '', ''],
    verb: ''
  }
}

/** Every crafted node's recipe ingredients (and theirs), as the tick keys an open recipe's nodes would carry. */
function recipeTickKeys(nodes: readonly QuestGraphNode[], w: Walker): Set<string> {
  const out = new Set<string>()
  const visit = (item: string, page: string, qs: readonly string[], seen: Set<string>): void => {
    for (const g of w.input.items[item]?.recipe?.ingredients ?? []) {
      const leaf = leafNode(g.item, page, w.ctx)
      for (const p of qs) out.add(questTickKey(p, leaf.key))
      if (leaf.kind === 'item' && !seen.has(leaf.key)) {
        seen.add(leaf.key)
        visit(g.item, page, qs, seen)
      }
    }
  }
  for (const n of nodes) {
    const t = w.map.get(n.key)?.t
    if (n.kind === 'item' && n.item !== undefined && t !== undefined) visit(n.item, t.page, n.qs, new Set([n.key]))
  }
  return out
}

/** Build the graph for the quests in view, less the ways not shown and the page's optional steps (questGraphTrim.ts). */
export function buildQuestGraph(input: QuestGraphInput): QuestGraph {
  const w = new Walker(input)
  const questRoots: Record<string, string> = {}
  const questRootKeys: Record<string, string[]> = {}
  w.collectYieldSteps(input.quests.flatMap((q) => w.template(q.page, q) ?? []))
  for (const q of input.quests) {
    const root = w.template(q.page, q)
    const accs = root ? [root, ...(root.alsoRoots ?? [])].map((r) => w.walk(r, 0)) : []
    const keys = accs.flatMap((a) => (a ? [a.key] : []))
    if (keys.length) {
      questRoots[q.page] = keys[0]
      questRootKeys[q.page] = keys
    }
  }
  questTicksApart(w.map)
  return questTrimmed(() => drawGraph(w, questRoots, questRootKeys), w.map, input)
}

/** The steps the walk holds now, settled: needs, states, places and words. */
function drawGraph(w: Walker, questRoots: Record<string, string>, questRootKeys: Record<string, string[]>): QuestGraph {
  const { input } = w
  const rootAccs = [...w.map.values()].filter((a) => !a.parentKeys.length)
  const order = parentsFirst(rootAccs, w.map)
  const nodes = longestRunFirst(order.map((a) => toNode(a, w)))
  const byKey = new Map(nodes.map((n) => [n.key, n]))
  const questOptions = optionQuests(input, questRootKeys)
  const needs = new QuestNeeds(byKey, (key) => w.map.get(key), new Set(questOptions.flatMap((p) => questRootKeys[p]))).fill(nodes)
  shareSameItem(nodes, byKey)
  const apart = [...w.apart].map(([key, list]) => [key, ...list.map((a) => a.key)].filter((k) => byKey.has(k)))
  shareApart(apart, byKey)
  const progress = input.progress ?? EMPTY_QUEST_PROGRESS
  const sc = makeStateCtx({
    ticks: progress.ticks,
    evidence: input.evidence ?? EMPTY_QUEST_EVIDENCE,
    countKey: input.options?.countKey ?? defaultCountKey,
    items: input.items,
    rootOf: new Map(Object.entries(questRootKeys).flatMap(([page, keys]) => keys.map((key) => [key, page] as const))),
    since: progress.since ?? {},
    subQuestFinal: (page, item) => w.finalHandIn(page, item),
    talkLines: (page) => input.details[page]?.sayLines
  })
  const maxDepth = settleGraph(nodes, byKey, { order: input.quests.map((q) => q.page), gives: (key) => w.map.get(key)?.t.gives, sc, needs, apart })
  // held but not on you (owner 2026-12-08: "It's not in my hand it's in my bank"): the place, and a ready step's fetch
  markAway(nodes, sc.countKey, sc.evidence.inventory?.where)
  markFetch(nodes, byKey)
  pinLogHits(nodes, (page) => input.quests.find((q) => q.page === page) ?? input.catalog(page), input.details)
  assignZones(nodes, input.items, input.npcs)
  addKillSources(nodes, input, (n) => w.map.get(n.key)?.t.prereq !== true)
  // a gate's "You:" line reads the same reading as its state (questFactionCon.ts, rule 21)
  const gateYou = (n: QuestGraphNode): string => questGateYouLine(gateReading(n, n.parents.map((k) => must(byKey, k)), sc))
  wordNodes(nodes, byKey, { items: input.items, npcs: input.npcs, gateYou })
  for (const n of nodes) n.col = maxDepth - n.depth
  const sparseQuests = input.quests.filter((q) => w.template(q.page)?.sparse).map((q) => q.page)
  return {
    nodes,
    byKey,
    roots: rootAccs.map((a) => a.key),
    questRoots,
    questRootKeys,
    questFinals: finalsOf(questRootKeys, byKey, input.quests),
    questOptions,
    maxDepth,
    sparse: sparseQuests.length > 0,
    sparseQuests,
    recipeTicks: recipeTickKeys(nodes, w),
    combinable: nodes.filter((n) => n.tickWith !== undefined || n.splitInto !== undefined).length
  }
}
