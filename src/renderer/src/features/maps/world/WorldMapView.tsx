// maps/world/WorldMapView.tsx — the Maps tab's World view (plan docs/community/plans/2026-12-03-quest-map.md;
// owner 2026-12-04: "the map would be the main page they go to"). Every zone at its spot on the classic
// poster's layout (approximate, not to scale), the zone lines the map packs state, where you stand, a side
// panel, four styles (Painted by default). The optional layers are off by default (owner 2026-12-04: "the
// world map should not show quests in the plan; it should be a chip/button they can turn on"): Plan quests
// (bubbles sized by the plan's open steps with a green arc for the ready ones, the suggested route with
// numbered stops, and the character's ports when Use my ports is on: a port leg dotted with its mark), Ports
// (druid and wizard landings), Clickables and Consumables (item ports), Wish list, Where
// to level. Lazily loaded: its own chunk.
//
// Doors: a zone's header in the panel (or a double click on its bubble) jumps to the Zone view on that
// zone; a step opens its panel on the Quests tab, with Back to here.

import { useCallback, useMemo, useRef, useState, type JSX } from 'react'
import { Box, GlobalStyles, IconButton, Paper, Typography } from '@mui/material'
import AddIcon from '@mui/icons-material/Add'
import RemoveIcon from '@mui/icons-material/Remove'
import CropFreeIcon from '@mui/icons-material/CropFree'
import { fitWorld, layoutWorld, worldRegions } from '@shared/worldMap/layout'
import { worldLines } from '@shared/worldMap/linePrefs'
import { worldStartOptions } from '@shared/worldMap/panel'
import { buildRoute, type Route, type RouteMode } from '@shared/worldMap/route'
import { routeDrawing, worldKeepClear, worldScene, worldSites, worldWords, type SceneInput } from '@shared/worldMap/scene'
import type { MyPorts } from '@shared/worldMap/routePorts'
import type { WorldStep } from '@shared/worldMap/steps'
import type { ZonePort } from '@shared/zoneTravel'
import type { Sheet, View } from '@shared/worldMap/layout'
import { NO_WORLD_FILTER } from '@shared/worldMap/filters'
import type { WorldViewPrefs } from '@shared/worldMap/viewPrefs'
import fellUrl from '../../../assets/fonts/IMFellEnglish-Regular-latin.woff2'
import handUrl from '../../../assets/fonts/PatrickHandSC-Regular-latin.woff2'
// the fonts' OFL licence texts travel in the build beside them (the bundler emits each as an asset)
import fellLicence from '../../../assets/fonts/OFL-IMFellEnglish.txt?url'
import handLicence from '../../../assets/fonts/OFL-PatrickHandSC.txt?url'
import { bindDay } from './bindDay'
import { useWorldData, type WorldData } from './useWorldData'
import { useMyPorts } from './useMyPorts'
import { useWorldLayers, type WorldLayers } from './useWorldLayers'
import { useWorldPorts } from './useWorldPorts'
import type { PortsHere } from '@shared/worldMap/ports'
import { shownItemPorts, type ItemPortsHere } from '@shared/worldMap/itemPorts'
import { firepotTitles, type WorldNet } from '@shared/worldMap/net'
import { useWorldFilter } from './useWorldFilter'
import { useFigureSize, useWorldView, type ViewApi } from './useWorldView'
import { setWorldPrefs, useWorldPrefs } from './worldPrefs'
import { takeWorldPlan } from './worldPlanPark'
import { worldTheme, type WorldTheme } from './worldTheme'
import { useColorblind } from '../../../lib/useColorblind'
import { placeLabels, type Box as LabelBox } from './worldLabels'
import { paperUrl } from './underBasic'
import { WorldUnderlay } from './WorldUnderlay'
import { WorldLinks, WorldPortLegs, WorldRoute } from './WorldLines'
import { WorldZones } from './WorldZones'
import { WorldLegend } from './WorldLegend'
import { WorldSheetWords, WorldZoneWords } from './WorldSheet'
import { WorldControls } from './WorldControls'
import { WorldSide } from './WorldSide'
import { useSuccorTricks } from '../travelSuccorTricks'
import { routeTrick, type RouteTrick } from '@shared/worldMap/routeTricks'
import { useVoidlingsByStem } from '../useVoidlings'
import type { VoidlingSpot } from '@shared/voidlings'

