// character/ExaltPlanSteps.tsx — the Exaltation cleanup's answer to a player's own priorities
// (2026-12-17, a player relayed by the owner: "I'd say 'I would like these X different focus effects,
// take a look at what I have available, and tell me what to equip where'"; the owner: "take your
// best guess"). Drawn by the Character tab's cleanup panel and the Pets tab's exaltations alike.
//
//   WANTED - the picker (WantedPicker.tsx), stored per character (`exaltPrefs.useWantedFocus`).
//   NOTES  - a wanted family that did not seat, under the picker and NOT as a numbered step (owner,
//            2026-12-17: "why is it not more obvious that i can't use this on this screen?"): a
//            warning with its ONE reason (`socketWanted.wantedWarning`), or "you own none" with the
//            Wish list pick and its Add button.
//   STEPS  - the plan as an ordered list: each wanted family that seats first (put or keep), then
//            the rest of the layout's moves, then what comes out. Long lists show a count and Show all.

import { useState, type JSX } from 'react'
import { Box, Button, Chip, Stack, Typography } from '@mui/material'
import WarningAmberIcon from '@mui/icons-material/WarningAmber'
import { ItemIcon } from '../../lib/ItemIcon'
import { KnownItemTooltip } from '../../lib/KnownItemTooltip'
import type { FocusFamilyOption, PlanStep } from './socketPlanSteps'
import type { WantedWhy } from './socketWanted'
import type { WantedWish } from './useWantedWish'
import { WantedPicker } from './WantedPicker'

/** An item name with the app's item hover card. */
function Name({ children }: { children: string }): JSX.Element {
  return (
    <KnownItemTooltip name={children}>
      <Typography component="span" variant="body2" sx={{ textDecoration: 'underline dotted', textUnderlineOffset: 2 }}>
        <ItemIcon name={children} size={16} inline hold={false} sx={{ mr: 0.5 }} />
        {children}
      </Typography>
    </KnownItemTooltip>
  )
}

/** An effect as the lists print it: its name, then what it does when the spell page said
 *  ("Burning Affliction III: Spell damage +20%, DoTs only (24s+), spells to L60"). */
export type EffectSays = (effect: string) => string

export function effectSays(doesOf: (effect: string) => string | undefined): EffectSays {
  return (effect) => {
    const does = doesOf(effect)
    return does === undefined ? effect : `${effect}: ${does}`
  }
}

/** Where a socket is, as a step says it: "Earring of Bashing's Focus socket (Ear)". */
const socketWords = (s: { item: string; cellLabel: string; type: string }): string => `${s.item}'s ${s.type} socket (${s.cellLabel})`

type Missing = Extract<PlanStep, { kind: 'wantedMissing' }>

function WantedTag({ rank }: { rank: number | undefined }): JSX.Element | null {
  if (rank === undefined) return null
  return <Chip size="small" label={`Wanted ${String(rank)}`} color="primary" variant="outlined" sx={{ mr: 0.5, height: 18, fontSize: 11 }} />
}

const LINK_SX = { ml: 1, p: 0, minWidth: 0, textTransform: 'none', fontSize: 12, verticalAlign: 'baseline' } as const

/** A numbered step: put an exaltation in, keep one where it is, take one out. */
function StepLine({ step, say }: { step: Exclude<PlanStep, Missing>; say: (effect: string) => string }): JSX.Element {
  switch (step.kind) {
    case 'put':
      return (
        <>
          <WantedTag rank={step.wanted} />
          {'Put '}
          <Name>{step.exaltationName}</Name>
          {` (${say(step.effect)}, from ${step.from}) in ${socketWords(step)}`}
          {step.replaces === null ? null : (
            <>
              {', replacing '}
              <Name>{step.replaces}</Name>
            </>
          )}
        </>
      )
    case 'keep':
      return (
        <>
          <WantedTag rank={step.wanted} />
          {'Keep '}
          <Name>{step.exaltationName}</Name>
          {` (${say(step.effect)}) in ${socketWords(step)}: already there`}
        </>
      )
    case 'out':
      return (
        <>
          {'Take '}
          <Name>{step.exaltationName}</Name>
          {` (${step.effect}) out of ${socketWords(step)}: it is in ${step.movedTo} now`}
        </>
      )
  }
}

/** "You own none": the Wish list pick and its button, or that it is on the list already. */
function WishBit({ family, wish }: { family: string; wish: WantedWish | undefined }): JSX.Element | null {
  const pick = wish?.pick(family) ?? null
  if (wish === undefined || pick === null) return null
  if (pick.wished) {
    return (
      <Box component="span" data-testid="exalt-wanted-wished">
        {' '}
        <Name>{pick.row.name}</Name>
        {' is on your Wish list.'}
      </Box>
    )
  }
  return (
    <>
      {' Best you can use: '}
      <Name>{pick.row.name}</Name>
      <Button size="small" variant="outlined" onClick={() => wish.add(pick.row)} data-testid="exalt-wanted-wish" sx={{ ml: 1, py: 0, minWidth: 0, textTransform: 'none', fontSize: 12 }}>
        Add to Wish list
      </Button>
    </>
  )
}

