// BossListRow — one boss in the LIST view (owner-approved mockup, 2026-12-11; four sizes since 2026-12-12).
//   COMPACT      one 24px line: the kill badge, the name, the icons (voidling, wish star, class-quest scroll,
//                notepad: BossIcons.tsx), the tier chip, then the date (Overall) or the week's five rungs (This
//                Week), and the hide eye.
//   MEDIUM       the same one line with a 32px portrait and a bigger name; no subline, no drops.
//   COMFORTABLE  a 40px portrait, a subline (zone, level and class, the other name, three of the quests that
//                need the boss), the date or rungs under the name, a second line with the voidling and up to
//                three drops worth a glance (wish-listed first, then quest items), then your note's first line.
//   LARGE        the same at a 64px portrait and bigger type: every quest, up to five drops, three note lines.
// The row's left edge and badge wear the tier colour of what the mode counts. Resting the pointer on the row
// (or focusing it) shows the boss in the detail panel on the right (BossInfo.useBossHover); a click, or Enter,
// opens the mob page.

import { type JSX, useMemo } from 'react'
import { Box, Stack, Typography } from '@mui/material'
import { hasWish } from '@shared/planner/wishlist'
import type { TargetStatus } from './bossStatus'
import type { BossDensity } from './raidBoard'
import { chipFacts, chipName, entryLabel, killCountText, killDateTitle, LIST_KILL_LONG, LIST_KILL_SHORT, type ChipFacts, type EntryProps } from './bossCard'
import { BossPortrait } from './BossPortrait'
import { BossIcons, voidlingTitle } from './BossIcons'
import { VoidlingGlyph } from '../../lib/VoidlingGlyph'
import { useBossHover } from './BossInfo'
import { HideTargetButton, TargetKilledBadge } from './cardCorners'
import DifficultyLadder from './DifficultyLadder'
import type { FitColumn } from '../../lib/columnFit'
import { voidlingShort } from './raidEras'
import { levelClassText, notableDrops, questNeeds } from './raidIntel'
import type { BossReading, BossView } from './bossReadings'
import { useRaidNote } from './useRaidNotes'
import { formatDate } from '../../lib/formatDate'
import { Tooltip } from '../../lib/Tooltip'
import { ItemIcon } from '../../lib/ItemIcon'
import { sourceItemKey } from '../../lib/itemSources'
import { itemBaseName } from '@shared/itemStats'
import WishStar from '../wishlist/WishStar'
import { useWishlist } from '../wishlist/useWishlist'
import { wishFromGear } from '../wishlist/wishSearch'

/**
 * What each size draws: the portrait (0 = none), the name and subline type, the badge and icons, and for the
 * two tall sizes (`tall`) how many quests, drops and note lines. `indent` lines the second line up under the name.
 */
const ROW = {
  compact: { portrait: 0, name: 13, sub: 11, badge: 14, icons: 12, tall: false, quests: 0, drops: 0, noteLines: 0 },
  medium: { portrait: 32, name: 14, sub: 11, badge: 16, icons: 13, tall: false, quests: 0, drops: 0, noteLines: 0 },
  comfortable: { portrait: 40, name: 14, sub: 11, badge: 18, icons: 14, tall: true, quests: 3, drops: 3, noteLines: 1 },
  large: { portrait: 64, name: 16, sub: 12, badge: 20, icons: 16, tall: true, quests: 99, drops: 5, noteLines: 3 }
} as const satisfies Record<BossDensity, object>
type RowSize = (typeof ROW)[BossDensity]
/**
 * THE LIST'S COLUMN FITS ITS NAMES (owner, 2026-12-12: "just allow things to increase to maximums if they need
 * to (set some max)"). A one-line size's name gives up its room first, so a column narrower than the
 * longest name plus the row's fixed parts cut "Commander Grimsnarl" to "Commander Grims…". The era flow
 * (BossView) makes its columns at least `listNameFit`'s width over every target plus `listRowFixedPx`; the
 * tall sizes wrap their names and keep their column.
 */
export function listNameFit(density: BossDensity): FitColumn<TargetStatus> {
  return { id: 'name', label: '', kind: 'name', size: ROW[density].name, weight: 600, cell: (s) => s.target.name }
}
/** A one-line row's parts beside the name: border and padding, badge, portrait, icons, tier pill and rungs, the hide button, the gaps. */
export function listRowFixedPx(density: BossDensity): number {
  const r: RowSize = ROW[density]
  const gap = r.portrait > 0 ? 8 : 4
  const icons = 3 * (r.icons + 2) + 4
  return 2 + 8 + Math.max(18, r.badge) + gap + (r.portrait > 0 ? r.portrait + gap : 0) + gap + icons + gap + 34 + 84 + gap + 28
}
const indent = (r: RowSize): string => `${String(Math.max(18, r.badge) + 8 + r.portrait + 8)}px`

