// shared/quests/questReady.ts — what an open step still lacks, and a plan's open steps as one flat
// list with their marks (plan D30's quest overlay reads these: "have a ready (like if there is a gold
// or faction or item needed it won't show it if you don't have that thing)"). Pure; the tab's graph
// and evidence feed it, so the overlay and the tab never disagree.
//
// A step lacks, for each kid not yet done / held / met:
//   item      an item kid not held at its count, or the earlier step that yields it not done
//   standing  a gate kid whose standing is not reached (`unknown` when there is no dump row)
//   coin      a coin kid: the log and the exports cannot show coin, so it is always `unknown`
//   step      a sub-quest to do first
//   spawn     the step that spawns the step's NPC, not done (questSpawn.ts): "Spawn first: give Miragul's
//             Phylactery to Lich of Miragul (spawns Miragul)", a kid or a step further down its path

import type { QuestGraph, QuestGraphNode } from './questGraphTypes'
import { graphNeeds, needState, NO_IGNORED, questNodeMarks, type QuestNodeMarks } from './questMarks'
import { questGateSure, questGateYou } from './questFactionCon'
import { questEnoughFor, questKidAsks, questNeedLeft } from './questHeld'
import { standingFor } from './questPageView'
import { questSpawnersOf, questSpawnWords } from './questSpawn'
import { questOtherWayKeys } from './questState'

export type QuestLackKind = 'item' | 'standing' | 'coin' | 'step' | 'spawn'

export interface QuestLack {
  kind: QuestLackKind
  /** "Glowing Sword Hilt 0 / 1", "Knights of Truth Warmly (you: Amiable)", "50 platinum" */
  label: string
  /** the app cannot tell (no faction dump row, coin): an overlay chooses whether that hides the step */
  unknown?: true
  /** a standing met by the export's points only (no /con yet): likely, `unknown` too */
  likely?: true
  /** a step to do first that is no item of its own (a hand-in, an action line): its verb, "Give Dark Reaver + Burning
   *  Soul of the Pious to Lord Grimrot" (the overlay's "first: ..." tag; `label` stays the node's short line) */
  first?: string
}

const SATISFIED = new Set(['done', 'held', 'met'])

/** What one kid of an open step still lacks; null when it is done, held or met (the step panel's
 *  focus block words each one, questFocus.ts). */
export function questKidLack(kid: QuestGraphNode, standings: Readonly<Record<string, string>>): QuestLack | null {
  // met by the export's points alone: likely, not confirmed (owner, 2026-12-04): an unknown the step can
  // still be done with ("Ready if: your /con ..."), never a plain met
  if (questGateSure(kid) === 'likely') return { kind: 'standing', label: questGateLabel(kid, standings), unknown: true, likely: true }
  if (SATISFIED.has(kid.state)) return null
  if (kid.kind === 'gate') {
    const mine = standingFor(standings, kid.faction)
    const st = kid.evidence?.con !== undefined ? 'unmet' : needState(kid.standing ?? '', mine, kid.faction !== undefined)
    const label = questGateLabel(kid, standings)
    return st === 'unknown' ? { kind: 'standing', label, unknown: true } : { kind: 'standing', label }
  }
  if (kid.kind === 'coin') return { kind: 'coin', label: kid.coin ?? 'coin', unknown: true }
  if (kid.kind === 'quest') return { kind: 'step', label: kid.quest ?? kid.lines[1] }
  return itemLack(kid)
}

/** An item kid's lack: its own have / need (summed over every step taking it, as its node shows: one edge's count
 *  read "Bone Chips 1 / 1" as the reason a step was not ready when two steps take one each). A step with no item
 *  of its own (a hand-in, an action line) keeps its short line as the label and carries its verb as `first`. */
function itemLack(kid: QuestGraphNode): QuestLack {
  if (kid.item === undefined) return { kind: 'item', label: kid.lines[1], ...(kid.verb === '' ? {} : { first: kid.verb }) }
  const need = questNeedLeft(kid)
  return { kind: 'item', label: `${kid.item} ${String(Math.min(kid.have, need))} / ${String(need)}` }
}

