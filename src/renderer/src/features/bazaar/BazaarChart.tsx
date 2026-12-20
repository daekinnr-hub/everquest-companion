// The picked item's price-over-time chart: what trade chat asked (WTS) and offered (WTB), one point
// per day, with the player's own Auction House sales and purchases as points on the same axes and
// what a merchant pays as a dotted line ("Is this price good?", owner 2026-12-16).
//
// Each chat direction is its median line with a mark per day, over a faint band from that day's low
// to its high. His own prices are marks only: they are in no line, band or prediction. Hovering puts
// a crosshair on the nearest day and a card with all of it. Hand-drawn SVG like the Leveling charts;
// the colours and shapes are auctionMarks.tsx.

import { type JSX, useLayoutEffect, useRef, useState } from 'react'
import { Box, Stack, Typography } from '@mui/material'
import { ownPriceText } from '@shared/auctionItems'
import { formatPlat, type BazaarItem, type BazaarPoint, type BazaarSide, type OwnTrade, type OwnTrades } from '@shared/bazaar'
import { ChartTooltip, type TooltipRow } from '../../lib/ChartTooltip'
import { ASK_COLOR, AXIS_TEXT, GRID, Mark, MarkIcon, OFFER_COLOR, OWN_COLOR, PLAIN_LINE, SURFACE, type MarkKind } from './auctionMarks'

const H = 240
const M = { left: 48, right: 16, top: 12, bottom: 26 }
const DAY = 86_400_000
/** Between two day labels, in px. */
const LABEL_ROOM = 54

const timeOf = (day: string): number => Date.parse(`${day}T00:00:00Z`)
const shortDay = (day: string): string =>
  new Date(timeOf(day)).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' })

/** A round top for the y axis: 1, 2, 2.5 or 5 times a power of ten. */
export function niceMax(v: number): number {
  if (v <= 0) return 1
  const p = 10 ** Math.floor(Math.log10(v))
  return ([1, 2, 2.5, 5, 10].find((s) => s * p >= v) ?? 10) * p
}

interface Geo {
  x: (day: string) => number
  y: (pp: number) => number
  top: number
  w: number
  t0: number
  t1: number
}

/** His own sales and purchases, each with the mark it draws. */
const ownMarks = (own: OwnTrades | undefined): { kind: 'sold' | 'paid'; t: OwnTrade }[] => [
  ...(own?.sold ?? []).map((t) => ({ kind: 'sold' as const, t })),
  ...(own?.paid ?? []).map((t) => ({ kind: 'paid' as const, t }))
]

/** Every day with anything to show, oldest first. */
const daysOf = (item: BazaarItem): string[] => [...new Set([...item.points.map((p) => p.day), ...ownMarks(item.own).map((m) => m.t.day)])].sort()

function geometry(item: BazaarItem, days: readonly string[], endDay: string | null, w: number): Geo {
  const last = Math.max(timeOf(days[days.length - 1]), endDay === null ? 0 : timeOf(endDay))
  const single = timeOf(days[0]) === last
  const t0 = timeOf(days[0]) - (single ? DAY : 0)
  const t1 = last + (single ? DAY : 0)
  const highs = item.points.map((p) => Math.max(p.sell.high ?? 0, p.buy.high ?? 0))
  const own = ownMarks(item.own).map((m) => m.t.price)
  const top = niceMax(Math.max(...highs, ...own, item.own?.merchant ?? 0, item.askingPredicted ?? 0, item.offeredPredicted ?? 0) * 1.05)
  const pw = w - M.left - M.right
  const ph = H - M.top - M.bottom
  return {
    x: (day) => M.left + ((timeOf(day) - t0) / Math.max(1, t1 - t0)) * pw,
    y: (pp) => M.top + ph - (pp / top) * ph,
    top,
    w,
    t0,
    t1
  }
}

