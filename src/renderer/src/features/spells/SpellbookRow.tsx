// spells/SpellbookRow.tsx — ONE SPELLBOOK ROW AND ITS COLUMNS' WIDTHS, split from SpellbookView.tsx (that file was at
// this tree's 400-code-line ceiling) when the columns became the reader's pick (spellbookColumns.ts; owner, 2026-12-17).
// A row draws the picked columns only, in table order, each from `CELLS`; the widths are fitted over the same picks.

import { type JSX, Fragment, memo } from 'react'
import { Stack, TableCell, TableRow, Typography, tableCellClasses } from '@mui/material'
import { UPGRADE_CATEGORY_LABEL } from '@shared/spellUpgrade'
import { PAYOFF_MARKS, type SpellbookRow } from '@shared/spellbook'
import { spellSellerFromText, spellSourceText } from '@shared/spellSource'
import { copperText } from '@shared/spellVendors'
import { SpellTooltip } from '../../lib/SpellCard'
import { ClassLevelText } from '../../lib/SpellLevelText'
import type { FitColumn, FitMetrics } from '../../lib/columnFit'
import SpellIcon from './SpellIcon'
import { SPELL_ROW_HEIGHT } from './SpellsTypography'
import { classesText, grantsText, headlineFigure, seconds, ticksText, whole, UNSTATED } from './spellbookFormat'
import type { SpellbookShown } from './spellbookColumns'

/**
 * The fixed-height contract, as one style. See the header.
 *
 * THE FIGURE COLUMNS' DIGITS ARE STATED HERE TOO, once per row rather than as an `sx` on each of
 * the four cells (the lag sweep, 2026-10-11): every `sx` is a style the theme resolves on every
 * render of every row, and a screenful of them was most of what a keystroke paid.
 */
const FIXED_ROW = {
  height: SPELL_ROW_HEIGHT,
  maxHeight: SPELL_ROW_HEIGHT,
  '& td': {
    py: 0,
    maxHeight: SPELL_ROW_HEIGHT,
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis'
  },
  [`& .${tableCellClasses.alignRight}`]: { fontVariantNumeric: 'tabular-nums' }
} as const

/** The two faces of a payoff glyph (`PayoffCell`) - one object each, never a literal per glyph. */
const MARK_ON = { fontFamily: 'monospace', fontWeight: 700, color: 'primary.main' } as const
const MARK_OFF = { fontFamily: 'monospace', fontWeight: 400, color: 'text.disabled' } as const

/**
 * THE COLUMNS FIT THEIR CONTENT (lib/columnFit.ts; owner, 2026-12-17: "i want them to be able to be as SMALL and SHORT
 * as possible, without sacrificing UI/UX and information"). The table was laid out by the browser over the rows on
 * screen, so a long Line or Grants text widened its column to the whole sentence (895 px past the pane at a 1100 px
 * window). Every column is now measured over every spell at the tier and class picks (not the filtered rows, so typing
 * moves no column), in the area's own type (a size up, SpellsTypography); the word columns fit their typical text and
 * the rest is cut short, each of those cells saying itself whole on hover. Grants takes the room left.
 *
 * THE DEFAULT FIVE FIT 1100 PX (spellbookColumns.ts; measured in tests/e2e/spellbook-ownership.e2e.mts, nav rail open,
 * the table's pane 824 px): at Line 200 and Grants 240 they needed 915 (Spell 235, Classes 137, Kind 120). Line is
 * capped at 170 and Grants' floor at 140, 802 in all; Grants, the flex column, still takes every pixel left (162 at
 * 1100, more on a wider window or with the rail folded).
 */
const BODY_PX = 16.1
export const SPELL_FIT_METRICS: FitMetrics = { size: BODY_PX, headSize: BODY_PX, headWeight: 500, pad: 16, headPad: 8 }
const TYPICAL = 0.9
export const SPELL_FIT: readonly FitColumn<SpellbookRow>[] = [
  { id: 'name', label: 'Spell', kind: 'name', sortable: true, max: 260, cover: TYPICAL, extra: 26, cell: (r) => [{ text: r.name, size: 18.4, weight: 600 }] },
  { id: 'level', label: 'Classes', kind: 'text', sortable: true, max: 220, cover: TYPICAL, cell: (r) => classesText(r.shownAt, 3) },
  { id: 'kind', label: 'Kind', kind: 'place', sortable: true, max: 160, cover: TYPICAL, cell: (r) => UPGRADE_CATEGORY_LABEL[r.category] },
  { id: 'line', label: 'Line', kind: 'text', sortable: true, max: 170, cover: TYPICAL, cell: (r) => r.line ?? UNSTATED },
  { id: 'grants', label: 'Grants', kind: 'text', sortable: true, max: 140, cover: TYPICAL, cell: (r) => grantsText(r.grants) },
  { id: 'figure', label: 'Dmg / heal', kind: 'number', sortable: true, cell: (r) => headlineFigure(r).value },
  { id: 'mana', label: 'Mana', kind: 'number', sortable: true, cell: (r) => whole(r.mana) },
  { id: 'cast', label: 'Cast', kind: 'number', sortable: true, cell: (r) => seconds(r.castSeconds) },
  { id: 'duration', label: 'Lasts', kind: 'number', sortable: true, cell: (r) => ticksText(r.durationTicks) },
  // five monospace letters a size up, 2 px apart
  { id: 'upgrade', label: 'Upgrade', kind: 'control', sortable: true, extra: 60 },
  { id: 'source', label: 'Source', kind: 'place', sortable: true, max: 180, cover: TYPICAL, cell: (r) => spellSourceText(r.source) }
]

