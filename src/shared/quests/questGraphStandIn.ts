// shared/quests/questGraphStandIn.ts - where a planned quest's own tree stands in for another quest's step
// (questGraph.ts walks the plan; split out of it at the file and complexity ceilings). Pure.
//
// A quest page often writes a sub-quest out again inside its own steps. With both quests planned, the plan drew
// that sub-quest twice (owner 2026-12-09, the Monk Epic 4/41: its page copies the Lost Circle sub-quest and names
// both pipes "A Metal Pipe"; the Lost Circle page names them as the item pages do, "Metal Pipe" (Fi, an iksar
// betrayer) and "A Metal Pipe" (Zan, a drolvarg pawbuster), two Lore items. The plan showed "Kill an iksar
// betrayer for A Metal Pipe (Fi)" beside "Loot Metal Pipe from an iksar betrayer", each pipe asked twice).
// One path, the planned sub-quest's own: its page is the one that names its pieces.

import type { QuestGraphNode } from './questGraphTypes'
import type { QuestItemIndex, QuestItemInfo, QuestItemNeed } from './types'
import { questTreeNodes } from './questFinalReward'
import { addBoxItems, itemKey, rootKey, type TEdge, type TNode } from './questTemplate'

/** Of a quest's roots (an armour set has one per piece), the one yielding `item`, else the first. */
export function pieceOf(root: TNode, item: string | undefined): TNode {
  if (item === undefined) return root
  const want = item.toLowerCase()
  return [root, ...(root.alsoRoots ?? [])].find((r) => r.item?.toLowerCase() === want) ?? root
}

/**
 * The step of planned quest `root` a quest box for `item` stands for: the last step giving it, else the step on the way
 * that does (Duster Models takes the Daily Log Jogl Doobraugh gives halfway through Series C Black Boxes, never the last
 * talk of that quest: 2026-12-16), else the first root.
 */
export const boxStandsFor = (root: TNode, item: string | undefined): TNode => (item === undefined ? root : (giving(root, item) ?? root))

