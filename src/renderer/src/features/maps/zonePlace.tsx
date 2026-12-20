// zonePlace.tsx — the Maps zone view's RAID / NORMAL choice (owner, 2026-12-15: "the page really needs a button to show
// RAID vs NORMAL (mobs and loot)"; requirements/loot-place.md; the rule is shared/zonePlace.ts).
//
// ONE CHOICE FOR THE WHOLE ZONE VIEW: All | Normal | Raid on the toolbar (`PlaceModeToggle`), remembered in
// `eq.maps.placeMode` (only Normal and Raid stored; All is the default because the other two hide mobs). It narrows the
// mob list and its pins (useMapPane.ts), the mob card's "seen" counts (MapMobCard.tsx), Loot here and the Drops by mob
// list (useZoneLootHere.ts, MapZoneDrops.tsx). The pane's verdicts reach its rows through `ZonePlaceContext`, so the
// memoized rows redraw only when the view's answer moves.

import { createContext, useContext, useMemo, useSyncExternalStore, type JSX } from 'react'
import { Box, Link, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material'
import { JUNK_TITLE } from '@shared/junkItem'
import { perObject } from '@shared/gapMemo'
import { mobKey } from '@shared/planner/itemSupply'
import type { LootEvent, MobSeenDrop } from '@shared/types'
import { PLACE_MODES, PLACE_MODE_LABEL, PLACE_MODE_TITLE, lootByCorpse, seenInMode, type PlaceMode, type PlacedLoot } from '@shared/zonePlace'
import { useLootHistory } from '../loot/useLootHistory'
import { useCrawlStays } from '../../lib/lootedByYou'
import type { PaneHiddenCounts } from './paneHidden'
import { FilterChip } from '../../components/FilterChip'

export const PLACE_MODE_KEY = 'eq.maps.placeMode'

/** This session's choice, which outlives a refused storage write; null until the first save. */
let chosen: PlaceMode | null = null
const listeners = new Set<() => void>()

export function loadPlaceMode(): PlaceMode {
  if (chosen !== null) return chosen
  try {
    const v = localStorage.getItem(PLACE_MODE_KEY)
    return v === 'raid' || v === 'normal' ? v : 'all'
  } catch {
    return 'all'
  }
}

export function savePlaceMode(mode: PlaceMode): void {
  chosen = mode
  try {
    if (mode === 'all') localStorage.removeItem(PLACE_MODE_KEY)
    else localStorage.setItem(PLACE_MODE_KEY, mode)
  } catch {
    // Storage refused: the choice still holds for this session.
  }
  for (const l of listeners) l()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

// ---- Hide junk (owner, 2026-12-15: "we also need a filter for junk like fine steel"; shared/junkItem.ts) ------------
// ON by default, remembered in `eq.maps.hideJunk` (only the off state stored). It hides junk from the mob card's lists
// and the Drops by mob list, each saying how many it hid, with a Show that turns it off.

export const HIDE_JUNK_KEY = 'eq.maps.hideJunk'
let junkChosen: boolean | null = null

export function loadHideJunk(): boolean {
  if (junkChosen !== null) return junkChosen
  try {
    return localStorage.getItem(HIDE_JUNK_KEY) !== '0'
  } catch {
    return true
  }
}

export function saveHideJunk(on: boolean): void {
  junkChosen = on
  try {
    if (on) localStorage.removeItem(HIDE_JUNK_KEY)
    else localStorage.setItem(HIDE_JUNK_KEY, '0')
  } catch {
    // Storage refused: the choice still holds for this session.
  }
  for (const l of listeners) l()
}

export function useHideJunk(): boolean {
  return useSyncExternalStore(subscribe, loadHideJunk)
}

/** The pane's "Hide junk" chip. */
export function HideJunkChip(): JSX.Element {
  const on = useHideJunk()
  return (
    <FilterChip label="Hide junk" on={on} onChange={saveHideJunk} title={`${on ? 'On' : 'Off'}. ${JUNK_TITLE}`} testId="maps-hide-junk" />
  )
}

// ---- Named only (owner, 2026-12-15: "I have no 'named mob' filter"; shared/zonePlace.ts namedOnlyRows) -------------
// Off by default (All), remembered in `eq.maps.namedOnly` (only on stored). Narrows the mob list and its pins.

export const NAMED_ONLY_KEY = 'eq.maps.namedOnly'
let namedChosen: boolean | null = null

export function loadNamedOnly(): boolean {
  if (namedChosen !== null) return namedChosen
  try {
    return localStorage.getItem(NAMED_ONLY_KEY) === '1'
  } catch {
    return false
  }
}

export function saveNamedOnly(on: boolean): void {
  namedChosen = on
  try {
    if (on) localStorage.setItem(NAMED_ONLY_KEY, '1')
    else localStorage.removeItem(NAMED_ONLY_KEY)
  } catch {
    // Storage refused: the choice still holds for this session.
  }
  for (const l of listeners) l()
}

export function useNamedOnly(): boolean {
  return useSyncExternalStore(subscribe, loadNamedOnly)
}

/** The pane's "Named only" chip; its hover says how many common mobs it hides. */
export function NamedOnlyChip(): JSX.Element {
  const on = useNamedOnly()
  const { namedHidden } = useContext(ZonePlaceContext)
  const hid = on && namedHidden > 0 ? ` ${String(namedHidden)} common ${namedHidden === 1 ? 'mob' : 'mobs'} hidden.` : ''
  return (
    <FilterChip
      label={on ? `Named only${namedHidden > 0 ? ` (-${String(namedHidden)})` : ''}` : 'Named only'}
      on={on}
      onChange={saveNamedOnly}
      title={`${on ? 'On' : 'Off'}: list and pin only named mobs (a proper name, not a common one like "Di\`zok elite guard") and raid targets; a mob that drops a wish-list item stays.${hid}`}
      testId="maps-named-only"
    />
  )
}

/** The zone view's place choice, live. */
export function usePlaceMode(): PlaceMode {
  return useSyncExternalStore(subscribe, loadPlaceMode)
}

/** The toolbar's segmented control. */
export function PlaceModeToggle(): JSX.Element {
  const mode = usePlaceMode()
  return (
    <ToggleButtonGroup
      size="small"
      exclusive
      value={mode}
      data-testid="maps-place-mode"
      aria-label="Raid or normal"
      onChange={(_e, next: PlaceMode | null) => {
        if (next !== null) savePlaceMode(next)
      }}
    >
      {PLACE_MODES.map((m) => (
        <ToggleButton key={m} value={m} title={PLACE_MODE_TITLE[m]} data-testid={`maps-place-${m}`} sx={{ textTransform: 'none', px: 1 }}>
          {PLACE_MODE_LABEL[m]}
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  )
}

/** What the pane's rows read of the view: the choice, the rows listed with no known place, and the zone's raid data. */
export interface ZonePlace {
  mode: PlaceMode
  unplaced: ReadonlySet<string>
  raidData: boolean
  /** mob rows the view leaves out */
  hidden: number
  /** mob rows Named only leaves out (0 when it is off) */
  namedHidden: number
  /** what Hide unnamed and the Era chip keep off the mob list, each alone (paneHidden.ts) */
  paneHidden?: PaneHiddenCounts
}

const NO_IDS: ReadonlySet<string> = new Set()
export const ALL_PLACES: ZonePlace = { mode: 'all', unplaced: NO_IDS, raidData: false, hidden: 0, namedHidden: 0 }

export const ZonePlaceContext = createContext<ZonePlace>(ALL_PLACES)

/** "place?" after a Normal row nothing places: listed, never dropped, and said. */
export function PlaceUnknownMark({ id }: { id: string }): JSX.Element | null {
  const { unplaced } = useContext(ZonePlaceContext)
  if (!unplaced.has(id)) return null
  return (
    <Typography
      variant="caption"
      data-testid="maps-pane-place-unknown"
      title="Place not known: the wiki names no zone or raid for it, it is on no Raid Targets list, and you never looted it. Listed under Normal so nothing is hidden."
      sx={{ color: 'text.disabled', flexShrink: 0, pointerEvents: 'auto' }}
    >
      place?
    </Typography>
  )
}

/** The words above the mob list in Normal or Raid: what the view leaves out, or that the zone has no raid data. */
export function placeNoteText(place: ZonePlace): string | null {
  if (place.mode === 'all') return null
  if (place.mode === 'raid' && !place.raidData) return 'No raid data for this zone: no mob here is a raid target on the wiki or the Raid Targets list, and you have looted none in a raid instance here.'
  const word = place.mode === 'raid' ? 'Raid' : 'Normal'
  return place.hidden === 0 ? `${word} view: every mob here is listed.` : `${word} view: ${String(place.hidden)} ${place.hidden === 1 ? 'mob' : 'mobs'} of this zone not listed. All shows them.`
}

export function PlaceModeNote(): JSX.Element | null {
  const place = useContext(ZonePlaceContext)
  const text = placeNoteText(place)
  if (text === null) return null
  return (
    <Box data-testid="maps-place-note" sx={{ px: 1, py: 0.5, color: 'text.secondary', typography: 'caption' }}>
      {text}
      {/* The way back on the line that counts them (nothing is hidden without a way back). */}
      {place.hidden > 0 && (
        <>
          {' · '}
          <Link component="button" variant="caption" data-testid="maps-place-note-show" onClick={() => { savePlaceMode('all') }} sx={{ verticalAlign: 'baseline' }}>
            Show
          </Link>
        </>
      )}
    </Box>
  )
}

/** The player's loot by corpse with each copy's place, folded once per (history, crawl runs) pair. */
const corpseFor = perObject((history: readonly LootEvent[]) => perObject((crawls: ReadonlySet<number>) => lootByCorpse(history, crawls)))

/** `(mob) => your looted copies off it, each with its place`. */
export function useCorpseLoot(): (mob: string) => readonly PlacedLoot[] | undefined {
  const history = useLootHistory()
  const crawls = useCrawlStays()
  return useMemo(() => {
    const by = corpseFor(history)(crawls)
    return (mob: string) => by.get(mobKey(mob))
  }, [history, crawls])
}

/** A mob card's "seen" rows in the view: undefined under All (the card keeps its lookup's), else the copies of that place. */
export function useModeSeen(mob: string): readonly MobSeenDrop[] | undefined {
  const mode = usePlaceMode()
  const of = useCorpseLoot()
  return useMemo(() => (mode === 'all' ? undefined : seenInMode(of(mob), mode)), [mode, of, mob])
}
