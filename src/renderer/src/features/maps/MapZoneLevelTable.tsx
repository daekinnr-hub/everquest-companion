// maps/MapZoneLevelTable - the Where to level table, drawn the way the wiki's "Recommended Levels and ZEM
// List" draws its own (owner, 2026-12-09, with a picture of that page: "make the detailed view it"). One
// flat table, best first: zone, region, type, range, ZEM, then a dot per level step in the wiki's four
// marks. The row's hover carries everything the cells do not: the reason, the mob band, the watch-out,
// the raid version's bosses, what the band leaves out, the wiki's note, where the dots come from.
// The rules and the numbers are shared/zoneLevelTable.ts's; this file only draws a ranked result.

import type { JSX } from 'react'
import { Box, Link, Table, TableBody, TableCell, TableHead, TableRow } from '@mui/material'
import { stepIndex, type LevelDot, type TableGoal, type TableRow as Row, rowDetails } from '@shared/zoneLevelTable'
import { zoneShortNameFromCatalog } from '@shared/zones'

/** The wiki page's own legend colours: blue, gold, pink, and a hollow orange ring. */
export const DOT_STYLE: Readonly<Record<LevelDot, { color: string; hollow?: true; words: string }>> = {
  efficient: { color: '#5ab4e8', words: 'Can efficiently hunt here for exp' },
  inefficient: { color: '#e8a317', words: 'Hunting here can be done, but inefficiently' },
  notRecommended: { color: '#d17bb0', words: 'Hunting is possible, but not recommended' },
  special: { color: '#e06c1a', hollow: true, words: 'Hunting only for specific reasons' }
}

/** The ZEM source word's colour: proven green, measured amber, the wiki's gold, the average faint. */
const ZEM_COLOR = { proven: 'success.light', measured: 'warning.light', wiki: '#d4b25c', est: 'text.disabled' } as const

/** One dot. A derived one (no wiki mark) is smaller with a dotted edge, as the Key says. */
export function Dot({ fit, derived, title }: { fit: LevelDot; derived: boolean; title?: string }): JSX.Element {
  const s = DOT_STYLE[fit]
  const size = derived ? 11 : 15
  return (
    <Box
      component="span"
      title={title}
      sx={{
        display: 'inline-block',
        width: size,
        height: size,
        borderRadius: '50%',
        verticalAlign: 'middle',
        boxSizing: 'border-box',
        bgcolor: s.hollow === true ? 'transparent' : s.color,
        border: s.hollow === true ? `2px solid ${s.color}` : derived ? '1.5px dotted rgba(255,255,255,0.55)' : 'none'
      }}
    />
  )
}

const CELL = { py: 0.4, px: 0.75, whiteSpace: 'nowrap' } as const
/** The sticky first column needs an opaque ground, or scrolled cells show through it. */
const STICKY = { position: 'sticky', left: 0, zIndex: 1, bgcolor: 'background.paper' } as const
/** The picked level's column, a soft band down the table. */
const PICKED = { bgcolor: 'rgba(212, 178, 92, 0.12)' } as const

function ZoneCell({ row, rank, goal, onPick }: { row: Row; rank: number; goal: TableGoal; onPick?: (stem: string) => void }): JSX.Element {
  const stem = zoneShortNameFromCatalog(row.z.zone)
  return (
    <TableCell sx={{ ...CELL, ...STICKY }}>
      <Box component="span" sx={{ color: 'text.disabled', mr: 0.75, fontVariantNumeric: 'tabular-nums' }}>{`${String(rank)}.`}</Box>
      {stem === null || onPick === undefined ? (
        row.z.zone
      ) : (
        <Link
          component="button"
          variant="body2"
          underline="none"
          title={`Open the ${row.z.zone} map`}
          data-testid="zone-advice-open"
          onClick={() => onPick(stem)}
          sx={{ color: 'primary.main', textDecoration: 'underline dotted', textUnderlineOffset: 2, '&:hover': { textDecoration: 'underline solid' } }}
        >
          {row.z.zone}
        </Link>
      )}
      {goal === 'wish' && <Box component="span" sx={{ color: 'text.secondary', ml: 0.75, fontSize: 11 }}>{`${String(row.wished)} wished`}</Box>}
    </TableCell>
  )
}

export default function MapZoneLevelTable({
  rows,
  steps,
  level,
  goal,
  onPick
}: {
  rows: readonly Row[]
  steps: readonly number[]
  level: number
  goal: TableGoal
  onPick?: (stem: string) => void
}): JSX.Element {
  const picked = stepIndex(steps, level)
  return (
    <Box sx={{ overflow: 'auto', flexGrow: 1, minHeight: 0 }}>
      {/* As wide as its content, not the pane (owner, 2026-12-10: "why is there such a huge empty width on the
          zone name?"): a 100%-wide table handed the spare width to the Zone column. */}
      <Table size="small" stickyHeader data-testid="zone-advice-table" sx={{ width: 'auto', '& td, & th': { borderColor: 'divider' } }}>
        <TableHead>
          <TableRow>
            <TableCell sx={{ ...CELL, ...STICKY, zIndex: 3 }}>Zone</TableCell>
            <TableCell sx={CELL}>Region</TableCell>
            <TableCell sx={CELL}>Type</TableCell>
            <TableCell sx={CELL} title="The wiki's recommended range, or the zone's mob levels where the wiki has none">Range</TableCell>
            <TableCell sx={CELL} title="Zone experience modifier: proven or measured from players' logs, the wiki's, or the average where none is known">ZEM</TableCell>
            {steps.map((s, i) => (
              <TableCell key={s} align="center" sx={{ ...CELL, px: 0.5, ...(i === picked ? PICKED : {}) }}>
                {s}
              </TableCell>
            ))}
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map((row, i) => {
            const z = row.z
            const derived = z.dotSource === 'derived'
            return (
              <TableRow key={z.zone} hover data-testid="zone-advice-row" title={rowDetails(row, level, goal).join('\n')}>
                <ZoneCell row={row} rank={i + 1} goal={goal} onPick={onPick} />
                <TableCell sx={{ ...CELL, color: 'text.secondary' }}>{z.region ?? '-'}</TableCell>
                <TableCell sx={{ ...CELL, color: 'text.secondary' }}>{z.type.length > 0 ? z.type.join(', ') : '-'}</TableCell>
                <TableCell sx={{ ...CELL, fontVariantNumeric: 'tabular-nums' }}>
                  {row.open ? `${String(row.lo)}+` : `${String(row.lo)}-${String(row.hi)}`}
                  <Box component="span" sx={{ color: 'text.disabled', ml: 0.5, fontSize: 11 }}>{row.src === 'wiki' ? 'wiki' : 'mobs'}</Box>
                </TableCell>
                <TableCell sx={{ ...CELL, fontVariantNumeric: 'tabular-nums' }}>
                  {`${z.zem.source === 'est' || z.zem.source === 'measured' ? '~' : ''}${String(z.zem.pct)}%`}
                  <Box component="span" sx={{ color: ZEM_COLOR[z.zem.source], ml: 0.5, fontSize: 11 }}>{z.zem.source}</Box>
                </TableCell>
                {z.dots.map((fit, k) => (
                  <TableCell key={steps[k]} align="center" sx={{ ...CELL, px: 0.5, ...(k === picked ? PICKED : {}) }}>
                    {fit !== null && (
                      <Dot fit={fit} derived={derived} title={`L${String(steps[k])}: ${DOT_STYLE[fit].words}${derived ? ' (derived from mob levels)' : " (the wiki's mark)"}`} />
                    )}
                  </TableCell>
                ))}
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
    </Box>
  )
}