/**
 * The payoff column: which of the five things a mote tier moves for this row.
 *
 * The owner's question 2 answered ACROSS A LIST rather than one spell at a time, which is the thing
 * a page cannot do for you. A lit glyph is a gain; an unlit one is a gain this spell does not get.
 * Both are drawn, because "M C" with nothing beside it reads as missing data, while a dim `N` beside
 * a bright `M` reads as the fact it is: upgrading this buys mana and not numbers.
 *
 * ONE `title` FOR THE WHOLE CELL rather than one per glyph. Five poppers a row was most of this
 * tab's first paint (see the header), and the legend a reader wants is all five lines anyway.
 */
function PayoffCell({ row }: { row: SpellbookRow }): JSX.Element {
  const legend = PAYOFF_MARKS.map(
    (m) => `${m.glyph}  ${row.payoff[m.key] === true ? m.title : `no change: ${m.title}`}`
  ).join('\n')
  return (
    <Stack
      direction="row"
      spacing={0.25}
      title={legend}
      data-testid="spellbook-payoff"
      data-spell={row.name}
    >
      {PAYOFF_MARKS.map((m) => {
        const on = row.payoff[m.key] === true
        return (
          <Typography
            key={m.glyph}
            variant="body2"
            component="span"
            data-testid="spellbook-payoff-mark"
            data-mark={m.key}
            data-on={on ? 'yes' : 'no'}
            sx={on ? MARK_ON : MARK_OFF}
          >
            {m.glyph}
          </Typography>
        )
      })}
    </Stack>
  )
}
/** One cell of a row, by column. Drawn in the picked columns' order (`spellbookColumns.ts`). */
type CellOf = (row: SpellbookRow) => JSX.Element

function NameCell({ row }: { row: SpellbookRow }): JSX.Element {
  const era = row.outOfEra === true
  return (
    <TableCell>
      <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
        <SpellIcon iconId={row.iconId} />
        <SpellTooltip name={row.name} placement="right">
          <Typography
            variant="body1"
            noWrap
            sx={{ color: era ? 'warning.main' : undefined, fontWeight: 600, minWidth: 0 }}
            title={era ? 'the wiki places this spell out of era' : undefined}
            data-testid={era ? 'spellbook-out-of-era' : undefined}
          >
            {row.name}
          </Typography>
        </SpellTooltip>
      </Stack>
    </TableCell>
  )
}

function FigureCell({ row }: { row: SpellbookRow }): JSX.Element {
  const figure = headlineFigure(row)
  return (
    <TableCell align="right">
      <Typography variant="body2" data-testid="spellbook-figure" data-kind={figure.label}>
        {figure.value}
      </Typography>
    </TableCell>
  )
}

