// shared/quests/questProse.ts — page lines that are not steps of their own (pure). Found by the review
// (2026-12-02): 291 "other" nodes, 136 of them prose; on 22 quests the first Next tile was a line like
// "Note: If you are in a group...".
//
// A "Note:" line draws no node: its text rides on the next step (the panel shows it). A travel line
// that names an NPC ("Go to Merko in West Freeport") draws no node either: it lends its zone to the
// next step, and its NPC to a next step that talks to or hands to someone. Its text rides along too, and
// so do the line's own note and danger (2026-12-15: Magic Elixir for the Warriors' "If Megan O`Reilly is not
// there, wait for her return" and Escort the Cargo Clockwork's ambush note were on no node). A line that only
// needs items ("Obtain Pearl of Odus") draws no node either: its note and danger go on each item's node
// (`questLendMarks`).

import { hasWordMarks, joinWordMarks, type QuestWordMarks } from './questStepRole'
import type { TNode } from './questTemplate'
import type { QuestStep } from './types'

const NOTE = /^\s*(note|tip|hint)\b\s*[:.-]/i

const NPC_KINDS = new Set<QuestStep['kind']>(['talk', 'give'])

/** A line that only tells, never asks for anything. */
function isNote(s: QuestStep): boolean {
  return NOTE.test(s.text) && !s.gives?.length && !s.receives?.length && !s.needs?.length && !s.gate
}

/** A "go to X" line naming its NPC. */
function isLendingTravel(s: QuestStep): boolean {
  return s.kind === 'travel' && !!s.npc && !s.gives?.length && !s.receives?.length && !s.needs?.length
}

/** A step with a travel line's zone, and its NPC when the step talks or hands to someone. */
function withLend(s: QuestStep, lend: Pick<QuestStep, 'zone' | 'npc'>): QuestStep {
  const npc = s.npc ?? (NPC_KINDS.has(s.kind) ? lend.npc : undefined)
  const zone = s.zone ?? lend.zone
  return { ...s, ...(npc === undefined ? {} : { npc }), ...(zone === undefined ? {} : { zone }) }
}

export interface FoldedSteps {
  steps: QuestStep[]
  /** step id -> the folded lines that came before it (or after the last step) */
  notes: Map<string, string[]>
}

/** A step with the folded lines' note and danger said before its own. */
const withMarks = (s: QuestStep, before: QuestWordMarks): QuestStep => (hasWordMarks(before) ? { ...s, ...joinWordMarks(before, s) } : s)

/** The steps that draw nodes, with notes and travel lines folded into the step after them. */
export function foldProse(steps: readonly QuestStep[]): FoldedSteps {
  const out: QuestStep[] = []
  const notes = new Map<string, string[]>()
  let held: string[] = []
  let marks: QuestWordMarks = {}
  let lend: Pick<QuestStep, 'zone' | 'npc'> = {}
  for (const s of steps) {
    if (isNote(s) || isLendingTravel(s)) {
      held.push(s.text)
      marks = joinWordMarks(marks, s)
      if (isLendingTravel(s)) lend = { zone: s.zone, npc: s.npc }
      continue
    }
    out.push(withMarks(withLend(s, lend), marks))
    if (held.length) notes.set(s.id, held)
    held = []
    marks = {}
    lend = {}
  }
  const at = out.length - 1
  if (at >= 0) {
    if (held.length) notes.set(out[at].id, [...(notes.get(out[at].id) ?? []), ...held])
    // after the last step: said after its own
    if (hasWordMarks(marks)) out[at] = { ...out[at], ...joinWordMarks(out[at], marks) }
  }
  return { steps: out, notes }
}

/** What `questLendMarks` reads of a wired step tree (questStepTree.ts). */
export interface QuestLendTree {
  readonly steps: readonly QuestStep[]
  readonly nodes: ReadonlyMap<string, TNode>
  /** the item leaves, by lower-cased item */
  readonly leaves: ReadonlyMap<string, TNode>
  /** a step with a node that is no faction gate */
  readonly drawn: (s: QuestStep) => boolean
}

/**
 * A needs-only step's note and danger ("Obtain Pearl of Odus": "They are guarded by level 8 a sand shark.") on the
 * node of each item it needs, as the step lends that item its zone and NPC: the item's leaf, else the drawn step that
 * makes it (the latest before it, else any). Every such step's, each fact once (2026-12-15: 67 notes and 6 dangers on
 * 30 quests were on no node, so neither view of the tab said them). Several lines lending to one node say whose words
 * they are (Tarton's Wheel: ten "Get the X rod" lines, one Rod node). Run once the tree is wired, when the leaves exist.
 */
export function questLendMarks(t: QuestLendTree): void {
  const lent = new Map<TNode, QuestStep[]>()
  for (const s of t.steps) {
    if (t.nodes.has(s.id) || !hasWordMarks(s)) continue
    for (const need of s.needs ?? []) {
      const n = t.leaves.get(need.item.toLowerCase()) ?? madeBy(t, need.item, s)
      if (n !== undefined) lent.set(n, [...new Set([...(lent.get(n) ?? []), s])])
    }
  }
  for (const [n, from] of lent) for (const s of from) Object.assign(n, joinWordMarks(n, from.length > 1 ? whoseMarks(s) : s))
}

/** The node of the drawn step that makes `item` for `s`: the latest before it, else any. */
function madeBy(t: QuestLendTree, item: string, s: QuestStep): TNode | undefined {
  const makes = t.steps.filter((x) => x !== s && t.drawn(x) && (x.receives ?? []).some((r) => r.toLowerCase() === item.toLowerCase()))
  const made = [...makes].reverse().find((x) => x.order < s.order) ?? makes[0]
  return made === undefined ? undefined : t.nodes.get(made.id)
}

/** A step's note and danger, each led by its own line ("Get the Fana rod: Underwater on the top floor ..."). */
function whoseMarks(s: QuestStep): QuestWordMarks {
  const line = s.text.replace(/[.!?…:;,\s]+$/u, '')
  const whose = (words: string | undefined): string | undefined => (words === undefined || words === '' ? words : `${line}: ${words}`)
  return { note: whose(s.note), warn: whose(s.warn) }
}