export interface WorldMapProps {
  /** open the Zone view on this zone (a map stem) */
  onJumpZone: (zone: string) => void
  /** open the Quests tab's plan with this step's panel */
  onOpenStep: (key: string) => void
  onOpenLoot: (item: string) => void
  onOpenLeveling: () => void
}

const FONTS = (
  <GlobalStyles
    styles={`@font-face{font-family:"IM Fell English";src:url(${fellUrl}) format("woff2");font-display:swap}@font-face{font-family:"Patrick Hand SC";src:url(${handUrl}) format("woff2");font-display:swap}@keyframes worldFlow{to{stroke-dashoffset:calc(var(--flow) * -4)}}.world-route-flow{animation:worldFlow 2.4s linear infinite}@media (prefers-reduced-motion: reduce){.world-route-flow{animation:none}}`}
  />
)

/** Where the continent names print (42 poster units tall), in layout units. */
function continentBoxes(sh: Sheet, kunark: boolean): LabelBox[] {
  return worldWords(kunark, new Set()).continents.map((c) => {
    const w = c.name.length * 42 * 0.36 * sh.s
    const x = sh.ox + c.at[0] * sh.s
    const y = sh.oy + c.at[1] * sh.s
    return [x - w, y - 36 * sh.s, x + w, y + 6 * sh.s] as const
  })
}

/** The plan page's "World map" turns the Plan quests layer on (worldPlanPark.ts), before the first draw. */
function useParkedPlan(): void {
  useState(() => {
    if (takeWorldPlan()) setWorldPrefs({ plan: true })
    return null
  })
}

/** The figure's corner furniture: the caption (bottom left) and the zoom buttons (bottom right). */
function FigureUi({ theme, vp, fit }: { theme: WorldTheme; vp: ViewApi; fit: View }): JSX.Element {
  return (
    <>
      <Typography variant="caption" data-world-ui sx={{ position: 'absolute', left: 10, right: 56, bottom: 8, px: 1, py: 0.25, width: 'fit-content', maxWidth: 'calc(100% - 66px)', borderRadius: 1, bgcolor: theme.light ? 'rgba(247,240,224,.85)' : 'rgba(15,17,21,.75)', color: theme.light ? '#4a3b26' : 'text.secondary' }}>
        Approximate map, not to scale
      </Typography>
      <Box data-world-ui sx={{ position: 'absolute', right: 10, bottom: 10, display: 'flex', flexDirection: 'column', gap: 0.75 }}>
        <IconButton size="small" onClick={() => vp.zoomBy(1.3)} aria-label="Zoom in" data-testid="world-zoom-in" sx={{ bgcolor: 'background.paper' }}>
          <AddIcon fontSize="small" />
        </IconButton>
        <IconButton size="small" onClick={() => vp.zoomBy(1 / 1.3)} aria-label="Zoom out" data-testid="world-zoom-out" sx={{ bgcolor: 'background.paper' }}>
          <RemoveIcon fontSize="small" />
        </IconButton>
        <IconButton size="small" onClick={() => vp.setView(fit)} aria-label="Fit all" data-testid="world-fit" sx={{ bgcolor: 'background.paper' }}>
          <CropFreeIcon fontSize="small" />
        </IconButton>
      </Box>
    </>
  )
}

/** Where the route starts (the pick, else where you stand, else East Freeport); with Plan quests off, where
 *  you stand only, for the ring. */
function useStart(here: string | null, has: (z: string) => boolean, planOn: boolean): [string | null, (z: string) => void] {
  const [picked, setPicked] = useState<string | null>(null)
  const at = here !== null && has(here) ? here : null
  if (!planOn) return [at, setPicked]
  return [picked !== null && has(picked) ? picked : (at ?? (has('freporte') ? 'freporte' : null)), setPicked]
}

