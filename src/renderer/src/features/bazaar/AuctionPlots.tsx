// AuctionPlots — the drawings of the Auction House tab's four graphs (AuctionGraphs.tsx): hand-drawn SVG like the
// app's other charts, each measured to its box, each mark's value in the shared chart tooltip on hover.

import { type JSX, type PointerEvent, type ReactNode, useId, useRef, useState } from 'react'
import { Box } from '@mui/material'
import { coinText, signedCoin } from '@shared/auctionLedger'
import type { Bargain, ChatWeek, MoneyDay, Seller } from '@shared/auctionGraphs'
import { formatPlat } from '@shared/bazaar'
import { ChartTooltip, type TooltipRow } from '../../lib/ChartTooltip'
import { ASK_COLOR, AXIS_TEXT, BASELINE, GRID, Mark, OFFER_COLOR, OWN_COLOR, PLAIN_LINE, SURFACE, TRADE_COLOR } from './auctionMarks'
import { dayText } from './auctionText'
import { useWidth } from './BazaarChart'

/** A round top for an axis, as close over `v` as a whole first digit gets. */
function roundTop(v: number): number {
  if (v <= 0) return 1
  const p = 10 ** Math.floor(Math.log10(v))
  return ([1, 2, 3, 4, 5, 6, 8, 10].find((s) => s * p >= v) ?? 10) * p
}

const INK = 'rgba(255,255,255,0.87)'

interface Hover {
  i: number
  x: number
  y: number
}

interface Zone {
  x: number
  y: number
  w: number
  h: number
}

interface FrameProps {
  height: number
  label: string
  /** One per mark: where hovering answers for it. */
  zones: (w: number) => Zone[]
  tip: (i: number) => { title: string; rows: TooltipRow[] }
  children: (w: number, hover: number | null) => ReactNode
}

/** An SVG as wide as its box, with a hover zone per mark and the chart tooltip over it. */
function Frame({ height, label, zones, tip, children }: FrameProps): JSX.Element {
  const box = useRef<HTMLDivElement>(null)
  const w = useWidth(box)
  const [hov, setHov] = useState<Hover | null>(null)
  const move = (i: number) => (e: PointerEvent<SVGRectElement>) => {
    const r = e.currentTarget.ownerSVGElement?.getBoundingClientRect()
    if (r !== undefined) setHov({ i, x: e.clientX - r.left, y: e.clientY - r.top })
  }
  const said = hov === null ? null : tip(hov.i)
  return (
    <Box ref={box} sx={{ position: 'relative', width: '100%' }}>
      <svg width={w} height={height} role="img" aria-label={label} style={{ display: 'block' }}>
        {children(w, hov?.i ?? null)}
        {zones(w).map((z, i) => (
          <rect key={i} x={z.x} y={z.y} width={Math.max(0, z.w)} height={z.h} fill="transparent" onPointerMove={move(i)} onPointerLeave={() => setHov(null)} />
        ))}
      </svg>
      {hov !== null && said !== null && <ChartTooltip x={hov.x} y={hov.y} title={said.title} rows={said.rows} />}
    </Box>
  )
}

function Rule({ y, w, left, strong = false, label }: { y: number; w: number; left: number; strong?: boolean; label: string }): JSX.Element {
  return (
    <g>
      <line x1={left} x2={w - 8} y1={y} y2={y} stroke={strong ? BASELINE : GRID} strokeWidth={1} />
      <text x={left - 6} y={y + 4} textAnchor="end" fontSize={11} fill={AXIS_TEXT}>
        {label}
      </text>
    </g>
  )
}

/** Day labels under a run of columns, the newest always, the others as far apart as their words need. */
function DayLabels({ days, x, step, y }: { days: readonly string[]; x: (i: number) => number; step: number; y: number }): JSX.Element {
  const every = Math.max(1, Math.ceil(52 / step))
  return (
    <g fontSize={11} fill={AXIS_TEXT}>
      {days.map((d, i) =>
        (days.length - 1 - i) % every === 0 ? (
          <text key={d} x={x(i)} y={y} textAnchor="middle">
            {dayText(d)}
          </text>
        ) : null
      )}
    </g>
  )
}

