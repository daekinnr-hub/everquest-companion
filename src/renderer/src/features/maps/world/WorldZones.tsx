// maps/world/WorldZones.tsx — the zones in the SVG layer: a bubble per zone with open plan steps (sized by
// how many, a green arc for the ready ones, the count inside), a dot for every other zone (a diamond for a
// city, a ring for a dungeon; Ink draws little towers and gates), a dashed ring where the route starts (with
// Plan quests off: where you stand), the route's stop numbers, and the optional layers' marks (a wish count
// badge, a ring in the Where to level words, a D and a W for a druid and a wizard port, whose hover names the
// spells, a C and a P for a clickable and a used-up item port, whose hover names the items, ringed in gold when
// the player holds one, and a red portal where a raid voidling stands, whose hover says when your log saw it and what it
// opens). A zone the filters set aside is drawn faint.

import { memo, type JSX } from 'react'
import { zoneMark, type ZoneMark } from '@shared/worldMap/layout'
import { PORT_CLASSES, type PortClass, type PortsHere } from '@shared/worldMap/ports'
import { ITEM_PORT_KINDS, type ItemPortKind, type ItemPortsHere } from '@shared/worldMap/itemPorts'
import type { ZoneDraw } from '@shared/worldMap/scene'
import { voidlingSummary, type VoidlingSpot } from '@shared/voidlings'
import { VOIDLING_BOX, VoidlingShape } from '../../../lib/VoidlingGlyph'
import type { WorldTheme } from './worldTheme'

const f = (v: number): string => v.toFixed(1)

/** The arc length pair for a ring of radius `r` filled to `frac`. */
const arc = (r: number, frac: number): string => {
  const C = 2 * Math.PI * r
  return `${f(C * frac)} ${f(C)}`
}

/** What every mark is drawn with. Exported with the marks for the icon legend (WorldLegend.tsx). */
export interface ZoneCtx {
  k: number
  theme: WorldTheme
  routeColor: string
}

export function Badge({ text, x, y, fill, txt, ctx }: { text: string; x: number; y: number; fill: string; txt: string; ctx: ZoneCtx }): JSX.Element {
  const sk = Math.sqrt(ctx.k)
  const bw = Math.max(18, 8 + text.length * 7) / sk
  const bh = 18 / sk
  return (
    <g transform={`translate(${f(x)},${f(y)})`}>
      <rect x={-bw / 2} y={-bh / 2} width={bw} height={bh} rx={bh / 2} fill={fill} stroke={ctx.theme.badgeStroke} strokeWidth={1.5 / sk} />
      <text y={bh * 0.18} textAnchor="middle" fontSize={11 / sk} fontWeight={700} fill={txt} style={{ stroke: 'none' }}>
        {text}
      </text>
    </g>
  )
}

export function Bubble({ z, ctx }: { z: Pick<ZoneDraw, 'n' | 'ready' | 'region' | 'sel' | 'start'> & { p: Pick<ZoneDraw['p'], 'r'> }; ctx: ZoneCtx }): JSX.Element {
  const t = ctx.theme
  const r = z.p.r
  const rr = r + 4
  const big = Math.min(22, Math.max(11, r * 0.75))
  const fill = t.mix === 0 ? t.bub : `color-mix(in srgb, ${z.region} ${String(t.mix)}%, ${t.bub})`
  const rim = t.rim ?? (t.light ? `color-mix(in srgb, ${z.region} 70%, #2a1f12)` : z.region)
  return (
    <>
      <circle r={r + 10} fill="transparent" />
      <circle r={r} style={{ fill }} stroke={rim} strokeOpacity={0.9} strokeWidth={t.rim === undefined ? 1.4 : 1.8} />
      {t.shine && <circle r={r * 0.92} cx={-r * 0.18} cy={-r * 0.22} fill="url(#world-shine)" />}
      <circle r={rr} fill="none" stroke={t.track} strokeWidth={4} />
      {z.ready > 0 && <circle r={rr} fill="none" stroke={t.ready} strokeWidth={4} strokeLinecap={z.ready === z.n ? 'butt' : 'round'} strokeDasharray={arc(rr, z.ready / z.n)} transform="rotate(-90)" data-testid="world-ready-arc" />}
      {z.sel && <circle r={rr + 7} fill="none" stroke={t.ink} strokeWidth={1.5} />}
      {z.start && <circle r={rr + 7} fill="none" stroke={ctx.routeColor} strokeWidth={1.5} strokeDasharray="4 4" />}
      <text y={big * 0.36} textAnchor="middle" fontSize={big} fontWeight={700} fill={t.count} style={{ stroke: 'none' }}>
        {z.n}
      </text>
    </>
  )
}

