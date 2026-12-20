// pets/PetExaltationsProcs.tsx: the Exaltations section's proc card: for each pet weapon, what its
// Proc socket gives now and the Proc Exaltations you own that the pet can fire, best for the pet
// first with what each does (shared/pets/petProcWorth.ts), with where it is (owner, 2026-12-04:
// "That's the reason i switch it out, because my pet is only 46"). Best gear's proc swap list says
// the same for a weapon whose proc is too high; each links to the other.

import { createContext, useContext, type JSX } from 'react'
import { Box, Paper, Stack, Typography } from '@mui/material'
import { socketEffect, socketText, socketVerdict, type PetSocket, type SocketTone } from '@shared/pets/petExalt'
import type { ExaltationOffer, ProcAdvice } from '@shared/pets/petExaltAdvice'
import { worthWords, type ProcWorthOf } from '@shared/pets/petProcWorth'
import { CellLink } from '../../lib/CellLink'
import { CopyPlace, ItemName, stamp } from './petsBits'

/** Opens the Exaltations section from elsewhere in the Pet Den; PetsView provides it, null in a harness. */
export const PetsOpenExaltContext = createContext<(() => void) | null>(null)

/** Best gear's proc swap list links here: every proc that fits, the ones to go get. */
export function ExaltLink(): JSX.Element | null {
  const open = useContext(PetsOpenExaltContext)
  return open && (
    <Box sx={{ mt: 0.5, fontSize: 12 }} data-testid="pets-open-exalt">
      <CellLink text="Exaltations: every proc that fits, and the ones to go get" onOpen={open} />
    </Box>
  )
}

/** The order every proc list in the Pet Den uses, in words. */
export const PROC_ORDER_WORDS = 'Proc Exaltations you own that the pet can fire, best for the pet first: damage and haste by how much, then debuffs, then the rest; the higher level breaks a tie, and a loose one comes before one in another item.'

/** Colour tokens only, so the colorblind look swaps them. */
export const TONE_COLOR: Record<SocketTone, string> = { good: 'success.main', bad: 'error.main', muted: 'text.secondary' }

const need = (o: ExaltationOffer): string => (o.effect.reqLevel === undefined ? '' : `, needs ${String(o.effect.reqLevel)}`)

function Verdict({ s, petLevel }: { s: PetSocket; petLevel: number | null }): JSX.Element | null {
  const v = socketVerdict('Proc', socketEffect(s).effect, petLevel)
  return v && <Box component="span" sx={{ color: TONE_COLOR[v.tone] }}>{`  ${v.text}`}</Box>
}

function NowLine({ p, petLevel }: { p: ProcAdvice; petLevel: number | null }): JSX.Element | null {
  const s = p.item.sockets.find((x) => x.kind === 'Proc')
  if (s === undefined) return null
  const c = s.content
  const from = c.state === 'noted' ? (c.by === 'you' ? ' (noted by you)' : ` (sockets read ${stamp(c.at)})`) : ''
  const text = c.state === 'unknown' ? `Proc now: ${socketText(s)}. Read your pet's sockets (above) or set it in the table.` : `Proc now: ${socketText(s)}${from}.`
  return (
    <Typography variant="body2" color="text.secondary">
      {text}
      <Verdict s={s} petLevel={petLevel} />
    </Typography>
  )
}

/** One offer, with what the proc does for the pet beside its name. */
function Offer({ o, lead, worthOf }: { o: ExaltationOffer; lead: string; worthOf: ProcWorthOf }): JSX.Element {
  const does = worthWords(worthOf(o.effect.name))
  const from = o.exaltation.host === null ? '' : o.exaltation.host.worn ? ' (you wear it: taking it out costs you that effect)' : ` (take it out of ${o.exaltation.host.item})`
  return (
    <Typography variant="body2" sx={{ display: 'block' }} data-testid="pets-exalt-offer">
      {`${lead}${o.exaltation.name} (Exaltation): ${o.effect.name}${does}${need(o)}. `}
      <CopyPlace label={`${o.exaltation.name} (Exaltation)`} where={o.exaltation.where} />
      {from}
    </Typography>
  )
}

function Advice({ p, petLevel, worthOf }: { p: ProcAdvice; petLevel: number | null; worthOf: ProcWorthOf }): JSX.Element {
  return (
    <Box sx={{ mb: 1.5 }} data-testid="pets-exalt-proc">
      <Stack direction="row" sx={{ gap: 1, alignItems: 'baseline' }}>
        <ItemName label={p.item.cand.label} />
        <Typography variant="caption" color="text.secondary">{p.item.slot}</Typography>
      </Stack>
      <NowLine p={p} petLevel={petLevel} />
      {p.note === 'closed' && <Typography variant="caption" color="text.secondary">Below +4 the proc is built in; the Proc socket opens at +4.</Typography>}
      {p.note === 'offhand' && <Typography variant="caption" color="text.secondary">The pet does not dual wield yet, so this hand does not swing.</Typography>}
      {p.best && <Offer o={p.best} lead="Put in " worthOf={worthOf} />}
      {p.best === null && p.note !== 'closed' && (
        <Typography variant="body2" color="text.secondary">
          {p.offers.length === 0 ? `No Proc Exaltation you own fits this item and fires at level ${String(petLevel ?? '?')}: see Proc Exaltations to go get, below.` : "Its proc fires at the pet's level: keep it, or pick one of these (best for the pet first)."}
        </Typography>
      )}
      {p.best && p.others.length > 0 && <Typography variant="caption" color="text.secondary">Also fits:</Typography>}
      {p.others.map((o) => <Offer key={o.exaltation.id} o={o} lead="" worthOf={worthOf} />)}
    </Box>
  )
}

interface ProcsProps {
  procs: ProcAdvice[]
  petLevel: number | null
  worthOf: ProcWorthOf
  onOpenGear?: () => void
}

export function PetExaltationsProcs({ procs, petLevel, worthOf, onOpenGear }: ProcsProps): JSX.Element {
  return (
    <Paper variant="outlined" sx={{ p: 2 }} data-testid="pets-exalt-procs">
      <Stack direction="row" sx={{ gap: 1.5, alignItems: 'baseline', flexWrap: 'wrap', mb: 1 }}>
        <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>Proc for each weapon</Typography>
        <Typography variant="caption" color="text.secondary">{PROC_ORDER_WORDS}</Typography>
        {onOpenGear && procs.length > 0 && <CellLink text="Best gear lists the swap too" onOpen={onOpenGear} />}
      </Stack>
      {procs.length === 0 ? (
        <Typography variant="body2" color="text.secondary">No weapon among the pet items.</Typography>
      ) : (
        procs.map((p) => <Advice key={p.item.cand.id} p={p} petLevel={petLevel} worthOf={worthOf} />)
      )}
    </Paper>
  )
}
