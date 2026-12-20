// shared/worldMap/routePorts.ts — the ports the World map's route may take (owner 2026-12-04, K1: "sure, and with
// EQL any port spell you can use on all your class combination loadouts from the Rituals tab"). Pure.
//
// THE RITUALS TAB (agent/MEASURED.md, "Rituals"): in EQ Legends every port spell the character has, from ANY of
// its class loadouts, is castable whatever the current loadout. The app cannot read that window; it reads the
// same knowledge two ways, the better first:
//
//   book     the spellbook dump (`/outputfile spellbook`, shared/outputs/spellbook.ts): the character's whole
//            book across loadouts. Exact, as of the day the player typed the command, and said so.
//   classes  no dump: the druid and wizard ports a character with those classes could cast at its level, the
//            classes being every one the log has seen it play (the combo module's loadouts). A guess, and the
//            panel says so with the command that makes it exact.
//
// Owned CLICKABLES (an item port that is not used up, held by the player) join either way: the item is the
// proof. Consumables are left out: the route should not spend a potion without being asked. A held clickable
// the character cannot click is left out too (owner 2026-12-14, Tolan's Darkwood Breastplate on a WAR/MNK/SHM:
// "cant use this chest clicky unless you are a ranger"): every item click needs a class of the loadout on now
// in the item's class list, and its Req Level (`travelRoute.itemPortReasons`, the app's one usability rule).
// The loadout on now, not every class played (owner 2026-12-15: "you have to be that class to use it, they
// 'could' change loadout and then click it I suppose").
//
// GATE (owner 2026-12-04, M3) lands at the bind point, the zone the log stood in at its last `You feel yourself
// bind to the area.` (engine `character.rs`; a death never moves it). A Gate leg needs both halves: Gate in the
// spellbook export, and a bind the map can place. The classes guess offers no Gate. Evacuate spells name their
// zone and are ordinary rows.

import type { ZonePort } from '../zoneTravel'
import type { ClassAbbr } from '../classCombo'
import { itemPortReasons } from '../travelRoute'
import type { SpellbookSnapshot } from '../outputs/spellbook'
import { spellCanonKey } from '../spellKey'
import { spellNameVariants } from '../spellRenames'

/** What a port leg costs the route, in zone lines: a ritual drains all mana and endurance (players in General,
 *  2026-11-21), so a port is worth a little more than two walks. Two walks or fewer stay walks (the half breaks
 *  the tie the route would otherwise give to whichever it found first); three or more become a port. */
export const PORT_COST = 2.5

/** The mark a port leg wears on the map: the Ports layer's D and W, the Clickables layer's C, G for Gate. */
export type PortMark = 'D' | 'W' | 'C' | 'G'

/** One port the route can take. */
export interface RoutePort {
  spell: string
  /** a ritual the character has, or an item it holds */
  how: 'ritual' | 'item'
  mark: PortMark
  /** the item clicked, for `how: 'item'` */
  item?: string
  /** the landing zone (a map stem) */
  to: string
  group: boolean
  /** Gate: the landing is the character's bind point */
  bind?: true
}

/** A hop the route may take from any zone. */
export interface PortHop {
  to: string
  cost: number
  port: RoutePort
}

export type RitualSource =
  /** the spellbook dump of `at` (ISO), the rituals found in it */
  | { kind: 'book'; at: string }
  /** no dump: guessed from these classes at this level */
  | { kind: 'classes'; classes: string[]; level: number }
  /** neither: no dump, and the log has not said a druid or wizard class and a level */
  | { kind: 'none' }

/** Gate in the spellbook export, and what the route makes of it: a leg to the bind (`to`), or none because the
 *  log has seen no bind (`no-bind`) or the bind is not a zone the route may enter (`off-map`). */
export type GateUse = { kind: 'leg'; to: string } | { kind: 'no-bind' } | { kind: 'off-map' }

export interface MyPorts {
  hops: PortHop[]
  source: RitualSource
  /** the ritual spells found, A to Z (the panel's list); Gate only when it has a leg */
  rituals: string[]
  /** the owned clickables found, A to Z */
  items: string[]
  /** null: Gate is not in the spellbook export (or there is none) */
  gate: GateUse | null
}

