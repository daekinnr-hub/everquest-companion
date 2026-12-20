// leveling/guide/GuideRangeDetail.tsx — the picked range's zones, fastest first: a solo and a group
// bar each, in every view (Major Potential too since 2026-11-29; one All bar for Potential with no
// split, `unsplitRanked`). Ranking is `rankColumn`'s. A zone that is the range's best, 2nd or 3rd
// says so, as on the heatmap, while "Show 2nd and 3rd best" is on. Each bar follows Rate and Since:
// under Best visit or Typical it names the visit or the visits averaged. A click on a heatmap cell
// lights that zone's row here for 5 seconds, in the heatmap row light's teal (owner, 2026-12-07:
// the cell "HIGHLIGHTS that row in the details"); a zone with no row here lights nothing.

import { memo, useMemo, type JSX } from 'react'
import { Box, Stack, Typography } from '@mui/material'
import {
  atCapColumn,
  formatGuideHours,
  formatGuideRate,
  guideUnit,
  placeOf,
  rankColumn,
  unsplitRanked,
  type GuideCell,
  type GuideSide,
  type GuideTable,
  type GuideView
} from '@shared/levelingGuide'
import type { guideJourneyTime } from '@shared/guideJourneyTime'
import { fmtDuration } from '@shared/durationText'
import { GROUP_COLOR, PLACE_COLOR, ROW_FLASH_COLOR, ROW_FLASH_WASH, SOLO_COLOR } from './guideColors'
import { noteWords } from './GuideHeatmap'

function Bar(props: { rate: number; top: number; color: string; text: string; amount: string }): JSX.Element {
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: 'center', minWidth: 0 }}>
      <Box sx={{ flex: '1 1 auto', maxWidth: '60%', minWidth: 40 }}>
        <Box
          sx={{ height: 12, borderRadius: '0 4px 4px 0', minWidth: 2, bgcolor: props.color, width: `${(props.rate / props.top * 100).toFixed(1)}%` }}
        />
      </Box>
      <Typography variant="caption" sx={{ color: 'text.secondary', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
        <Box component="b" sx={{ color: 'text.primary' }}>
          {props.text}
        </Box>{' '}
        {props.amount}
      </Typography>
    </Stack>
  )
}

const PLACE_MARK: Record<number, { text: string; color: string }> = {
  1: { text: '★ best', color: '#d9b25f' },
  2: { text: '2nd', color: PLACE_COLOR[2] },
  3: { text: '3rd', color: PLACE_COLOR[3] }
}

function PlaceMark({ place }: { place: number | null }): JSX.Element | null {
  const m = place === null ? undefined : PLACE_MARK[place]
  if (m === undefined) return null
  return (
    <Box component="span" sx={{ mr: 0.75, fontSize: 11, fontWeight: 800, color: m.color, whiteSpace: 'nowrap' }} data-testid="guide-detail-place">
      {m.text}
    </Box>
  )
}

function amountOf(view: GuideView, s: GuideSide, activeHours?: number, timeLabel = 'active'): string {
  const amount = view === 'levels' ? `${s.amount.toFixed(1)} lv` : view === 'potential' ? String(s.amount) : `${Math.round(s.amount).toLocaleString('en-US')} pp`
  // Best visit or Typical: which visit, or how many were averaged (the Rate pick)
  const active = activeHours === undefined ? '' : `${fmtDuration(activeHours * 3_600_000)} ${timeLabel} this run · `
  return `${active}${amount} in ${formatGuideHours(s.hours)}${s.note ? `, ${noteWords(s.note)}` : ''}`
}

/**
 * A row's two halves (the zone name, its bars) and their light: the heatmap row light's faint teal
 * wash with teal rails above and below, and a 3px teal bar on the name's left (`rowFlashLayer`). It
 * fades in fast and out slowly, as the heatmap's does. The padding is there lit or not, so lighting
 * a row never moves the list.
 */
function litSx(on: boolean, half: 'name' | 'bars') {
  const c = on ? ROW_FLASH_COLOR : 'transparent'
  const rails = `inset 0 2px 0 ${c}, inset 0 -2px 0 ${c}`
  return {
    borderRadius: 1,
    px: 0.75,
    py: 0.25,
    bgcolor: on ? ROW_FLASH_WASH : 'transparent',
    boxShadow: half === 'name' ? `${rails}, inset 3px 0 0 ${c}` : rails,
    transition: on ? 'background-color .15s, box-shadow .15s' : 'background-color .8s, box-shadow .8s'
  } as const
}