/** "Deepwater Knights Warmly (you: 760 points (≈ Warmly before race/deity))", "... (your /con: indifferent)". */
export function questGateLabel(kid: Pick<QuestGraphNode, 'faction' | 'standing' | 'evidence'>, standings: Readonly<Record<string, string>>): string {
  return `${kid.faction ?? 'Standing'} ${kid.standing ?? ''} (${questGateYou(kid.evidence, standingFor(standings, kid.faction))})`
}

/** "Spawn first" words for the open spawn steps of an NPC step (a kid or further down its path). */
export function questSpawnLacks(n: Pick<QuestGraphNode, 'spawnedBy'>, byKey: ReadonlyMap<string, QuestGraphNode>): QuestLack[] {
  return questSpawnersOf(n, byKey)
    .filter((s) => !SATISFIED.has(s.state))
    .map((s) => ({ kind: 'spawn' as const, label: questSpawnWords(s) }))
}

/** "Spawn first: give … (spawns Miragul)": the line the panel and the overlay card show for a spawn lack. */
export const questSpawnFirstLine = (label: string): string => `Spawn first: ${label}`

/** What an open step still lacks before it can be done; [] when it lacks nothing (or is done). A spawn step
 *  among its kids is its spawn lack (once), not a plain "do first". */
export function questStepLacks(
  n: Pick<QuestGraphNode, 'state' | 'kids'> & Partial<Pick<QuestGraphNode, 'spawnedBy' | 'kidCounts' | 'need' | 'needLeft'>>,
  g: Pick<QuestGraph, 'byKey'>,
  standings: Readonly<Record<string, string>>
): QuestLack[] {
  if (SATISFIED.has(n.state)) return []
  const out: QuestLack[] = []
  const spawners = new Set(n.spawnedBy ?? [])
  // another way to an item a sibling gives ("Or kill ...") is never a lack
  const other = questOtherWayKeys(n, (key) => g.byKey.get(key))
  for (const [i, k] of n.kids.entries()) {
    const kid = g.byKey.get(k)
    const enough = kid !== undefined && questEnoughFor(kid, questKidAsks(n, i))
    const lack = kid === undefined || enough || spawners.has(k) || other.has(k) ? null : questKidLack(kid, standings)
    if (lack !== null) out.push(lack)
  }
  return [...out, ...questSpawnLacks(n, g.byKey)]
}

/** Ready: nothing lacking; `strict` also counts an unknown (no dump, coin) as lacking. */
export const questStepReady = (lacks: readonly QuestLack[], strict = false): boolean => lacks.every((l) => !strict && l.unknown === true)

export interface QuestOpenStep {
  key: string
  /** the list's verb line ("Give Note + Testimony to Brother Hayle") */
  verb: string
  zone?: string
  /** quest pages the step serves */
  qs: string[]
  /** 0 = do first */
  col: number
  state: QuestGraphNode['state']
  marks: QuestNodeMarks
  lacks: QuestLack[]
}

/**
 * The open steps (todo or ready, faction gates aside: a gate shows as its step's `needs`) as one
 * flat list in "what is next" order: ready first, then do-first columns first, then by zone and verb.
 */
export function questOpenSteps(g: QuestGraph, standings: Readonly<Record<string, string>>, ignored: ReadonlySet<string> = NO_IGNORED): QuestOpenStep[] {
  const ctx = { needed: graphNeeds(g), ignored }
  return g.nodes
    .filter((n) => (n.state === 'todo' || n.state === 'ready') && n.kind !== 'gate')
    .map((n) => ({
      key: n.key,
      verb: n.verb,
      ...(n.zone === undefined ? {} : { zone: n.zone }),
      qs: n.qs,
      col: n.col,
      state: n.state,
      marks: questNodeMarks(n, g, standings, ctx),
      lacks: questStepLacks(n, g, standings)
    }))
    .sort((a, b) => Number(b.state === 'ready') - Number(a.state === 'ready') || a.col - b.col || (a.zone ?? '~').localeCompare(b.zone ?? '~') || a.verb.localeCompare(b.verb))
}
