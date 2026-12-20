// BossPortrait — a raid target's wiki portrait, or its initials when there is none or it fails to load.
// One component for every size the board draws (the Tile, a Comfortable List row, the detail panel).

import { type JSX, useState } from 'react'
import { Box } from '@mui/material'
import type { RaidTarget } from '@shared/types'
import { cachedImageUrl } from '../../lib/imageUrl'
import { bossInitials } from './bossCard'

/**
 * @param width   a number of px, or '100%' to fill the parent
 * @param dim     undefeated / open: greyscale and darker
 */
export function BossPortrait({
  target,
  width,
  height,
  dim
}: {
  target: RaidTarget
  width: number | '100%'
  height: number
  dim?: boolean
}): JSX.Element {
  const [failed, setFailed] = useState(false)
  if (target.image && !failed) {
    return (
      <Box
        component="img"
        // NEVER the raw `target.image`. `bosses.json` carries real wiki URLs (scraped data stays
        // honest), but a portrait is downloaded at most ONCE ever, so it is served from the app's
        // permanent cache (and shipped ones from the install). A refused URL or a 404 falls through
        // to the initials below via onError.
        src={cachedImageUrl(target.image)}
        alt={target.name}
        onError={() => setFailed(true)}
        sx={{
          width,
          height,
          flexShrink: 0,
          objectFit: 'cover',
          objectPosition: 'top',
          display: 'block',
          filter: dim ? 'grayscale(1) brightness(0.5)' : 'none'
        }}
      />
    )
  }
  return (
    <Box
      sx={{
        width,
        height,
        flexShrink: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        bgcolor: 'action.hover',
        color: 'text.disabled',
        fontSize: Math.max(12, Math.round(height / 3.2)),
        fontWeight: 700
      }}
    >
      {bossInitials(target.name)}
    </Box>
  )
}