// ---- money ---------------------------------------------------------------------------------------

const LEFT = 52
const RUN_TOP = 14
const RUN_H = 92
const DAY_TOP = 138
const DAY_H = 120

interface MoneyScale {
  /** The running total's axis: its top, its bottom (0 or under), and a value's height on it. */
  hi: number
  low: number
  run: (v: number) => number
  /** The day bars' axis: its top, where zero stands, and how tall a value is. */
  span: number
  zero: number
  tall: (v: number) => number
}

function moneyScale(days: readonly MoneyDay[]): MoneyScale {
  const hi = roundTop(Math.max(...days.map((d) => d.total), 0) * 1.04)
  const least = Math.min(...days.map((d) => d.total), 0)
  const low = least < 0 ? -roundTop(-least) : 0
  const span = roundTop(Math.max(...days.map((d) => d.sold + d.away), 1))
  // Room under zero for the purchases, however small they are beside the sales.
  const under = Math.max(...days.map((d) => d.out), span * 0.16)
  const tall = (v: number): number => (v / (span + under)) * DAY_H
  return { hi, low, span, tall, zero: DAY_TOP + tall(span), run: (v) => RUN_TOP + RUN_H - ((v - low) / (hi - low)) * RUN_H }
}

function MoneyBars({ d, x, w, s, hatch }: { d: MoneyDay; x: number; w: number; s: MoneyScale; hatch: string }): JSX.Element {
  const sold = d.sold > 0 ? Math.max(2, s.tall(d.sold)) : 0
  const away = d.away > 0 ? Math.max(2, s.tall(d.away)) : 0
  const gap = sold > 0 && away > 0 ? 2 : 0
  return (
    <g>
      {sold > 0 && <rect x={x} y={s.zero - sold} width={w} height={sold} fill={OWN_COLOR.sold} rx={2} />}
      {away > 0 && <rect x={x} y={s.zero - sold - gap - away} width={w} height={away} fill={`url(#${hatch})`} rx={2} />}
      {d.out > 0 && <rect x={x} y={s.zero + 2} width={w} height={Math.max(3, s.tall(d.out))} fill={OWN_COLOR.paid} rx={2} />}
    </g>
  )
}

/** Platinum in and out each day, with the running total above it: two plots, one day axis. */
export function MoneyPlot({ days }: { days: readonly MoneyDay[] }): JSX.Element {
  const hatch = useId()
  const s = moneyScale(days)
  const step = (w: number): number => (w - LEFT - 8) / days.length
  const bottom = DAY_TOP + DAY_H
  return (
    <Frame
      height={bottom + 26}
      label="Platinum in and out by day, with the running total"
      zones={(w) => days.map((_d, i) => ({ x: LEFT + step(w) * i, y: 0, w: step(w), h: bottom }))}
      tip={(i) => ({
        title: dayText(days[i].day),
        rows: [
          { label: 'In', value: signedCoin(days[i].sold + days[i].away), color: OWN_COLOR.sold },
          ...(days[i].away > 0 ? [{ label: 'of it while away', value: coinText(days[i].away) }] : []),
          { label: 'Out', value: signedCoin(-days[i].out), color: OWN_COLOR.paid },
          { label: 'Running total', value: signedCoin(days[i].total) }
        ]
      })}
    >
      {(w, hover) => {
        const bw = step(w)
        const cx = (i: number): number => LEFT + bw * (i + 0.5)
        const cw = Math.max(2, Math.min(34, bw - 6))
        return (
          <>
            <defs>
              <pattern id={hatch} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <rect width="6" height="6" fill="#1a4a3b" />
                <rect width="3" height="6" fill={OWN_COLOR.sold} />
              </pattern>
            </defs>
            <Rule y={s.run(s.hi)} w={w} left={LEFT} label={formatPlat(s.hi)} />
            <Rule y={s.run(0)} w={w} left={LEFT} strong label="0" />
            {s.low < 0 && <Rule y={s.run(s.low)} w={w} left={LEFT} label={`-${formatPlat(-s.low)}`} />}
            <path d={days.map((d, i) => `${i === 0 ? `M${cx(0)} ` : `H${cx(i)}V`}${s.run(d.total)}`).join('')} fill="none" stroke={PLAIN_LINE} strokeWidth={2} />
            {(days.length <= 60 || hover !== null) && days.map((d, i) => (days.length <= 60 || i === hover ? <circle key={d.day} cx={cx(i)} cy={s.run(d.total)} r={i === hover ? 5 : 4} fill={PLAIN_LINE} stroke={SURFACE} strokeWidth={2} /> : null))}
            <Rule y={s.zero - s.tall(s.span)} w={w} left={LEFT} label={`+${formatPlat(s.span)}`} />
            <Rule y={s.zero} w={w} left={LEFT} strong label="0" />
            {days.map((d, i) => (
              <MoneyBars key={d.day} d={d} x={cx(i) - cw / 2} w={cw} s={s} hatch={hatch} />
            ))}
            <DayLabels days={days.map((d) => d.day)} x={cx} step={bw} y={bottom + 18} />
          </>
        )
      }}
    </Frame>
  )
}