/** One direction: the low-to-high band, the median line, a ringed dot per day. */
function Series({ points, side, kind, color, g, hover }: { points: readonly BazaarPoint[]; side: 'sell' | 'buy'; kind: MarkKind; color: string; g: Geo; hover: string | null }): JSX.Element {
  const at = points.map((p) => ({ day: p.day, s: p[side] })).map((v) => (v.s.median === null ? null : v))
  const drawn = at.flatMap((v) => (v === null ? [] : [v]))
  const band =
    drawn.map((v) => `${g.x(v.day)},${g.y(v.s.high ?? 0)}`).join(' ') +
    ' ' +
    [...drawn].reverse().map((v) => `${g.x(v.day)},${g.y(v.s.low ?? 0)}`).join(' ')
  const line = drawn.map((v) => `${g.x(v.day)},${g.y(v.s.median ?? 0)}`).join(' ')
  return (
    <g>
      {drawn.length > 1 && <polygon points={band} fill={color} opacity={0.1} />}
      {drawn.length > 1 && <polyline points={line} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />}
      {drawn.map((v) => (
        <Mark key={v.day} kind={kind} x={g.x(v.day)} y={g.y(v.s.median ?? 0)} r={v.day === hover ? 6 : 4} />
      ))}
    </g>
  )
}

/** A dashed run from a direction's newest median to its predicted price on the log's newest day. */
function Projection({ item, side, endDay, color, g }: { item: BazaarItem; side: 'sell' | 'buy'; endDay: string; color: string; g: Geo }): JSX.Element | null {
  const pred = side === 'sell' ? item.askingPredicted : item.offeredPredicted
  let from: BazaarPoint | undefined
  for (const p of item.points) if (p[side].median !== null) from = p
  if (pred === null || from === undefined) return null
  return (
    <g>
      <line x1={g.x(from.day)} y1={g.y(from[side].median ?? 0)} x2={g.x(endDay)} y2={g.y(pred)} stroke={color} strokeWidth={2} strokeDasharray="4 4" opacity={0.8} />
      <circle cx={g.x(endDay)} cy={g.y(pred)} r={5} fill={SURFACE} stroke={color} strokeWidth={2} />
    </g>
  )
}

function Axes({ g, days }: { g: Geo; days: readonly string[] }): JSX.Element {
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * g.top)
  // The newest day first, then each older one that leaves room for its words.
  let edge = Infinity
  const labelled = [...days].reverse().map((day) => {
    const x = g.x(day)
    if (edge - x < LABEL_ROOM) return null
    edge = x
    return day
  })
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
      {labelled.map((day) =>
        day === null ? null : (
          <text key={day} x={g.x(day)} y={H - 8} textAnchor="middle">
            {shortDay(day)}
          </text>
        )
      )}
    </g>
  )
}

function sideRow(label: string, s: BazaarSide, color: string): TooltipRow | null {
  if (s.median === null && s.unpriced === 0) return null
  const range = s.low !== null && s.high !== null && s.low !== s.high ? ` (${formatPlat(s.low)} to ${formatPlat(s.high)})` : ''
  const count = `${s.n} priced${s.unpriced > 0 ? `, ${s.unpriced} no price` : ''}`
  return { label, value: `${formatPlat(s.median)}${range} · ${count}`, color }
}

function Legend({ item }: { item: BazaarItem }): JSX.Element {
  return (
    <Stack direction="row" spacing={2} sx={{ flexWrap: 'wrap' }} useFlexGap>
      {item.points.length > 0 && <MarkKey kind="ask" label="Asking (selling)" />}
      {item.points.length > 0 && <MarkKey kind="offer" label="Offered (buying)" />}
      {(item.own?.sold.length ?? 0) > 0 && <MarkKey kind="sold" label="You sold" />}
      {(item.own?.paid.length ?? 0) > 0 && <MarkKey kind="paid" label="You paid" />}
      {item.own?.merchant != null && (
        <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center' }}>
          <Box sx={{ width: 16, borderTop: `2px dotted ${PLAIN_LINE}` }} />
          <Typography variant="caption" sx={{ color: 'text.secondary' }}>
            A merchant pays
          </Typography>
        </Stack>
      )}
    </Stack>
  )
}

/** One mark and its word. */
export function MarkKey({ kind, label }: { kind: MarkKind; label: string }): JSX.Element {
  return (
    <Stack direction="row" spacing={0.25} sx={{ alignItems: 'center' }}>
      <MarkIcon kind={kind} />
      <Typography variant="caption" sx={{ color: 'text.secondary' }}>
        {label}
      </Typography>
    </Stack>
  )
}

