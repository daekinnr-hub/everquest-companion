// The picked item's time-of-day chart (owner ask, 2026-10-11): the average asking and offered price in
// each four-hour period of the player's clock, beside the price-over-time chart, to see whether an
// item goes cheaper at night when fewer people are on. Six groups of two bars, the count under each
// label, and the median of the player's own sales and purchases in that period as a mark; hovering a
// group says it all. The numbers come from shared/bazaarHours.ts; this file only draws them, in
// BazaarChart's colours and style.

import { type JSX, useRef, useState } from 'react'
import { Box, Stack, Typography } from '@mui/material'
import { coinText } from '@shared/auctionLedger'
import { formatPlat, type BazaarItem } from '@shared/bazaar'
import { hoursOf, ownHoursOf, type HourPoint, type HourSide, type OwnHour } from '@shared/bazaarHours'
import { ChartTooltip, type TooltipRow } from '../../lib/ChartTooltip'
import { ASK_COLOR, AXIS_TEXT, GRID, Mark, OFFER_COLOR, OWN_COLOR } from './auctionMarks'
import { niceMax, useWidth } from './BazaarChart'

const H = 240
/** Room under the plot for the period label and its count. */
const M = { left: 48, right: 16, top: 12, bottom: 38 }

interface Geo {
  /** The left edge of period `i`'s group and the group's width. */
  x: (i: number) => number
  gw: number
  y: (pp: number) => number
  top: number
  w: number
}

function geometry(hours: readonly HourPoint[], own: readonly OwnHour[], w: number): Geo {
  const means = [...hours.map((h) => Math.max(h.sell.mean ?? 0, h.buy.mean ?? 0)), ...own.map((o) => Math.max(o.sold.median ?? 0, o.paid.median ?? 0))]
  const top = niceMax(Math.max(...means) * 1.05)
  const pw = w - M.left - M.right
  const ph = H - M.top - M.bottom
  const gw = pw / hours.length
  return { x: (i) => M.left + i * gw, gw, y: (pp) => M.top + ph - (pp / top) * ph, top, w }
}

/** One period's two bars, asking left and offered right, each as tall as its mean. */
function Bars({ h, own, i, g, hover }: { h: HourPoint; own: OwnHour; i: number; g: Geo; hover: boolean }): JSX.Element {
  const bw = Math.min(26, Math.max(4, (g.gw - 16) / 2))
  const x0 = g.x(i) + (g.gw - 2 * bw - 4) / 2
  const bar = (side: HourSide, x: number, color: string): JSX.Element | null =>
    side.mean === null ? null : <rect x={x} y={g.y(side.mean)} width={bw} height={Math.max(1, H - M.bottom - g.y(side.mean))} fill={color} opacity={hover ? 1 : 0.85} rx={2} />
  return (
    <g>
      {bar(h.sell, x0, ASK_COLOR)}
      {bar(h.buy, x0 + bw + 4, OFFER_COLOR)}
      {own.sold.median !== null && <Mark kind="sold" x={x0 + bw / 2} y={g.y(own.sold.median)} />}
      {own.paid.median !== null && <Mark kind="paid" x={x0 + bw * 1.5 + 4} y={g.y(own.paid.median)} />}
    </g>
  )
}

function Axes({ g, hours, own }: { g: Geo; hours: readonly HourPoint[]; own: readonly OwnHour[] }): JSX.Element {
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * g.top)
  return (
    <g fontSize={11} fill={AXIS_TEXT}>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={M.left} x2={g.w - M.right} y1={g.y(t)} y2={g.y(t)} stroke={GRID} strokeWidth={1} />
          <text x={M.left - 6} y={g.y(t) + 4} textAnchor="end">
            {t === 0 ? '0' : formatPlat(t)}
          </text>
        </g>
      ))}
      {hours.map((h, i) => (
        <g key={h.bucket}>
          <text x={g.x(i) + g.gw / 2} y={H - 20} textAnchor="middle">
            {h.bucket}
          </text>
          <text x={g.x(i) + g.gw / 2} y={H - 7} textAnchor="middle" opacity={0.7}>
            n={h.sell.n + h.buy.n + own[i].sold.n + own[i].paid.n}
          </text>
        </g>
      ))}
    </g>
  )
}

function sideRow(label: string, s: HourSide, color: string): TooltipRow | null {
  if (s.mean === null) return null
  return { label, value: `${formatPlat(s.mean)} mean · ${formatPlat(s.median)} median · n=${s.n}`, color }
}

function ownRows(o: OwnHour): TooltipRow[] {
  const row = (label: string, s: OwnHour['sold'], color: string): TooltipRow[] => (s.median === null ? [] : [{ label, value: `${coinText(s.median)} median · n=${s.n}`, color }])
  return [...row('You sold', o.sold, OWN_COLOR.sold), ...row('You paid', o.paid, OWN_COLOR.paid)]
}

interface Hover {
  i: number
  x: number
  y: number
}

export function BazaarHoursChart({ item, ignoreOutliers }: { item: BazaarItem; ignoreOutliers: boolean }): JSX.Element {
  const box = useRef<HTMLDivElement>(null)
  const w = useWidth(box)
  const [hov, setHov] = useState<Hover | null>(null)
  const hours = hoursOf(item, ignoreOutliers)
  const own = ownHoursOf(item)
  const any = hours.some((h) => h.sell.n + h.buy.n > 0) || own.some((o) => o.sold.n + o.paid.n > 0)
  const g = geometry(hours, own, w)
  const hp = hov === null ? undefined : hours[hov.i]
  const rows = hov === null || hp === undefined ? [] : [...[sideRow('Asking', hp.sell, ASK_COLOR), sideRow('Offered', hp.buy, OFFER_COLOR)].flatMap((r) => (r === null ? [] : [r])), ...ownRows(own[hov.i])]
  return (
    <Stack spacing={1}>
      <Box>
        <Typography variant="subtitle2" data-testid="bazaar-hours-title">
          Is it cheaper at some hours?
        </Typography>
        <Typography variant="caption" sx={{ color: 'text.secondary' }}>
          Price by time of day.{item.points.length > 0 ? ' Bar: the average of the offers heard, one per person per day.' : ''}
        </Typography>
      </Box>
      <Box ref={box} sx={{ position: 'relative', width: '100%' }} data-testid="bazaar-hours-chart">
        {any ? (
          <svg width={w} height={H} role="img" aria-label={`${item.item} prices by time of day`}>
            <Axes g={g} hours={hours} own={own} />
            {hours.map((h, i) => (
              <Bars key={h.bucket} h={h} own={own[i]} i={i} g={g} hover={hov?.i === i} />
            ))}
            {hours.map((h, i) => (
              <rect
                key={h.bucket}
                x={g.x(i)}
                y={M.top}
                width={Math.max(0, g.gw)}
                height={H - M.top - M.bottom}
                fill="transparent"
                onPointerMove={(e) => {
                  const r = e.currentTarget.ownerSVGElement?.getBoundingClientRect()
                  if (r !== undefined) setHov({ i, x: e.clientX - r.left, y: e.clientY - r.top })
                }}
                onPointerLeave={() => setHov(null)}
              />
            ))}
          </svg>
        ) : (
          <Typography variant="body2" sx={{ color: 'text.secondary', py: 2 }}>
            No price yet, so nothing to place by time of day.
          </Typography>
        )}
        {hov !== null && hp !== undefined && rows.length > 0 && <ChartTooltip x={hov.x} y={hov.y} title={hp.bucket} rows={rows} />}
      </Box>
    </Stack>
  )
}
