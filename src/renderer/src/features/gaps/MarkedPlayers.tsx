// gaps/MarkedPlayers.tsx — "N hidden: marked as player · Show" beside the Gaps tab's Shown line. A name the
// player marked as a player (the Mobs row's "Mark as player", owner 2026-10-19) leaves the list; NOTHING IS HIDDEN
// WITHOUT A WAY BACK (owner, 2026-12-15, AGENTS.md "UI conventions"), so the line counts the rows the marks keep
// off the list on screen and its Show opens the marked names, each with Unmark (the Best in slot marks list,
// gear/BisExcluded.tsx `MarksList`).

import { useMemo, useRef, useState, type JSX } from 'react'
import { Box } from '@mui/material'
import type { GapRow } from '@shared/gaps'
import { markedPlayerNames } from '@shared/gapPlayers'
import { markedHiddenCount, type GapView } from '@shared/gapPlayersHidden'
import { HiddenByFiltersNote } from '../../components/HiddenByFiltersNote'
import { MarksList } from '../gear/BisExcluded'
import type { PlayerList } from './useDoneMarks'

export interface MarkedPlayersProps {
  /** Every row the data holds, before the marks are taken off. */
  all: readonly GapRow[]
  players: PlayerList
  /** the list on screen: domain, search, zone and its later rules (Show, I have it, Hide uncertain, Done) */
  view: GapView
}

export function MarkedPlayers({ all, players, view }: MarkedPlayersProps): JSX.Element | null {
  const at = useRef<HTMLSpanElement>(null)
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const { domain, query, zone, later } = view
  const count = useMemo(() => markedHiddenCount(all, players.players, { domain, query, zone, later }), [all, players.players, domain, query, zone, later])
  const names = useMemo(() => markedPlayerNames(players.players, all), [players.players, all])
  // Kept while the list is open, so the last Unmark does not pull it from under the pointer.
  if (count === 0 && anchor === null) return null
  return (
    <Box component="span" ref={at}>
      <HiddenByFiltersNote count={count} reason="marked as player" onShow={() => setAnchor(at.current)} testId="gaps-players-hidden" />
      {anchor !== null && (
        <MarksList
          heading="Marked as players"
          anchor={anchor}
          onClose={() => setAnchor(null)}
          rows={names}
          action={{ label: 'Unmark', run: players.unmark }}
          testId="gaps-players"
          icons={false}
        />
      )}
    </Box>
  )
}