/** The tier chip as a pill; an unlit one is the neutral scrim ("open", "not defeated"). */
export function TierPill({ chip }: { chip: ChipFacts }): JSX.Element {
  return (
    <Box
      component="span"
      sx={{
        display: 'inline-block',
        fontSize: 11,
        fontWeight: chip.on ? 700 : 600,
        lineHeight: '18px',
        borderRadius: 2.5,
        px: 0.75,
        whiteSpace: 'nowrap',
        bgcolor: chip.on ? chip.style.bg : 'rgba(0,0,0,0.65)',
        color: chip.on ? chip.style.fg : '#fff'
      }}
    >
      {chip.label}
    </Box>
  )
}

/** Overall's tail: the last kill's date (hover: first and last), or the undefeated mark. */
/** Compact's date: month and day, the year only when it is not this one (the hover has the full date). */
const SHORT_DAY: Intl.DateTimeFormatOptions = { month: 'numeric', day: 'numeric' }
function rowDate(ts: number, comfortable: boolean): string {
  if (comfortable || new Date(ts).getFullYear() !== new Date().getFullYear()) return formatDate(ts)
  return formatDate(ts, SHORT_DAY)
}

function DateCell({ s, comfortable }: { s: TargetStatus; comfortable: boolean }): JSX.Element {
  const sx = { width: comfortable ? 'auto' : 44, flexShrink: 0, textAlign: comfortable ? 'left' : 'right', fontSize: 12, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' } as const
  if (!s.killed) {
    return (
      <Typography component="span" title="not defeated" sx={{ ...sx, color: 'text.disabled', fontStyle: 'italic' }}>
        {comfortable ? 'not defeated' : '-'}
      </Typography>
    )
  }
  // A kill only the achievements export states has no date: the cell names its source (the hover says the rest).
  const when = s.fromList ? (comfortable ? LIST_KILL_LONG : LIST_KILL_SHORT) : rowDate(s.lastTs || s.firstTs, comfortable)
  return (
    <Tooltip title={killDateTitle(s)}>
      <Typography component="span" sx={{ ...sx, color: 'text.secondary' }}>
        {when}
      </Typography>
    </Tooltip>
  )
}

/** The tall sizes' subline: zone, level and class, the other name, the quests that need the boss (yours gold, first). */
function Subline({ s, view, r }: { s: TargetStatus; view: BossView | null; r: RowSize }): JSX.Element {
  const intel = view?.intel
  const mine = view?.facts.classQuests ?? []
  const quests = [...mine, ...(view?.facts.quests ?? []).filter((q) => !mine.includes(q))]
  const parts = [s.target.zone ?? '', intel ? levelClassText(intel) : '', intel?.otherNames[0] ? `aka ${intel.otherNames[0]}` : ''].filter(Boolean)
  return (
    <Typography
      component="span"
      title={quests.length ? `Needed for: ${quests.join(', ')}` : undefined}
      sx={{ display: 'block', fontSize: r.sub, lineHeight: 1.35, color: 'text.secondary' }}
    >
      {parts.join(' · ')}
      {quests.length > 0 && ' · for '}
      {quests.slice(0, r.quests).map((q, i) => (
        <Box key={q} component="span" sx={mine.includes(q) ? { color: 'primary.main', fontWeight: 600 } : undefined}>
          {i > 0 && ', '}
          {q}
        </Box>
      ))}
      {quests.length > r.quests && ` +${String(quests.length - r.quests)}`}
    </Typography>
  )
}

/** One drop on the second line: its icon, its name, the wish star. */
function DropChip({ item }: { item: string }): JSX.Element | null {
  const wishlist = useWishlist()
  const key = sourceItemKey(item)
  const wished = wishlist.ready && hasWish(wishlist.list, key)
  return (
    <Box
      component="span"
      title={item}
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 0.5,
        flex: 'none',
        border: 1,
        borderColor: wished ? 'warning.main' : 'divider',
        borderRadius: 2.5,
        pl: 0.25,
        fontSize: 11,
        lineHeight: '22px',
        whiteSpace: 'nowrap'
      }}
    >
      <ItemIcon name={item} />
      <Box component="span">{chipName(item)}</Box>
      {wishlist.ready && (
        <WishStar
          name={item}
          wished={wished}
          testId="boss-row-wish"
          onToggle={() => (wished ? wishlist.remove(key) : wishlist.add(wishFromGear({ key, name: itemBaseName(item) }, Date.now())))}
        />
      )}
    </Box>
  )
}

