// quests/QuestAwayTag.tsx — the yellow "In bank" tag of an input held but not on you (owner 2026-12-08: "It's not in my
// hand it's in my bank!!!!", then "make it like YELLOW with IN bank or something"). The words are
// shared/quests/questAway.ts; the hover says what to do and the export the counts are from.

import type { JSX } from 'react'
import { Box } from '@mui/material'
import { questAwayTag, questAwayWords, type QuestAway } from '@shared/quests/questAway'
import { GOOD_BAD_STANDARD, goodBadVar } from '@shared/goodBad'
import { formatDateTime } from '../../lib/formatDate'

/** The theme's caution yellow as a CSS colour (it follows the colorblind look), for a box shadow or a hex-only spot. */
export const QUEST_AWAY_COLOR = goodBadVar('warn', GOOD_BAD_STANDARD.warn)

/** "Dec 8, 20:12": an export's time, local. */
export const questAwayTime = (ms: number): string => formatDateTime(ms, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })

/** The hover sentence: "In bank: take it out of the bank (as of your inventory export, Dec 8, 20:12: ...)". */
export const questAwayTitle = (a: QuestAway): string => `${questAwayTag(a)}: ${questAwayWords(a, questAwayTime).replace(/^[^:]*: /, '')}`

export function QuestAwayTag({ away }: { away: QuestAway }): JSX.Element {
  return (
    <Box component="span" data-testid="quest-away" title={questAwayTitle(away)} sx={{ color: 'warning.main', fontSize: 12, fontWeight: 600, ml: 0.75 }}>
      {`${questAwayTag(away)}: ${away.of === undefined ? 'take it out' : `take ${String(away.count)} out`}`}
    </Box>
  )
}
