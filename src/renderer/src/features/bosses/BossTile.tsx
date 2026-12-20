// BossTile — one boss in the TILE view (owner-approved mockup, 2026-12-11). COMPACT is the redesign's portrait
// tile: a 56px portrait in its zone box, framed and lit in the tier colour of what the mode counts (highest
// tier ever on Overall, highest locked this week on This Week), greyed when that is nothing, the tier label on
// its foot, the kill badge in its corner, the hide eye top-right on hover (always on a hidden tile), the week's
// ladder under it, then the icons row (BossIcons.tsx). MEDIUM, COMFORTABLE and LARGE are framed cards
// (BossCardTile.tsx). Resting the pointer on a tile (or focusing it) fills the detail column on the right; a
// click, or Enter, opens the mob page, as every roster card always has.
//
// The e2e reads it as before: `boss-card` with the boss name in `data-boss` (and its size in `data-density`),
// a portrait `img`, the words `not defeated` on an undefeated Overall tile, and the ladder alone in its box
// (bosses-week.e2e.mts).

import type { JSX } from 'react'
import { Box } from '@mui/material'
import type { TargetStatus } from './bossStatus'
import { chipFacts, entryLabel, type ChipFacts, type EntryProps } from './bossCard'
import { BossPortrait } from './BossPortrait'
import { useBossHover } from './BossInfo'
import { BossCardTile } from './BossCardTile'
import { BossIcons } from './BossIcons'
import { HideTargetButton, TargetKilledBadge } from './cardCorners'
import DifficultyLadder from './DifficultyLadder'

/** The Compact tile's portrait. */
const TILE = { w: 56, h: 56 } as const

/** The portrait, its frame and glow, and the tier label on its foot. */
function TilePicture({ s, chip, flash }: { s: TargetStatus; chip: ChipFacts; flash: boolean }): JSX.Element {
  const { w, h } = TILE
  const tc = chip.style.bg
  return (
    <Box
      sx={{
        width: w,
        height: h,
        position: 'relative',
        overflow: 'hidden',
        borderRadius: 1.5,
        border: 2,
        borderColor: flash || chip.on ? tc : 'divider',
        boxShadow: flash ? `0 0 22px ${tc}, 0 0 8px ${tc}` : chip.on ? `0 0 7px ${tc}66` : 'none',
        transform: flash ? 'scale(1.04)' : 'none',
        transition: 'transform 200ms, box-shadow 200ms, border-color 200ms'
      }}
    >
      <BossPortrait target={s.target} width="100%" height={h - 4} dim={!chip.on} />
      <Box
        sx={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          textAlign: 'center',
          fontSize: chip.label.length > 5 ? 8 : 9,
          lineHeight: '12px',
          fontWeight: chip.on ? 800 : 600,
          bgcolor: chip.on ? tc : 'rgba(0,0,0,0.7)',
          color: chip.on ? chip.style.fg : 'text.secondary',
          whiteSpace: 'nowrap'
        }}
      >
        {chip.label}
      </Box>
    </Box>
  )
}

/** The hide eye, top-right: faded in on hover (opacity, so it stays clickable), always on a hidden tile. */
function TileHide({ name, hidden, onToggle }: { name: string; hidden: boolean; onToggle: () => void }): JSX.Element {
  return (
    <Box className="boss-tile-hide" sx={{ position: 'absolute', top: -6, right: -6, zIndex: 2, display: 'flex', opacity: hidden ? 1 : 0, bgcolor: 'background.paper', borderRadius: '50%' }}>
      <HideTargetButton name={name} hidden={hidden} onToggle={onToggle} place="inline" />
    </Box>
  )
}

export function BossTile(props: EntryProps): JSX.Element {
  const { density } = props
  return density === 'compact' ? <BossSmallTile {...props} /> : <BossCardTile {...props} density={density} />
}

/** Compact: the redesign's portrait tile. */
function BossSmallTile({ s, reading, flash, lock, ladder, baseMark, onOpen, hidden, onToggleHidden }: EntryProps): JSX.Element {
  const chip = chipFacts(s, lock)
  const { w } = TILE
  const { hover, shown } = useBossHover(s.target.name, onOpen)
  return (
    <Box
      data-testid="boss-card"
      data-density="compact"
      {...entryLabel(s.target.name)}
      onClick={onOpen}
      {...hover}
      sx={{
        width: w,
        position: 'relative',
        cursor: 'pointer',
        opacity: hidden ? 0.45 : 1,
        borderRadius: 1.5,
        // the tile the panel shows: a ring outside the portrait, so nothing moves
        outline: shown ? '2px solid rgba(111,179,210,0.55)' : 'none',
        outlineOffset: 2,
        '&:focus-visible': { outline: '2px solid', outlineColor: 'secondary.main' },
        '&:hover > .boss-tile-pic': { transform: flash ? undefined : 'translateY(-2px)' },
        // opacity, never display: the eye stays clickable (and visible to the e2e's click), it only fades in
        '&:hover > .boss-tile-hide': { opacity: 1 }
      }}
    >
      <Box className="boss-tile-pic" sx={{ transition: 'transform 150ms' }}>
        <TilePicture s={s} chip={chip} flash={flash} />
      </Box>
      {chip.on && <TargetKilledBadge tier={chip.style} size={16} />}
      {onToggleHidden && <TileHide name={s.target.name} hidden={hidden} onToggle={onToggleHidden} />}
      {ladder && (
        // The ladder alone in its box: the last thing under the portrait (JOS-171; bosses-week.e2e reads it so).
        <Box sx={{ mt: 0.4 }}>
          <DifficultyLadder rungs={ladder} compact baseMark={baseMark} rungSize={7} cornerPad={false} />
        </Box>
      )}
      <Box sx={{ display: 'flex', justifyContent: 'center', mt: 0.25 }}>
        <BossIcons target={s.target} reading={reading} size={10} popover={false} />
      </Box>
    </Box>
  )
}
