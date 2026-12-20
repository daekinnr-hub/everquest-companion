// maps/world/WorldLegend.tsx — the World map's icon legend (MapLegend.tsx): the marks the layers that are on put on
// the map now, each drawn by WorldZones' own pieces at zoom 1 in the style's colours.

import { memo, useMemo, type JSX, type ReactNode } from 'react'
import type { ZoneDraw } from '@shared/worldMap/scene'
import { FIT_WORDS } from '@shared/worldMap/layers'
import { PORT_CLASSES } from '@shared/worldMap/ports'
import { ITEM_PORT_KINDS } from '@shared/worldMap/itemPorts'
import type { ZoneFit } from '@shared/zoneLevels'
import { VOIDLING_BOX, VoidlingShape } from '../../../lib/VoidlingGlyph'
import { MapLegend, type LegendRow } from '../MapLegend'
import { worldMarkKeys } from './worldMarkKeys'
import { Badge, BindMark, Bubble, FirepotMark, ItemLetter, PortLetter, ZoneShape, type ZoneCtx } from './WorldZones'
import type { WorldTheme } from './worldTheme'

const PORT_TEXT = { druid: 'Druid port', wizard: 'Wizard port' } as const
const ITEM_TEXT = { click: 'Clickable item that ports here', consumable: 'Potion or other used-up port item' } as const
const FITS: readonly ZoneFit[] = ['even', 'hard', 'green', 'deadly']

const svg = (body: ReactNode): JSX.Element => (
  <svg width={30} height={20} viewBox="-15 -10 30 20" style={{ overflow: 'visible' }}>{body}</svg>
)

const portal = (hollow: boolean): JSX.Element => (
  <g transform={`scale(${String(19 / VOIDLING_BOX)}) translate(${String(-VOIDLING_BOX / 2)},${String(-VOIDLING_BOX / 2)})`}>
    <VoidlingShape hollow={hollow} />
  </g>
)

interface Facts {
  planOn: boolean
  levelOf: number | null
}

type Row = readonly [key: string, icon: ReactNode, text: string]

/** Every row the key can hold, in its order; the caller keeps those on the map. */
function allRows(ctx: ZoneCtx, { planOn, levelOf }: Facts): readonly Row[] {
  const t = ctx.theme
  const shape = (mark: 'city' | 'dungeon' | null): JSX.Element => <ZoneShape mark={mark} lit={false} region={t.ink} ctx={ctx} />
  const level = levelOf === null ? '' : `Level ${String(levelOf)}: `
  return [
    ['zone', shape(null), 'Outdoor zone'],
    ['city', shape('city'), 'City'],
    ['dungeon', shape('dungeon'), 'Dungeon'],
    ['start', <circle key="i" r={8} fill="none" stroke={ctx.routeColor} strokeWidth={1.5} strokeDasharray="3 3" />, planOn ? 'Your route starts here' : 'You are here'],
    ['bind', <BindMark key="i" ctx={ctx} />, 'You are bound here'],
    ['quests', <g key="i" transform="scale(0.6)"><Bubble z={{ p: { r: 10 }, n: 3, ready: 1, region: t.ink, sel: false, start: false }} ctx={ctx} /></g>, 'Quest steps here, green: ready to do'],
    ['stop', <Badge key="i" text="2" x={0} y={0} fill={t.badge} txt={t.badgeTxt} ctx={ctx} />, 'Stop number on your route'],
    ['dashed', <line key="i" x1={-13} x2={13} stroke={t.ink} strokeOpacity={0.8} strokeWidth={1.6} strokeDasharray="4 3" />, 'Dock or portal'],
    ['leg', <line key="i" x1={-13} x2={13} stroke={ctx.routeColor} strokeWidth={2.2} strokeLinecap="round" strokeDasharray="0.1 5.5" />, 'Your route takes a port'],
    ...PORT_CLASSES.map((c): Row => [c, <PortLetter key="i" c={c} ctx={ctx} />, PORT_TEXT[c]]),
    ['firepot', <FirepotMark key="i" ctx={ctx} />, 'Timorous Deep portal room, one way'],
    ...ITEM_PORT_KINDS.map((c): Row => [c, <ItemLetter key="i" c={c} owned={false} ctx={ctx} />, ITEM_TEXT[c]]),
    ['owned', <rect key="i" x={-8} y={-8} width={16} height={16} rx={3.5} fill="none" stroke="#f2c94c" strokeWidth={1.8} />, 'Gold ring: you have the item'],
    ['wish', <Badge key="i" text="♥2" x={0} y={0} fill="#b39ddb" txt="#15130d" ctx={ctx} />, 'Wish list items drop here'],
    ...FITS.map((fit): Row => [`fit-${fit}`, <circle key="i" r={7.5} fill="none" stroke={t.fit[fit]} strokeWidth={2.4} />, `${level}${FIT_WORDS[fit]}`]),
    ['best', <Badge key="i" text="★1" x={0} y={0} fill={t.best} txt="#0f1115" ctx={ctx} />, 'Best zones for your level'],
    ['voidling', portal(false), 'Raid voidling, seen by you'],
    ['voidling-told', portal(true), 'Raid voidling, reported (hover it)']
  ]
}

const ALWAYS = ['zone', 'city', 'dungeon', 'dashed']

/** `zones` is a new array on every hover; the rows are built again only when the marks on the map change. */
export const WorldLegend = memo(function WorldLegend({ zones, theme, routeColor, planOn, levelOf, portLegs }: { zones: readonly ZoneDraw[]; theme: WorldTheme; routeColor: string; planOn: boolean; levelOf: number | null; portLegs: boolean }): JSX.Element | null {
  const on = [...ALWAYS, ...worldMarkKeys(zones), ...(portLegs ? ['leg'] : [])].join(' ')
  const rows = useMemo<LegendRow[]>(() => {
    const keep = new Set(on.split(' '))
    return allRows({ k: 1, theme, routeColor }, { planOn, levelOf }).flatMap(([key, icon, text]) => (keep.has(key) ? [{ key, icon: svg(icon), text }] : []))
  }, [on, theme, routeColor, planOn, levelOf])
  return <MapLegend map="world" rows={rows} light={theme.light} sx={{ bottom: 42, left: 10, maxWidth: 250, maxHeight: 'calc(100% - 60px)' }} />
})
