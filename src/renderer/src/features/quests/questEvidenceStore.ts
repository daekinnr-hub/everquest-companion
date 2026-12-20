// quests/questEvidenceStore.ts — the Quests evidence, one answer per window (efficiency review
// 2026-12-03, #5).
//
// The Quests tab, its overlay feed and the quest item warning each built the evidence from scratch on
// every loot push: the Sky reconcile, the hand-ins, the held counts, the looted map. Here it is one
// chain of module-scope slots (lib/kept.ts) over the window's shared snapshots (the loot and turn-ins
// modules, the held progress, the one count source, the sales ledger, the faction rows), so the first
// reader of a push computes and every other reader takes the same objects. Not a hook: the item
// warning asks it only when news arrives (QuestItemWatcher.tsx), outside any render.
//
// THE SAME FOLDS AS BEFORE, in the same order (useQuestEvidence.ts's header names each witness):
//   held      the Sky tab's reconcile (`heldItemsOf`, `turnInLedgerOf`: the very slots the Sky and Loot
//             tabs read), less the other hand-ins and the sales (`heldFromRows`)
//   hand-ins  the served `turnins` module, settled the way the Sky tab settles it
//   looted    the loot history
//   inventory the last export's own counts and date
//   standings the Factions rows, each standing number resolved to its /con rung word
//   points    the same rows' raw numbers (the word is an estimate: race, class, deity, illusion; 2026-12-04)
//   cons      the engine's consider ring, the newest /con of each NPC (questFactionCon.ts); a caller that
//             does not pass it (the item warning) gets the last ring a window reader passed
//   corpses   the loot history's corpse names, the newest loot from each NPC's corpse (a kill step's proof)
//   kills     the progression module's credited kills (your blow, a bound pet's), the newest per NPC, kept
//             while the kill columns stand still; a caller that does not pass the snapshot gets the last one
//   reads     the engine's `questReads` rows, each time the log showed a read item's text (owner 2026-12-05,
//             "sure tick it"); passed as it is, and like cons, absent keeps the last one passed
//   talks     the engine's `npcTalk` rows (an NPC's answer to the player's say) and `hails` rows (each NPC the
//             player hailed, owner 2026-12-08); passed as they are, absent keeps the last ones passed

import type { ConsiderSnap, CountSource, LootEvent, ProgressionSnap, ProgressState, TurnInSnap } from '@shared/types'
import type { QuestReadsSnap } from '@shared/questReads'
import type { CraftingSnap } from '@shared/crafting'
import type { NpcTalkSnap } from '@shared/npcTalk'
import type { HailsSnap } from '@shared/hails'
import type { QuestSale } from '@shared/quests/questLootLines'
import type { QuestCon, QuestEvidence, QuestKillEvidence } from '../../../../shared/quests/types'
import { questConsFrom } from '../../../../shared/quests/questFactionCon'
import { arrivedFrom, buildQuestEvidence, creditedKillsFrom, handInsFrom, heldFromRows, inventoryExportFrom, questCountKey, standingsFrom } from '../../../../shared/quests/questEvidence'
import { itemCountKey } from '../../lib/itemName'
import { kept, sameEntries, type Kept } from '../../lib/kept'
import { factionTier } from '../factions/factionTiers'
import type { FactionRowVm } from '../factions/useFactionRows'
import { heldItemsOf, itemOverridesOf, turnInLedgerOf } from '../posky/progressFolds'
import { heldWhereIndex } from '../../../../shared/outputs/heldWhere'

/** Everything the evidence is built from: the window's shared snapshots, as the hooks hand them out. */
export interface QuestEvidenceInputs {
  loot: readonly LootEvent[]
  progress: ProgressState | null
  countSource: CountSource
  turnIns: TurnInSnap | null
  sales: readonly QuestSale[]
  factionRows: readonly FactionRowVm[] | null
  /** the consider ring; undefined keeps the last one passed */
  cons?: ConsiderSnap | null
  /** the `questReads` rows; undefined keeps the last ones passed */
  reads?: QuestReadsSnap | null
  /** the `npcTalk` rows; undefined keeps the last ones passed */
  talks?: NpcTalkSnap | null
  /** the `hails` rows; undefined keeps the last ones passed */
  hails?: HailsSnap | null
  /** the progression snapshot (its credited-kill columns); undefined keeps the last one passed */
  progression?: ProgressionSnap | null
  /** the crafting module (bought and made after the export count, 2026-12-06); undefined keeps the last one passed */
  crafting?: CraftingSnap | null
}

let lastCrafting: CraftingSnap | null = null

const NO_ROWS: readonly FactionRowVm[] = []

const SLOT = {
  handIns: { last: null } as Kept<ReturnType<typeof handInsFrom>>,
  held: { last: null } as Kept<ReturnType<typeof heldFromRows>>,
  inventory: { last: null } as Kept<ReturnType<typeof inventoryExportFrom>>,
  standings: { last: null } as Kept<Record<string, string>>,
  points: { last: null } as Kept<Record<string, number>>,
  cons: { last: null } as Kept<Record<string, QuestCon>>,
  kills: { last: null } as Kept<Record<string, QuestKillEvidence>>,
  arrived: { last: null } as Kept<Record<string, number>>,
  evidence: { last: null } as Kept<QuestEvidence>
}

/** The standings the evidence carries, from the Factions rows (kept on the rows' identity, then by content: the rows
 *  are new whenever the recent moves age, and the evidence is worth rebuilding only when a standing moved). */
export function questStandingsOf(rows: readonly FactionRowVm[] | null): Record<string, string> {
  return kept(SLOT.standings, [rows], () => sameEntries(SLOT.standings, standingsFrom((rows ?? NO_ROWS).map((r) => ({ name: r.name, tier: factionTier(r.standing) })))))
}

