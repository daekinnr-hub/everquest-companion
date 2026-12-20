// shared/worldMap/viewPrefs.ts — the World map's remembered choices (plan D3, D9, D10, D13): the style
// (Painted by default), the Plan quests layer (off by default: the plan's steps, the route and its order),
// the Ports layer (D15, off by default), the Clickables and Consumables layers (item ports, off by default),
// the route's order and whether it shows, the other optional layers (off by default), the line settings and
// the filters (filters.ts; all off by default). One localStorage document under the Maps tab's `eq.maps.`
// prefix. The filter (the search box included) is search criteria: kept for the session, cleared at each
// launch (owner, 2026-12-05; renderer lib/searchReset.ts); the rest outlives a restart. Pure.

import { ROUTE_MODES, type RouteMode } from './route'
import { WORLD_STYLES, readWorldLinePrefs, type WorldLinePrefs, type WorldStyle } from './linePrefs'
import { NO_WORLD_FILTER, readWorldFilter, type WorldFilter } from './filters'

export interface WorldViewPrefs {
  style: WorldStyle
  /** the plan's steps on the map: bubbles, ready arcs, the route, the side panel's steps */
  plan: boolean
  mode: RouteMode
  route: boolean
  /** the route may take the character's ports (routePorts.ts); on by default, used once some are known */
  myPorts: boolean
  wish: boolean
  level: boolean
  /** druid and wizard ports marked on their zones */
  ports: boolean
  /** items whose click ports (not used up) marked on their landing zones */
  clicks: boolean
  /** potions and other used-up items that port marked on their landing zones */
  consumables: boolean
  /** zones where a raid voidling stands (the log's and the wiki's, shared/voidlings.ts); on by default (owner,
   *  2026-12-08: the most-asked "where is it" of Kunark's launch) */
  voidlings: boolean
  lines: WorldLinePrefs
  filter: WorldFilter
}

export const WORLD_VIEW_KEY = 'eq.maps.world'

export const DEFAULT_WORLD_VIEW: WorldViewPrefs = { style: 'paint', plan: false, mode: 'short', route: true, myPorts: true, wish: false, level: false, ports: false, clicks: false, consumables: false, voidlings: true, lines: {}, filter: NO_WORLD_FILTER }

/** The stored text read back; anything that does not read is the default. */
export function readWorldViewPrefs(raw: string | null): WorldViewPrefs {
  let v: unknown = null
  try {
    v = raw === null ? null : JSON.parse(raw)
  } catch {
    v = null
  }
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return DEFAULT_WORLD_VIEW
  const r = v as Record<string, unknown>
  const d = DEFAULT_WORLD_VIEW
  return {
    style: (WORLD_STYLES as readonly unknown[]).includes(r.style) ? (r.style as WorldStyle) : d.style,
    plan: r.plan === true,
    mode: (ROUTE_MODES as readonly unknown[]).includes(r.mode) ? (r.mode as RouteMode) : d.mode,
    route: typeof r.route === 'boolean' ? r.route : d.route,
    myPorts: typeof r.myPorts === 'boolean' ? r.myPorts : d.myPorts,
    wish: r.wish === true,
    level: r.level === true,
    ports: r.ports === true,
    clicks: r.clicks === true,
    consumables: r.consumables === true,
    voidlings: typeof r.voidlings === 'boolean' ? r.voidlings : d.voidlings,
    lines: readWorldLinePrefs(r.lines),
    filter: readWorldFilter(r.filter)
  }
}
