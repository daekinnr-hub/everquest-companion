// shared/quests/questOptionalSteps.ts - the steps the quest PAGE calls optional ("OPTIONAL Find dark elf named Deep ...
// She will give it back"), left out of the graph until the player turns "Optional steps" on (owner 2026-12-16: "we need to
// have optional questlines to get an item be not shown unless someone wants to do optional questlines"). Pure.
//
// THE PAGE'S OWN WORD, never a guess: the step is marked optional in the pack AND its line says the word, or its heading
// does ("The Beginning (Optional)"). "[OPTIONAL if using Ornate Velium Pendant]" is a condition the app cannot check: it
// stays, as one of two endings does. A mark whose line lost the word (a reader's rewording) counts only where
// the page was read and says it (`READ_ON_PAGE`). Any other stays: an unclear page hides nothing, and the mark alone proves
// nothing (the Shaman Epic's first four kills wore it, and one of them is asked: questOneOf.ts).
//
// NOTHING REQUIRED GOES. A step stays when a step still drawn takes an item from it or waits on the NPC it spawns, and
// the last step of a quest always stays. A step that only passes an item on and gets it back (Deep, with Trunt's Head)
// is stepped over: what took the item from it takes it from the step before. A step the page does not call optional that
// stood only under one is hung on the next step drawn.

import type { QuestGraphNode } from './questGraphTypes'
import type { QuestLinks } from './questGraphTrim'
import type { QuestDetailIndex, QuestStep } from './types'

/** Steps whose line lost the page's word, by step id (a changed line has another id, and is drawn again). Read 2026-12-16 on
 *  the cached pages; The Sword of Nobility's last talk is marked too, and gives the bag the quest needs: not here. */
const READ_ON_PAGE: ReadonlySet<string> = new Set([
  // Bard Epic Quest: "This part of the quest is optional, and is for lore purposes only", to "What doll?"
  ...['cb6f1f43', 'fd524b1a', '44955110'],
  // Coldain Ring Quests: "Step 1 (Optional)"
  '8eca0ed3',
  // "(Optional)" after the line: Gharin's Note (evil), Hukulk's Love, Lenka's Pouch, Plaguebringer Proof
  ...['c0552ba1', '9691afc6', '14117831', 'efed2fe2', '8005041f', '34aeebea'],
  // Mechanical Net Delivery: "The first steps of this quest, in Kael, are also optional"
  ...['9d1d3bad', '6292f488', '63642a40'],
  // Moonstones Quest: "Moonstones (optional)"; Respecialization: "(Optional) Give Ostorm a 50 gold"
  ...['ecf11567', '1a355801'],
  // The Sword of Nobility: "OPTIONAL: The Notes"
  ...['40c6c5f8', '97416d7a', 'c71bef98', '69bbef3b', 'd9642bcd', '0bd404c3'],
  // Tunare Symbol Quests: "(Optional) Northern Felwithe"; Weapons Delivery: "the optional Sealed letter"
  ...['ec7bff3b', 'de75ffec', '928fe20a']
])

const WORD = /\boptional(?:ly)?\b/i
const CONDITION = /\boptional\b[^\])]*\b(?:if|unless)\b|\boptional ending\b/i
const HEADING = /\(optional\)|^\W*optional\b/i

/** The page calls this step optional, in so many words. */
export function questPageOptional(s: Pick<QuestStep, 'id' | 'text' | 'part' | 'optional'>): boolean {
  if (s.part !== undefined && HEADING.test(s.part)) return true
  return s.optional === true && (READ_ON_PAGE.has(s.id) || (WORD.test(s.text) && !CONDITION.test(s.text)))
}

const lower = (s: string): string => s.toLowerCase()

/** What a graph node's own step takes in: what it hands over, what it needs, its container. */
function takenBy(n: QuestGraphNode, step: QuestStep | undefined): Set<string> {
  return new Set([...(n.gives ?? []), ...(step?.gives ?? []), ...(step?.needs ?? [])].map((g) => lower(g.item)).concat(step?.container === undefined ? [] : [lower(step.container)]))
}