interface LayerData {
  wish?: WorldLayers['wish']
  level?: WorldLayers['level']
  ports?: ReadonlyMap<string, PortsHere>
  items?: ReadonlyMap<string, ItemPortsHere>
  voidlings?: ReadonlyMap<string, VoidlingSpot>
}

/** The layers' data, worked out while the layer or its filter is on (`data`: the filters and the side panel
 *  read it), and the marks the map draws (`marks`: the layer on). */
function useLayerMarks(prefs: WorldViewPrefs, net: WorldNet, owned: (item: string) => boolean): { levelOf: number | null; data: LayerData; marks: LayerData; rows?: readonly ZonePort[] } {
  const f = prefs.filter
  const layers = useWorldLayers({ wish: prefs.wish || f.wish, level: prefs.level || f.good })
  const routePorts = prefs.plan && prefs.route && prefs.myPorts
  const { spells: ports, items, rows } = useWorldPorts(prefs.ports || prefs.clicks || prefs.consumables || f.ports.length > 0 || routePorts, net, owned)
  const { wish, level } = layers
  const voidlings = useVoidlingsByStem()
  const data = useMemo(
    () => ({ ...(wish === undefined ? {} : { wish }), ...(level === undefined ? {} : { level }), ...(ports === undefined ? {} : { ports }), ...(items === undefined ? {} : { items }) }),
    [wish, level, ports, items]
  )
  const marks = useMemo(() => {
    const shown = shownItemPorts(items, { click: prefs.clicks, consumable: prefs.consumables })
    return { ...(prefs.wish && wish !== undefined ? { wish } : {}), ...(prefs.level && level !== undefined ? { level } : {}), ...(prefs.ports && ports !== undefined ? { ports } : {}), ...(shown === undefined ? {} : { items: shown }), ...(prefs.voidlings && voidlings.size > 0 ? { voidlings } : {}) }
  }, [prefs.wish, prefs.level, prefs.ports, prefs.clicks, prefs.consumables, prefs.voidlings, wish, level, ports, items, voidlings])
  return { levelOf: layers.levelOf, data, marks, ...(rows === undefined ? {} : { rows }) }
}

/** The marks that are no layer's data: the portal room's with Ports on, and your bind point whenever the log has said it. */
function usePlaceMarks(d: WorldData, ports: boolean): Pick<SceneInput, 'firepots' | 'bind'> {
  const { net, bind } = d
  return useMemo(() => ({ ...(ports ? { firepots: firepotTitles(net) } : {}), ...(bind?.zone ? { bind: { zone: bind.zone, title: `Your bind point, set ${bindDay(bind.ts)}` } } : {}) }), [net, bind, ports])
}

interface RouteAsk {
  on: boolean
  d: WorldData
  steps: readonly WorldStep[]
  start: string | null
  mode: RouteMode
  /** Use my ports */
  myPorts: boolean
  rows: readonly ZonePort[] | undefined
  level: number | null
}

/** The suggested route, taking the character's ports when Use my ports is on and some are known
 *  (routePorts.ts); `mine` is what the ports rest on, for the chip and the panel. */
function useWorldRoute(a: RouteAsk): { route: Route | null; mine: MyPorts | undefined; trick: RouteTrick | null } {
  const { d, steps, start, mode } = a
  const mine = useMyPorts(a.on && a.myPorts, { rows: a.rows, net: d.net, owned: d.owned, level: a.level, bind: d.bind })
  const hops = a.myPorts ? mine?.hops : undefined
  const using = hops !== undefined && hops.length > 0
  const route = useMemo(() => {
    if (!a.on || !d.linked || start === null) return null
    return buildRoute({ steps, adj: d.net.adj, start, mode, open: (z) => d.net.byId.has(z), ...(using ? { ports: hops } : {}) })
  }, [a.on, d.linked, d.net, steps, start, mode, using, hops])
  // "Succor tricks" (travelSuccorTricks.ts): the one walk a succor spell or Pick Difficulty shortens most (routeTricks.ts)
  const tricks = useSuccorTricks()
  const { graph, standAt } = d
  const trick = useMemo(() => (route === null || graph === null || tricks === undefined ? null : routeTrick(route, graph, tricks, standAt)), [route, graph, tricks, standAt])
  return { route, mine, trick }
}

