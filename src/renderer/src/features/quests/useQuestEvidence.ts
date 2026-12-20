// quests/useQuestEvidence.ts — what the log and the dumps say, as one memoized `QuestEvidence`.
//
// NOTHING IS RECOUNTED HERE. It composes the hooks the other tabs already run:
//   held      the Plane of Sky tab's reconcile rows (`heldItemsOf`, the slots `useProgressCore` reads:
//             loot fold + inventory dump, under the one "Count items from" pick, `useCountSource`).
//             That reconcile subtracts only Plane of Sky turn-ins, destroys and auto-sold loot, so the
//             other hand-ins the log proved are taken off here (`heldFromRows`, questEvidence.ts),
//             less what the Sky ledger already took. A Sky item reads the same in both tabs.
//   hand-ins  the served `turnins` module, settled the way the Sky tab settles it (`settleRefusals`).
//   looted    the served `loot` history (and `corpses`: the newest loot from each NPC's corpse).
//   inventory the last export's own counts and date (the rows' `inv`, `inventorySource`), so a count
//             can say which witness it is (plan D25, shared/quests/questHeld.ts).
//   sales     this launch's sales to merchants (useQuestSales.ts, plan D31), taken off the held count
//             too: an item sold away no longer reads held.
//   cons      the served `consider` ring: the newest /con of each NPC, the game's own tier (2026-12-04).
//   kills     the served `progression` module's credited kills (your blow, a bound pet's: the Leveling
//             tab's), read at most every KILLS_HOLD_MS: the snapshot is 0.6-3.2 MB and moves on every
//             experience, loot and kill line. A looted corpse ticks a kill step at once, from the loot history.
//   reads     the served `questReads` rows: each time the log showed a read item's text, a right-click
//             (owner 2026-12-05, "sure tick it"); a read step ticks itself from them.
//   talks     the served `npcTalk` rows (an NPC's answer to the player's say) and `hails` rows (each NPC the
//             player hailed): a talk step ticks itself from them (quests/questTalk.ts).
//   standings the Factions tab's own rows (`useFactionData`: dump + log receipts), each standing
//             number resolved to its /con rung word by `factionTier`.
// The pure folds are shared/quests/questEvidence.ts.
//
// ONE ANSWER PER WINDOW (efficiency review 2026-12-03, #5): the folds run in questEvidenceStore.ts,
// over module-scope slots, so the tab, its overlay feed and the item warning share one build per push.
// This hook only reads the inputs, each a window-wide snapshot.

import type { ConsiderSnap, LootSnap, ProgressionSnap, TurnInSnap } from '@shared/types'
import { QUEST_READS_MODULE, type QuestReadsSnap } from '@shared/questReads'
import { NPC_TALK_MODULE, type NpcTalkSnap } from '@shared/npcTalk'
import { HAILS_MODULE, type HailsSnap } from '@shared/hails'
import type { QuestEvidence } from '../../../../shared/quests/types'
import { useHeldModule, useModule } from '../../lib/useModule'
import { CRAFTING_MODULE, type CraftingSnap } from '@shared/crafting'
import { useFactionData } from '../factions/useFactionRows'
import { useOwnedProgress } from '../posky/ownedProgress'
import { useCountSource } from '../posky/useCountSource'
import { questEvidenceOf } from './questEvidenceStore'
import { useQuestSales } from './useQuestSales'

const NO_LOOT: LootSnap = []

/** How long a moved progression snapshot may wait before this reader takes it (a kill ticks within it). */
const KILLS_HOLD_MS = 15_000

/** The evidence as it stands now; empty-shaped (never null) while the modules load. */
export function useQuestEvidence(): QuestEvidence {
  const loot = useModule<LootSnap>('loot') ?? NO_LOOT
  const [progress] = useOwnedProgress()
  const countSource = useCountSource()
  const turnIns = useModule<TurnInSnap>('turnins')
  const factions = useFactionData()
  const sales = useQuestSales()
  const cons = useModule<ConsiderSnap>('consider')
  const progression = useHeldModule<ProgressionSnap>('progression', KILLS_HOLD_MS)
  const reads = useModule<QuestReadsSnap>(QUEST_READS_MODULE)
  const talks = useModule<NpcTalkSnap>(NPC_TALK_MODULE)
  const hails = useModule<HailsSnap>(HAILS_MODULE)
  const crafting = useModule<CraftingSnap>(CRAFTING_MODULE)
  return questEvidenceOf({ loot, progress, countSource, turnIns, sales, factionRows: factions.rows, cons, progression, reads, talks, hails, crafting })
}

/**
 * Have the log replies the ticks come from all arrived (raw snapshots, not the empty shape)? False
 * while the engine reads the log and while the go-live reads are out: the Quests tab and its
 * overlay then say the ticks are still coming (components/LogReadInline.tsx LogStillReadingNote)
 * instead of showing unticked steps as if final (owner, 2026-12-05). The same reads, with the same
 * hold, as `useQuestEvidence`: the window's module store answers both from one subscription each.
 */
export function useQuestEvidenceServed(): boolean {
  const loot = useModule<LootSnap>('loot')
  const turnIns = useModule<TurnInSnap>('turnins')
  const progression = useHeldModule<ProgressionSnap>('progression', KILLS_HOLD_MS)
  const reads = useModule<QuestReadsSnap>(QUEST_READS_MODULE)
  const talks = useModule<NpcTalkSnap>(NPC_TALK_MODULE)
  const hails = useModule<HailsSnap>(HAILS_MODULE)
  return loot !== null && turnIns !== null && progression !== null && reads !== null && talks !== null && hails !== null
}
