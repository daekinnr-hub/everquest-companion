// shared/quests/questTreeRoot.ts - a quest tree's last step: the page's own final hand-in or combine, or the turn-in to the
// giver that stands in where the page names none; an armour set's pieces. Cut out of questStepTree.ts at the file ceiling.
// Pure.

import type { QuestEntry } from '../types'
import { questGotCount } from './questStatedCount'
import { questEndsHere } from './questSwap'
import { addEdge, addQuestExtras, giverName, leafNode, markRoot, questTreeItems, rootKey, type TemplateCtx, type TNode } from './questTemplate'
import { questFinalRewards } from './questFinalReward'
import type { QuestDetail, QuestItemNeed, QuestStep } from './types'

const lower = (s: string): string => s.toLowerCase()

/** One quest's own inputs, as the root builders take them. */
export interface QuestIn {
  q: QuestEntry
  detail: QuestDetail | undefined
  ctx: TemplateCtx
  late?: boolean // the root is a step after the one yielding the reward
  endStep?: QuestStep // the root's step (questStepTree.ts `pickRoots`): one marked `end` is the last box as it stands
}

/** The step marked `end` (one with a node), and the steps without it: the root candidates. */
export function questEndSplit(all: readonly QuestStep[], drawn: (s: QuestStep) => boolean): { end: QuestStep | undefined; steps: QuestStep[] } {
  const end = all.find((s) => s.end !== undefined && drawn(s))
  return { end, steps: all.filter((s) => s !== end) }
}

/** A step marked `end` (a trial's Currently Unknown, questTrials.ts) as the tree's root: it waits (an order, no input) on
 *  the step that would have been the root, or on each piece; all marked parented. */
export function questEndAfter(end: QuestStep, before: readonly (QuestStep | undefined)[], nodes: ReadonlyMap<string, TNode>, parented: Set<string>): { pieces: QuestStep[]; rootStep: QuestStep; late: boolean } {
  const node = nodes.get(end.id)
  for (const s of before) {
    const t = s === undefined ? undefined : nodes.get(s.id)
    if (node !== undefined && t !== undefined) addEdge(node, t, 0, false)
  }
  parented.add(end.id)
  return { pieces: [], rootStep: end, late: false }
}

/** The wired tree's end (questStepTree.ts `stepTemplate`): an `end` step as it stands, else `endTree`. */
export function questTreeEnd(first: TNode, pieces: TNode[] | undefined, x: QuestIn): TNode {
  return x.endStep?.end !== undefined ? endStepRoot(first, x) : endTree(first, pieces, x)
}

/** The wired tree's end (moved from questStepTree.ts at its file ceiling): its final step (or an armour set's `pieces`), what it gives, the page's gates and coin. */
function endTree(first: TNode, pieces: TNode[] | undefined, x: QuestIn): TNode {
  const listed = (x.q.rewards ?? []).map((r) => r.name)
  const finals = pieces !== undefined ? listed : questFinalRewards(first, listed)
  const root = pieces !== undefined ? first : finalRoot(first, x, finals)
  addQuestExtras(root, x.q, x.detail)
  // Keyed by page only now the tree is wired (edges hold the node itself, not its key).
  // a turn-in the builder adds gives them in the page's order, unless some were on the way: then the last step's own
  // first (Warrior Pike Quests ends in the Legionnaire's Mancatcher, not the Militia's Pike of its first steps)
  markRoot(root, x.q, root === first || finals.length < listed.length ? finals : listed)
  if (root !== first && pieces === undefined && root.item !== undefined) root.item = root.rewards?.[0] ?? root.item
  if (pieces !== undefined) markPieces(root, pieces, x)
  return root
}

/** An `end` step's tree: the step as it stands is the last box, ending in its mark's reward, no turn-in added. */
export function endStepRoot(root: TNode, x: QuestIn): TNode {
  addQuestExtras(root, x.q, x.detail)
  return markRoot(root, x.q, root.end === undefined ? [] : [root.end.reward])
}

/** Hand-ins the page states that no node of the tree names. */
function missingHandIns(root: TNode, detail: QuestDetail | undefined): QuestItemNeed[] {
  const have = questTreeItems(root)
  return (detail?.handIns ?? []).filter((g) => !have.has(lower(g.item)))
}

