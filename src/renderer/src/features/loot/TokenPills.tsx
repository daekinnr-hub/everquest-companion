// loot/TokenPills.tsx — the reincarnation token pills on the Overview's zone strip, and the card they open (owner,
// 2026-12-06, on the mockup: "M1. Maybe B and C?"; B is this, a row of small pills that opens into the card; C is the
// Loot → Currencies token rows and the overlay toast). The numbers and every word are shared/reincarnationTokens.ts.
//
// The pills stay quiet until there is something to say: with no export and no void or crawl line the strip shows none.

import { useState, type JSX, type MouseEvent } from 'react'
import { Box, Button, Paper, Popover, Stack, Typography } from '@mui/material'
import {
  CRAWL_TOKEN,
  PLAIN_TOKEN,
  VOID_HELD_TEXT,
  VOID_TOKEN,
  crawlWarning,
  voidWarning,
  type TokenStatus
} from '@shared/reincarnationTokens'
import { VOID_MOTE } from '@shared/currencyWindow'
import { ItemIcon } from '../../lib/ItemIcon'
import { KnownItemTooltip } from '../../lib/KnownItemTooltip'
import { formatDateTime } from '../../lib/formatDate'
import { useTokenStatus } from './useTokenStatus'

const PILL = { minWidth: 0, py: 0, px: 0.75, lineHeight: 1.4, flexShrink: 0, whiteSpace: 'nowrap', textTransform: 'none' } as const

/** A count of `of`, as filled bars. */
function Meter({ n, of, color }: { n: number; of: number; color: string }): JSX.Element {
  return (
    <Stack direction="row" spacing={0.5} sx={{ mt: 0.5 }} aria-hidden>
      {Array.from({ length: of }, (_, i) => (
        <Box key={i} sx={{ flex: 1, height: 6, borderRadius: 3, bgcolor: i < n ? color : 'action.hover' }} />
      ))}
    </Stack>
  )
}

/** An item name with its icon and the usual item hover. */
function Item({ name }: { name: string }): JSX.Element {
  return (
    <Stack direction="row" spacing={0.75} component="span" sx={{ alignItems: 'center', display: 'inline-flex' }}>
      <ItemIcon name={name} />
      <KnownItemTooltip name={name} clickThrough>
        <Box component="span" sx={{ fontWeight: 600 }}>
          {name}
        </Box>
      </KnownItemTooltip>
    </Stack>
  )
}

function Warning({ text, testid }: { text: string; testid: string }): JSX.Element {
  return (
    <Typography variant="body2" data-testid={testid} sx={{ mt: 0.75, px: 1, py: 0.5, borderRadius: 1, border: 1, borderColor: 'warning.main', color: 'warning.light' }}>
      {text}
    </Typography>
  )
}

/** The card the pills open: the void line, the crawl line, the plain tokens. */
export function TokenCard({ s }: { s: TokenStatus }): JSX.Element {
  const vw = voidWarning(s.void)
  const cw = crawlWarning(s.crawl)
  return (
    <Paper variant="outlined" sx={{ p: 1.5, width: 420, maxWidth: '90vw', display: 'grid', gap: 1.25 }} data-testid="token-card">
      <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
        Reincarnation tokens
      </Typography>
      <Box data-testid="token-card-void">
        <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', gap: 1 }}>
          <Item name={VOID_MOTE} />
          <Typography variant="body2" sx={{ fontVariantNumeric: 'tabular-nums', fontWeight: 700 }}>
            {`${String(s.void.week)} of ${String(s.void.cap)} raid tasks this week`}
          </Typography>
        </Stack>
        <Meter n={s.void.week} of={s.void.cap} color="secondary.main" />
        {s.void.tokenHeld === true && (
          <Typography variant="caption" component="div" sx={{ mt: 0.5, color: 'text.secondary' }}>
            {`${VOID_TOKEN}: ${VOID_HELD_TEXT}`}
          </Typography>
        )}
        {vw !== null && <Warning text={vw} testid="token-card-void-warning" />}
      </Box>
      <Box data-testid="token-card-crawl">
        <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', gap: 1 }}>
          <Item name={CRAWL_TOKEN} />
          <Typography variant="body2" sx={{ fontVariantNumeric: 'tabular-nums', fontWeight: 700, whiteSpace: 'nowrap' }}>
            {`${String(s.crawl.progress)} of ${String(s.crawl.need)}`}
          </Typography>
        </Stack>
        <Meter n={s.crawl.progress} of={s.crawl.need} color="info.main" />
        <Typography variant="caption" component="div" sx={{ mt: 0.5, color: 'text.secondary' }}>
          {`${String(s.crawl.week)} crawl${s.crawl.week === 1 ? '' : 's'} this week`}
          {s.crawl.heldSince !== undefined && ` · token held since ${formatDateTime(s.crawl.heldSince)}`}
        </Typography>
        {cw !== null && <Warning text={cw} testid="token-card-crawl-warning" />}
      </Box>
      {s.plain !== null && s.plain > 0 && (
        <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', gap: 1 }} data-testid="token-card-plain">
          <Item name={PLAIN_TOKEN} />
          <Typography variant="body2" sx={{ fontWeight: 700 }}>{`×${String(s.plain)}`}</Typography>
        </Stack>
      )}
    </Paper>
  )
}

/** Is there anything for the pills to say? */
const worthShowing = (s: TokenStatus): boolean => s.void.week > 0 || s.void.tokenHeld !== null || s.crawl.week > 0 || s.crawl.tokenHeld !== null

/** The pills: void this week, crawls toward a token, plain tokens held; a click opens the card. */
export function TokenPills(): JSX.Element | null {
  const s = useTokenStatus()
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  if (!worthShowing(s)) return null
  const open = (e: MouseEvent<HTMLElement>): void => setAnchor(e.currentTarget)
  const crawlHeld = s.crawl.tokenHeld === true
  return (
    <>
      <Button size="small" data-testid="token-pill-void" onClick={open} color={s.void.tokenHeld === true ? 'warning' : 'primary'} sx={PILL}>
        {`Void ${String(s.void.week)}/${String(s.void.cap)}${s.void.tokenHeld === true ? ' · token held' : ''}`}
      </Button>
      <Button size="small" data-testid="token-pill-crawl" onClick={open} color={crawlHeld ? 'warning' : 'primary'} sx={PILL}>
        {crawlHeld ? 'Crawls: token held, wasted' : `Crawls ${String(s.crawl.progress)}/${String(s.crawl.need)}`}
      </Button>
      {s.plain !== null && s.plain > 0 && (
        <Button size="small" data-testid="token-pill-plain" onClick={open} sx={PILL}>
          {`Token of Reincarnation ×${String(s.plain)}`}
        </Button>
      )}
      <Popover
        open={anchor !== null}
        anchorEl={anchor}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
        transformOrigin={{ vertical: 'top', horizontal: 'left' }}
      >
        <TokenCard s={s} />
      </Popover>
    </>
  )
}
