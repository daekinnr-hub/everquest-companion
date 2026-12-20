// maps/world/WorldSide.tsx — which side panel the World map shows: the route, or the zone picked. With a
// filter on, both say how many steps it keeps, with a Clear. With Plan quests off there are no steps and no
// route: the panel says where you are, the layers' best zones, and the zone picked without its steps. Both say
// where you are bound once the log has shown a bind (owner 2026-12-04, M3).

import { useMemo, type JSX } from 'react'
import { Box, Button, Link, Typography } from '@mui/material'
import { REGIONS } from '@shared/worldMap/data'
import type { LevelHere, WishHere } from '@shared/worldMap/layers'
import { PORT_CLASSES, PORT_CLASS_LABEL, portLine, type PortsHere } from '@shared/worldMap/ports'
import { ITEM_PORT_KINDS, ITEM_PORT_LABEL, type ItemPortsHere } from '@shared/worldMap/itemPorts'
import { KnownItemTooltip } from '../../../lib/KnownItemTooltip'
import type { WorldNet } from '@shared/worldMap/net'
import { worldFurther, worldNeighbours, worldPlainRows, worldStopRows, worldTotals } from '@shared/worldMap/panel'
import type { Route, RouteMode } from '@shared/worldMap/route'
import type { RouteTrick } from '@shared/worldMap/routeTricks'
import { bindLine, gateText, ritualSourceText, type MyPorts } from '@shared/worldMap/routePorts'
import { formatDate } from '../../../lib/formatDate'
import { worldLeftovers, worldZoneSteps, type WorldStep } from '@shared/worldMap/steps'
import { Heading, LevelHereLine, PLAN_COLORS, StepRows, StopCards, WishList, ZoneHeader, ZoneLists } from './WorldPanel'
import type { WorldBind } from './useWorldData'
import { bindDay } from './bindDay'
import { ZoneKeyLine } from '../ZoneKeyLine'
import { ZoneSwapLine } from '../ZoneSwapLine'

export interface SideProps {
  net: WorldNet
  linked: boolean
  /** the Plan quests layer is on: steps, the route, the start picker */
  planOn: boolean
  /** where the log says you are (a map stem) */
  here: string | null
  /** where the log says you are bound */
  bind: WorldBind | null
  steps: readonly WorldStep[]
  counts: ReadonlyMap<string, { n: number; ready: number }>
  regions: ReadonlyMap<string, number>
  plan: readonly string[]
  questName: (page: string) => string
  route: Route | null
  /** the route's one succor trick, or null ("Succor tricks" off, or none saves enough) */
  trick: RouteTrick | null
  /** Use my ports is on: the ports the route may take and what they rest on */
  myPorts?: MyPorts
  mode: RouteMode
  start: string | null
  sel: string | null
  wish?: ReadonlyMap<string, readonly WishHere[]>
  level?: ReadonlyMap<string, LevelHere>
  /** the druid and wizard ports per zone (the Ports layer or a port filter on) */
  ports?: ReadonlyMap<string, PortsHere>
  /** the clickables and consumables per zone (a port layer on) */
  items?: ReadonlyMap<string, ItemPortsHere>
  /** a filter is on: how many open steps there are in all, and the way to clear it */
  filtered?: { of: number; onClear?: () => void }
  /** zones the search or the zone filters set aside */
  dim: ReadonlySet<string>
  onSel: (zone: string | null) => void
  onStart: (zone: string) => void
  onJump: (zone: string) => void
  onOpenStep: (key: string) => void
  onOpenItem: (name: string) => void
  onOpenLeveling: () => void
}

const RULE: Readonly<Record<RouteMode, string>> = {
  short: 'then the zones in the order that crosses the fewest zone lines',
  near: 'then the nearest zone with a ready step',
  gain: 'then wherever the most ready steps per zone line are'
}

const dim = { color: 'text.secondary', fontSize: 12 } as const

/** "Nov 28": the day a bind was set. */

