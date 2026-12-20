// BossCardTile — one boss in the TILE view as a framed card, at the three sizes above Compact (owner,
// 2026-12-12: "let's do 4 sizes on each, biggest being LARGE" and "the current large isn't big enough").
// The card is the roster card from before the redesign (main_community at 167236dae^, BossSections.TargetCard):
// the portrait with the tier chip on its top-right corner, the kill tick top-left, the caption under it, and
// the card's footer inside its frame: the icons row on the left, the hide eye on the right (2026-12-12: the
// icons hung under the frame, looking like part of the card below). What is new around it is the redesign's:
// the zone-box packing, the icons row, and the detail panel on the right that the card's hover fills.
//
//   MEDIUM       120px, 70px portrait: name, then the date (the old card at its Compact density)
//   COMFORTABLE  164px, 104px portrait: name, zone, date · kills
//   LARGE        224px, 144px portrait: name, zone, the voidling line, date · kills (bigger than the old card
//                at its Comfortable density, ~195px and 120px, which the owner found too small)
// An undefeated card has no date line: its chip already says `not defeated`, and the line said it twice.
// On This Week the caption ends in the week's five rungs instead of the date.
//
// The e2e contract is the Tile's (BossTile.tsx): `boss-card` with `data-boss` and `data-density`, a portrait
// img, `not defeated` on an undefeated Overall card (the chip), and the ladder alone at the end of its box.

import type { JSX } from 'react'
import { Box, Paper, Typography } from '@mui/material'
import type { TargetStatus } from './bossStatus'
import { chipFacts, entryLabel, killCountText, killDateTitle, LIST_KILL_LONG, type ChipFacts, type EntryProps } from './bossCard'
import { BossPortrait } from './BossPortrait'
import { useBossHover } from './BossInfo'
import { BossIcons } from './BossIcons'
import { HideTargetButton, TargetKilledBadge } from './cardCorners'
import DifficultyLadder from './DifficultyLadder'
import { voidlingLine } from './raidEras'
import { formatDate } from '../../lib/formatDate'
import { Tooltip } from '../../lib/Tooltip'

/** The three card sizes: width, portrait height, the caption's type sizes and least height, the icons. */
export const CARD_SIZE = {
  medium: { w: 120, h: 70, name: 12, line: 11, chip: 11, minCaption: 52, rung: 14, icons: 13 },
  comfortable: { w: 164, h: 104, name: 13, line: 11.5, chip: 12, minCaption: 72, rung: 16, icons: 14 },
  large: { w: 224, h: 144, name: 15, line: 12.5, chip: 13, minCaption: 98, rung: 20, icons: 16 }
} as const

export type CardDensity = keyof typeof CARD_SIZE
type Size = (typeof CARD_SIZE)[CardDensity]

/** The portrait and the tier chip over its top-right corner ("not defeated" on a neutral scrim). */
function CardMedia({ s, chip, size }: { s: TargetStatus; chip: ChipFacts; size: Size }): JSX.Element {
  return (
    <Box sx={{ position: 'relative' }}>
      <BossPortrait target={s.target} width="100%" height={size.h} dim={!chip.on} />
      <Box
        component="span"
        sx={{
          position: 'absolute',
          top: 4,
          right: 4,
          height: size.chip + 9,
          lineHeight: `${String(size.chip + 9)}px`,
          px: 0.75,
          borderRadius: 2.5,
          fontSize: size.chip,
          fontWeight: 700,
          whiteSpace: 'nowrap',
          bgcolor: chip.on ? chip.style.bg : 'rgba(0,0,0,0.65)',
          color: chip.on ? chip.style.fg : '#fff'
        }}
      >
        {chip.label}
      </Box>
    </Box>
  )
}

/** One small caption line, cut with an ellipsis (its hover has it whole). */
function Line({ text, size, testId }: { text: string; size: Size; testId?: string }): JSX.Element {
  return (
    <Typography noWrap data-testid={testId} title={text} sx={{ fontSize: size.line, lineHeight: 1.45, color: 'text.secondary' }}>
      {text}
    </Typography>
  )
}

