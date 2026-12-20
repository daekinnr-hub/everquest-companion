// lib/KeyPieceLine.tsx — "Piece of the Key of Veeshan (opens Veeshan's Peak)" (owner, 2026-12-08, Q48: should an
// item show which zone key it is a piece of, from the wiki's key quests? "if we know yes"). One line per key the
// item is a piece of, shared by the item hover card (lib/KnownItemTooltip) and the item page's "What it's for"
// (features/loot/itemPage/ItemUses). The pieces are the items the key quest's own wiki page links
// (shared/zoneKeys.ts `keyPiecesOf`); an item no key quest links draws nothing. The key's name is the caller's
// (a hoverable card, a link to its item page); the zone opens the Maps tab where the app published that door
// (lib/mapZoneLink), plain text anywhere else (an overlay window, a nested card).

import type { JSX, ReactNode } from 'react'
import { Box } from '@mui/material'
import { keyPiecesOf } from '@shared/zoneKeys'
import { CellLink } from './CellLink'
import { useMapZoneOpener } from './mapZoneLink'

/** The zone keys an item is a piece of, one line each, or nothing. */
export function KeyPieceLines({
  item,
  keyName = (key) => key,
  fontSize = 'inherit',
  color
}: {
  item: string
  /** how the key's name is drawn (a hover card, a link); its text by default */
  keyName?: (key: string) => ReactNode
  fontSize?: number | string
  color?: string
}): JSX.Element | null {
  const openZone = useMapZoneOpener()
  const keys = keyPiecesOf(item)
  if (keys.length === 0) return null
  return (
    <Box data-testid="key-piece" sx={{ fontSize, color, lineHeight: 1.4 }}>
      {keys.map((k) => (
        <Box key={k.key} data-key={k.key} title={k.quests.length > 0 ? `The wiki's ${k.quests.map((q) => q.page).join(' and ')} needs it.` : undefined}>
          Piece of the {keyName(k.key)} (opens{' '}
          {openZone === undefined ? k.zone : <CellLink text={k.zone} onOpen={() => openZone(k.stem)} />})
        </Box>
      ))}
    </Box>
  )
}