function inkIcon(mark: ZoneMark, u: number, stroke: string, sw: number): JSX.Element | null {
  if (mark === 'city')
    return <path d={`M${f(-u)} ${f(u)}V${f(-u * 0.4)}h${f(u * 0.5)}v${f(-u * 0.4)}h${f(u * 0.4)}v${f(u * 0.4)}h${f(u * 0.2)}v${f(-u * 0.4)}h${f(u * 0.4)}v${f(u * 0.4)}h${f(u * 0.2)}v${f(-u * 0.4)}h${f(u * 0.4)}v${f(u * 0.4)}h${f(u * 0.5)}V${f(u)}ZM0 ${f(-u * 0.8)}V${f(-u * 1.9)}l${f(u * 0.8)} ${f(u * 0.3)}l${f(-u * 0.8)} ${f(u * 0.3)}`} fill="#f7f4ec" stroke={stroke} strokeWidth={sw} />
  if (mark === 'dungeon') return <path d={`M${f(-u * 0.6)} ${f(u)}V${f(-u * 0.5)}L0 ${f(-u * 1.3)}L${f(u * 0.6)} ${f(-u * 0.5)}V${f(u)}ZM${f(-u * 0.2)} ${f(u)}v${f(-u * 0.7)}h${f(u * 0.4)}v${f(u * 0.7)}`} fill="#f7f4ec" stroke={stroke} strokeWidth={sw} />
  return null
}

/** A zone with no open step: a dot, a city's diamond or a dungeon's ring (Ink's little pictures). */
export function ZoneShape({ mark, lit, region, ctx }: { mark: ZoneMark; lit: boolean; region: string; ctx: ZoneCtx }): JSX.Element {
  const t = ctx.theme
  const sk = Math.sqrt(ctx.k)
  const gr = 4 / sk
  const gf = lit ? t.minorLit : t.minor
  const icon = t.icons ? inkIcon(mark, (mark === 'city' ? 4.5 : 4) / sk, '#1d1a16', 1 / sk) : null
  if (icon !== null) return icon
  if (mark === 'city') return <rect x={-gr} y={-gr} width={2 * gr} height={2 * gr} transform="rotate(45)" fill={gf} stroke={t.halo} strokeWidth={0.8 / sk} />
  if (mark === 'dungeon') return <circle r={gr} fill={t.halo} stroke={gf} strokeWidth={1.6 / sk} />
  return <circle r={gr * 1.05} fill={gf} stroke={t.dotRing ?? region} strokeOpacity={t.dotRing === undefined ? 0.6 : 1} strokeWidth={1.4 / sk} />
}

function Dot({ z, ctx }: { z: ZoneDraw; ctx: ZoneCtx }): JSX.Element {
  const sk = Math.sqrt(ctx.k)
  return (
    <>
      <circle r={9} fill="transparent" />
      <ZoneShape mark={zoneMark(z.zone.id, z.zone.city)} lit={z.lit} region={z.region} ctx={ctx} />
      {z.start && <circle r={9 / sk} fill="none" stroke={ctx.routeColor} strokeWidth={1.5 / sk} strokeDasharray={`${f(3 / sk)} ${f(3 / sk)}`} data-testid="world-here-ring" />}
    </>
  )
}

/** The Ports layer's marks: a druid port's green D on the left, a wizard port's blue W on the right. */
const PORT_MARK: Readonly<Record<PortClass, { letter: string; fill: string; side: number }>> = { druid: { letter: 'D', fill: '#3f9d58', side: -1 }, wizard: { letter: 'W', fill: '#4f7fd6', side: 1 } }

export function PortLetter({ c, ctx }: { c: PortClass; ctx: ZoneCtx }): JSX.Element {
  const sk = Math.sqrt(ctx.k)
  const rr = 6.5 / sk
  return (
    <>
      <circle r={rr} fill={PORT_MARK[c].fill} stroke={ctx.theme.badgeStroke} strokeWidth={1.2 / sk} />
      <text y={rr * 0.36} textAnchor="middle" fontSize={9 / sk} fontWeight={700} fill="#fff" style={{ stroke: 'none' }}>
        {PORT_MARK[c].letter}
      </text>
    </>
  )
}