// ---- rows with a name over a bar --------------------------------------------------------------------

/** A name cut to the room it has, at about 7.2 px a letter. */
const cut = (name: string, w: number): string => {
  const room = Math.floor(w / 7.2)
  return name.length > room ? `${name.slice(0, Math.max(1, room - 1))}…` : name
}

const SELLER_H = 40

/** What sells, longest bar first, the figure at its end. */
export function SellerPlot({ sellers, by }: { sellers: readonly Seller[]; by: 'net' | 'count' }): JSX.Element {
  const value = (s: Seller): number => (by === 'net' ? s.net : s.count)
  const top = Math.max(1, ...sellers.map(value))
  return (
    <Frame
      height={sellers.length * SELLER_H + 4}
      label={`Best selling items by ${by === 'net' ? 'platinum' : 'count'}`}
      zones={(w) => sellers.map((_s, i) => ({ x: 0, y: i * SELLER_H, w, h: SELLER_H - 2 }))}
      tip={(i) => ({
        title: sellers[i].name,
        rows: [
          { label: 'You got', value: coinText(sellers[i].net) },
          { label: 'Sold', value: sellers[i].count.toLocaleString() },
          { label: 'Each, after the 5%', value: coinText(sellers[i].net / sellers[i].count) }
        ]
      })}
    >
      {(w, hover) =>
        sellers.map((s, i) => {
          const bw = Math.max(3, (value(s) / top) * (w - 92))
          return (
            <g key={s.name} fontSize={12}>
              <text x={0} y={i * SELLER_H + 14} fill={INK}>
                {cut(s.name, w)}
              </text>
              <rect x={0} y={i * SELLER_H + 20} width={bw} height={12} rx={3} fill={OWN_COLOR.sold} opacity={hover === null || hover === i ? 1 : 0.7} />
              <text x={bw + 8} y={i * SELLER_H + 30} fill={AXIS_TEXT}>
                {by === 'net' ? coinText(s.net) : s.count.toLocaleString()}
              </text>
            </g>
          )
        })
      }
    </Frame>
  )
}

const BARGAIN_H = 38
/** Room at the right for what each came to. */
const GAIN_W = 84

