// shared/quests/questGraphReuse.ts — may a built graph stand for new evidence? (efficiency review
// 2026-12-03, #5: "skip the rebuild when the plan items' counts did not move").
//
// The evidence is rebuilt on every loot push (the looted map and the held counts are new objects), but
// a graph reads only a sliver of it: the held count, the witness and the newest loot of each node's own
// item and yields (questState.ts `heldCount`, `heldVerdict`), each kill node's NPC's newest credited kill
// and corpse loot (`killVerdict`), the hand-ins and the standings (`handInVerdict`,
// `gateVerdict`, the lines' standing words). The node set itself never reads the evidence (the walk
// runs before the states). So a graph built from evidence A is the graph evidence B would build when
// B agrees with A on that sliver: a loot of an item no node takes moves nothing on the plan.
//
// THE HAND-INS, READS, STANDINGS, POINTS AND CONS ARE COMPARED BY IDENTITY: the caller keeps them stable while
// their sources do not move (quests/questEvidenceStore.ts; the reads are the `questReads` module's snapshot). PURE.

import type { QuestGraph } from './questGraphTypes'
import { mobKey } from '../mobKey'
import type { QuestCorpseEvidence, QuestEvidence, QuestKillEvidence, QuestLootEvidence } from './types'

/** What a built graph read of its evidence, to compare new evidence against. */
export interface GraphEvidenceRead {
  handIns: QuestEvidence['handIns']
  /** the log's reads of item texts (`readVerdict`), by identity */
  reads: QuestEvidence['reads']
  /** the NPCs' answers to the player (`talkVerdict`), by identity */
  talks: QuestEvidence['talks']
  /** the NPCs the player hailed (`talkVerdict`), by identity */
  hails: QuestEvidence['hails']
  standings: QuestEvidence['standings']
  /** the raw points and the /con ring a gate reads (`gateVerdict`, 2026-12-04), by identity */
  standingPoints: QuestEvidence['standingPoints']
  cons: QuestEvidence['cons']
  /** where the copies are (questAway.ts reads it: on you or in the bank), by identity: the store keeps it while the
   *  storages do not move, and a copy moved from the bank to the bags leaves the held count as it was */
  where: NonNullable<QuestEvidence['inventory']>['where']
  /** every counting key a node's item or yield carries */
  keys: string[]
  held: (number | undefined)[]
  from: (string | undefined)[]
  looted: (QuestLootEvidence | undefined)[]
  /** each key's newest arrival by a road other than loot (questState.ts `receivedAt` reads it with `looted`) */
  arrived: (number | undefined)[]
  /** every kill node's NPC (`mobKey`), its newest loot from its corpse and its newest credited kill */
  npcs: string[]
  corpses: (QuestCorpseEvidence | undefined)[]
  kills: (QuestKillEvidence | undefined)[]
}

/** The counting keys of every node's item and yields: all the graph reads of the per-item maps. */
export function graphItemKeys(g: QuestGraph, countKey: (name: string) => string): string[] {
  const keys = new Set<string>()
  for (const n of g.nodes) {
    if (n.item) keys.add(countKey(n.item))
    for (const y of n.yields ?? []) keys.add(countKey(y))
    // a trial's end step reads the receipts of its reward
    if (n.end !== undefined) keys.add(countKey(n.end.reward))
  }
  return [...keys]
}

/** The NPC keys of every kill node: all the graph reads of the corpse and kill maps (questState.ts `killVerdict`). */
export function graphKillNpcs(g: QuestGraph): string[] {
  const keys = new Set<string>()
  for (const n of g.nodes) if (n.kind === 'kill' && n.npc) keys.add(mobKey(n.npc))
  return [...keys]
}

export function graphEvidenceRead(g: QuestGraph, ev: QuestEvidence, countKey: (name: string) => string): GraphEvidenceRead {
  // the ways not shown are read too: how far each is, and which is shown (questOtherWays.ts)
  const keys = graphItemKeys(g.full ?? g, countKey)
  const npcs = graphKillNpcs(g.full ?? g)
  return {
    handIns: ev.handIns,
    reads: ev.reads,
    talks: ev.talks,
    hails: ev.hails,
    standings: ev.standings,
    standingPoints: ev.standingPoints,
    cons: ev.cons,
    where: ev.inventory?.where,
    keys,
    held: keys.map((k) => ev.held[k]),
    from: keys.map((k) => ev.heldFrom?.[k]),
    looted: keys.map((k) => ev.looted[k]),
    arrived: keys.map((k) => ev.arrived?.[k]),
    npcs,
    corpses: npcs.map((k) => ev.corpses?.[k]),
    kills: npcs.map((k) => ev.kills?.[k])
  }
}

function sameLoot(a: QuestLootEvidence | undefined, b: QuestLootEvidence | undefined): boolean {
  if (a === undefined || b === undefined) return a === b
  return a.ts === b.ts && a.source === b.source && a.zone === b.zone && a.count === b.count
}

function sameCorpse(a: QuestCorpseEvidence | undefined, b: QuestCorpseEvidence | undefined): boolean {
  if (a === undefined || b === undefined) return a === b
  return a.ts === b.ts && a.npc === b.npc && a.item === b.item && a.zone === b.zone
}

function sameKill(a: QuestKillEvidence | undefined, b: QuestKillEvidence | undefined): boolean {
  if (a === undefined || b === undefined) return a === b
  return a.ts === b.ts && a.npc === b.npc && a.pet === b.pet
}

/** True when `ev` agrees with what the graph read: building again from it would give the same graph. */
export function sameGraphEvidence(read: GraphEvidenceRead, ev: QuestEvidence): boolean {
  if (read.handIns !== ev.handIns || read.reads !== ev.reads || read.talks !== ev.talks || read.hails !== ev.hails || read.standings !== ev.standings || read.standingPoints !== ev.standingPoints || read.cons !== ev.cons || read.where !== ev.inventory?.where) return false
  if (!read.npcs.every((k, i) => sameCorpse(ev.corpses?.[k], read.corpses[i]) && sameKill(ev.kills?.[k], read.kills[i]))) return false
  return read.keys.every((k, i) => ev.held[k] === read.held[i] && ev.heldFrom?.[k] === read.from[i] && sameLoot(ev.looted[k], read.looted[i]) && ev.arrived?.[k] === read.arrived[i])
}