/** The tall sizes' second line: the voidling where the board knows it, then the drops worth a glance. */
function SecondLine({ s, reading, r }: { s: TargetStatus; reading: BossReading; r: RowSize }): JSX.Element | null {
  const { v, view } = reading
  // The SHOWN drops (bossDrops.ts), the panel's own list: a row never offers a drop the panel hides.
  const drops = useMemo(
    () => (view ? notableDrops(view.drops.shown, { wished: (item) => view.facts.wished.includes(item), quest: (item) => questNeeds(view.raid.byItem, item) }, r.drops) : []),
    [view, r.drops]
  )
  if (v === undefined && drops.length === 0) return null
  return (
    // wraps onto another line rather than clipping a name
    <Stack direction="row" useFlexGap sx={{ ml: indent(r), mt: 0.5, gap: 0.5, flexWrap: 'wrap', alignItems: 'center' }}>
      {v !== undefined && (
        <Typography
          component="span"
          noWrap
          data-testid="boss-card-voidling"
          title={voidlingTitle(v)}
          sx={{ flexShrink: 0, display: 'inline-flex', alignItems: 'center', gap: 0.4, fontSize: 11, lineHeight: '20px', pl: 0.4, pr: 0.75, borderRadius: 2.5, color: '#ffd6db', bgcolor: 'rgba(110,18,34,0.5)', border: '1px solid rgba(224,90,107,0.5)' }}
        >
          <VoidlingGlyph size={14} />
          {voidlingShort(v, s.target.zone)}
        </Typography>
      )}
      {drops.map((item) => (
        <DropChip key={item} item={item} />
      ))}
    </Stack>
  )
}

/** The tall sizes: your note's first line (Large: its first three), under the drops. */
function NoteLine({ name, r }: { name: string; r: RowSize }): JSX.Element | null {
  const note = useRaidNote(name)
  if (note.text === '') return null
  // each written line on its own, cut at the column's edge (the hover has the whole note)
  const lines = note.text.split('\n').filter((l) => l.trim() !== '').slice(0, r.noteLines)
  return (
    <Box data-testid="boss-row-note" title={note.text} sx={{ ml: indent(r), mt: 0.4, color: '#e8d9a8' }}>
      {lines.map((l, i) => (
        <Typography key={i} noWrap sx={{ fontSize: r.noteLines > 1 ? 13 : 12, lineHeight: 1.4 }}>
          {l}
        </Typography>
      ))}
    </Box>
  )
}

/** The row's look: the tier edge, the hover, the one the panel shows, the live-kill flash, the dimmed hidden state. */
function rowSx(chip: ChipFacts, flash: boolean, hidden: boolean, look: { tall: boolean; shown: boolean; py: number }): object {
  const { tall, shown } = look
  const tc = chip.style.bg
  return {
    borderLeft: '2px solid',
    borderLeftColor: chip.on || flash ? tc : 'transparent',
    borderRadius: 0.5,
    px: tall ? 0.75 : 0.5,
    py: look.py,
    borderBottom: look.py > 0 ? '1px solid rgba(255,255,255,0.04)' : 'none',
    cursor: 'pointer',
    breakInside: 'avoid',
    opacity: hidden ? 0.45 : 1,
    boxShadow: flash ? `0 0 18px ${tc}, inset 0 0 8px ${tc}` : 'none',
    transition: 'box-shadow 200ms',
    bgcolor: shown ? 'rgba(111,179,210,0.12)' : 'transparent',
    outline: 'none',
    '&:hover': { bgcolor: shown ? 'rgba(111,179,210,0.16)' : 'action.hover' },
    '&:focus-visible': { outline: '1px solid', outlineColor: 'secondary.main', outlineOffset: -1 }
  }
}

/**
 * The tall sizes' kill line under the name: the week's rungs, or the last kill's date and the count. Under
 * the name rather than at the row's end, so the columns leave the name and subline room to read.
 */
function KillLine({ s, ladder, baseMark, r }: Pick<EntryProps, 's' | 'ladder' | 'baseMark'> & { r: RowSize }): JSX.Element {
  const rung = r.portrait > 40 ? 16 : 14
  if (ladder) {
    return (
      <Box sx={{ width: rung * 9, mt: 0.4 }}>
        <DifficultyLadder rungs={ladder} compact={false} baseMark={baseMark} rungSize={rung} cornerPad={false} />
      </Box>
    )
  }
  return (
    <Box sx={{ display: 'flex', gap: 1, alignItems: 'baseline', mt: 0.2 }}>
      <DateCell s={s} comfortable />
      {s.killed && !s.fromList && <Typography component="span" sx={{ fontSize: 12, color: 'text.secondary' }}>{killCountText(s.count)}</Typography>}
    </Box>
  )
}

