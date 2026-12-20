// pets/petsBits.tsx: the Pets tab's small pieces: an item name (hover card, click opens it in
// Loot), a place you can copy, and the note chips.

import { createContext, useContext, useEffect, useState, type JSX } from 'react'
import { Box, Chip } from '@mui/material'
import { procLine, type PetCandidate, type PetNote } from '@shared/pets/petPlan'
import type { PetMode } from '@shared/pets/petScore'
import { procEmptied } from '@shared/pets/petSockets'
import type { ZoneShort } from '@shared/maps'
import type { EquipSlot } from '@shared/planner/types'
import type { View } from '../../appViews'
import type { MobTarget } from '../mobs/mobTarget'
import { ViewToggle } from '../../components/ViewToggle'
import { ItemIcon } from '../../lib/ItemIcon'
import { KnownItemTooltip } from '../../lib/KnownItemTooltip'
import { Tooltip } from '../../lib/Tooltip'
import { copyText } from '../../lib/clipboard'
import { GameCommand } from '../../lib/GameCommand'

/** The Pet Den's doors out (owner, 2026-12-04: cross links in and out); each absent in a harness with no router. */
export interface PetsNav {
  openLoot?: (item: string) => void
  /** a tab, with a Back to the Pet Den */
  openView?: (v: View) => void
  openMob?: (t: MobTarget) => void
  openZone?: (z: ZoneShort) => void
}
export const PetsNavContext = createContext<PetsNav>({})

/** The tab's one search and slot filter, shared by the storage table and the wishlist. */
export interface PetsFilter {
  query: string
  slot: EquipSlot | 'ALL'
}

export const GOLD = '#d9b25f'

export function ItemName({ label }: { label: string }): JSX.Element {
  const open = useContext(PetsNavContext).openLoot ?? null
  return (
    <KnownItemTooltip name={label}>
      <Box
        component="button"
        type="button"
        data-testid="pets-item"
        onClick={open ? () => open(label) : undefined}
        sx={{ background: 'none', border: 0, p: 0, font: 'inherit', color: '#c9b6ff', cursor: open ? 'pointer' : 'default', textAlign: 'left', textDecoration: 'underline dotted', textUnderlineOffset: '3px' }}
      >
        <ItemIcon name={label} size={16} inline hold={false} sx={{ mr: 0.5 }} />
        {label}
      </Box>
    </KnownItemTooltip>
  )
}

/** A pet copy's proc line text (null: no line): the line, and where the app learned the socket (a bag readout or your note). */
export function procText(cand: PetCandidate | null, petLevel: number | null): { text: string; tooHigh: boolean } | null {
  const proc = cand ? procLine(cand.proc, petLevel, cand.refused === true) : null
  const seen = cand?.sockets?.noted.Proc
  const from = seen === undefined ? '' : seen.by === 'you' ? '; noted by you' : `; sockets read ${stamp(seen.at)}`
  if (proc) return { text: `${proc.text}${from}`, tooHigh: proc.tooHigh }
  return cand && procEmptied(cand) ? { text: `Proc: none, the socket is empty${from}`, tooHigh: false } : null
}

/** The item, and under it its proc's own line (the warning sits on the proc, never the item). */
export function ItemCell({ cand, label, petLevel }: { cand: PetCandidate | null; label: string; petLevel: number | null }): JSX.Element {
  const proc = procText(cand, petLevel)
  return (
    <>
      <ItemName label={label} />
      {proc && (
        <Box component="div" data-testid={proc.tooHigh ? 'pets-proc-high' : 'pets-proc'} sx={{ fontSize: 11, color: proc.tooHigh ? 'warning.main' : 'text.secondary' }}>
          {proc.text}
        </Box>
      )}
    </>
  )
}

/**
 * How to refresh the pet's gear, everywhere the tab asks for it: the command, or the in-game pet
 * window's Inventory button, which runs the same command (owner, 2026-12-06).
 */
export function PetCheck(): JSX.Element {
  return (
    <>
      <GameCommand cmd="/pet inventory check" /> or click Inventory in the pet window
    </>
  )
}

/** What each score counts. */
export const SCORE_TIP: Record<PetMode, string> = {
  damage: 'Damage per pet round over a bare pet: weapon ratio, haste, STR, ATK, DEX',
  tank: 'Tank points: AC, HP, STA, AGI and resists'
}

/** Damage or Tank: one choice for the whole Pet Den (Best gear, the wishlist, the Best in slot sheet). */
export function PetModeToggle({ mode, onMode, testId }: { mode: PetMode; onMode: (m: PetMode) => void; testId: string }): JSX.Element {
  return (
    <ViewToggle
      label="Gear the pet for"
      value={mode}
      options={[
        { value: 'damage', label: 'Damage', testId: `${testId}-damage` },
        { value: 'tank', label: 'Tank', testId: `${testId}-tank` }
      ]}
      onChange={onMode}
    />
  )
}

/** A place in words; a click copies "item - place". */
export function CopyPlace({ label, where }: { label: string; where: string }): JSX.Element {
  const [done, setDone] = useState(false)
  useEffect(() => {
    if (!done) return
    const t = setTimeout(() => setDone(false), 1500)
    return () => clearTimeout(t)
  }, [done])
  return (
    <Tooltip title={done ? 'Copied' : 'Copy where it is'}>
      <Box
        component="button"
        type="button"
        data-testid="pets-copy-place"
        onClick={() => void copyText(`${label} - ${where}`).then(setDone)}
        sx={{ background: 'none', border: 0, p: 0, font: 'inherit', color: done ? 'success.main' : 'text.primary', cursor: 'pointer', whiteSpace: 'nowrap', textDecoration: 'underline dotted', textUnderlineOffset: '3px' }}
      >
        {where}
      </Box>
    </Tooltip>
  )
}

export const NOTE_COLOR: Record<PetNote['kind'], 'error' | 'warning' | 'info' | 'success' | 'default'> = {
  unused: 'error',
  viaYou: 'info',
  worn: 'default',
  deity: 'warning'
}

export function NoteChips({ notes }: { notes: readonly PetNote[] }): JSX.Element | null {
  if (notes.length === 0) return null
  return (
    <>
      {notes.map((n) => (
        <Tooltip key={`${n.kind}:${n.tip}`} title={n.tip}>
          <Chip size="small" variant="outlined" color={NOTE_COLOR[n.kind]} label={n.text} data-testid={`pets-note-${n.kind}`} sx={{ ml: 0.75, height: 20, fontSize: 11 }} />
        </Tooltip>
      ))}
    </>
  )
}

/** A whole number for a table cell, blank for zero. */
export function num(n: number | undefined): string {
  return n === undefined || n === 0 ? '' : String(Math.round(n))
}

export function stamp(ts: number): string {
  return new Date(ts).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' })
}