/** What he paid for one against what a merchant pays, an item a line, what it came to at the end. */
export function BargainPlot({ items }: { items: readonly Bargain[] }): JSX.Element {
  const top = Math.max(...items.map((b) => Math.max(b.merchant, b.paid))) * 1.06
  const h = items.length * BARGAIN_H
  return (
    <Frame
      height={h + 26}
      label="Average price paid against the merchant price, by item"
      zones={(w) => items.map((_b, i) => ({ x: 0, y: i * BARGAIN_H, w, h: BARGAIN_H - 1 }))}
      tip={(i) => ({
        title: items[i].name,
        rows: [
          { label: 'You paid each, on average', value: coinText(items[i].paid), color: OWN_COLOR.paid },
          { label: 'A merchant pays', value: coinText(items[i].merchant) },
          { label: `On all ${items[i].count.toLocaleString()}`, value: signedCoin(items[i].gain) }
        ]
      })}
    >
      {(w) => {
        const x = (v: number): number => 8 + (v / top) * (w - GAIN_W - 16)
        return (
          <>
            {items.map((b, i) => {
              const y = i * BARGAIN_H + 25
              return (
                <g key={b.name} fontSize={12}>
                  <text x={0} y={y - 11} fill={INK}>
                    {cut(b.name, w)}
                  </text>
                  <line x1={x(0)} x2={x(top)} y1={y} y2={y} stroke={GRID} />
                  <line x1={x(b.paid)} x2={x(b.merchant)} y1={y} y2={y} stroke={TRADE_COLOR} strokeWidth={3} />
                  <line x1={x(b.merchant)} x2={x(b.merchant)} y1={y - 8} y2={y + 8} stroke={PLAIN_LINE} strokeWidth={3} />
                  <Mark kind="paid" x={x(b.paid)} y={y} />
                  <text x={w} y={y + 4} textAnchor="end" fill={INK}>
                    {signedCoin(b.gain)}
                  </text>
                </g>
              )
            })}
            <g fontSize={11} fill={AXIS_TEXT}>
              <text x={x(0)} y={h + 18}>
                0
              </text>
              <text x={x(top)} y={h + 18} textAnchor="end">
                {coinText(Math.round(top))}
              </text>
            </g>
          </>
        )
      }}
    </Frame>
  )
}

// ---- trade chat by week -----------------------------------------------------------------------------

const WEEK_H = 190
const WEEK_LEFT = 40
const PARTS = [
  ['sell', ASK_COLOR, 'Selling'],
  ['buy', OFFER_COLOR, 'Buying'],
  ['trade', TRADE_COLOR, 'Trading']
] as const

/** Offers heard a week, stacked by what they were. */
export function BusyPlot({ weeks }: { weeks: readonly ChatWeek[] }): JSX.Element {
  const top = roundTop(Math.max(...weeks.map((x) => x.sell + x.buy + x.trade)))
  const y = (v: number): number => 12 + WEEK_H - (v / top) * WEEK_H
  const step = (w: number): number => (w - WEEK_LEFT - 8) / weeks.length
  return (
    <Frame
      height={WEEK_H + 40}
      label="Trade chat offers by week"
      zones={(w) => weeks.map((_x, i) => ({ x: WEEK_LEFT + step(w) * i, y: 0, w: step(w), h: WEEK_H + 14 }))}
      tip={(i) => ({ title: `Week of ${dayText(weeks[i].day)}`, rows: PARTS.map(([k, color, label]) => ({ label, value: weeks[i][k].toLocaleString(), color })) })}
    >
      {(w, hover) => {
        const bw = step(w)
        const cw = Math.max(4, Math.min(30, bw - 4))
        return (
          <>
            {[0, 0.5, 1].map((f) => (
              <Rule key={f} y={y(f * top)} w={w} left={WEEK_LEFT} strong={f === 0} label={(f * top).toLocaleString()} />
            ))}
            {weeks.map((x, i) => {
              let base = 0
              return (
                <g key={x.day} opacity={hover === null || hover === i ? 1 : 0.7}>
                  {PARTS.map(([k, color]) => {
                    if (x[k] === 0) return null
                    const from = base
                    base += x[k]
                    const tall = Math.max(2, y(from) - y(base))
                    return <rect key={k} x={WEEK_LEFT + bw * (i + 0.5) - cw / 2} y={y(base)} width={cw} height={Math.max(1, tall - (tall > 4 ? 2 : 0))} fill={color} />
                  })}
                </g>
              )
            })}
            <DayLabels days={weeks.map((x) => x.day)} x={(i) => WEEK_LEFT + bw * (i + 0.5)} step={bw} y={WEEK_H + 32} />
          </>
        )
      }}
    </Frame>
  )
}