function PortMarks({ ports, r, ctx }: { ports: PortsHere; r: number; ctx: ZoneCtx }): JSX.Element {
  const sk = Math.sqrt(ctx.k)
  return (
    <>
      {PORT_CLASSES.filter((c) => ports[c].length > 0).map((c) => {
        const m = PORT_MARK[c]
        return (
          <g key={c} transform={`translate(${f(m.side * (r + 3 / sk))},${f(r * 0.55 + 4 / sk)})`} data-testid="world-port-mark" data-port={c} style={{ cursor: 'help' }}>
            <title>{ports.title}</title>
            <PortLetter c={c} ctx={ctx} />
          </g>
        )
      })}
    </>
  )
}

/** The item layers' marks, outside the D and W in the same row: a clickable's amber C on the left, a used-up
 *  item's rose P on the right; rounded squares, so they never read as a spell's circle. */
const ITEM_MARK: Readonly<Record<ItemPortKind, { letter: string; fill: string; side: number }>> = { click: { letter: 'C', fill: '#b9771f', side: -1 }, consumable: { letter: 'P', fill: '#b0457f', side: 1 } }

export function ItemLetter({ c, owned, ctx }: { c: ItemPortKind; owned: boolean; ctx: ZoneCtx }): JSX.Element {
  const sk = Math.sqrt(ctx.k)
  const h = 6.5 / sk
  return (
    <>
      {owned && <rect x={-h - 2.2 / sk} y={-h - 2.2 / sk} width={2 * h + 4.4 / sk} height={2 * h + 4.4 / sk} rx={3.5 / sk} fill="none" stroke="#f2c94c" strokeWidth={1.8 / sk} />}
      <rect x={-h} y={-h} width={2 * h} height={2 * h} rx={2.5 / sk} fill={ITEM_MARK[c].fill} stroke={ctx.theme.badgeStroke} strokeWidth={1.2 / sk} />
      <text y={h * 0.36} textAnchor="middle" fontSize={9 / sk} fontWeight={700} fill="#fff" style={{ stroke: 'none' }}>
        {ITEM_MARK[c].letter}
      </text>
    </>
  )
}

function ItemMarks({ items, r, ctx }: { items: ItemPortsHere; r: number; ctx: ZoneCtx }): JSX.Element {
  const sk = Math.sqrt(ctx.k)
  return (
    <>
      {ITEM_PORT_KINDS.filter((c) => items[c].length > 0).map((c) => {
        const m = ITEM_MARK[c]
        const owned = items.owned[c]
        return (
          <g key={c} transform={`translate(${f(m.side * (r + 17 / sk))},${f(r * 0.55 + 4 / sk)})`} data-testid="world-item-mark" data-port={c} data-owned={owned ? '1' : undefined} style={{ cursor: 'help' }}>
            <title>{items.title[c]}</title>
            <ItemLetter c={c} owned={owned} ctx={ctx} />
          </g>
        )
      })}
    </>
  )
}

/** The Voidlings layer's mark: the app's red portal (lib/VoidlingGlyph.tsx) by the zone, its hover the spot's summary (seen when, the /loc,
 *  what it opens, the wiki's words). Bright when your own log saw it; dark when only the wiki names it; dark and dashed when only the maintainer's seed does. */
function VoidlingMark({ spot, r, ctx }: { spot: VoidlingSpot; r: number; ctx: ZoneCtx }): JSX.Element {
  const sk = Math.sqrt(ctx.k)
  const scale = 19 / sk / VOIDLING_BOX
  const seen = spot.lastTs !== undefined
  const maintainer = !seen && spot.seed.length > 0
  return (
    <g transform={`translate(0,${f(-(r + 9 / sk))})`} data-testid="world-voidling-mark" data-seen={seen ? '1' : undefined} style={{ cursor: 'help' }}>
      <title>{voidlingSummary(spot)}</title>
      <g transform={`scale(${String(scale)}) translate(${String(-VOIDLING_BOX / 2)},${String(-VOIDLING_BOX / 2)})`}>
        <VoidlingShape hollow={!seen} dashed={maintainer} />
      </g>
    </g>
  )
}