// the name fills its row's height (the bars beside it are two lines), so its light is as tall as theirs
const NAME_BOX = { textAlign: 'right', alignSelf: 'stretch', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end' } as const
const NAME_SX = { on: { ...NAME_BOX, ...litSx(true, 'name') }, off: { ...NAME_BOX, ...litSx(false, 'name') } } as const
const BARS_SX = { on: { minWidth: 0, ...litSx(true, 'bars') }, off: { minWidth: 0, ...litSx(false, 'bars') } } as const

/** The cell's one All bar: Major Potential with no solo/group split. */
const allBar = (view: GuideView, c: GuideCell): boolean => view === 'potential' && unsplitRanked(c)

function GuideRangeDetail({
  table,
  view,
  col,
  marks,
  runTime,
  timeLabel = 'active',
  lit = null
}: {
  table: GuideTable
  view: GuideView
  col: string
  /** "Show 2nd and 3rd best" is on: each zone on the podium says its place */
  marks: boolean
  timeLabel?: 'active' | 'real'
  runTime?: ReturnType<typeof guideJourneyTime>
  /** the zone a heatmap cell click lit (`useRowFlash`), else null */
  lit?: string | null
}): JSX.Element {
  const list = useMemo(() => rankColumn(table, col, view), [table, col, view])
  // the run's time per zone, one lookup per bar
  const runByZone = useMemo(() => new Map(runTime?.rows.map((row) => [row.zone, row])), [runTime])
  const top = Math.max(1e-9, ...list.map((c) => (allBar(view, c) ? c.rate : Math.max(c.soloRate ?? 0, c.groupRate ?? 0))))
  const unit = guideUnit(view)
  const rng = col === atCapColumn() ? `At level ${col}` : `Levels ${col}`
  return (
    <Stack spacing={1} data-testid="guide-detail">
      <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
        {view === 'potential' ? `${rng}: Major Potential per hour, solo against group` : `${rng}: solo against group`}
      </Typography>
      {list.length === 0 ? (
        <Typography variant="body2" sx={{ color: 'text.disabled' }}>
          No zone in this range has enough time to rank.
        </Typography>
      ) : (
        <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(120px, 280px) 1fr', gap: '8px 12px', alignItems: 'center' }}>
          {list.map((c) => (
            <Box key={c.zone} sx={{ display: 'contents' }} data-testid="guide-detail-row" data-lit={c.zone === lit ? 'true' : undefined}>
              <Typography variant="body2" sx={NAME_SX[c.zone === lit ? 'on' : 'off']}>
                {marks && <PlaceMark place={placeOf(table, c)} />}
                {c.zone}
              </Typography>
              <Stack spacing={0.4} sx={BARS_SX[c.zone === lit ? 'on' : 'off']}>
                {allBar(view, c) ? (
                  <Bar rate={c.rate} top={top} color="#d9b25f" text={`${formatGuideRate(view, c.rate)} ${unit} all`} amount={`${String(c.motes)} in ${formatGuideHours(c.hours)}, no solo/group split`} />
                ) : (
                  <>
                    {c.soloRate !== null && (
                      <Bar rate={c.soloRate} top={top} color={SOLO_COLOR} text={`${formatGuideRate(view, c.soloRate)} ${unit} solo`} amount={amountOf(view, c.solo, runByZone.get(c.zone)?.soloHours, timeLabel)} />
                    )}
                    {c.groupRate !== null && (
                      <Bar rate={c.groupRate} top={top} color={GROUP_COLOR} text={`${formatGuideRate(view, c.groupRate)} ${unit} group`} amount={amountOf(view, c.group, runByZone.get(c.zone)?.groupHours, timeLabel)} />
                    )}
                  </>
                )}
              </Stack>
            </Box>
          ))}
        </Box>
      )}
    </Stack>
  )
}

/** Memoized: the guide's controls re-render on every pick; this redraws only when its own props change. */
export default memo(GuideRangeDetail)