/** The row's head: the badge cell, the portrait (all but Compact), the name, and the tall sizes' subline and kill line. */
function RowHead({ s, chip, r, view, week }: { s: TargetStatus; chip: ChipFacts; r: RowSize; view: BossView | null; week: Pick<EntryProps, 'ladder' | 'baseMark'> }): JSX.Element {
  return (
    <>
      <Box sx={{ width: Math.max(18, r.badge), flexShrink: 0, display: 'flex', justifyContent: 'center', pt: r.tall ? 0.5 : 0 }}>
        {chip.on && <TargetKilledBadge tier={chip.style} place="inline" size={r.badge} />}
      </Box>
      {r.portrait > 0 && (
        <Box sx={{ borderRadius: 1, overflow: 'hidden', flexShrink: 0 }}>
          <BossPortrait target={s.target} width={r.portrait} height={r.portrait} dim={!chip.on} />
        </Box>
      )}
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography noWrap={!r.tall} sx={{ fontSize: r.name, fontWeight: chip.on ? 600 : 500, color: chip.on ? 'text.primary' : 'text.secondary', lineHeight: r.tall ? 1.3 : '24px' }}>
          {s.target.name}
        </Typography>
        {r.tall && <Subline s={s} view={view} r={r} />}
        {r.tall && <KillLine s={s} ladder={week.ladder} baseMark={week.baseMark} r={r} />}
      </Box>
    </>
  )
}

/** The row's tail: the tier chip, then (one-line sizes) the week's rungs or the date. */
function RowTail({ s, chip, tall, ladder, baseMark }: Pick<EntryProps, 's' | 'ladder' | 'baseMark'> & { chip: ChipFacts; tall: boolean }): JSX.Element {
  // The tall sizes carry their date or rungs under the name (KillLine): the tail is the chip alone.
  if (tall) {
    return <Box sx={{ width: 40, flexShrink: 0, textAlign: 'center', pt: 0.25 }}>{(ladder !== undefined || s.killed) && <TierPill chip={chip} />}</Box>
  }
  if (ladder) {
    return (
      <>
        <Box sx={{ width: 34, flexShrink: 0, textAlign: 'center' }}>
          <TierPill chip={chip} />
        </Box>
        <Box sx={{ width: 84, flexShrink: 0 }}>
          <DifficultyLadder rungs={ladder} compact baseMark={baseMark} rungSize={14} cornerPad={false} />
        </Box>
      </>
    )
  }
  return (
    <>
      <Box sx={{ width: 34, flexShrink: 0, textAlign: 'center' }}>{s.killed && <TierPill chip={chip} />}</Box>
      <DateCell s={s} comfortable={false} />
    </>
  )
}

export function BossListRow(props: EntryProps): JSX.Element {
  const { s, density, reading, flash, lock, onOpen, hidden, onToggleHidden } = props
  const r = ROW[density]
  const chip = chipFacts(s, lock)
  const { hover, shown } = useBossHover(s.target.name, onOpen)
  const py = r.tall ? (r.portrait > 40 ? 0.9 : 0.6) : r.portrait > 0 ? 0.25 : 0
  return (
    <Box data-testid="boss-row" data-density={density} {...entryLabel(s.target.name)} onClick={onOpen} {...hover} sx={rowSx(chip, flash, hidden, { tall: r.tall, shown, py })}>
      <Stack direction="row" spacing={r.portrait > 0 ? 1 : 0.5} sx={{ alignItems: r.tall ? 'flex-start' : 'center', minHeight: 24 }}>
        <RowHead s={s} chip={chip} r={r} view={reading.view} week={{ ladder: props.ladder, baseMark: props.baseMark }} />
        <BossIcons target={s.target} reading={reading} size={r.icons} popover />
        <RowTail s={s} chip={chip} tall={r.tall} ladder={props.ladder} baseMark={props.baseMark} />
        {onToggleHidden && <HideTargetButton name={s.target.name} hidden={hidden} onToggle={onToggleHidden} place="inline" />}
      </Stack>
      {r.tall && <SecondLine s={s} reading={reading} r={r} />}
      {r.tall && <NoteLine name={s.target.name} r={r} />}
    </Box>
  )
}