export default function WorldMapView(p: WorldMapProps): JSX.Element {
  useParkedPlan()
  const prefs = useWorldPrefs()
  const planOn = prefs.plan
  const d = useWorldData()
  const { levelOf, data, marks, rows } = useLayerMarks(prefs, d.net, d.owned)
  const theme = worldTheme(prefs.style, useColorblind())
  const lines = worldLines(prefs.lines, prefs.style)
  const fig = useRef<HTMLDivElement>(null)
  const size = useFigureSize(fig)
  const [sel, setSel] = useState<string | null>(null)
  const [hover, setHover] = useState<string | null>(null)
  const has = useCallback((z: string) => d.net.byId.has(z), [d.net])
  const [start, setStart] = useStart(d.here, has, planOn)
  // the layout reads every open step (bubbles keep their size and spot); the filters decide what they count
  const { counts, all, kinds, zoneTypes, ...fl } = useWorldFilter(d, prefs.filter, data, planOn)
  const ids = useMemo(() => d.net.zones.map((z) => z.id), [d.net])
  const kunark = useMemo(() => d.net.zones.some((z) => z.kunark), [d.net])
  const layout = useMemo(() => layoutWorld({ ids, count: (id) => all.get(id)?.n ?? 0, w: Math.max(size.w, 320), h: Math.max(size.h, 320), scale: theme.bubbleScale, kunark }), [ids, all, size, theme.bubbleScale, kunark])
  const fit = useMemo(() => fitWorld(Math.max(size.w, 320), Math.max(size.h, 320), layout), [size, layout])
  const vp = useWorldView(fig, fit, { pick: setSel, jump: p.onJumpZone }, `${String(Math.round(size.w))}x${String(Math.round(size.h))}`)
  const k = vp.view.k
  const regions = useMemo(() => worldRegions(ids, d.net.adj, (id) => d.net.byId.get(id)?.kunark === true), [ids, d.net])
  const routed = planOn && prefs.route
  const { route, mine, trick } = useWorldRoute({ on: routed, d, steps: fl.steps, start, mode: prefs.mode, myPorts: prefs.myPorts, rows, level: levelOf })
  const places = usePlaceMarks(d, prefs.ports)
  const scene = useMemo(() => worldScene({ net: d.net, layout, counts, regions, route, sel, hover, start, k, dim: fl.dim, ...marks, ...places }), [d.net, layout, counts, regions, route, sel, hover, start, k, fl.dim, marks, places])
  const reserved = useMemo(() => continentBoxes(layout.sheet, kunark), [layout, kunark])
  const labels = useMemo(() => placeLabels(layout.pos, { bigs: scene.bigs, minors: scene.minors, fs: (theme.labelSize * Math.min(Math.max(k, 0.6), 1.25)) / k, k, reserved }), [layout, scene, theme.labelSize, k, reserved])
  const sites = useMemo(() => worldSites(d.net, layout), [d.net, layout])
  const clear = useMemo(() => worldKeepClear(d.net, layout, all), [d.net, layout, all])
  const shown = useMemo(() => new Set(ids), [ids])
  const options = useMemo(() => worldStartOptions(d.net, counts), [d.net, counts])
  const drawn = useMemo(() => (route === null ? { d: '', ports: [] } : routeDrawing(route.stops, layout.pos, (z) => d.net.byId.get(z)?.name ?? z)), [route, layout, d.net])
  const sizeKey = `${String(Math.round(size.w))}x${String(Math.round(size.h))}`
  const underKeys = useMemo(() => ({ land: `${String(ids.length)}|${String(kunark)}`, size: sizeKey, bubbles: [...all].map(([z, c]) => `${z}${String(c.n)}`).join(',') }), [ids, kunark, sizeKey, all])
  const onHover = (e: React.PointerEvent): void => {
    const g = (e.target as Element).closest('[data-z]')
    const z = g === null ? null : g.getAttribute('data-z')
    if (z !== hover) setHover(z)
  }
  const v = vp.view
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1, flexGrow: 1, minHeight: 0 }} data-testid="world-map" data-font-licences={`${fellLicence} ${handLicence}`}>
      {FONTS}
      <WorldControls options={options} start={start} here={d.here} onStart={setStart} known={mine === undefined ? null : mine.hops.length} filters={{ plan: d.plan, questName: d.questName, kinds, zoneTypes, levelOf }} />
      <Box sx={{ flexGrow: 1, minHeight: 360, display: 'grid', gridTemplateColumns: { xs: 'minmax(0,1fr)', md: 'minmax(0,1fr) 360px' }, gap: 1 }}>
        <Paper
          variant="outlined"
          ref={fig}
          data-testid="world-figure"
          data-style={prefs.style}
          onPointerMove={onHover}
          onPointerLeave={() => setHover(null)}
          sx={{ position: 'relative', overflow: 'hidden', minHeight: 360, touchAction: 'none', cursor: vp.dragging ? 'grabbing' : 'grab', bgcolor: theme.bg, backgroundImage: prefs.style === 'parch' ? `url(${paperUrl()})` : 'none', backgroundSize: 'cover' }}
        >
          <WorldUnderlay style={prefs.style} layout={layout} keys={underKeys} sites={sites} clear={clear} kunark={kunark} view={v} />
          <svg role="img" aria-label="Zones of Norrath linked by zone lines" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block' }}>
            <defs>
              <radialGradient id="world-shine" cx="35%" cy="30%" r="65%">
                <stop offset="0" stopColor="#fff" stopOpacity={0.1} />
                <stop offset="1" stopColor="#fff" stopOpacity={0} />
              </radialGradient>
            </defs>
            <g transform={`translate(${v.x.toFixed(1)},${v.y.toFixed(1)}) scale(${k.toFixed(4)})`}>
              <WorldSheetWords sheet={layout.sheet} theme={theme} kunark={kunark} shown={shown} />
              <WorldLinks links={d.net.links} pos={layout.pos} k={k} line={lines.links} theme={theme} hover={hover} />
              {routed && <WorldRoute d={drawn.d} k={k} line={lines.route} theme={theme} dim={hover !== null} />}
              {routed && <WorldPortLegs legs={drawn.ports} k={k} line={lines.route} theme={theme} dim={hover !== null} />}
              <WorldZones zones={scene.zones} k={k} theme={theme} routeColor={lines.route.color} />
              <WorldZoneWords texts={labels.texts} leaders={labels.leaders} theme={theme} k={k} hovering={hover !== null} />
            </g>
          </svg>
          <FigureUi theme={theme} vp={vp} fit={fit} />
          <WorldLegend zones={scene.zones} theme={theme} routeColor={lines.route.color} planOn={planOn} levelOf={levelOf} portLegs={drawn.ports.length > 0} />
        </Paper>
        <Paper variant="outlined" sx={{ overflow: 'auto', p: 1.75, minHeight: 0, maxHeight: { md: '100%' } }} aria-live="polite">
          <WorldSide
            net={d.net}
            linked={d.linked}
            planOn={planOn}
            here={d.here}
            bind={d.bind}
            steps={fl.steps}
            {...(fl.on ? { filtered: { of: d.steps.length, ...(fl.own ? { onClear: () => setWorldPrefs({ filter: NO_WORLD_FILTER }) } : {}) } } : {})}
            dim={fl.dim}
            counts={counts}
            regions={regions}
            plan={d.plan}
            questName={d.questName}
            route={route}
            trick={trick}
            {...(prefs.myPorts && mine !== undefined ? { myPorts: mine } : {})}
            mode={prefs.mode}
            start={start}
            sel={sel}
            {...data}
            onSel={setSel}
            onStart={setStart}
            onJump={p.onJumpZone}
            onOpenStep={p.onOpenStep}
            onOpenItem={p.onOpenLoot}
            onOpenLeveling={p.onOpenLeveling}
          />
        </Paper>
      </Box>
    </Box>
  )
}
