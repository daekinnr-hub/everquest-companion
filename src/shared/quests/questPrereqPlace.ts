// shared/quests/questPrereqPlace.ts - where a quest the page says to do first stands in the graph (owner 2026-12-16, the
// Monk Epic: "the short and long and checklist are all being duplicated ... Replace the dropped purple headband quest with
// the monk headband quest"). Pure; questStepTree.ts applies it to the finished tree.
//
// The page's checklist says "Obtain Purple Headband via quests" and its walkthrough "Monk Headband Quests to obtain Purple
// Headband": one piece of work. The quest used to hang on the final hand-in as a box of its own beside the steps it equals.
// It stands ONCE, where what it gives is used:
//   1. The quest is already a box in the tree (its reward's only way in, `leafNode`): that box, no second edge.
//   2. The tree takes an item the quest gives and does not say how to make it (a plain "get X"): that item IS the quest's
//      box. A mob that drops it too is the other way (`questOtherWayLine`), never lost.
//   3. The tree writes the quest's steps out (the step yielding the item has its own line): the steps stay, and that step
//      carries the quest's name and link (`folds`). With several such steps, the one whose line names the quest; none or
//      several do, and nothing is guessed.
//   4. Nothing in the tree uses what it gives: it stays before the final step, as an order (a count of 0: "do it first" is
//      one completion however many quests ask it, never a copy of its reward).
// TICKS NEVER MOVE: the node keeps its meaning and reads the ticks of the box or item it took in (`alsoKeys`).

import type { QuestEntry } from '../types'
import { questTreeNodes } from './questFinalReward'
import { addEdge, questKey, type TemplateCtx, type TNode } from './questTemplate'
import type { QuestDetail } from './types'

const lower = (s: string): string => s.toLowerCase()

/** A plain thing to get: no steps under it, whatever line names it. */
const bareItem = (t: TNode): boolean => t.kind === 'item' && t.kids.length === 0

const yieldsAny = (t: TNode, items: ReadonlySet<string>): boolean => [t.item, ...(t.yields ?? [])].some((i) => i !== undefined && items.has(lower(i)))

/** The item's node becomes the quest's box, in its place; its old key's ticks are the box's too. */
function becomeQuest(t: TNode, page: string): void {
  t.alsoKeys = [...(t.alsoKeys ?? []), t.key]
  t.kind = 'quest'
  t.key = questKey(page)
  t.quest = page
  delete t.how
  delete t.from
  delete t.zone
}

/** The written step that is the whole of quest `page`: the only step giving what it gives, else the one naming it. */
function writtenOut(hits: readonly TNode[], page: string): TNode | undefined {
  const written = hits.filter((t) => !bareItem(t))
  if (hits.length === 1) return written[0]
  const named = written.filter((t) => lower(t.text ?? '').includes(lower(page)))
  return named.length === 1 ? named[0] : undefined
}

/** What a quest's steps hand the player for a hand-in, a talk or a combine: a page may list no Rewards (The Lottery
 *  Ticket gives the Highkeep Royal Suite the Princess Lenya quest hands on). A kill's loot is anyone's. */
export function questGivenItems(detail: QuestDetail | undefined): string[] {
  return (detail?.steps ?? []).flatMap((s) => (s.kind === 'give' || s.kind === 'talk' || s.kind === 'craft' ? (s.receives ?? []) : []))
}

/** The tree's steps and items that stand for quest `page`: those giving what it gives (its listed rewards, else what its
 *  steps hand out), less the quest's own last steps, other quests' boxes and the page's quicker way. */
function standsFor(page: string, nodes: readonly TNode[], roots: readonly TNode[], ctx: TemplateCtx): TNode[] {
  const listed = (ctx.catalog(page)?.rewards ?? []).map((r) => r.name)
  const rewards = new Set((listed.length > 0 ? listed : (ctx.gives?.(page) ?? [])).map(lower))
  return nodes.filter((t) => !roots.includes(t) && t.kind !== 'quest' && t.shortcut !== true && yieldsAny(t, rewards))
}

/** Puts every quest the page says to do first where its reward is used (THE RULE above). */
export function placePrereqs(root: TNode, q: QuestEntry, detail: QuestDetail | undefined, ctx: TemplateCtx): void {
  const roots = [root, ...(root.alsoRoots ?? [])]
  for (const page of detail?.prereqQuests ?? []) {
    const nodes = questTreeNodes(root)
    if (page === q.page || nodes.some((t) => t.kind === 'quest' && t.quest === page)) continue
    const hits = standsFor(page, nodes, roots, ctx)
    const written = writtenOut(hits, page)
    if (written !== undefined) foldInto(written, page)
    else if (hits.length === 1) becomeQuest(hits[0], page)
    else {
      const box: TNode = { kind: 'quest', key: questKey(page), page: q.page, quest: page, prereq: true, kids: [] }
      for (const r of roots) addEdge(r, box, 0, false)
    }
  }
}

/** The step is the whole of quest `page`: it carries its name, and the ticks of the box it no longer has. */
function foldInto(t: TNode, page: string): void {
  t.folds = [...(t.folds ?? []), page]
  t.alsoKeys = [...(t.alsoKeys ?? []), questKey(page)]
}