export interface MyPortsInput {
  book: SpellbookSnapshot | null
  /** every class the log has seen the character play (three-letter codes) */
  classes: readonly string[]
  level: number | null
  owned: (item: string) => boolean
  /** the classes of the loadout on now (`useCurrentClasses`): who can click a class-limited item; absent or `[]`
   *  = unknown, which checks nothing */
  wearing?: readonly ClassAbbr[]
  /** may the route enter this zone */
  open: (zone: string) => boolean
  /** the bind the log saw, its zone as a map stem (null: no zone line before it, or not a zone the app
   *  can place); null when the log has seen no bind */
  bind: { zone: string | null } | null
}

const MARK: Readonly<Record<'druid' | 'wizard', PortMark>> = { druid: 'D', wizard: 'W' }
const CLASS_OF: Readonly<Record<'druid' | 'wizard', string>> = { druid: 'DRU', wizard: 'WIZ' }

/** Does the character have this ritual (the Rituals tab, any loadout), and on what grounds: the book when there is
 *  one, else the classes played at the stated level. Also the Closest port row's "you cast it" (travelRoute.ts). */
export function ritualHas(inp: Pick<MyPortsInput, 'book' | 'classes' | 'level'>): { has: (p: ZonePort) => boolean; source: RitualSource } {
  if (inp.book !== null) {
    // a renamed port is in the book under either name (spellRenames.ts: Wind of the North / Circle of Skyfire Mountains)
    const book = new Set(inp.book.names.flatMap((n) => spellNameVariants(n).map(spellCanonKey)))
    return { has: (p) => p.via !== 'item' && book.has(spellCanonKey(p.spell)), source: { kind: 'book', at: inp.book.at } }
  }
  const classes: string[] = [...new Set(inp.classes)].filter((c) => c === 'DRU' || c === 'WIZ').sort()
  if (classes.length === 0 || inp.level === null) return { has: () => false, source: { kind: 'none' } }
  const level = inp.level
  return { has: (p) => p.via !== 'item' && classes.includes(CLASS_OF[p.via]) && (p.level ?? 99) <= level, source: { kind: 'classes', classes, level } }
}

/** Which casts are the character's, and on what grounds. */
function ritualsOf(casts: readonly ZonePort[], inp: MyPortsInput): { kept: ZonePort[]; source: RitualSource } {
  const { has, source } = ritualHas(inp)
  return { kept: casts.filter(has), source }
}

const portOf = (p: ZonePort): RoutePort =>
  p.via === 'item'
    ? { spell: p.spell, how: 'item', mark: 'C', item: p.item ?? p.spell, to: p.zone, group: p.group }
    : { spell: p.gameName ?? p.spell, how: 'ritual', mark: MARK[p.via], to: p.zone, group: p.group }

/** The cheaper of two ports to one landing: a ritual before an item, the lower level, then by name. */
function rank(a: ZonePort, b: ZonePort): number {
  return Number(a.via === 'item') - Number(b.via === 'item') || (a.level ?? 99) - (b.level ?? 99) || a.spell.localeCompare(b.spell)
}

const GATE = 'Gate'

/** Gate: in the export, and whether the bind gives it a landing. */
function gateOf(inp: MyPortsInput): GateUse | null {
  if (inp.book?.names.some((n) => spellCanonKey(n) === spellCanonKey(GATE)) !== true) return null
  if (inp.bind === null) return { kind: 'no-bind' }
  const to = inp.bind.zone
  return to !== null && inp.open(to) ? { kind: 'leg', to } : { kind: 'off-map' }
}

/** The ports the route may take, one per landing it may enter, and what they rest on. Gate takes its landing
 *  from any other port: at level 4 or 5 it is the cheapest cast, the rank's own rule. */
