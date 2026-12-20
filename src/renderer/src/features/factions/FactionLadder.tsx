// factions/FactionLadder.tsx — the /con ladder as a strip: every rung in its colour, equal widths,
// and (on a row) a marker where the standing sits. The legend above the table names each rung and its
// range, so a chip reading `amiable` has a meaning on screen (owner ask, 2026-10-12).

import { type JSX } from 'react'
import { Box, Typography } from '@mui/material'
import { CONSIDER_FACTION_COLOR, CONSIDER_FACTION_LABEL } from '@shared/considerFaction'
import { GameCommand } from '../../lib/GameCommand'
import { TIER_BANDS, factionTier, ladderPosition, nextTier, tierRange, tierRangeShort } from './factionTiers'

// THE LEGEND'S SHAPE (owner, 2026-12-09: "make this fancier like the left and right edges of the entire set of faction
// levels come to a rounded point"): every rung is a chevron that nests into the next, and the two ends (KOS, ally) taper
// to a point, so the strip reads as one arrow from hatred to love. `TIP` is the chevron depth, `END` the end taper; the
// rungs overlap by TIP minus the 2px seam so the old gap survives as a thin dark notch.
const TIP = 9
const END = 16
const SEAM = 2

/** The clip for rung `i` of `n`: a point at the far ends, a notch and a point between. */
export function rungClip(i: number, n: number): string {
  const px = (v: number): string => `${String(v)}px`
  const r = i === n - 1 ? END : TIP
  // clockwise from the top-left corner: top edge, the right point, bottom edge, then the left edge
  // traced back up (the far-left point on the first rung, the notch the previous rung nests into on the rest)
  const top = i === 0 ? `${px(END)} 0` : '0 0'
  const leftEdge = i === 0 ? `${px(END)} 100%, 0 50%` : `0 100%, ${px(TIP)} 50%`
  return `polygon(${top}, calc(100% - ${px(r)}) 0, 100% 50%, calc(100% - ${px(r)}) 100%, ${leftEdge})`
}

/** What a row's strip says on hover: the number, the rung, and the next rung up. */
export function ladderTitle(standing: number, toMax: number): string {
  const here = CONSIDER_FACTION_LABEL[factionTier(standing)]
  const next = nextTier(standing)
  const up =
    next === null
      ? 'top rung'
      : `${CONSIDER_FACTION_LABEL[next.faction]} at ${String(next.floor)}, ${String(next.floor - standing)} to go`
  return `${String(standing)}, ${here} · ${up} · ${String(toMax)} to max`
}

/** A row's strip: the rungs, faint, and a marker at the standing. */
export function LadderBar({ standing, title }: { standing: number; title: string }): JSX.Element {
  return (
    <Box title={title} sx={{ position: 'relative', display: 'flex', height: 8, borderRadius: 1, overflow: 'hidden' }}>
      {TIER_BANDS.map((b) => (
        <Box key={b.faction} sx={{ flex: 1, bgcolor: CONSIDER_FACTION_COLOR[b.faction], opacity: 0.35 }} />
      ))}
      <Box
        data-testid="factions-ladder-marker"
        sx={{
          position: 'absolute',
          top: 0,
          bottom: 0,
          width: 3,
          ml: '-1px',
          left: `${String(ladderPosition(standing) * 100)}%`,
          bgcolor: 'text.primary'
        }}
      />
    </Box>
  )
}

/** The legend: every rung by name in its colour, shaped as one arrow (`rungClip`), its range on a smaller line inside the bar and on the hover (owner,
 *  2026-12-07: a clean legend, no developer captions; then "can we put the ranges back inside here?"). The range
 *  reads "-2000 to -751" while the legend is wide and "-2000…-751" when it is narrow (a container query on the
 *  legend's own width), wrapping at the "…" if even that does not fit; black text, at least 4.5:1 on every rung
 *  colour (tests/factionLadder.test.mts). The floors are the classic-EQ thresholds (factionTiers.ts). One plain line under it says
 *  why /con still matters: the game's rung adds race, class, deity and illusion to the raw points (owner, 2026-12-04). */
export function LadderLegend(): JSX.Element {
  return (
    <Box data-testid="factions-ladder-legend" sx={{ pb: 1, containerType: 'inline-size' }}>
      <Box data-testid="factions-ladder-arrow" sx={{ display: 'flex', filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.5))' }}>
        {TIER_BANDS.map((b, i) => (
          <Box
            key={b.faction}
            title={`${CONSIDER_FACTION_LABEL[b.faction]}: ${tierRange(b)}`}
            sx={{
              flex: 1,
              minWidth: 0,
              textAlign: 'center',
              ml: i === 0 ? 0 : `${String(SEAM - TIP)}px`,
              // the ends carry the taper, the middles a notch on the left: pad the text clear of both
              pl: `${String(i === 0 ? END - 4 : TIP)}px`,
              pr: `${String(i === TIER_BANDS.length - 1 ? END - 4 : TIP - 2)}px`,
              clipPath: rungClip(i, TIER_BANDS.length),
              background: `linear-gradient(180deg, rgba(255,255,255,0.22) 0%, rgba(255,255,255,0) 55%), ${CONSIDER_FACTION_COLOR[b.faction]}`,
              cursor: 'help',
              transition: 'filter 120ms',
              '&:hover': { filter: 'brightness(1.12)' }
            }}
          >
            <Typography variant="caption" noWrap sx={{ display: 'block', color: 'common.black', fontWeight: 600, lineHeight: 1.6, px: 0.5 }}>
              {CONSIDER_FACTION_LABEL[b.faction]}
            </Typography>
            <Typography
              variant="caption"
              data-testid="factions-ladder-range"
              sx={{
                display: 'block',
                color: 'common.black',
                fontSize: 10,
                lineHeight: 1.3,
                pb: 0.25,
                px: 0.25,
                fontVariantNumeric: 'tabular-nums',
                '& .long': { display: 'inline' },
                '& .short': { display: 'none' },
                '@container (max-width: 860px)': { '& .long': { display: 'none' }, '& .short': { display: 'inline' } }
              }}
            >
              <span className="long">{tierRange(b)}</span>
              {/* a zero-width space after the "…" lets a very narrow bar wrap the range to two lines */}
              <span className="short">{tierRangeShort(b).replace('…', '…​')}</span>
            </Typography>
          </Box>
        ))}
      </Box>
      <Typography variant="caption" data-testid="factions-con-note" sx={{ color: 'text.secondary', display: 'block', pt: 0.5 }}>
        Your race, class, deity and illusions change how NPCs see you. <GameCommand cmd="/con" /> before a hand-in.
      </Typography>
    </Box>
  )
}
