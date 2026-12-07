import { Box, Typography } from '@mui/material'
import { LEGACY_SWING_NOTE, SWING_COLUMNS, swingRows, type SwingRow } from '@shared/combatSwingRows'
import type { SourceView, SegmentView } from '@shared/combat'
import { QuietNote } from './combatShared'

const integer = new Intl.NumberFormat()

function ActorRow({ row }: { row: SwingRow }): React.JSX.Element {
  return (
    <>
      <tr className="actor" data-testid="swing-row">
        <th scope="row">
          {row.name}
          <Typography component="span" variant="caption" sx={{ display: 'block', color: 'text.secondary' }}>
            {row.role}{row.legacy && ' · Legacy estimate'}
          </Typography>
        </th>
        <td>{integer.format(row.swings)}</td>
        <td>{integer.format(row.hits)}</td>
        <td>{integer.format(row.misses)}</td>
        <td>{integer.format(row.defended)}</td>
        <td>{row.hitRate}</td>
      </tr>
      {row.detail && (
        <tr>
          <td colSpan={SWING_COLUMNS.length}>
            <Typography variant="caption" color="text.secondary">{row.detail}</Typography>
          </td>
        </tr>
      )}
    </>
  )
}

export function SwingPanel({ sources, kind }: { sources: SourceView[]; kind: SegmentView['kind'] }): React.JSX.Element {
  const rows = swingRows(sources, kind)
  const scopeNote = rows.some((r) => r.legacy)
    ? LEGACY_SWING_NOTE
    : 'Melee includes combat skills and excludes archery and spell damage.'
  return (
    <Box data-testid="swing-panel">
      {sources.length === 0 ? (
        <QuietNote>No outgoing actors recorded in this scope.</QuietNote>
      ) : (
        <Box sx={{ overflowX: 'auto' }}>
          <Box component="table" aria-label="Logged melee attacks by actor" sx={{
            width: '100%', borderCollapse: 'collapse', fontSize: '0.75rem', fontVariantNumeric: 'tabular-nums',
            '& :is(th, td)': { py: 0.5, px: 0.5, textAlign: 'right', verticalAlign: 'top' },
            '& :is(th, td):first-child': { textAlign: 'left' },
            '& thead th': { color: 'text.secondary', whiteSpace: 'nowrap' },
            '& tbody tr.actor': { borderTop: '1px solid', borderColor: 'divider' }
          }}>
            <thead><tr>{SWING_COLUMNS.map((label) => <th scope="col" key={label}>{label}</th>)}</tr></thead>
            <tbody>
              {rows.map((r) => <ActorRow key={r.id} row={r} />)}
            </tbody>
          </Box>
        </Box>
      )}
      <Typography variant="caption" component="p" sx={{ color: 'text.secondary', mt: 1 }}>
        Swings = hits + misses + defended. Hit % = hits ÷ swings. {scopeNote}
      </Typography>
      <Typography variant="caption" component="p" sx={{ color: 'text.secondary', mt: 0.5 }}>
        Counts depend on the combat messages in this log. Hidden misses can raise the displayed hit rate.
        {kind === 'fight' && ' Opening misses before the first damage appear in Overall.'}
      </Typography>
    </Box>
  )
}