export function myPorts(rows: readonly ZonePort[], inp: MyPortsInput): MyPorts {
  const casts = rows.filter((p) => p.via !== 'item' && inp.open(p.zone))
  const { kept, source } = ritualsOf(casts, inp)
  const who = { classes: inp.wearing ?? [], level: inp.level }
  const clicks = rows.filter((p) => p.via === 'item' && p.consumable !== true && p.item !== undefined && inp.open(p.zone) && inp.owned(p.item) && itemPortReasons(p, who).length === 0)
  const best = new Map<string, ZonePort>()
  for (const p of [...kept, ...clicks]) {
    const held = best.get(p.zone)
    if (held === undefined || rank(p, held) < 0) best.set(p.zone, p)
  }
  const gate = gateOf(inp)
  const ports = new Map([...best].map(([z, p]) => [z, portOf(p)]))
  if (gate?.kind === 'leg') ports.set(gate.to, { spell: GATE, how: 'ritual', mark: 'G', to: gate.to, group: false, bind: true })
  const hops = [...ports.values()].sort((a, b) => a.to.localeCompare(b.to)).map((port) => ({ to: port.to, cost: PORT_COST, port }))
  const rituals = [...new Set([...kept.map((p) => p.spell), ...(gate?.kind === 'leg' ? [GATE] : [])])].sort()
  return { hops, source, rituals, items: [...new Set(clicks.map((p) => p.item ?? p.spell))].sort(), gate }
}

/** Every class the combo module has resolved in any loadout interval: the classes the log has seen the
 *  character play. Structural, so this file needs nothing of classCombo.ts at run time. */
export function classesPlayed(intervals: readonly { slots: readonly { candidates: readonly string[] }[] }[]): string[] {
  const out = new Set<string>()
  for (const iv of intervals) for (const s of iv.slots) if (s.candidates.length === 1) out.add(s.candidates[0])
  return [...out].sort()
}

/** "Port: Ring of Lavastorm (ritual) to The Lavastorm Mountains", "Port: Gate (ritual) to Dagnor's Cauldron (your
 *  bind)" — the stop list's line for a port leg. */
export function portLegText(p: RoutePort, zoneName: (zone: string) => string): string {
  const how = p.how === 'ritual' ? 'ritual' : `your ${p.item ?? 'item'}`
  return `Port: ${p.spell} (${how}) to ${zoneName(p.to)}${p.bind === true ? ' (your bind)' : ''}`
}

/** "Bind: Dagnor's Cauldron, set Nov 28" — the side panel's line. `zone` is the bind's name to print, null when
 *  the bind came before the log named a zone. */
export function bindLine(zone: string | null, setOn: string): string {
  return `Bind: ${zone ?? 'zone not in the log'}, set ${setOn}`
}

/** What the route makes of Gate, for the route panel; '' when Gate is not in the export. */
export function gateText(gate: GateUse | null, zoneName: (zone: string) => string): string {
  if (gate === null) return ''
  if (gate.kind === 'leg') return `Gate takes you to your bind, ${zoneName(gate.to)}.`
  return gate.kind === 'no-bind' ? 'Gate is in your book, but the log has not seen you bind yet.' : 'Gate is in your book, but your bind is not a zone on this map.'
}

/** What the route's ports rest on, in the panel's words. */
export function ritualSourceText(m: MyPorts, when: (iso: string) => string): string {
  const n = m.rituals.length
  const items = m.items.length === 0 ? '' : ` and ${String(m.items.length)} ${m.items.length === 1 ? 'item' : 'items'} you hold`
  if (m.source.kind === 'book') return `Your ports: ${String(n)} ${n === 1 ? 'ritual' : 'rituals'} in your spellbook export of ${when(m.source.at)}${items}. Type /outputfile spellbook in game after scribing a new one.`
  if (m.source.kind === 'classes')
    return `Your ports are a guess: the ${m.source.classes.join(' and ')} ports a level ${String(m.source.level)} character can cast (${String(n)})${items}, from the classes the log has seen you play. Type /outputfile spellbook in game for the ports you really have.`
  return m.items.length > 0
    ? `Your ports: ${String(m.items.length)} ${m.items.length === 1 ? 'item' : 'items'} you hold. Type /outputfile spellbook in game so the route knows your rituals too.`
    : 'No ports known yet: type /outputfile spellbook in game so the route knows your rituals.'
}
