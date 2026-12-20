// aa/AaList.tsx — a sub-tab's list: one line per AA (name, rank pips, rank, what it does, its points,
// the next rank's price), opened in place on a click (AaRowDetail).

import { type JSX, Fragment, useEffect, useMemo, useRef } from 'react'
import { Box, TableSortLabel, Typography } from '@mui/material'
import { AA_WIKI_ORDER, aaNotFor, aaSortGroups, aaStartLevel, type AaBoardRow, type AaListGroup, type AaSort, type AaSortKey } from '@shared/aaBoard'
import { aaCostText } from '@shared/aaCost'
import { aaEffectLine } from '@shared/aaEffects'
import type { ClassAbbr } from '@shared/classCombo'
import { Tooltip } from '../../lib/Tooltip'
import { aaDomId, aaRowId, useAaNav } from './aaNav'
import { AaRowDetail, type SetPick } from './AaRowDetail'
import { namesUpNumbersDown, nextSort } from '@shared/tableSort'
import { fitGridTemplate, type FitColumn, type FitMetrics } from '../../lib/columnFit'
import { useColumnFit } from '../../lib/useColumnFit'
import { SORT_ICON_SX } from '../../lib/SortHeadCell'

/**
 * Name · level · pips · rank · effect · points · next, each column as wide as its header and its widest
 * line over every AA in the list, up to its kind's max (owner, 2026-12-12: "just allow things to increase
 * to maximums if they need to (set some max)"; `lib/columnFit.ts`). The fixed fractions that stood here
 * cut "next 2 pts" to "next 2 pt" and the names at a 1000 px window; now What it does takes the room left,
 * and a pane narrower than the columns scrolls the list sideways in its own box. The pips column is fixed
 * so every row lines up.
 */
const IDS = ['name', 'level', 'ranks', 'have', 'effect', 'points', 'next'] as const
/** The grid's gap (1.5) and side padding (1 each side), px: what the list adds to its columns. */
/** 8 px between columns (owner, 2026-12-17: "as SMALL and SHORT as possible"; 12 put the Class list 112 px past the
 *  pane at a 1100 px window). The grids' `gap: 1` below. */
const GAP_PX = 8
const SIDE_PX = 16
/** A grid list: no cell padding (the gap is between), caption text, caption headers. */
const AA_METRICS: FitMetrics = { size: 12, headSize: 12, headWeight: 400, pad: 0, headPad: 0 }
const effectText = (b: AaBoardRow): string => {
  const line = aaEffectLine(b.effect, b.usable ? b.r.rank : 0, b.max)
  return [line.label, line.now ?? '', line.first === null ? '' : `rank 1: ${line.first}`].filter((t) => t !== '').join(' ')
}
/**
 * The columns, with the class beside a name only where the list shows it. A name and "What it does" fit their typical
 * text: both say themselves whole on hover.
 */
const aaFit = (showClass: boolean): readonly FitColumn<AaBoardRow>[] => [
  {
    id: 'name',
    label: 'Name',
    kind: 'name',
    sortable: true,
    cover: 0.95,
    cell: (b) => [{ text: b.r.key, size: 14, weight: 500 }, ...(!showClass || b.r.row.class === undefined ? [] : [{ text: b.r.row.class, size: 12, pad: 6 }])]
  },
  { id: 'level', label: 'Lvl', kind: 'number', sortable: true, cell: (b) => String(aaStartLevel(b) ?? '?') },
  { id: 'ranks', label: 'Ranks', kind: 'control', sortable: true, extra: 10 * 11 },
  { id: 'have', label: 'Have', kind: 'number', sortable: true, cell: (b) => `${String(b.r.rank)}/${String(b.max)} ${b.r.unknown === true ? "can't tell" : SOURCE_WORD[b.r.source]}` },
  { id: 'effect', label: 'What it does', kind: 'text', sortable: true, max: 220, cover: 0.9, cell: effectText },
  { id: 'points', label: 'Points', kind: 'number', sortable: true, cell: (b) => (b.cost !== null ? aaCostText(b.cost, b.r.rank, b.max) : '') },
  { id: 'next', label: 'Next', kind: 'number', sortable: true, cell: (b) => `next ${String(b.cost?.next ?? '?')} pts` }
]