interface NoteProps {
  step: Missing
  nameOf: (family: string) => string
  warn: (why: WantedWhy, family: string) => string
  onFind: (family: string) => void
  wish: WantedWish | undefined
}

/** A wanted family that did not seat: a warning with its one reason, or "you own none". */
function WantedNote({ step, nameOf, warn, onFind, wish }: NoteProps): JSX.Element {
  const name = nameOf(step.family)
  const warning = step.why === undefined ? null : warn(step.why, name)
  return (
    <Typography variant="body2" component="div" data-testid="exalt-wanted-note" data-status={step.status} data-warning={warning !== null} sx={{ color: warning === null ? 'text.secondary' : 'warning.main' }}>
      <WantedTag rank={step.wanted} />
      <Box component="span" sx={{ fontWeight: 600 }}>{`${name}: `}</Box>
      {warning === null ? (
        <>
          {'you own none.'}
          <WishBit family={step.family} wish={wish} />
        </>
      ) : (
        <>
          <WarningAmberIcon sx={{ fontSize: 16, verticalAlign: 'text-bottom', mr: 0.5 }} />
          {warning}
        </>
      )}
      <Button size="small" onClick={() => onFind(name)} data-testid="exalt-wanted-find" sx={LINK_SX}>
        Find it in Exaltations
      </Button>
    </Typography>
  )
}

/** How many steps show before "Show all N". */
const FIRST_STEPS = 8

export interface PlanStepListProps {
  steps: readonly PlanStep[]
  say: (effect: string) => string
  nameOf: (family: string) => string
  onFind: (family: string) => void
  warn: (why: WantedWhy, family: string) => string
  wish: WantedWish | undefined
}

/** The wanted notes, then the plan as numbered steps; a long plan shows its first steps and Show all. */
export function PlanStepList({ steps, say, nameOf, onFind, warn, wish }: PlanStepListProps): JSX.Element | null {
  const [all, setAll] = useState(false)
  const notes = steps.filter((s): s is Missing => s.kind === 'wantedMissing')
  const todo = steps.filter((s): s is Exclude<PlanStep, Missing> => s.kind !== 'wantedMissing')
  if (steps.length === 0) return null
  const shown = all ? todo : todo.slice(0, FIRST_STEPS)
  return (
    <Stack spacing={0.5}>
      {notes.length > 0 && (
        <Stack spacing={0.25} data-testid="exalt-wanted-notes">
          {notes.map((s) => (
            <WantedNote key={s.family} step={s} nameOf={nameOf} warn={warn} onFind={onFind} wish={wish} />
          ))}
        </Stack>
      )}
      {todo.length > 0 && (
        <Box data-testid="exalt-plan-steps">
          <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 600 }}>
            {`What to do, in order (${String(todo.length)})`}
          </Typography>
          <Box component="ol" sx={{ m: 0, pl: 3, '& > li': { mb: 0.25 } }}>
            {shown.map((s, i) => (
              <Typography component="li" variant="body2" key={i} sx={{ color: 'text.secondary' }} data-testid="exalt-plan-step" data-kind={s.kind}>
                <StepLine step={s} say={say} />
              </Typography>
            ))}
          </Box>
          {todo.length > FIRST_STEPS && (
            <Button size="small" onClick={() => setAll((a) => !a)} sx={{ p: 0, minWidth: 0, textTransform: 'none', fontSize: 12 }} data-testid="exalt-plan-steps-all">
              {all ? 'Show the first ' + String(FIRST_STEPS) : `Show all ${String(todo.length)}`}
            </Button>
          )}
        </Box>
      )}
    </Stack>
  )
}

/** Everything the wanted section draws from: the picker's options and list, the plan's steps, and
 *  the two doors out (the Exaltations browser, the Wish list). */
export interface WantedProps {
  families: readonly FocusFamilyOption[]
  list: readonly string[]
  canEdit: boolean
  onChange: (next: string[]) => void
  steps: readonly PlanStep[]
  /** open the Exaltations browser searched for a family */
  onFind: (family: string) => void
  /** the one sentence for a wanted family that did not seat (`socketWanted.wantedWarning`, bound) */
  warn: (why: WantedWhy, family: string) => string
  /** the Wish list door; undefined until the list has loaded */
  wish: WantedWish | undefined
}

/** The picker, its notes and the steps: the whole wanted section, for either board. */
export function WantedSection({ wanted, say }: { wanted: WantedProps; say: (effect: string) => string }): JSX.Element {
  const familyName = new Map(wanted.families.map((f) => [f.key, f.name]))
  const nameOf = (k: string): string => familyName.get(k) ?? k
  return (
    <>
      <WantedPicker families={wanted.families} value={wanted.list} onChange={wanted.onChange} disabled={!wanted.canEdit} />
      <PlanStepList steps={wanted.steps} say={say} nameOf={nameOf} onFind={wanted.onFind} warn={wanted.warn} wish={wanted.wish} />
    </>
  )
}