/** An item as two pages spell it: the Sleepers Key is the Sleeper's Key. */
export const standInName = (s: string): string => s.toLowerCase().replace(/['`]/g, '')
const folded = (s: string | undefined): string | undefined => (s === undefined ? undefined : standInName(s))

/** The step of a quest's tree that gives `item`, a last step before one on the way; undefined when none is written. */
function giving(root: TNode, item: string): TNode | undefined {
  const is = (t: TNode): boolean => folded(t.item) === folded(item)
  return [root, ...(root.alsoRoots ?? [])].find(is) ?? questTreeNodes(root).filter((t) => t.stepId !== undefined && t.kind !== 'quest' && is(t)).at(-1)
}

/** A quest's box met again, asked for another of its rewards: one box giving both. One that is only to do first (its item
 *  names it, no step takes it) gives way. */
export function boxWith(box: TNode, t: TNode): TNode {
  if (box === t || t.prereq === true) return box
  if (box.prereq === true) return t
  const both = { ...box }
  addBoxItems(both, t)
  return both
}

/** What an edge to a quest's box takes: its one item, unless it is an order. */
export const boxTakes = (e: TEdge): QuestItemNeed[] => (e.n > 0 && e.t.item !== undefined ? [{ item: e.t.item, count: e.n }] : [])

/** What an opened quest box shows: the quest's last step, or of an armour set the piece (or pieces) the box is asked for,
 *  never the set's last one (Custom Plate Helms' Resonant Helm opened on another piece, 2026-12-16). */
export function boxRoots(root: TNode, box: TNode): TNode[] {
  const pieces = [root, ...(root.alsoRoots ?? [])]
  const asked = new Set((box.yields ?? [box.item]).map(folded))
  const hits = box.prereq === true ? [] : pieces.filter((r) => r.item !== undefined && asked.has(folded(r.item)))
  return hits.length > 0 ? hits : [root]
}

/**
 * An edge to the box of a quest that is in the plan too, one per reward it takes: each stands for the step giving that
 * reward (six pieces of a planned armour set are six of its hand-ins), and a reward no step of the planned quest gives
 * stays a thing to get (the Darkforge Breastplate: that page's steps name no hand-in for it), so the plan still asks for
 * it. `root`: the planned quest's tree.
 */
export function plannedBoxEdges(e: TEdge, root: TNode): TEdge[] {
  const item = e.t.item
  if (e.n === 0 || item === undefined) return [e]
  const takes = e.items ?? [{ item, count: e.n }]
  if (takes.length === 1 && giving(root, item) !== undefined) return [e]
  return takes.map((g, i) => {
    const key = i === 0 ? e.t.key : itemKey(g.item)
    const t: TNode = giving(root, g.item) === undefined ? { kind: 'item', key: itemKey(g.item), page: e.t.page, item: g.item, alsoKeys: i === 0 ? [e.t.key] : [], kids: [] } : { ...e.t, key, item: g.item, yields: undefined }
    return { t, n: g.count ?? 1 }
  })
}

const same = (x: string | undefined, y: string | undefined): boolean => x !== undefined && x.toLowerCase() === y?.toLowerCase()

/** The same hand-in as `copy`: the planned quest's hand-in of that item to that NPC, not the copy itself. */
const sameHandIn = (piece: TNode | undefined, copy: TNode): piece is TNode =>
  piece !== undefined && piece !== copy && piece.kind === 'hand' && same(piece.item, copy.item) && same(piece.npc, copy.npc)

/** A hand-in step inside a page's tree (not its root) that names its item and NPC. */
const copyable = (t: TNode): t is TNode & { item: string; npc: string } =>
  t.kind === 'hand' && t.item !== undefined && t.npc !== undefined && !t.key.startsWith(rootKey(''))

/** An item as two pages may write it: "Song: Jonthan's Whistling Warsong" and "Jonthan's Whistling Warsong" are one
 *  scroll (the Monk Epic's combine beside Monks of The Whistling Fist's). */
export const standInItem = (item: string): string => item.toLowerCase().replace(/^(?:song|spell):\s*/, '')

/** Two pages' steps for one item are one step unless each names its own NPC. */
const sameStandInStep = (a: TNode, b: TNode): boolean => {
  const [x, y] = [a.npc ?? a.from, b.npc ?? b.from]
  return x === undefined || y === undefined || same(x, y)
}

const noArticle = (item: string): string => item.replace(/^(?:an?|the) /, '')

/** Of a hand-in's own steps, the one a copy of an `item` step is: the one with the copy's NPC, its name written with or
 *  without an article (the Monk Epic's "A Metal Pipe (Fi)" from the iksar betrayer is The Lost Circle's "Metal Pipe", not
 *  its "A Metal Pipe", the drolvarg pawbuster's), else the one of that item naming no other NPC. */
export function standInStep<T extends { t: TNode }>(kids: readonly T[], copy: TNode, item: string): T | undefined {
  const of = kids.filter((k) => k.t.item !== undefined && noArticle(standInItem(k.t.item)) === noArticle(item))
  const npc = copy.npc ?? copy.from
  return of.find((k) => npc !== undefined && same(npc, k.t.npc ?? k.t.from)) ?? of.find((k) => standInItem(k.t.item ?? '') === item && sameStandInStep(k.t, copy))
}

/** `t` is another page's step for the node `kept` was drawn from, with steps of its own under it. */
export const otherPagesStep = (kept: TNode, t: TNode): boolean => kept !== t && kept.page !== t.page && t.kids.length > 0 && kept.kind !== 'gate' && kept.kind !== 'quest'

/** Of a step's kids, the one another quest's step `t` under the same item is (questGraph.ts `joinKids`): the same item by
 *  `standInStep`, or with no item the same thing done with the same NPC. */
export function joinedStep<T extends { t: TNode }>(kids: readonly T[], t: TNode): T | undefined {
  if (t.kind === 'gate' || t.kind === 'coin' || t.kind === 'quest') return undefined
  if (t.item !== undefined) return standInStep(kids, t, standInItem(t.item))
  const gives = (x: TNode): string => (x.gives ?? []).map((g) => standInItem(g.item)).sort().join('|')
  return kids.find((k) => k.t.item === undefined && k.t.kind === t.kind && same(k.t.npc, t.npc) && gives(k.t) === gives(t))
}

/** An item the game gives one of: Lore, No Drop or No Trade. */
export const oneOfAKind = (info: QuestItemInfo | undefined): boolean => (info?.flags ?? []).some((f) => /^(?:lore|no[ -]?(?:drop|trade))/i.test(f))

/** A thing to get that no line of its page says how to get. */
const plainAsk = (t: TNode): t is TNode & { item: string } => t.kind === 'item' && t.item !== undefined && t.kids.length === 0 && t.stepId === undefined && (t.npc ?? t.from) === undefined

export class StandIns {
  /** `<page>|<item>|<npc>` -> how many hand-ins of that item to that NPC the page's own tree makes */
  private readonly handIns = new Map<string, number>()
  /** item -> the planned quest's final step giving it */
  private givers: Map<string, TNode> | undefined

  constructor(
    private readonly inPlan: ReadonlySet<string>,
    private readonly template: (page: string) => TNode | undefined,
    private readonly items: QuestItemIndex = {},
    /** the quests whose box is open on the page: their steps are in view, so a hand-in another page copied is theirs */
    private readonly opened: () => readonly string[] = () => []
  ) {}

  /**
   * The planned quest's final hand-in a copied hand-in stands for, or undefined. Only the SAME hand-in: a step
   * inside the page's tree (never its own final hand-in: 48 rewards are shared between quests), made once on
   * that page (Trueshot's two Dwarven Wire spools are two hand-ins, not a copy), to the NPC another planned
   * quest's final hand-in goes to, for the item that root yields. Every planned quest is asked, not the reward
   * map: a quest lists its pieces as rewards too (the Monk Epic names the robe), and the map keeps the last.
   */
  rootFor(t: TNode): TNode | undefined {
    // a page's written-out steps of a planned quest (questPrereqPlace.ts `folds`): that quest's own final step
    for (const page of t.folds ?? []) {
      const root = this.inPlan.has(page) ? this.template(page) : undefined
      const piece = root && pieceOf(root, t.item)
      if (piece !== undefined && same(piece.item, t.item)) return piece
    }
    if (!copyable(t) || this.handInsOf(t.page, t.item, t.npc) !== 1) return undefined
    for (const page of [...this.inPlan, ...this.opened()]) {
      if (page === t.page) continue
      const root = this.template(page)
      const piece = root && pieceOf(root, t.item)
      if (sameHandIn(piece, t)) return piece
    }
    return undefined
  }

  /**
   * The planned quest whose final step gives a plain item another planned quest only asks for, so the item is that
   * quest's copy and not a second thing to get (owner 2026-12-16: The Lost Circle takes the Robe of the Lost Circle that
   * Monks of The Whistling Fist makes; the plan asked for two robes and doubled everything under them). Only what that
   * quest makes by combining, or an item the game gives one of (`oneOfAKind`): a Water Flask is not the one Crush the
   * Undead pays. What a quest gives on the way to its last step merges by its item key already.
   */
  giverOf(t: TNode): TNode | undefined {
    if (!plainAsk(t)) return undefined
    this.givers ??= this.giversOf()
    const giver = this.givers.get(t.item.toLowerCase())
    return giver === undefined || giver.page === t.page || this.ownKind(t.page, t.item) ? undefined : giver
  }

  /** The page's own steps get it under its longer name: "Torn Parchment (Letter to Hyrill Pon)" from Yiz Pon is the Torn
   *  Parchment the Hollow Skull Quest hands over, never the one another quest pays. */
  private ownKind(page: string, item: string): boolean {
    const root = this.template(page)
    const long = item.toLowerCase() + ' ('
    return root !== undefined && questTreeNodes(root).some((x) => x.item?.toLowerCase().startsWith(long) === true)
  }

  /** Every planned quest's last step (each piece of a set) giving such an item, the first in plan order. Not a step that
   *  hands the item over and gets it back (the Tome of Order and Discord, the Prayer Beads recharged: no new one), nor an
   *  optional one (a small chance of a Rat Shaped Ring). */
  private giversOf(): Map<string, TNode> {
    const out = new Map<string, TNode>()
    const roots = [...this.inPlan].flatMap((page) => this.template(page) ?? []).flatMap((r) => [r, ...(r.alsoRoots ?? [])])
    for (const r of roots) {
      const key = r.item?.toLowerCase()
      if (r.item === undefined || key === undefined || out.has(key) || r.optional === true || r.gives?.some((g) => same(g.item, r.item)) === true) continue
      if (r.kind === 'combine' || oneOfAKind(this.items[r.item])) out.set(key, r)
    }
    return out
  }

  private handInsOf(page: string, item: string, npc: string): number {
    const key = `${page}|${item.toLowerCase()}|${npc.toLowerCase()}`
    const known = this.handIns.get(key)
    if (known !== undefined) return known
    const seen = new Set<TNode>()
    let count = 0
    const visit = (x: TNode): void => {
      if (seen.has(x)) return
      seen.add(x)
      if (x.kind === 'hand' && same(x.item, item) && same(x.npc, npc)) count++
      for (const e of x.kids) visit(e.t)
      for (const r of x.alsoRoots ?? []) visit(r)
    }
    const root = this.template(page)
    if (root) visit(root)
    this.handIns.set(key, count)
    return count
  }
}

/** The items a planned hand-in takes: what it gives and what its own kids are. */
export function takenBy(stood: TNode): Set<string> {
  return new Set([...(stood.gives ?? []).map((g) => standInItem(g.item)), ...stood.kids.flatMap((e) => (e.t.item ? [standInItem(e.t.item)] : []))])
}

/**
 * A node's need over its parent edges, each the edge's count times that parent's need. A quest's link to a
 * planned quest ("do The Lost Circle") and that quest's copied hand-ins for its reward ask for the same
 * completions: per page, the hand-ins' sum or the links', whichever is more (Monk Epic: one Lost Circle). A link is an
 * order (a count of 0) or a step taking the quest's item, so links add up: Warrior Pike Quests' four combines each use
 * up a Geozite Tool (2026-12-16: with the Geozite Tool Quest planned too they asked for one). Plain edges and different
 * quests add up (Fiery Avenger and Torrid Corruptor each take a SoulFire). `runs`: a parent edge's ask
 * (questGraphNeeds.ts).
 */
export function parentsNeed(n: Pick<QuestGraphNode, 'parents' | 'mergedParents'>, runs: (parent: string) => number): number {
  const merged = new Map((n.mergedParents ?? []).map((m) => [m.parent, m]))
  let need = 0
  const perPage = new Map<string, { link: number; hands: number }>()
  for (const pk of n.parents) {
    const asks = runs(pk)
    const m = merged.get(pk)
    if (m === undefined) {
      need += asks
      continue
    }
    const at = perPage.get(m.page) ?? { link: 0, hands: 0 }
    if (m.via === 'quest') at.link += asks
    else at.hands += asks
    perPage.set(m.page, at)
  }
  for (const { link, hands } of perPage.values()) need += Math.max(link, hands)
  return need
}
