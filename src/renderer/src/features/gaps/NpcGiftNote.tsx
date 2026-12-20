// NpcGiftNote — who handed the item over for a keyword, as the log suggests (shared/gapNpcGifts.ts;
// owner, 2026-12-04: "you can get the rest from my log and my SAY messages"), or by the game's give line
// (owner, 2026-12-05: moved from `|notes` to `|dropsfrom`), or by a quest page's talk step when the log has
// none (shared/gapQuestGifts.ts, owner 2026-12-10: the Shaman Epic's Small Gem). The page's dropsfrom has
// it already, a new page's or a known page's Update row (gapGiftUpdates.ts); the note says where it came
// from (`giftSource`) and leaves it out in one click, never a confirm first.

import { type JSX } from 'react'
import { Button, Stack, Typography } from '@mui/material'
import { giftLine, giftSource, rowGift } from '@shared/gapNpcGifts'
import type { GapRow } from '@shared/gaps'
import { Tooltip } from '../../lib/Tooltip'
import { saveGapEdit } from './gapEditsStore'

export default function NpcGiftNote({ row }: { row: GapRow }): JSX.Element | null {
  const gift = rowGift(row)
  if (gift === undefined) return null
  const left = row.edit?.noGiver === true
  const keep = (noGiver: boolean): void => saveGapEdit(row, { ...row.edit, noGiver: noGiver ? true : undefined })
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }} useFlexGap data-testid="gaps-npc-gift">
      <Typography variant="body2" sx={{ color: left ? 'text.secondary' : 'info.main', textDecoration: left ? 'line-through' : 'none' }}>
        {giftLine(gift)}
      </Typography>
      <Typography variant="caption" sx={{ color: 'warning.main' }}>
        {left ? 'Left out of the page.' : giftSource(gift)}
      </Typography>
      <Tooltip title={left ? 'Put this giver back in the page.' : "Leave this giver out of the page's dropsfrom."}>
        <Button size="small" color={left ? 'primary' : 'warning'} onClick={() => keep(!left)} data-testid={left ? 'gaps-npc-gift-restore' : 'gaps-npc-gift-remove'}>
          {left ? 'Put back' : 'Remove'}
        </Button>
      </Tooltip>
    </Stack>
  )
}