const yieldsOf = (n: QuestGraphNode): string[] => (n.yields ?? (n.item === undefined ? [] : [n.item])).map(lower)

interface Ctx {
  links: QuestLinks
  roots: ReadonlySet<string>
  stepOf: (n: QuestGraphNode) => QuestStep | undefined
  isOptional: (n: QuestGraphNode) => boolean
}

/** The kid an optional step got item `x` from before it gave it back: the Head's own kill. */
function cameFrom(o: QuestGraphNode, x: string, c: Ctx): string | undefined {
  if (!(o.gives ?? []).some((g) => lower(g.item) === x)) return undefined
  return c.links.kids(o.key).find(([k]) => {
    const kid = c.links.node(k)
    return kid !== undefined && yieldsOf(kid).includes(x)
  })?.[0]
}

/** How a step uses an optional one under it: it needs it, or takes an item that only passed through it (`from`: the step it
 *  came from), or neither. */
interface Use {
  needs?: true
  from?: string
}
const NEEDS: Use = { needs: true }

function useOf(p: QuestGraphNode, o: QuestGraphNode, c: Ctx): Use {
  if (p.spawnedBy?.includes(o.key) === true) return NEEDS
  const given = new Set([...yieldsOf(o), ...(o.gives ?? []).map((g) => lower(g.item))])
  const takes = [...takenBy(p, c.stepOf(p))].filter((x) => given.has(x))
  if (takes.length === 0) return {}
  const from = takes.map((x) => cameFrom(o, x, c))
  return from[0] !== undefined && from.every((k) => k === from[0]) ? { from: from[0] } : NEEDS
}

/** The optional steps nothing drawn needs. */
function hideable(nodes: readonly QuestGraphNode[], c: Ctx): Set<string> {
  const out = new Set(nodes.filter((n) => !c.roots.has(n.key) && c.isOptional(n)).map((n) => n.key))
  for (let more = true; more; ) {
    more = false
    for (const key of [...out]) {
      const o = c.links.node(key)
      const used = o !== undefined && c.links.parents(key).some((p) => !out.has(p) && useOf(c.links.node(p) ?? o, o, c).needs === true)
      if (used) more = out.delete(key)
    }
  }
  return out
}

/** The steps of the quests in view the page calls optional, taken off `links`: their keys. `details`: the pages' steps. */
export function questHideOptional(nodes: readonly QuestGraphNode[], links: QuestLinks, roots: ReadonlySet<string>, details: QuestDetailIndex): Set<string> {
  const stepOf = (n: QuestGraphNode): QuestStep | undefined => (n.step === undefined ? undefined : details[n.step.page]?.steps?.find((s) => s.id === n.step?.id))
  const isOptional = (n: QuestGraphNode): boolean => {
    const s = stepOf(n)
    return s !== undefined && questPageOptional(s)
  }
  const c: Ctx = { links, roots, stepOf, isOptional }
  const off = hideable(nodes.filter((n) => links.drawn(n.key)), c)
  // kids first, so what hangs on an optional step climbs past every one of them
  for (const n of [...nodes].reverse()) if (off.has(n.key)) stepOver(n, off, c)
  return off
}

/** Takes `o` off, its required steps and what it only passed on hung on what it fed. */
function stepOver(o: QuestGraphNode, off: ReadonlySet<string>, c: Ctx): void {
  const { links } = c
  const kids = links.kids(o.key)
  for (const p of links.parents(o.key)) {
    const parent = links.node(p)
    const { from } = parent === undefined || off.has(p) ? {} as Use : useOf(parent, o, c)
    const n = links.count(p, o.key)
    links.cut(p, o.key)
    if (from !== undefined) links.link(p, from, n)
    // a step the page does not call optional is still to do; a bare item only this step took is not
    for (const [k] of kids) if (k !== from && !off.has(k) && c.stepOf(links.node(k) ?? o) !== undefined) links.link(p, k, 1)
  }
  for (const [k] of kids) links.cut(o.key, k)
}