const AA_FIT = aaFit(false)
const AA_FIT_CLASS = aaFit(true)

/** The list's grid: its columns' template and the width under which it scrolls sideways. */
interface AaGrid {
  template: string
  minWidth: number
}
const MAX_PIPS = 10
const SOURCE_WORD = { list: 'alt list', activated: 'used', pick: 'you', log: 'log', granted: 'granted', none: '' } as const
const SOURCE_TIP = {
  list: 'Read from your latest /alt list.',
  activated: 'Your log shows you using it.',
  pick: 'You set this rank; open the row to go back to the log.',
  log: "Your log's purchase lines show this rank.",
  granted: 'Free AA: the game grants it once you reach its level.',
  none: ''
} as const
const ELSEWHERE_TIP = 'Your log bought this under another class combo; these classes do not get it.'
const LEVEL_TIP = 'The level the wiki gives for rank 1. The wiki can be wrong: fix it there when the game says otherwise.'

/** The level column: rank 1's wiki level, "?" when the text does not state it clearly, "-" on Special rows (not level-gated). */
function LevelCell({ b }: { b: AaBoardRow }): JSX.Element {
  const level = b.r.row.section === 'special' ? '-' : (aaStartLevel(b) ?? '?')
  return (
    <Typography variant="caption" sx={{ color: b.usable ? 'text.secondary' : 'text.disabled' }} data-testid="aa-level">
      {String(level)}
    </Typography>
  )
}

/** Name, Level and What it does open A to Z; the counts and points open biggest first. */
const AA_NATURAL = namesUpNumbersDown<AaSortKey>(['wiki', 'name', 'level', 'effect'])

/** The column headings; every one sorts the list when the list is sortable. */
function HeaderRow({ sort, setSort, grid }: { sort?: AaSort; setSort?: (s: AaSort) => void; grid: AaGrid }): JSX.Element {
  const sortable = sort !== undefined && setSort !== undefined
  const head = (key: Exclude<AaSortKey, 'wiki'>, label: string): JSX.Element => {
    if (!sortable) return <span>{label}</span>
    const active = sort.key === key
    // The shared header rule with the wiki's order as its source: up, down, back to the wiki's order
    // (requirements/alt-advancement.md 2026-11-26).
    const next = (): void => {
      setSort(nextSort<AaSortKey>(sort, key, AA_NATURAL, AA_WIKI_ORDER))
    }
    return (
      <TableSortLabel sx={SORT_ICON_SX} active={active} direction={active ? sort.dir : AA_NATURAL(key)} onClick={next} data-testid={`aa-sort-${key}`}>
        {label}
      </TableSortLabel>
    )
  }
  const level = head('level', 'Lvl')
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: grid.template, gap: 1, px: 1, pb: 0.25, whiteSpace: 'nowrap', borderBottom: 1, borderColor: 'divider', typography: 'caption', color: 'text.disabled' }} data-testid="aa-list-head">
      {head('name', 'Name')}
      <Tooltip title={LEVEL_TIP}>{level}</Tooltip>
      {head('ranks', 'Ranks')}
      {head('have', 'Have')}
      {head('effect', 'What it does')}
      {head('points', 'Points')}
      {head('next', 'Next')}
    </Box>
  )
}