/** `missing` joins `to` as kids and as what it gives. */
function addHandIns(to: TNode, missing: readonly QuestItemNeed[], x: QuestIn): void {
  if (missing.length) to.gives = [...(to.gives ?? []), ...missing]
  for (const g of missing) addEdge(to, leafNode(g.item, x.q.page, x.ctx), g.count ?? 1)
}

/**
 * The quest's final hand-in. A root that is not a hand-in yielding a reward is wrapped in the hand-in to
 * the giver; hand-ins the page states (`detail.handIns`) that no step carries join that final hand-in.
 * Found by the review: 53 step quests dropped hand-ins their own page names.
 */
export function finalRoot(root: TNode, x: QuestIn, finals: readonly string[]): TNode {
  const rewards = new Set((x.q.rewards ?? []).map((r) => lower(r.name)))
  const missing = missingHandIns(root, x.detail)
  if (x.late === true) return lateRoot(root, missing, x, finals)
  // the last hand-in that yields nothing named IS the final turn-in: it yields the reward
  if (root.kind === 'hand' && !root.item && rewards.size) root.item = finals[0]
  // a swap's quest ends at the step making its first form: no turn-in the page never states (questSwap.ts)
  const nothingLeft = !rewards.size && !missing.length
  if (questEndsHere(root, rewards) || combineEnds(root, finals, missing) || nothingLeft) {
    addHandIns(root, missing, x)
    return root
  }
  const wrap = syntheticRoot(x.q)
  addEdge(wrap, root, questGotCount(root))
  addHandIns(wrap, missing, x)
  wrap.gives ??= []
  return wrap
}

/** A quest that goes on after the step yielding its reward: it ends at the last such step, no turn-in. A last hand-in whose
 *  line names no reward gives the one the page's other steps do not (Monk Headband Quests: every headband but the purple
 *  one has its own step). */
function lateRoot(root: TNode, missing: readonly QuestItemNeed[], x: QuestIn, finals: readonly string[]): TNode {
  if (root.kind !== 'hand') return root
  if (root.item === undefined && finals.length === 1 && (x.q.rewards ?? []).length > 1) root.item = finals[0]
  addHandIns(root, missing, x)
  return root
}

/** The last step combines what the quest ends in (Armor of Ro: each piece from its mold), and the page names nothing left to hand in: the quest ends
 *  there, with no turn-in to the giver the page never states (Monks of The Whistling Fist: "Tailor the Silk, Song, Robe
 *  Pattern and Needle (to craft Robe of the Lost Circle)" drew a "Final: Brother Qwinn" after the robe, 2026-12-16). */
const combineEnds = (root: TNode, finals: readonly string[], missing: readonly QuestItemNeed[]): boolean => {
  const made = new Set((root.yields ?? [root.item ?? '']).map(lower))
  return root.kind === 'combine' && missing.length === 0 && finals.length > 0 && finals.every((f) => made.has(lower(f)))
}

/**
 * A page with several pieces (an armour set): each final step that yields a DIFFERENT reward and feeds no
 * other step is a root of its own, named by its own piece; the quest is done when every root is.
 */
export function markPieces(root: TNode, others: TNode[], x: QuestIn): void {
  const listed = new Set((x.q.rewards ?? []).map((r) => lower(r.name)))
  // a piece's step may give two of the page's rewards (bone chips or a zombie skin for one mining cap)
  const own = (t: TNode): string[] => [...new Set([t.item ?? '', ...(t.yields ?? []).filter((y) => listed.has(lower(y)))])]
  root.rewards = root.item ? own(root) : root.rewards
  root.alsoRoots = others.map((t) => {
    addQuestExtras(t, x.q, x.detail)
    // keyed by its item while it fed another step (a wrong chain of one armour piece to the next, questCameBack.ts): its ticks come along
    t.alsoKeys = [...(t.alsoKeys ?? []), t.key]
    t.key = rootKey(x.q.page) + '#' + lower(t.item ?? t.stepId ?? '')
    t.rewards = t.item ? own(t) : undefined
    return t
  })
}

/** Steps that draw no node at all (needs only): the final hand-in to the giver stands in as the root. */
export function syntheticRoot(q: QuestEntry): TNode {
  const reward = q.rewards?.[0]?.name
  return {
    kind: 'hand',
    key: rootKey(q.page),
    page: q.page,
    item: reward,
    npc: giverName(q.giver),
    kids: []
  }
}
