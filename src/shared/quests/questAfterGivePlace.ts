// shared/quests/questAfterGivePlace.ts — WHERE A HAND-IN'S FOLLOW-UP TALK SITS IN THE STEP TREE (owner, 2026-12-08, on the
// Shaman Epic's Tiny Gem hand-in to Bondl Felligan marked Done: "i feel like this needs to be a 2nd step. turn in, and then
// the messages"). The follow-up steps come from questSayChain.ts `questStepsWithAfterGives`; questStepTree.ts calls these
// once its nodes exist (`questAfterNodes`) and once the tree is wired (`questPlaceAfters`). Pure apart from the nodes.

import { addEdge, type TNode } from './questTemplate'
import { questContainerBack, questContainerKept } from './questSameItem'
import { questAfterGiveId, type QuestAfterGive } from './questSayChain'
import type { QuestStep } from './types'

/** `to` is `from` or under it: an edge from `to` down to `from` would close a loop. */
export function reaches(from: TNode, to: TNode): boolean {
  const seen = new Set<TNode>()
  const walk = (t: TNode): boolean => {
    if (t === to) return true
    if (seen.has(t)) return false
    seen.add(t)
    return t.kids.some((e) => walk(e.t))
  }
  return walk(from)
}

/** Each follow-up node gets its say lines in order and the walkthrough's lead-in; it is never a loose step (`parented`). */
export function questAfterNodes(afters: ReadonlyMap<string, QuestAfterGive>, nodes: ReadonlyMap<string, TNode>, parented: Set<string>): void {
  for (const [id, f] of afters) {
    const n = nodes.get(id)
    if (n === undefined) continue
    n.sayChain = f.says
    if (f.lead !== undefined) n.afterLead = f.lead
    // a timed run's "DON'T follow" lines and, on its first talk, how long the run takes (questSayChain.ts `withRun`)
    if (f.warns !== undefined) n.pageWarns = [...new Set([...(n.pageWarns ?? []), ...f.warns])]
    if (f.takes !== undefined) n.waitRun = f.takes
    parented.add(id)
  }
}

/** `p` waits on the follow-up `s` instead of, or beside, the hand-in. An order edge moves to `s`, unless `p` already
 *  waits on `s` another way (no second copy of it: Shaman Epic's "Talk to Abe the Abandoned" read ×2). */
function waitOnAfter(p: TNode, s: TNode, hand: TNode, takes: (p: TNode, hand: TNode) => boolean): void {
  if (p === s || reaches(s, p)) return
  const at = p.kids.findIndex((e) => e.t === hand)
  if (at < 0 || takes(p, hand)) {
    addEdge(p, s, 0, false)
    return
  }
  const [edge] = p.kids.splice(at, 1)
  if (!reaches(p, s)) p.kids.splice(at, 0, { t: s, n: edge.n })
}

/** `step` (the node waiting's own step) hands over or needs an item `hand` yields: its edge to `hand` is that item, not
 *  an order. A node of no step of this quest is taken to take it, as before. */
export function questStepTakes(step: QuestStep | undefined, hand: TNode): boolean {
  const items = new Set([hand.item, ...(hand.yields ?? [])].flatMap((i) => (i === undefined ? [] : [i.toLowerCase()])))
  if (items.size === 0) return false
  if (step === undefined) return true
  return [...(step.gives ?? []), ...(step.needs ?? [])].some((g) => items.has(g.item.toLowerCase()))
}

/** The step tree as the placing reads it: a node's parents, and the quest step a node stands for. */
export interface QuestAfterTree {
  parentsOf: (t: TNode) => TNode[]
  stepOf: (t: TNode) => QuestStep | undefined
}

/**
 * A hand-in's follow-up talk comes right after the hand-in: it waits on the hand-in, and what waited on the hand-in waits
 * on it. Where that wait is an order (the hand-in yields nothing, or the step waiting does not take its item:
 * `questStepTakes`), the follow-up takes its place; a step taking its item keeps that edge and the follow-up joins it as
 * an order (a count of 0). The follow-up's own edge down to the hand-in is then an order too: one turn-in, one copy
 * (Necromancer Epic's Symbol of the Serpent, Monk Epic's Eye of Kaiaren read ×2). Under the root when the hand-in is the
 * root.
 */
export function questPlaceAfters(afters: ReadonlyMap<string, QuestAfterGive>, nodes: ReadonlyMap<string, TNode>, root: TNode, tree: QuestAfterTree): void {
  const mark = questAfterGiveId('').length
  const takes = (p: TNode, hand: TNode): boolean => questStepTakes(tree.stepOf(p), hand)
  for (const [id, f] of afters) {
    const s = nodes.get(id)
    // after the hand-in, or after the timed run's talk before it
    const hand = nodes.get(f.prev ?? id.slice(0, -mark))
    if (s === undefined || hand === undefined || s === hand) continue
    const parents = hand === root ? [] : tree.parentsOf(hand)
    for (const p of parents) waitOnAfter(p, s, hand, takes)
    // one turn-in gives one copy: where a parent already takes it, the talk only comes after it (an order, a count of 0)
    if (!reaches(hand, s)) addEdge(s, hand, parents.some((p) => takes(p, hand)) ? 0 : 1, false)
    if (parents.length === 0 && !reaches(root, s)) addEdge(root, s, 0, false)
  }
}

/** Step `s` (node `node`) takes a container a combine gave back (questSameItem.ts `questContainerBack`): it comes after
 *  that combine, as an order (the completed booklet); the copy is still the container's maker's. */
export function questAfterContainerCombines(steps: readonly QuestStep[], s: QuestStep, node: TNode, nodes: ReadonlyMap<string, TNode>): void {
  for (const g of [...(s.gives ?? []), ...(s.needs ?? [])]) {
    const box = questContainerKept(steps, g.item, s) ? undefined : questContainerBack(steps, g.item, s)
    const n = box === undefined ? undefined : nodes.get(box.id)
    if (n !== undefined && n !== node && !reaches(n, node)) addEdge(node, n, 0, false)
  }
}