/** The quiet note after an unusable row's name: another loadout's rank, "may apply", or "not for". */
function NotForNote({ b, classes }: { b: AaBoardRow; classes: readonly ClassAbbr[] }): JSX.Element | null {
  if (b.usable) return null
  const sx = { ml: 0.75, color: 'text.disabled', fontWeight: 400 }
  if (b.elsewhere) {
    return (
      <Tooltip title={ELSEWHERE_TIP}>
        <Box component="small" sx={sx} data-testid="aa-elsewhere">
          from another loadout
        </Box>
      </Tooltip>
    )
  }
  return <Box component="small" sx={sx}>{b.fit === 'mayApply' ? 'may apply' : aaNotFor(classes)}</Box>
}

function Pips({ b }: { b: AaBoardRow }): JSX.Element {
  const on = b.usable ? b.r.rank : 0
  if (b.max > MAX_PIPS) {
    return (
      <Box sx={{ height: 6, width: 96, bgcolor: 'action.selected', borderRadius: 1, overflow: 'hidden' }}>
        <Box sx={{ height: 1, width: `${String(Math.round((on / b.max) * 100))}%`, bgcolor: 'text.secondary' }} />
      </Box>
    )
  }
  return (
    <Box sx={{ display: 'flex', gap: '3px' }} aria-hidden>
      {Array.from({ length: b.max }, (_, i) => (
        <Box key={i} sx={{ width: 8, height: 8, borderRadius: '2px', border: 1, borderColor: 'text.disabled', bgcolor: i < on ? 'text.secondary' : 'transparent' }} />
      ))}
    </Box>
  )
}

function RankCell({ b }: { b: AaBoardRow }): JSX.Element {
  if (!b.usable || b.r.row.removed !== undefined) {
    // Another loadout's rank stays in sight, dimmed: the log bought it.
    const text = b.r.row.removed !== undefined ? 'removed' : b.elsewhere ? `${String(b.r.rank)}/${String(b.max)}` : '-'
    return <Typography variant="caption" sx={{ color: 'text.disabled' }}>{text}</Typography>
  }
  if (b.r.unknown === true) {
    return (
      <Typography variant="caption" sx={{ color: 'text.secondary' }} noWrap data-testid="aa-source-unknown">
        {`?/${String(b.max)}`}
        <Box component="span" sx={{ ml: 0.75, color: 'text.disabled' }}>
          can&apos;t tell
        </Box>
      </Typography>
    )
  }
  const word = SOURCE_WORD[b.r.source]
  return (
    <Typography variant="caption" sx={{ color: 'text.secondary' }} noWrap>
      {`${String(b.r.rank)}/${String(b.max)}`}
      {word !== '' && (
        <Tooltip title={SOURCE_TIP[b.r.source]}>
          <Box component="span" sx={{ ml: 0.75, color: b.r.source === 'pick' ? 'warning.main' : 'text.disabled' }} data-testid={`aa-source-${b.r.source}`}>
            {word}
          </Box>
        </Tooltip>
      )}
    </Typography>
  )
}

function EffectCell({ b }: { b: AaBoardRow }): JSX.Element {
  const line = aaEffectLine(b.effect, b.usable ? b.r.rank : 0, b.max)
  return (
    <Typography variant="caption" sx={{ color: b.usable ? 'text.secondary' : 'text.disabled' }} noWrap title={effectText(b)}>
      {line.label}
      {line.now !== null && (
        <Box component="b" sx={{ ml: 0.75, color: 'text.primary' }}>
          {line.now}
        </Box>
      )}
      {line.first !== null && <Box component="span" sx={{ ml: 0.75 }}>{`rank 1: ${line.first}`}</Box>}
    </Typography>
  )
}

/** The points column ("6 of 18 pts", "18 pts") and the next rank's price while there is one to buy. */
function PointsCells({ b }: { b: AaBoardRow }): JSX.Element {
  const next = b.cost?.next ?? null
  return (
    <>
      <Typography variant="caption" sx={{ color: 'text.disabled' }} noWrap>
        {b.cost !== null && b.usable ? aaCostText(b.cost, b.r.rank, b.max) : ''}
      </Typography>
      <Typography variant="caption" sx={{ color: 'warning.main' }} noWrap>
        {b.buyable ? `next ${next === null ? '?' : String(next)} pts` : ''}
      </Typography>
    </>
  )
}