/** Timorous Deep's portal room: on the room's zone and on each city it reaches. */
export function FirepotMark({ ctx }: { ctx: ZoneCtx }): JSX.Element {
  return <Badge text="TD" x={0} y={0} fill="#8e3cc8" txt="#fff" ctx={ctx} />
}

/** Where you are bound. */
export function BindMark({ ctx }: { ctx: ZoneCtx }): JSX.Element {
  return <Badge text="B" x={0} y={0} fill="#1a8f94" txt="#fff" ctx={ctx} />
}

/** The two marks with a hover of plain words; the TD steps down when the best-zone star has its place. */
function PlaceMarks({ z, r, ctx }: { z: ZoneDraw; r: number; ctx: ZoneCtx }): JSX.Element {
  const sk = Math.sqrt(ctx.k)
  return (
    <>
      {z.firepot !== undefined && (
        <g transform={`translate(0,${f(r + (z.level?.best === undefined ? 20 : 38) / sk)})`} data-testid="world-firepot-mark" style={{ cursor: 'help' }}>
          <title>{z.firepot}</title>
          <FirepotMark ctx={ctx} />
        </g>
      )}
      {z.bind !== undefined && (
        <g transform={`translate(${f(-(r + 13 / sk))},${f(-7 / sk)})`} data-testid="world-bind-mark" style={{ cursor: 'help' }}>
          <title>{z.bind}</title>
          <BindMark ctx={ctx} />
        </g>
      )}
    </>
  )
}

function LayerMarks({ z, ctx }: { z: ZoneDraw; ctx: ZoneCtx }): JSX.Element | null {
  const big = z.n > 0
  const r = big ? z.p.r + 4 : 5
  const sk = Math.sqrt(ctx.k)
  return (
    <>
      {z.level !== undefined && <circle r={r + 11 / sk} fill="none" stroke={ctx.theme.fit[z.level.fit]} strokeWidth={2.4 / sk} strokeOpacity={0.85} strokeDasharray={z.level.best === undefined ? undefined : `${f(5 / sk)} ${f(3 / sk)}`} data-testid="world-level-ring" data-fit={z.level.fit} />}
      {z.level?.best !== undefined && <Badge text={`★${String(z.level.best)}`} x={0} y={r + 18 / sk} fill={ctx.theme.best} txt="#0f1115" ctx={ctx} />}
      {z.ports !== undefined && <PortMarks ports={z.ports} r={r} ctx={ctx} />}
      {z.items !== undefined && <ItemMarks items={z.items} r={r} ctx={ctx} />}
      {z.voidling !== undefined && <VoidlingMark spot={z.voidling} r={r} ctx={ctx} />}
      <PlaceMarks z={z} r={r} ctx={ctx} />
      {z.wish !== undefined && z.wish.length > 0 && <Badge text={`♥${String(z.wish.length)}`} x={-(big ? z.p.r * 0.72 : 7)} y={-(big ? z.p.r * 0.72 : 7)} fill="#b39ddb" txt="#15130d" ctx={ctx} />}
    </>
  )
}

function Zone({ z, ctx }: { z: ZoneDraw; ctx: ZoneCtx }): JSX.Element {
  const big = z.n > 0
  const cls = `world-zone${z.lit ? ' world-lit' : ''}${z.sel ? ' world-sel' : ''}`
  return (
    <g className={cls} data-z={z.zone.id} data-testid="world-zone" data-steps={z.n} data-ready={z.ready} data-dim={z.dim ? '1' : undefined} opacity={z.dim ? 0.28 : undefined} transform={`translate(${f(z.p.x)},${f(z.p.y)})`}>
      {big ? <Bubble z={z} ctx={ctx} /> : <Dot z={z} ctx={ctx} />}
      <LayerMarks z={z} ctx={ctx} />
      {z.stops.length > 0 && <Badge text={z.stops.join(',')} x={big ? z.p.r * 0.72 : 6} y={big ? -z.p.r * 0.72 : -6} fill={ctx.theme.badge} txt={ctx.theme.badgeTxt} ctx={ctx} />}
    </g>
  )
}

export const WorldZones = memo(function WorldZones({ zones, k, theme, routeColor }: { zones: readonly ZoneDraw[]; k: number; theme: WorldTheme; routeColor: string }): JSX.Element {
  const ctx = { k, theme, routeColor }
  return (
    <g data-testid="world-zones">
      {zones.map((z) => (
        <Zone key={z.zone.id} z={z} ctx={ctx} />
      ))}
    </g>
  )
})
