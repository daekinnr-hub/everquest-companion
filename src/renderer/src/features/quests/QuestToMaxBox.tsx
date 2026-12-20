// quests/QuestToMaxBox.tsx — "To max <faction>" under a turn-in step's Faction and danger lines (owner
// 2026-12-07, the mockup's view A): the turn-ins and items to max the raised faction furthest from max, the
// cost at the newest price the log saw paid, how many the character holds and where, and what the run does
// to every other faction the step moves. The math and the words are shared/quests/questFactionToMax.ts; the
// standings are the Factions tab's live rows (the same ones the lines' "yours" values read).

import type { JSX } from 'react'
import { Box, Typography } from '@mui/material'
import type { QuestGraphNode } from '@shared/quests/questGraphTypes'
import type { QuestEvidence, QuestItemNeed } from '@shared/quests/types'
import { questFactionToMax, questLoggedHits, questToMaxSides, TO_MAX_ONCE_NOTE, toMaxOnceLine, toMaxCostWords, toMaxDryLine, toMaxDryNote, toMaxHeadline, toMaxOnTheWay, toMaxPerNote } from '@shared/quests/questFactionToMax'
import { questCountKey } from '@shared/quests/questEvidence'
import { questConWhen } from '@shared/quests/questFactionCon'
import { boughtOf } from '@shared/quests/questBought'
import { CRAFTING_MODULE, type BoughtRow, type CraftingSnap } from '@shared/crafting'
import { HELD_STORAGE_LABEL } from '@shared/outputs/storageSnapshots'
import { heldWhereLine } from '@shared/outputs/heldWhere'
import { useModule } from '../../lib/useModule'
import type { FactionsData } from '../factions/useFactionRows'

const small = { fontSize: 13, color: 'text.secondary' }

/** "you hold 79 in the Tradeskill Depot" (one storage) or "you hold 81" with the where line as its hover. */
export function heldOf(item: string, evidence: QuestEvidence): { words: string; title?: string } {
  const key = questCountKey(item)
  const held = evidence.held[key] ?? 0
  if (held <= 0) return { words: `you hold no ${item}` }
  const where = evidence.inventory?.where?.get(key) ?? []
  const only = where.length === 1 ? where[0] : undefined
  if (only !== undefined && only.storage !== 'moved' && only.storage !== 'collection') return { words: `you hold ${held.toLocaleString('en-US')} in the ${HELD_STORAGE_LABEL[only.storage]}` }
  const line = evidence.inventory?.where === undefined ? '' : heldWhereLine(evidence.inventory.where, key, { time: questConWhen })
  return { words: `you hold ${held.toLocaleString('en-US')}`, ...(line === '' ? {} : { title: line }) }
}

function ItemLine({ need, evidence, bought }: { need: QuestItemNeed; evidence: QuestEvidence; bought: readonly BoughtRow[] | undefined }): JSX.Element {
  const buy = boughtOf(need.item, bought)
  const cost = buy === undefined ? '' : toMaxCostWords(need.count ?? 1, buy)
  const held = heldOf(need.item, evidence)
  return (
    <Box sx={{ ...small, mt: 0.75 }} data-testid="quest-tomax-item">
      {cost === '' ? '' : `${cost} · `}
      <span title={held.title}>{held.words}</span>
    </Box>
  )
}

export function QuestToMaxBox({ n, evidence, factions, repeats }: { n: QuestGraphNode; evidence: QuestEvidence; factions: FactionsData; repeats?: boolean }): JSX.Element | null {
  const crafting = useModule<CraftingSnap>(CRAFTING_MODULE)
  if (n.kind !== 'hand' || n.gives === undefined || n.gives.length === 0) return null
  const logged = questLoggedHits(evidence.handIns, n, questCountKey)
  const plan = questFactionToMax({ ...questToMaxSides(n.factions, factions.rows), gives: n.gives, ...(logged === undefined ? {} : { logged }), ...(repeats === true ? { repeats } : {}) })
  if (plan === null) return null
  const box = { mt: 1.25, p: 1.25, border: 1, borderColor: 'divider', borderRadius: 1, bgcolor: 'action.hover' }
  // the newest turn-in gave no faction (owner 2026-12-08): no count, the log's word instead
  if (plan.dryAt !== undefined) {
    return (
      <Box data-testid="quest-tomax" data-faction={plan.faction} data-dry="true" sx={box}>
        <Typography sx={small}>To max {plan.faction}</Typography>
        <Typography data-testid="quest-tomax-dry" sx={{ fontSize: 15, fontWeight: 600, lineHeight: 1.3, color: 'warning.main' }}>
          {toMaxDryLine(plan, questConWhen)}
        </Typography>
        <Box sx={{ ...small, mt: 0.75, fontSize: 12 }} data-testid="quest-tomax-note" data-per-from={plan.perFrom}>
          {toMaxDryNote(plan, questConWhen)}
        </Box>
      </Box>
    )
  }
  // no proof the turn-in repeats (owner 2026-12-08, the Opaque Gem to Ooglyn): what it gave, no count headline
  if (plan.once === true) {
    return (
      <Box data-testid="quest-tomax" data-faction={plan.faction} data-once="true" sx={box}>
        <Typography sx={small}>{plan.faction}</Typography>
        <Typography data-testid="quest-tomax-once" sx={{ fontSize: 15, fontWeight: 600, lineHeight: 1.3 }}>
          {toMaxOnceLine(plan, questConWhen)}
        </Typography>
        <Box sx={{ ...small, mt: 0.75, fontSize: 12 }} data-testid="quest-tomax-note" data-per-from={plan.perFrom}>
          {TO_MAX_ONCE_NOTE}
        </Box>
      </Box>
    )
  }
  const way = toMaxOnTheWay(plan)
  return (
    <Box data-testid="quest-tomax" data-faction={plan.faction} sx={box}>
      <Typography sx={small}>To max {plan.faction}</Typography>
      <Typography data-testid="quest-tomax-headline" sx={{ fontSize: 20, fontWeight: 700, lineHeight: 1.2, color: 'primary.main' }}>
        {toMaxHeadline(plan)}
      </Typography>
      {plan.items.map((i) => (
        <ItemLine key={i.item} need={i} evidence={evidence} bought={crafting?.bought} />
      ))}
      {way !== '' && (
        <Box sx={{ ...small, mt: 0.75 }} data-testid="quest-tomax-way">
          {way}
        </Box>
      )}
      <Box sx={{ ...small, mt: 0.75, fontSize: 12 }} data-testid="quest-tomax-note" data-per-from={plan.perFrom}>
        {toMaxPerNote(plan, questConWhen)}
      </Box>
    </Box>
  )
}