function AaLine({ b, classes, setPick, showClass, grid }: { b: AaBoardRow; classes: readonly ClassAbbr[]; setPick: SetPick; showClass: boolean; grid: AaGrid }): JSX.Element {
  const nav = useAaNav()
  const id = aaRowId(b)
  const open = nav.open === id
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (open) ref.current?.scrollIntoView({ block: 'nearest' })
  }, [open])
  const dim = b.usable ? {} : { color: 'text.disabled' }
  return (
    <Box ref={ref} id={aaDomId(id)} sx={{ borderBottom: 1, borderColor: 'divider' }} data-testid="aa-row">
      <Box
        role="button"
        tabIndex={0}
        aria-expanded={open}
        onClick={() => nav.toggle(id)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            nav.toggle(id)
          }
        }}
        sx={{ display: 'grid', gridTemplateColumns: grid.template, gap: 1, alignItems: 'center', px: 1, py: 0.6, cursor: 'pointer', '&:hover': { bgcolor: 'action.hover' } }}
      >
        <Typography variant="body2" noWrap title={b.r.key} sx={{ fontWeight: 500, ...dim, ...(b.r.row.removed === undefined ? {} : { textDecoration: 'line-through' }) }}>
          {b.r.key}
          {showClass && b.r.row.class !== undefined && <Box component="small" sx={{ ml: 0.75, color: 'text.disabled' }}>{b.r.row.class}</Box>}
          <NotForNote b={b} classes={classes} />
        </Typography>
        <LevelCell b={b} />
        <Pips b={b} />
        <RankCell b={b} />
        <EffectCell b={b} />
        <PointsCells b={b} />
      </Box>
      {open && <AaRowDetail b={b} classes={classes} setPick={setPick} />}
    </Box>
  )
}

/** The groups of one list, each under its quiet heading. */
export function AaList({ groups, classes, setPick, showClass = false, sort, setSort, empty }: { groups: AaListGroup[]; classes: readonly ClassAbbr[]; setPick: SetPick; showClass?: boolean; sort?: AaSort; setSort?: (s: AaSort) => void; empty: string }): JSX.Element {
  const all = useMemo(() => ({ sections: groups.map((g) => g.rows) }), [groups])
  const cols = useMemo(() => (showClass ? AA_FIT_CLASS : AA_FIT), [showClass])
  const fit = useColumnFit(cols, all, AA_METRICS)
  const grid = useMemo<AaGrid>(() => ({ template: fitGridTemplate(IDS, fit, 'effect'), minWidth: fit.total + GAP_PX * (IDS.length - 1) + SIDE_PX }), [fit])
  if (groups.length === 0) {
    return (
      <Typography variant="body2" sx={{ color: 'text.secondary', py: 2 }}>
        {empty}
      </Typography>
    )
  }
  return (
    // The list scrolls sideways in its own box when the pane is narrower than its columns, never the page.
    <Box sx={{ overflowX: 'auto' }} data-testid="aa-list-scroll">
      <Box data-testid="aa-list" sx={{ minWidth: grid.minWidth }}>
        <HeaderRow sort={sort} setSort={setSort} grid={grid} />
        {(sort === undefined ? groups : aaSortGroups(groups, sort)).map((g) => (
          <Fragment key={`${g.kind}:${g.title ?? ''}`}>
            {g.title !== null && (
              <Typography variant="overline" component="div" sx={{ color: g.kind === 'mine' ? 'text.secondary' : 'text.disabled', px: 1, pt: 1.25, lineHeight: 1.6 }}>
                {g.title}
              </Typography>
            )}
            {g.rows.map((b) => (
              <AaLine key={aaRowId(b)} b={b} classes={classes} setPick={setPick} showClass={showClass} grid={grid} />
            ))}
          </Fragment>
        ))}
      </Box>
    </Box>
  )
}
