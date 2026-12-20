// factions/FactionRepeatPointer.tsx — a repeatable turn-in's count against the player's items, and the "Raise it:"
// pointer an unmet faction need gets (owner, 2026-12-05: "why do we not show this as the recommended and
// REPEATABLE option for getting dismal faction up?"). ONE piece for both pages (RULES.md 21): the Factions tab's
// quest lines draw `RepeatPlanWords` under a repeat's receipt; the Quests tab's Factions panel (quest page and
// Plan) and the step's "How to raise" fold draw `FactionRepeatPointer` under a need not met. Both read the one
// ranking and its words (factionRepeatRank.ts), so the pages never recommend differently.

import { Fragment, type JSX } from 'react'
import { Box, Typography } from '@mui/material'
import { factionNameKey } from '@shared/outputs/factions'
import type { CareOf } from '@shared/factionKills'
import { CellLink } from '../../lib/CellLink'
import { useQuestPageLink } from '../../lib/questPageLink'
import { factionWorkIndex, type FactionQuestRef } from './factionQuests'
import { useRaiseEffort } from './useRaiseEffort'
import {
  bestRepeats,
  repeatCostWords,
  repeatEachWords,
  repeatNowWords,
  repeatSideWords,
  standingFloor,
  turnInsToReach,
  type HeldOf,
  type RepeatPick,
  type RepeatPlan
} from './factionRepeatRank'

/** How many repeats a need points at: the best, and one more to choose from. */
export const REPEAT_POINTER_MAX = 2

const dot = ' · '

/**
 * "+5 each · you can do 421 now = +2105 · −421 Knights of Truth": the gain per turn-in, the turn-ins the held items
 * allow and what they add up to, then the losses on other factions over those turn-ins (per turn-in while none can
 * be done), red unless the loss costs the player nothing (`care`: Ignored, not in the dump, at the floor).
 */
export function RepeatPlanWords({ plan, care, lead = '', testId }: { plan: RepeatPlan; care?: CareOf; lead?: string; testId?: string }): JSX.Element | null {
  const words = [repeatEachWords(plan), repeatNowWords(plan)].filter((w) => w !== '')
  const losses = plan.sides.filter((s) => !s.up)
  if (words.length === 0 && losses.length === 0) return null
  return (
    <Box component="span" data-testid={testId} data-now={String(plan.now)}>
      {lead}
      {words.join(dot)}
      {losses.map((s, i) => {
        const free = care?.(s.name).tone === 'mute'
        return (
          <Fragment key={s.key}>
            {i === 0 && words.length > 0 ? dot : i > 0 ? ', ' : ''}
            <Box component="span" sx={{ color: free ? 'text.disabled' : 'error.main', whiteSpace: 'nowrap' }}>
              {repeatSideWords(s)}
            </Box>
          </Fragment>
        )
      })}
    </Box>
  )
}

/** " (Xelha Nevagon, East Freeport)": who takes it and where, as far as the page says. */
function whoWords(ref: RepeatPick['ref']): string {
  if (ref.giver === undefined) return ''
  return ` (${ref.giver}${ref.startZone === undefined ? '' : `, ${ref.startZone}`})`
}

/** A whole-quest repeat's stated amount (" · +5 each"), when no step was read to count. */
function amountWords(ref: RepeatPick['ref']): string {
  return ref.amount === undefined ? '' : `${dot}${ref.amount > 0 ? '+' : ''}${String(ref.amount)} each`
}

/** One recommended repeat: the quest (a link into the Quests tab), its cost, the count, and how far it gets you. */
function PickLine({ pick, first, floorWord, points, care, onOpenQuest }: { pick: RepeatPick; first: boolean; floorWord: string; points?: number; care?: CareOf; onOpenQuest: ((page: string) => void) | null }): JSX.Element {
  const { ref, plan } = pick
  const cost = plan === null ? '' : repeatCostWords(plan)
  const reach = turnInsToReach(points, standingFloor(floorWord), plan?.each ?? ref.amount)
  return (
    <Typography variant="caption" component="div" data-testid="faction-repeat-pick" data-page={ref.page} sx={{ color: 'text.secondary', lineHeight: 1.5 }}>
      <Box component="span" sx={{ fontWeight: 600 }}>
        {first ? 'Raise it: ' : 'or '}
      </Box>
      {onOpenQuest === null ? ref.name : <CellLink text={ref.name} onOpen={() => onOpenQuest(ref.page)} />}
      {whoWords(ref)}
      {cost !== '' && `${dot}${cost}`}
      {plan === null ? amountWords(ref) : <RepeatPlanWords plan={plan} {...(care === undefined ? {} : { care })} lead={dot} />}
      {reach !== undefined && `${dot}~${String(reach)} to ${floorWord}`}
    </Typography>
  )
}

export interface FactionRepeatPointerProps {
  /** the faction the need names (any spelling: joined by `factionNameKey`) */
  faction: string
  /** the standing the need asks ("Kindly"): the turn-ins to it are said when the points are known */
  standing: string
  /** the export's raw points for the faction, when known */
  points?: number | undefined
  held: HeldOf
  care?: CareOf
  /** quest pages not to recommend (the quest or plan on screen: a quest never recommends itself) */
  skip?: ReadonlySet<string>
  /** open a quest in the Quests tab; absent: the app's door (`useQuestPageLink`) */
  onOpenQuest?: (page: string) => void
  /** indented under the need's own line (the Factions panel); flush in a fold that is already about the faction */
  inset?: boolean
}

const NO_RAISES: readonly FactionQuestRef[] = []

/** "Raise it:" under a faction need not met: its best repeatable turn-ins (factionRepeatRank.ts); nothing when none. */
export function FactionRepeatPointer({ faction, standing, points, held, care, skip, onOpenQuest, inset = true }: FactionRepeatPointerProps): JSX.Element | null {
  const appDoor = useQuestPageLink()
  const key = factionNameKey(faction)
  const work = factionWorkIndex().get(key)
  // the same effort order as the Factions tab (factionRepeatEffort.ts, owner 2026-12-06)
  const effortOf = useRaiseEffort(work?.raise ?? NO_RAISES, key)
  const picks = bestRepeats(work, key, held, { max: REPEAT_POINTER_MAX, ...(skip === undefined ? {} : { skip }), ...(effortOf === undefined ? {} : { effortOf }) })
  if (picks.length === 0) return null
  return (
    <Box data-testid="faction-repeat-pointer" data-faction={faction} sx={inset ? { pl: 2.25 } : undefined}>
      {picks.map((p, i) => (
        <PickLine key={p.ref.page} pick={p} first={i === 0} floorWord={standing} {...(points === undefined ? {} : { points })} {...(care === undefined ? {} : { care })} onOpenQuest={onOpenQuest ?? appDoor} />
      ))}
    </Box>
  )
}