/** The box's width, followed as it resizes. */
export function useWidth(box: React.RefObject<HTMLDivElement | null>): number {
  const [w, setW] = useState(600)
  useLayoutEffect(() => {
    const el = box.current
    if (el === null) return
    const ro = new ResizeObserver(() => setW(el.clientWidth))
    ro.observe(el)
    setW(el.clientWidth)
    return () => ro.disconnect()
  }, [box])
  return w
}

interface Hover {
  day: string
  x: number
  y: number
}

const QUOTES_ON_HOVER = 6

/** Who said it, and what: `17:54 Leric` · `20k  WTS Fleeting Quiver 20k pst`, a few per side. */
function quoteRows(s: BazaarSide, color: string): TooltipRow[] {
  const shown = s.quotes.slice(0, QUOTES_ON_HOVER).map((q) => ({
    label: `${q.at.slice(0, 5)} ${q.who}`,
    value: `${q.price === null ? '' : `${formatPlat(q.price)}  `}${q.msg.length > 70 ? `${q.msg.slice(0, 69)}…` : q.msg}`,
    color
  }))
  const more = s.quotes.length - shown.length
  return more > 0 ? [...shown, { value: `+${more} more (listed below the chart)` }] : shown
}

function chatRows(p: BazaarPoint | undefined): TooltipRow[] {
  if (p === undefined) return []
  const sides = [sideRow('Asking', p.sell, ASK_COLOR), ...quoteRows(p.sell, ASK_COLOR), sideRow('Offered', p.buy, OFFER_COLOR), ...quoteRows(p.buy, OFFER_COLOR)]
  return sides.flatMap((r) => (r === null ? [] : [r]))
}

/** His own trades of the day: `You sold` · `950p x2`. */
export function ownRow(kind: 'sold' | 'paid', t: OwnTrade): TooltipRow {
  return { label: kind === 'sold' ? 'You sold' : 'You paid', value: `${ownPriceText(t)}${t.count > 1 ? ` x${String(t.count)}` : ''}`, color: OWN_COLOR[kind] }
}

function HoverCard({ hov, item }: { hov: Hover; item: BazaarItem }): JSX.Element {
  const p = item.points.find((x) => x.day === hov.day)
  const rows = [...chatRows(p), ...ownMarks(item.own).filter((m) => m.t.day === hov.day).map((m) => ownRow(m.kind, m.t))]
  const trades = p?.trades ?? 0
  return (
    <ChartTooltip
      x={hov.x}
      y={hov.y}
      title={shortDay(hov.day)}
      rows={rows.length > 0 ? rows : [{ value: `${trades} trade offer(s), no price` }]}
      note={trades > 0 && rows.length > 0 ? `${trades} trade offer(s)` : undefined}
    />
  )
}

/** His own prices, and what a merchant pays across the whole chart. */
function OwnLayer({ own, g, hover }: { own: OwnTrades | undefined; g: Geo; hover: string | null }): JSX.Element {
  return (
    <g>
      {own?.merchant != null && <line x1={M.left} x2={g.w - M.right} y1={g.y(own.merchant)} y2={g.y(own.merchant)} stroke={PLAIN_LINE} strokeWidth={1.5} strokeDasharray="2 4" />}
      {ownMarks(own).map(({ kind, t }, i) => (
        <Mark key={i} kind={kind} x={g.x(t.day)} y={g.y(t.price)} r={t.day === hover ? 7 : 5} />
      ))}
    </g>
  )
}

/** `endDay`: the newest day trade chat was heard, where the predictions are read; null when it is not read. */
export function BazaarChart({ item, endDay }: { item: BazaarItem; endDay: string | null }): JSX.Element {
  const days = daysOf(item)
  return (
    <Stack spacing={1}>
      <Box>
        <Typography variant="subtitle2" data-testid="bazaar-chart-title">
          Is this price good?
        </Typography>
        <Typography variant="caption" sx={{ color: 'text.secondary' }}>
          Price by day.{item.points.length > 0 ? " Line: the day's median. Band: that day's low to high. Dashed to the ring: predicted." : ''}
        </Typography>
      </Box>
      <Legend item={item} />
      {days.length === 0 ? (
        <Typography variant="body2" sx={{ color: 'text.secondary', py: 2 }}>
          Nobody named a price yet, so there is nothing to draw.
        </Typography>
      ) : (
        <Plot item={item} days={days} endDay={item.points.length > 0 ? endDay : null} />
      )}
    </Stack>
  )
}