function Totals({ p }: { p: SideProps }): JSX.Element {
  const t = worldTotals(p.steps)
  const cell = (n: number, label: string, id: string): JSX.Element => (
    <Box data-testid={id} sx={{ border: 1, borderColor: 'divider', borderRadius: 2, px: 1.25, py: 1 }}>
      <Box sx={{ fontSize: 22, fontWeight: 700, lineHeight: 1.1 }}>{n}</Box>
      <Box sx={dim}>{label}</Box>
    </Box>
  )
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0,1fr))', gap: 1, my: 1.5 }}>
      {cell(t.ready, 'ready now', 'world-total-ready')}
      {cell(t.open, 'open steps', 'world-total-open')}
      {cell(t.zones, 'zones', 'world-total-zones')}
    </Box>
  )
}

function FilterNote({ p, zones }: { p: SideProps; zones?: number }): JSX.Element | null {
  if (p.filtered === undefined) return null
  const n = zones ?? p.steps.length
  const what = zones === undefined ? 'open steps' : 'zones'
  return (
    <Box data-testid="world-filter-note" data-shown={n} sx={{ mt: 1, display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap', fontSize: 13, color: 'warning.main' }}>
      {n === 0 ? `No ${what} match the filters.` : `Filtered: ${String(n)} of ${String(zones === undefined ? p.filtered.of : p.net.zones.length)} ${what} shown.`}
      {p.filtered.onClear !== undefined && (
        <Button size="small" onClick={p.filtered.onClear} data-testid="world-filter-note-clear" sx={{ textTransform: 'none', py: 0 }}>
          Clear filters
        </Button>
      )}
    </Box>
  )
}

function Leftovers({ p, routed }: { p: SideProps; routed: ReadonlySet<string> }): JSX.Element {
  const open = (z: string): boolean => p.net.byId.has(z)
  const left = worldLeftovers(p.steps, routed, open)
  const rows = { plan: p.plan, questName: p.questName, onOpenStep: p.onOpenStep }
  return (
    <>
      {left.waiting.length > 0 && <Heading>Not on the route: {left.waiting.length} waiting</Heading>}
      {left.waiting.length > 0 && <Box sx={dim}>They need something the route never yields: a standing, or an item from a step with no zone.</Box>}
      <StepRows steps={left.waiting} {...rows} />
      {left.closed.length > 0 && <Heading>In zones not open yet: {left.closed.length}</Heading>}
      <StepRows steps={left.closed} {...rows} />
      {left.noZone.length > 0 && <Heading>No fixed zone: {left.noZone.length}</Heading>}
      <StepRows steps={left.noZone} {...rows} />
    </>
  )
}

function RouteSide({ p }: { p: SideProps }): JSX.Element {
  const stops = useMemo(() => (p.route === null ? [] : worldStopRows(p.route, p.steps, p.net, p.trick)), [p.route, p.steps, p.net, p.trick])
  const routed = useMemo(() => new Set(p.route?.at.keys() ?? []), [p.route])
  const startName = p.start === null ? 'nowhere yet' : (p.net.byId.get(p.start)?.name ?? p.start)
  return (
    <Box data-testid="world-route-panel">
      <Typography variant="h6" component="h2" sx={{ fontSize: 18 }}>
        Plan by zone
      </Typography>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: '4px 12px', mt: 1, ...dim }}>
        {p.plan.map((q, i) => (
          <span key={q}>
            <Box component="i" sx={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', mr: 0.6, bgcolor: PLAN_COLORS[i % PLAN_COLORS.length] }} />
            {p.questName(q)}
          </span>
        ))}
      </Box>
      {p.plan.length === 0 && <Typography sx={{ ...dim, fontSize: 13, mt: 1 }}>Your plan is empty. Add quests to it on the Quests tab and their steps show here.</Typography>}
      <FilterNote p={p} />
      <Totals p={p} />
      {p.bind !== null && <BindLine p={p} bind={p.bind} />}
      {!p.linked && <Typography sx={{ ...dim, fontSize: 13 }} data-testid="world-no-links">No zone lines yet: the route reads the map files in your EverQuest folder.</Typography>}
      {p.route !== null && (
        <>
          <Heading>Suggested route from {startName}</Heading>
          <Box sx={dim} data-testid="world-route-summary" data-ports={p.route.ports}>
            {stops.length} stops · {p.route.hops} zone lines crossed{p.route.ports > 0 ? ` (${String(p.route.ports)} by port)` : ''} · {p.route.done} steps done. Finish what is ready where you stand, {RULE[p.mode]}; a zone you pass with something ready is a stop.
          </Box>
          {p.myPorts !== undefined && (
            <Box sx={{ ...dim, mt: 0.75 }} data-testid="world-route-ports-source" data-source={p.myPorts.source.kind} title={[...p.myPorts.rituals, ...p.myPorts.items].join(', ')}>
              {ritualSourceText(p.myPorts, (iso) => formatDate(Date.parse(iso)))}
            </Box>
          )}
          {p.myPorts?.gate != null && (
            <Box sx={{ ...dim, mt: 0.5 }} data-testid="world-route-gate" data-gate={p.myPorts.gate.kind}>
              {gateText(p.myPorts.gate, (z) => p.net.byId.get(z)?.name ?? z)}
            </Box>
          )}
          <StopCards rows={stops} onZone={p.onSel} plan={p.plan} questName={p.questName} unlockedBy={p.route.unlockedBy} onOpenStep={p.onOpenStep} />
        </>
      )}
      <Leftovers p={p} routed={routed} />
    </Box>
  )
}

function ZoneCount({ p, zone }: { p: SideProps; zone: string }): JSX.Element {
  const c = p.counts.get(zone) ?? { n: 0, ready: 0 }
  return (
    <Box sx={{ mt: 1, display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap' }}>
      <Box sx={{ fontSize: 13, fontWeight: 600, color: c.n > 0 ? 'success.main' : 'text.secondary' }}>{c.n > 0 ? `${String(c.ready)} of ${String(c.n)} ready` : 'No plan steps here'}</Box>
      {zone === p.start ? (
        <Box sx={dim}>You start here.</Box>
      ) : (
        <Button size="small" variant="outlined" color="secondary" onClick={() => p.onStart(zone)} data-testid="world-start-here">
          Start here
        </Button>
      )}
    </Box>
  )
}

/** Where you stand, with its map: the plain panel's first line, and the zone panel's when you are in it. */
function HereLine({ p, zone }: { p: SideProps; zone: string }): JSX.Element {
  const name = p.net.byId.get(zone)?.name ?? zone
  return (
    <Box data-testid="world-here" sx={{ mt: 1, display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap', fontSize: 13 }}>
      <span>You are in {name}.</span>
      {p.sel !== zone && (
        <Button size="small" variant="outlined" color="secondary" onClick={() => p.onSel(zone)} data-testid="world-here-pick">
          Show
        </Button>
      )}
    </Box>
  )
}

/** Where you are bound, with its map when the map has the zone: the plain and route panels' line. */
function BindLine({ p, bind }: { p: SideProps; bind: WorldBind }): JSX.Element {
  const zone = bind.zone !== null && p.net.byId.has(bind.zone) ? bind.zone : null
  const name = zone === null ? bind.name : (p.net.byId.get(zone)?.name ?? bind.name)
  return (
    <Box data-testid="world-bind" data-zone={bind.zone ?? ''} sx={{ mt: 1, display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap', fontSize: 13 }}>
      <span title="The zone you were in at your last bind in the log; Gate takes you there">{bindLine(name, bindDay(bind.ts))}</span>
      {zone !== null && zone !== p.sel && zone !== p.here && (
        <Button size="small" variant="outlined" color="secondary" onClick={() => p.onSel(zone)} data-testid="world-bind-pick">
          Show
        </Button>
      )}
    </Box>
  )
}

/** A zone panel's word when the zone is where you are bound. */
function BindHere({ bind, zone }: { bind: WorldBind | null; zone: string }): JSX.Element | null {
  if (bind?.zone !== zone) return null
  return (
    <Box sx={{ ...dim, mt: 0.5 }} data-testid="world-bind-here">
      Your bind point, set {bindDay(bind.ts)}.
    </Box>
  )
}

/** A short list of zones to pick, each with a word on the right. */
function PickRows({ title, rows, onZone, testId }: { title: string; rows: readonly { id: string; name: string; right: string }[]; onZone: (z: string) => void; testId: string }): JSX.Element | null {
  if (rows.length === 0) return null
  return (
    <>
      <Heading>{title}</Heading>
      <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0 }} data-testid={testId}>
        {rows.map((r) => (
          <Box component="li" key={r.id}>
            <Box component="button" type="button" onClick={() => onZone(r.id)} data-testid="world-pick-zone" sx={{ all: 'unset', boxSizing: 'border-box', display: 'flex', width: '100%', gap: 1, px: 1, py: 0.6, borderRadius: 1, cursor: 'pointer', '&:hover, &:focus-visible': { bgcolor: 'action.hover' } }}>
              <span>{r.name}</span>
              <Box component="span" sx={{ ...dim, ml: 'auto', whiteSpace: 'nowrap' }}>
                {r.right}
              </Box>
            </Box>
          </Box>
        ))}
      </Box>
    </>
  )
}

/** Plan quests off, no zone picked: where you are, how many zones the filters keep, the layers' best zones. */
function PlainSide({ p }: { p: SideProps }): JSX.Element {
  const rows = useMemo(() => worldPlainRows(p.net, { ...(p.wish === undefined ? {} : { wish: p.wish }), ...(p.level === undefined ? {} : { level: p.level }), dim: p.dim }), [p.net, p.wish, p.level, p.dim])
  return (
    <Box data-testid="world-plain-panel">
      <Typography variant="h6" component="h2" sx={{ fontSize: 18 }}>
        World map
      </Typography>
      {/* never a blank card (the visual review, 2026-12-12): say what fills it */}
      <Typography sx={{ ...dim, fontSize: 13, mt: 0.5 }} data-testid="world-plain-hint">
        Click a zone on the map to see it here.
      </Typography>
      {p.here !== null && p.net.byId.has(p.here) && <HereLine p={p} zone={p.here} />}
      {p.bind !== null && <BindLine p={p} bind={p.bind} />}
      <FilterNote p={p} zones={rows.shown} />
      {!p.linked && <Typography sx={{ ...dim, fontSize: 13, mt: 1 }} data-testid="world-no-links">No zone lines yet: they come from the map files in your EverQuest folder.</Typography>}
      <PickRows title="Best for your level" rows={rows.picks.map((r) => ({ id: r.id, name: r.name, right: `pick ${String(r.best)}` }))} onZone={p.onSel} testId="world-plain-picks" />
      <PickRows title="Wished items drop in" rows={rows.wished.map((r) => ({ id: r.id, name: r.name, right: `${String(r.n)} ${r.n === 1 ? 'item' : 'items'}` }))} onZone={p.onSel} testId="world-plain-wished" />
    </Box>
  )
}

/** The ports that land in this zone: one line per class, cheapest first, then the clickables and the
 *  consumables, each item a card and a door to its Loot page, the ones you hold first. */
function PortsHereLines({ ports, items, onOpenItem }: { ports?: PortsHere; items?: ItemPortsHere; onOpenItem: (name: string) => void }): JSX.Element | null {
  const casts = ports === undefined ? [] : PORT_CLASSES.filter((c) => ports[c].length > 0)
  const kinds = items === undefined ? [] : ITEM_PORT_KINDS.filter((c) => items[c].length > 0)
  if (casts.length === 0 && kinds.length === 0) return null
  return (
    <>
      <Heading>Ports here</Heading>
      <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0 }} data-testid="world-ports-here">
        {casts.map((c) => (
          <Box component="li" key={c} data-port={c} sx={{ py: 0.4, fontSize: 13 }}>
            <Box component="span" sx={{ fontWeight: 600 }}>{PORT_CLASS_LABEL[c]}:</Box> {portLine(ports?.[c] ?? [])}
          </Box>
        ))}
        {kinds.map((c) => (
          <Box component="li" key={c} data-port={c} sx={{ py: 0.4, fontSize: 13 }}>
            <Box component="span" sx={{ fontWeight: 600 }}>{ITEM_PORT_LABEL[c]}:</Box>{' '}
            {(items?.[c] ?? []).map((x, i) => (
              <span key={x.item}>
                {i > 0 && ', '}
                <KnownItemTooltip name={x.item} clickThrough>
                  <Link component="button" type="button" color="secondary" onClick={() => onOpenItem(x.item)} data-testid="world-port-item" data-owned={x.owned ? '1' : undefined} sx={{ fontSize: 13, verticalAlign: 'baseline' }}>
                    {x.item}
                  </Link>
                </KnownItemTooltip>
                <Box component="span" sx={dim}>{` (${x.spell}${x.group ? ', group' : ''})`}</Box>
                {x.owned && <Box component="span" sx={{ fontSize: 12, color: 'success.main' }}> you have it</Box>}
              </span>
            ))}
          </Box>
        ))}
      </Box>
    </>
  )
}

/** A zone panel's head: its name and map, the key it needs, then its plan count (Plan quests on) or where you
 *  are, and leveling. */
function ZoneTop({ p, zone }: { p: SideProps; zone: string }): JSX.Element {
  const z = p.net.byId.get(zone)
  const sub = `${REGIONS[p.regions.get(zone) ?? 3].name}${z?.city === true ? ' · city' : ''}`
  const level = p.level?.get(zone)
  return (
    <>
      <ZoneHeader name={z?.name ?? zone} sub={sub} onJump={() => p.onJump(zone)} onBack={() => p.onSel(null)} back={p.planOn ? 'Route' : 'Close'} />
      <Box sx={{ mt: 1 }}>
        <ZoneKeyLine stem={zone} onOpenItem={p.onOpenItem} />
        <ZoneSwapLine stem={zone} />
      </Box>
      {p.planOn ? <ZoneCount p={p} zone={zone} /> : zone === p.here && <HereLine p={p} zone={zone} />}
      <BindHere bind={p.bind} zone={zone} />
      {p.planOn && <FilterNote p={p} />}
      {level !== undefined && <LevelHereLine level={level} onOpenLeveling={p.onOpenLeveling} />}
    </>
  )
}

function ZoneSide({ p, zone }: { p: SideProps; zone: string }): JSX.Element {
  const steps = useMemo(() => worldZoneSteps(p.steps, zone, p.plan), [p.steps, zone, p.plan])
  const near = useMemo(() => worldNeighbours(p.net, zone, p.counts), [p.net, zone, p.counts])
  const further = useMemo(() => worldFurther(p.net, zone, p.counts, { open: (x) => p.net.byId.has(x) }), [p.net, zone, p.counts])
  const wishes = p.wish?.get(zone) ?? []
  const ports = p.ports?.get(zone)
  const items = p.items?.get(zone)
  return (
    <Box data-testid="world-zone-panel" data-zone={zone}>
      <ZoneTop p={p} zone={zone} />
      <PortsHereLines {...(ports === undefined ? {} : { ports })} {...(items === undefined ? {} : { items })} onOpenItem={p.onOpenItem} />
      {steps.length > 0 && <Heading>Steps here</Heading>}
      <StepRows steps={steps} plan={p.plan} questName={p.questName} onOpenStep={p.onOpenStep} />
      {wishes.length > 0 && <WishList wishes={wishes} onOpenItem={p.onOpenItem} />}
      <ZoneLists near={near} further={further} onZone={p.onSel} />
    </Box>
  )
}

export function WorldSide(p: SideProps): JSX.Element {
  if (p.sel !== null && p.net.byId.has(p.sel)) return <ZoneSide p={p} zone={p.sel} />
  return p.planOn ? <RouteSide p={p} /> : <PlainSide p={p} />
}