/** The last kill: Medium the date alone, the bigger cards the date and the count; nothing when none (the chip says it). */
function KillDate({ s, size, counted }: { s: TargetStatus; size: Size; counted: boolean }): JSX.Element | null {
  if (!s.killed) return null
  return (
    <Tooltip title={killDateTitle(s)}>
      <Typography noWrap sx={{ fontSize: size.line, lineHeight: 1.45, color: 'text.secondary' }}>
        {s.fromList ? LIST_KILL_LONG : formatDate(s.lastTs || s.firstTs)}
        {counted && !s.fromList && ` · ${killCountText(s.count)}`}
      </Typography>
    </Tooltip>
  )
}

/** The name, the lines its size carries, then the week's ladder (the last thing in the box) or the date. */
function CardCaption({ s, density, reading, ladder, baseMark }: { s: TargetStatus; density: CardDensity } & Pick<EntryProps, 'reading' | 'ladder' | 'baseMark'>): JSX.Element {
  const size = CARD_SIZE[density]
  const { v } = reading
  const roomy = density !== 'medium'
  return (
    // the same least height on every card of a size, so an undefeated card is as tall as its neighbours
    <Box sx={{ p: roomy ? 1 : 0.75, minHeight: size.minCaption }}>
      <Typography noWrap title={s.target.name} sx={{ fontSize: size.name, lineHeight: 1.4, fontWeight: 600, color: s.killed ? 'text.primary' : 'text.secondary' }}>
        {s.target.name}
      </Typography>
      {roomy && <Line text={s.target.zone ?? ''} size={size} />}
      {density === 'large' && v !== undefined && <Line text={voidlingLine(v)} size={size} testId="boss-card-voidling" />}
      {ladder ? (
        <DifficultyLadder rungs={ladder} compact={!roomy} rungSize={size.rung} baseMark={baseMark} />
      ) : (
        <KillDate s={s} size={size} counted={roomy} />
      )}
    </Box>
  )
}

export function BossCardTile({ s, density, reading, flash, lock, ladder, baseMark, onOpen, hidden, onToggleHidden }: EntryProps & { density: CardDensity }): JSX.Element {
  const size = CARD_SIZE[density]
  const chip = chipFacts(s, lock)
  const tc = chip.style.bg
  const { hover, shown } = useBossHover(s.target.name, onOpen)
  return (
    <Box
      data-testid="boss-card"
      data-density={density}
      {...entryLabel(s.target.name)}
      onClick={onOpen}
      {...hover}
      sx={{ width: size.w, cursor: 'pointer', opacity: hidden ? 0.45 : 1, outline: 'none', borderRadius: 1, '&:focus-visible > .boss-card-frame': { outline: '1px solid', outlineColor: 'secondary.main' } }}
    >
      <Paper
        variant="outlined"
        className="boss-card-frame"
        sx={{
          overflow: 'hidden',
          position: 'relative',
          borderWidth: 2,
          borderColor: flash || chip.on ? tc : 'divider',
          boxShadow: flash ? `0 0 22px ${tc}, 0 0 8px ${tc}` : shown ? '0 0 0 2px rgba(111,179,210,0.55)' : chip.on ? `0 0 10px ${tc}55` : 'none',
          transform: flash ? 'scale(1.04)' : 'none',
          transition: 'transform 200ms, box-shadow 200ms, border-color 200ms',
          '&:hover': { transform: flash ? 'scale(1.04)' : 'translateY(-2px)' }
        }}
      >
        {chip.on && <TargetKilledBadge tier={chip.style} size={density === 'large' ? 24 : 20} />}
        <CardMedia s={s} chip={chip} size={size} />
        <CardCaption s={s} density={density} reading={reading} ladder={ladder} baseMark={baseMark} />
        <Box data-testid="boss-card-footer" sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 0.5, px: density === 'medium' ? 0.5 : 0.75, pb: 0.5, minHeight: size.icons + 8 }}>
          <BossIcons target={s.target} reading={reading} size={size.icons} popover={false} />
          {onToggleHidden && <HideTargetButton name={s.target.name} hidden={hidden} onToggle={onToggleHidden} place="inline" />}
        </Box>
      </Paper>
    </Box>
  )
}