function Plot({ item, days, endDay }: { item: BazaarItem; days: readonly string[]; endDay: string | null }): JSX.Element {
  const box = useRef<HTMLDivElement>(null)
  const w = useWidth(box)
  const [hov, setHov] = useState<Hover | null>(null)
  const g = geometry(item, days, endDay, w)
  const nearest = (px: number): string => {
    const t = g.t0 + ((px - M.left) / Math.max(1, w - M.left - M.right)) * (g.t1 - g.t0)
    return days.reduce((best, d) => (Math.abs(timeOf(d) - t) < Math.abs(timeOf(best) - t) ? d : best), days[0])
  }
  return (
    <Box ref={box} sx={{ position: 'relative', width: '100%' }} data-testid="bazaar-chart">
      <svg width={w} height={H} role="img" aria-label={`${item.item} prices by day`}>
        <Axes g={g} days={days} />
        {hov !== null && <line x1={g.x(hov.day)} x2={g.x(hov.day)} y1={M.top} y2={H - M.bottom} stroke={AXIS_TEXT} strokeWidth={1} />}
        <Series points={item.points} side="buy" kind="offer" color={OFFER_COLOR} g={g} hover={hov?.day ?? null} />
        <Series points={item.points} side="sell" kind="ask" color={ASK_COLOR} g={g} hover={hov?.day ?? null} />
        {endDay !== null && <Projection item={item} side="buy" endDay={endDay} color={OFFER_COLOR} g={g} />}
        {endDay !== null && <Projection item={item} side="sell" endDay={endDay} color={ASK_COLOR} g={g} />}
        <OwnLayer own={item.own} g={g} hover={hov?.day ?? null} />
        <rect
          x={M.left}
          y={M.top}
          width={Math.max(0, w - M.left - M.right)}
          height={H - M.top - M.bottom}
          fill="transparent"
          onPointerMove={(e) => {
            const r = e.currentTarget.ownerSVGElement?.getBoundingClientRect()
            if (r === undefined) return
            const px = e.clientX - r.left
            setHov({ day: nearest(px), x: px, y: e.clientY - r.top })
          }}
          onPointerLeave={() => setHov(null)}
        />
      </svg>
      {hov !== null && <HoverCard hov={hov} item={item} />}
    </Box>
  )
}

/** A row's 30-day trend: both chat medians, no axes, the newest value dotted, and his own prices as marks. */
export function BazaarSparkline({ sell, buy, own, endDay }: { sell: (number | null)[]; buy: (number | null)[]; own?: OwnTrades; endDay: string }): JSX.Element {
  const SW = 80
  const SH = 26
  const ago = (t: OwnTrade): number => (timeOf(endDay) - timeOf(t.day)) / DAY
  const mine = ownMarks(own).filter(({ t }) => ago(t) >= 0 && ago(t) < sell.length)
  const vals = [...[...sell, ...buy].map((v) => v ?? 0), ...mine.map((m) => m.t.price)]
  const top = Math.max(1, ...vals) * 1.1
  const n = Math.max(1, sell.length - 1)
  const pts = (vs: (number | null)[]): { x: number; y: number }[] =>
    vs.flatMap((v, i) => (v === null ? [] : [{ x: 3 + (i / n) * (SW - 6), y: SH - 3 - (v / top) * (SH - 6) }]))
  const draw = (vs: (number | null)[], color: string): JSX.Element | null => {
    const p = pts(vs)
    if (p.length === 0) return null
    const last = p[p.length - 1]
    return (
      <g>
        {p.length > 1 && <polyline points={p.map((q) => `${q.x},${q.y}`).join(' ')} fill="none" stroke={color} strokeWidth={1.5} strokeLinejoin="round" />}
        <circle cx={last.x} cy={last.y} r={2.5} fill={color} />
      </g>
    )
  }
  return (
    <svg width={SW} height={SH} aria-hidden>
      <line x1={0} x2={SW} y1={SH - 1} y2={SH - 1} stroke={GRID} strokeWidth={1} />
      {draw(buy, OFFER_COLOR)}
      {draw(sell, ASK_COLOR)}
      {mine.map(({ kind, t }, i) => (
        <Mark key={i} kind={kind} x={3 + ((n - ago(t)) / n) * (SW - 6)} y={SH - 3 - (t.price / top) * (SH - 6)} r={2.5} edge={1} />
      ))}
    </svg>
  )
}