const CELLS: Readonly<Record<SpellbookShown, CellOf>> = {
  name: (row) => <NameCell row={row} />,
  level: (row) => (
    <TableCell>
      {/* THE CELL SHOWS THE CLASSES YOU PICKED, the hover shows every class that gains it. */}
      <Typography
        variant="body2"
        sx={{ color: 'text.secondary' }}
        noWrap
        title={classesText(row.at, row.at.length)}
      >
        <ClassesCell at={row.shownAt} />
      </Typography>
    </TableCell>
  ),
  kind: (row) => (
    <TableCell>
      <Typography variant="body2" sx={{ color: 'text.secondary' }} noWrap title={UPGRADE_CATEGORY_LABEL[row.category]} data-testid="spellbook-category">
        {UPGRADE_CATEGORY_LABEL[row.category]}
      </Typography>
    </TableCell>
  ),
  // THE LINE IS THE GAME'S OWN STACKING GROUP (Malkil, 2026-09-10: *"Maybe if it showed the spell line it would make
  // sense. Possibly have a way to show what spells it replaces as well."*). The `title` is the second half of his
  // ask, and it is also what makes the newest-rank chip stop looking arbitrary: the row that survived says what it
  // superseded.
  line: (row) => (
    <TableCell data-testid="spellbook-line">
      <Typography
        variant="body2"
        sx={{ color: 'text.secondary' }}
        noWrap
        title={
          row.replaces === undefined
            ? row.line
            : `${row.line ?? 'no line'}
replaces ${row.replaces.join(', ')}`
        }
      >
        {row.line ?? UNSTATED}
      </Typography>
    </TableCell>
  ),
  // THE COLUMN THE OWNER ASKED FOR: what it actually does, in the row itself.
  grants: (row) => (
    <TableCell data-testid="spellbook-grants">
      <Typography variant="body2" noWrap title={row.grants.map((g) => g.line).join('\n')}>
        {grantsText(row.grants)}
      </Typography>
    </TableCell>
  ),
  figure: (row) => <FigureCell row={row} />,
  mana: (row) => (
    <TableCell align="right">
      <Typography variant="body2" data-testid="spellbook-mana">
        {whole(row.mana)}
      </Typography>
    </TableCell>
  ),
  cast: (row) => (
    <TableCell align="right">
      <Typography variant="body2">{seconds(row.castSeconds)}</Typography>
    </TableCell>
  ),
  // DURATION AT THE TIER - one of the few columns the slider genuinely moves on a buff.
  duration: (row) => (
    <TableCell align="right">
      <Typography variant="body2" data-testid="spellbook-duration">
        {ticksText(row.durationTicks)}
      </Typography>
    </TableCell>
  ),
  upgrade: (row) => (
    <TableCell>
      <PayoffCell row={row} />
    </TableCell>
  ),
  source: (row) => <SourceCell row={row} />
}

/**
 * One spell. The name keeps the app's spell card; everything else explains itself with `title`.
 *
 * `memo` on the row object (the lag sweep, 2026-10-11): the rows come from a corpus the view keeps
 * across keystrokes (`spellbookCorpus`), so a spell still on screen after one is the same object
 * and its row is not drawn again - only the rows the keystroke scrolled into view are. `shown` is the
 * view's one memoised list of the picked columns, so it does not break that.
 */
export const SpellRow = memo(function SpellRow({ row, shown }: { row: SpellbookRow; shown: readonly SpellbookShown[] }): JSX.Element {
  return (
    <TableRow
      hover
      sx={FIXED_ROW}
      data-testid="spellbook-row"
      data-spell={row.name}
      data-tier={row.tier}
    >
      {shown.map((id) => (
        <Fragment key={id}>{CELLS[id](row)}</Fragment>
      ))}
    </TableRow>
  )
})

/** Every seller on its own line, for the cell's hover. */
function sellersTitle(row: SpellbookRow): string {
  if (row.source.sellers.length === 0) return spellSourceText(row.source)
  return row.source.sellers
    .map((s) => {
      const where = s.zone !== undefined ? ` (${s.zone})` : ''
      const price = s.copper !== undefined ? `, ${copperText(s.copper)}` : ''
      return `${s.merchant}${where}${price} - ${spellSellerFromText(s)}`
    })
    .join('\n')
}

/** The Source column (owner, 2026-12-08): sold by whom and where, drop only, or unknown. */
function SourceCell({ row }: { row: SpellbookRow }): JSX.Element {
  const text = spellSourceText(row.source)
  // The first seller seen once (maybe a player's resell): the text says so, in the warning colour.
  const once = row.source.sellers.length > 0 && !row.source.sellers[0].standing
  return (
    <TableCell data-testid="spellbook-source" data-kind={row.source.kind} data-unconfirmed={once ? 'yes' : undefined}>
      <Typography
        variant="body2"
        noWrap
        sx={{ color: row.source.kind === 'unknown' ? 'text.disabled' : once ? 'warning.main' : 'text.secondary' }}
        title={sellersTitle(row)}
      >
        {text}
      </Typography>
    </TableCell>
  )
}

/** `classesText`, with a level a rank lowered drawn the game's way (`SpellLevelText`). */
function ClassesCell({ at, max = 3 }: { at: SpellbookRow['at']; max?: number }): JSX.Element {
  if (!at.some((p) => p.baseLevel !== undefined)) return <>{classesText(at, max)}</>
  const rest = at.length - max
  return (
    <>
      {at.slice(0, max).map((p, i) => (
        <span key={p.cls}>
          {i > 0 ? ' / ' : ''}
          <ClassLevelText pair={p} />
        </span>
      ))}
      {rest > 0 ? ` +${String(rest)}` : ''}
    </>
  )
}

