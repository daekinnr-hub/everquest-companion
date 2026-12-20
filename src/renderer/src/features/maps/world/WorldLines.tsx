// maps/world/WorldLines.tsx — the zone links and the route, in the SVG layer (owner, 2026-12-03: "on
// painted, the lines blend into the route now"). Links are secondary: thin, see-through, a faint casing;
// a dock or a portal is dashed short. The route is primary: a dark casing, a glow, its own colour and type,
// a moving dash when the type is "Moving dash". Colours, glow, width and type are the player's
// (linePrefs.ts), per style; nothing here touches the canvas underlay, so a change applies live. A port leg of
// the route (owner 2026-12-04, K1) is drawn apart: dotted in the route's colour, with the port's D, W, C or G mark
// at its middle and the stop list's words as its hover.

import { memo, type JSX } from 'react'
import { lineDash, lineGlow, type LineStyle } from '@shared/worldMap/linePrefs'
import type { Placed } from '@shared/worldMap/layout'
import type { WorldLink } from '@shared/worldMap/net'
import type { PortLegDraw } from '@shared/worldMap/scene'
import type { PortMark } from '@shared/worldMap/routePorts'
import type { WorldTheme } from './worldTheme'

interface LinksProps {
  links: readonly WorldLink[]
  pos: Readonly<Record<string, Placed>>
  k: number
  line: LineStyle
  theme: WorldTheme
  /** the hovered zone: its own links stand out, the rest fade */
  hover: string | null
}

const f = (v: number): string => v.toFixed(1)

function linkDash(kind: WorldLink['kind'], line: LineStyle, w: number): string | undefined {
  if (kind === 'w') return lineDash(line.type === 'flow' ? 'dashed' : line.type, w)
  // a dock or a portal: short dashes, or dots when walks are already dashed
  return lineDash(line.type === 'solid' ? 'dashed' : 'dotted', w * 0.7)
}

export const WorldLinks = memo(function WorldLinks({ links, pos, k, line, theme, hover }: LinksProps): JSX.Element {
  const sk = Math.sqrt(k)
  const w = line.width / sk
  const glow = lineGlow(line)
  return (
    <g data-testid="world-links">
      {links.map((l) => {
        const p = pos[l.a]
        const q = pos[l.b]
        if (p === undefined || q === undefined) return null
        const hot = hover !== null && (l.a === hover || l.b === hover)
        if (l.quiet === true && !hot) return null
        const op = hover === null ? theme.linkOp : hot ? 1 : theme.linkOp * 0.35
        const ww = hot ? w * 1.6 : w
        const xy = { x1: f(p.x), y1: f(p.y), x2: f(q.x), y2: f(q.y) }
        return (
          <g key={`${l.a}|${l.b}`} className="world-link" data-kind={l.kind}>
            <line {...xy} stroke={theme.linkCase} strokeOpacity={theme.linkCaseOp} strokeWidth={ww + 2.2 / sk} strokeLinecap="round" />
            {glow !== null && <line {...xy} stroke={line.color} strokeOpacity={glow.opacity * op} strokeWidth={glow.width / sk} strokeLinecap="round" />}
            <line {...xy} stroke={line.color} strokeOpacity={op} strokeWidth={ww} strokeDasharray={linkDash(l.kind, line, ww)} strokeLinecap="round" />
          </g>
        )
      })}
    </g>
  )
})

interface RouteProps {
  d: string
  k: number
  line: LineStyle
  theme: WorldTheme
  dim: boolean
}

export const WorldRoute = memo(function WorldRoute({ d, k, line, theme, dim }: RouteProps): JSX.Element | null {
  if (d === '') return null
  const sk = Math.sqrt(k)
  const w = line.width / sk
  const glow = lineGlow(line)
  const flow = line.type === 'flow'
  // the moving dash: one dash per period; the animation moves it four periods per loop, so it never jumps
  const on = Math.max(0.6, w * 0.5)
  const period = on + w * 3.4
  const dash = flow ? undefined : lineDash(line.type, w)
  const common = { d, fill: 'none', strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const }
  return (
    <g data-testid="world-route" opacity={dim ? 0.35 : 1}>
      <path {...common} stroke={theme.routeCase} strokeOpacity={theme.routeCaseOp} strokeWidth={w + 3.4 / sk} />
      {glow !== null && <path {...common} stroke={line.color} strokeOpacity={glow.opacity} strokeWidth={glow.width / sk} style={{ filter: `blur(${f(1.5 / sk)}px)` }} />}
      <path {...common} stroke={line.color} strokeWidth={w} strokeDasharray={dash} />
      {flow && <path {...common} stroke="#fffaf0" strokeOpacity={0.85} strokeWidth={w * 0.6} strokeDasharray={`${f(on)} ${f(period - on)}`} className="world-route-flow" style={{ ['--flow' as string]: `${f(period)}px` }} data-testid="world-route-flow" />}
    </g>
  )
})

/** The port marks' colours: the Ports layer's druid green and wizard blue, the Clickables layer's amber, Gate's
 *  violet. */
const LEG_MARK: Readonly<Record<PortMark, { fill: string; square: boolean }>> = { D: { fill: '#3f9d58', square: false }, W: { fill: '#4f7fd6', square: false }, C: { fill: '#b9771f', square: true }, G: { fill: '#8a5cc7', square: false } }

export const WorldPortLegs = memo(function WorldPortLegs({ legs, k, line, theme, dim }: { legs: readonly PortLegDraw[]; k: number; line: LineStyle; theme: WorldTheme; dim: boolean }): JSX.Element | null {
  if (legs.length === 0) return null
  const sk = Math.sqrt(k)
  const w = Math.max(1.4, line.width * 0.8) / sk
  const rr = 7 / sk
  return (
    <g data-testid="world-port-legs" opacity={dim ? 0.35 : 1}>
      {legs.map((l) => {
        const m = LEG_MARK[l.mark]
        const mx = (l.x1 + l.x2) / 2
        const my = (l.y1 + l.y2) / 2
        const xy = { x1: f(l.x1), y1: f(l.y1), x2: f(l.x2), y2: f(l.y2) }
        return (
          <g key={l.key} data-testid="world-port-leg" data-mark={l.mark} style={{ cursor: 'help' }}>
            <title>{l.title}</title>
            <line {...xy} stroke={theme.routeCase} strokeOpacity={theme.routeCaseOp * 0.7} strokeWidth={w + 2.4 / sk} strokeLinecap="round" strokeDasharray={`${f(0.1)} ${f(w * 2.6)}`} />
            <line {...xy} stroke={line.color} strokeWidth={w} strokeLinecap="round" strokeDasharray={`${f(0.1)} ${f(w * 2.6)}`} />
            {m.square ? (
              <rect x={mx - rr} y={my - rr} width={2 * rr} height={2 * rr} rx={2.5 / sk} fill={m.fill} stroke={theme.badgeStroke} strokeWidth={1.2 / sk} />
            ) : (
              <circle cx={mx} cy={my} r={rr} fill={m.fill} stroke={theme.badgeStroke} strokeWidth={1.2 / sk} />
            )}
            <text x={mx} y={my + rr * 0.36} textAnchor="middle" fontSize={9.5 / sk} fontWeight={700} fill="#fff" style={{ stroke: 'none' }}>
              {l.mark}
            </text>
          </g>
        )
      })}
    </g>
  )
})