/** The raw points per faction (`factionNameKey`), from the same rows (kept the same way). */
function questPointsOf(rows: readonly FactionRowVm[] | null): Record<string, number> {
  return kept(SLOT.points, [rows], () => sameEntries(SLOT.points, Object.fromEntries((rows ?? NO_ROWS).map((r) => [r.key, r.standing]))))
}

let lastRing: ConsiderSnap | null = null

/** The newest /con per NPC from the consider ring (kept on the ring's identity). */
function questConsOf(ring: ConsiderSnap | null | undefined): Record<string, QuestCon> {
  if (ring !== undefined) lastRing = ring
  const r = lastRing
  return kept(SLOT.cons, [r], () => questConsFrom(r ?? []))
}

let lastReads: QuestReadsSnap | null = null

/** The `questReads` rows a window reader last passed (the item warning passes none). */
function questReadsOf(rows: QuestReadsSnap | null | undefined): QuestReadsSnap | null {
  if (rows !== undefined) lastReads = rows
  return lastReads
}

let lastTalks: NpcTalkSnap | null = null

/** The `npcTalk` rows a window reader last passed (the item warning passes none). */
function questTalksOf(rows: NpcTalkSnap | null | undefined): NpcTalkSnap | null {
  if (rows !== undefined) lastTalks = rows
  return lastTalks
}

let lastHails: HailsSnap | null = null

/** The `hails` rows a window reader last passed (the item warning passes none). */
function questHailsOf(rows: HailsSnap | null | undefined): HailsSnap | null {
  if (rows !== undefined) lastHails = rows
  return lastHails
}

let lastProgression: ProgressionSnap | null = null

/** The newest credited kill per NPC (kept while the kill columns stand still: a clock tick copies the
 *  snapshot but not its columns, shared/progressionSettle.ts `withLogClock`). */
function questKillsOf(prog: ProgressionSnap | null | undefined): Record<string, QuestKillEvidence> {
  if (prog !== undefined) lastProgression = prog
  const p = lastProgression
  return kept(SLOT.kills, [p?.killTs, p?.killCredit, p?.killName, p?.killNames], () => (p === null ? {} : creditedKillsFrom(p)))
}

/** The evidence as it stands for these inputs; empty-shaped (never null) while the modules load. */
export function questEvidenceOf(x: QuestEvidenceInputs): QuestEvidence {
  const { progress, countSource, sales } = x
  // the loot module's snapshot is never mutated: the reconcile's folds read it as their own type
  const lootHistory = x.loot as LootEvent[]
  const ledger = turnInLedgerOf(progress, x.turnIns)
  if (x.progression !== undefined) lastProgression = x.progression
  if (x.crafting !== undefined) lastCrafting = x.crafting
  const { inventoryRows } = heldItemsOf({
    lootHistory,
    progress,
    countSource,
    turnIns: ledger.turnIns,
    detectedTurnIns: ledger.detected,
    trades: ledger.trades,
    overrides: itemOverridesOf(progress),
    acquired: { crafting: lastCrafting, arrivals: lastProgression }
  })
  const trades = ledger.trades
  const inventoryInfo = progress?.inventorySource
  // `log` and `handins` never read the dump, so a count under them is the loot history's; `inventory`
  // reads it alone (the default since 2026-12-06).
  const readsDump = countSource === 'inventory' ? 'only' : countSource !== 'log' && countSource !== 'handins'
  const dumpAt = inventoryInfo?.generatedAt
  const handIns = kept(SLOT.handIns, [trades], () => handInsFrom(trades, itemCountKey))
  const held = kept(SLOT.held, [inventoryRows, readsDump, handIns, countSource, dumpAt, sales], () =>
    heldFromRows(inventoryRows, readsDump, { handIns, itemKey: itemCountKey, fold: questCountKey, counted: countSource === 'handins', sales, ...(dumpAt === undefined ? {} : { dumpAt }) })
  )
  const storages = progress?.inventoryStorages
  const inventory = kept(SLOT.inventory, [inventoryRows, inventoryInfo, readsDump, storages], () => {
    const inv = inventoryExportFrom(inventoryRows, inventoryInfo, readsDump, questCountKey)
    // where the copies are, per storage (owner 2026-12-07: "can we say on hover where they are please?")
    return inv === undefined || storages === undefined ? inv : { ...inv, where: heldWhereIndex(storages, questCountKey) }
  })
  const standings = questStandingsOf(x.factionRows)
  const standingPoints = questPointsOf(x.factionRows)
  const cons = questConsOf(x.cons)
  const kills = questKillsOf(x.progression)
  const p = lastProgression
  const arrived = kept(SLOT.arrived, [p?.gotTs, p?.gotItem, p?.gotVia, p?.gotCount, lastCrafting], () => arrivedFrom(lastCrafting, p, questCountKey))
  const reads = questReadsOf(x.reads)
  const talks = questTalksOf(x.talks)
  const hails = questHailsOf(x.hails)
  return kept(SLOT.evidence, [held, trades, handIns, lootHistory, arrived, standings, inventory, standingPoints, cons, kills, reads, talks, hails], () =>
    buildQuestEvidence({
      held: held.held,
      heldFrom: held.heldFrom,
      turnIns: trades,
      handIns,
      loot: lootHistory,
      arrived,
      standings,
      standingPoints,
      cons,
      kills,
      // the tab's evidence is filed under its own key: the wiki's and the game's spellings join
      itemKey: questCountKey,
      ...(inventory === undefined ? {} : { inventory }),
      ...(reads === null ? {} : { reads }),
      ...(talks === null ? {} : { talks }),
      ...(hails === null ? {} : { hails })
    })
  )
}
