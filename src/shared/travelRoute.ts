// travelRoute.ts — ONE LANDING READ AS A ROUTE: "Port to Toxxulia Forest (Wizard L19/28/37, Druid
// L17/25/32) → walk to Erudin → translocator to Erud's Crossing".
//
// Owner, 2026-12-08, reading the Closest port row `[WIZ 19 28 37] [DRU 17 25 32] lands in Toxxulia
// Forest, then on foot and by translocator via Erudin to Erud's Crossing`: *"can we make this better,
// and somehow put it on the quests page or something when you hover over a zone name?"*. The chips did
// not say what they were. They are the CASTER LEVELS of the port spells that land there, one per spell
// (solo and group alike), read off each spell's class line (`main/zonePorts.ts`, `* Wizard - Level 19`).
// So the line names the class and marks the numbers as levels, and the walk after landing is one arrow
// per seam with the seam's own kind: walk, translocator (the dock NPC) or portal.
//
// WHO CAN TAKE IT. A port spell needs its class; the character runs a combination of classes
// (`classCombo`), so a Wizard or Druid in it casts its own ports, and a character with neither needs a
// caster. An item port needs the item, which the player holds or does not. The ranking puts what the
// player can take by himself first, then what needs a caster, then items he does not hold; within each
// the search's own order (nearest first) stands. With nothing known about the character the order is the
// search's, unchanged.
//
// HOLDING AN ITEM IS NOT USING IT (owner, 2026-12-14, Steamfont's row "you hold it" on Tolan's Darkwood
// Breastplate for his WAR/MNK/SHM: "so this needs to indicate that you have to be ranger, cant use this
// chest clicky unless you are a ranger"; the game's window: "Click Effect: Ring of Faydark (Must Equip)",
// Class: RNG, Required Level: 45). Every item click, worn or from the bags, needs a class of the loadout on
// now on the item's list (owner, 2026-12-15: "no you have to be that class to use it, they 'could' change
// loadout and then click it I suppose") and the click's Req Level. That is the app's one usability rule
// (`planner/usability.ts unusableReasons`, the Best in slot and Exaltations check) over the port's own class
// list and level (`main/zonePorts.ts`). A held item that fails it ranks with the routes that need a caster
// and says what it requires, in the item's own codes (owner, 2026-12-15: "just say requires WIZ or requires
// RNG or something"): "requires RNG", "requires level 45".
//
// Pure, shared by the Maps tab's Closest port row and the Quests tab's zone hover card
// (features/maps/TravelRoutes.tsx): one wording, one ranking.

import type { ClassAbbr } from './classCombo'
import type { ExitKind, Landing, RouteStep, ZonePort } from './zoneTravel'
import { resolveZone } from './zoneTravel'
import { unusableReasons, type UnusableReason } from './planner/usability'
import { clockOf, hopSavingText, type SuccorHop } from './routeTime'
import { succorHopWord, succorStepText } from './succor'

/** What the app knows of the character the route is for. */
export interface RouteReach {
  /** the classes this character runs (`resolvedClasses`); empty when unknown */
  classes: readonly ClassAbbr[]
  /** does the player hold this item (by its page title); absent when nothing is known */
  owned?: (item: string) => boolean
  /** the level the log last stated; absent or null when it never has (no level check) */
  level?: number | null
  /** Has the character this port spell, from ANY loadout (the Rituals tab: owner 2026-12-16, "I can cast a spell
   *  from Rituals, so just because I'm WAR/MNK/SHM doesn't mean I can't use DRU or WIZ ports"): the spellbook
   *  dump, else the classes the log has seen him play (`worldMap/routePorts.ritualHas`). Absent: the loadout on
   *  now (`classes`) decides, as before. */
  casts?: ((port: ZonePort) => boolean) | undefined
}

/** How the player gets onto a landing's port. `blocked`: he holds the item but cannot click it. */
export type RouteNeed = 'self' | 'held' | 'caster' | 'blocked' | 'item' | 'unknown'

/** A held item port the character cannot click, and why (class, level). */
export interface BlockedItem {
  port: ZonePort
  reasons: UnusableReason[]
}

export interface RankedLanding {
  landing: Landing
  need: RouteNeed
  /** the item ports the player holds AND can click, in table order */
  heldItems: ZonePort[]
  /** the item ports the player holds but cannot click (class or level), in table order */
  blocked: BlockedItem[]
}

/**
 * What stops this character clicking this item port; `[]` when nothing does or nothing known says so: a class
 * of the loadout on now on the item's list (worn or from the bags), and the click's Req Level.
 */
export function itemPortReasons(port: ZonePort, who: { classes: readonly ClassAbbr[]; level?: number | null }): UnusableReason[] {
  return unusableReasons({ classes: port.classes ?? [], ...(port.reqLevel === undefined ? {} : { reqLevel: port.reqLevel }) }, { classes: who.classes, deity: null, level: who.level ?? null })
}

/** The classes in the item's own codes: "RNG", "WIZ/DRU", "WAR/CLR/PAL/RNG"; past four, "WAR/CLR/PAL +3". */
export function classCodes(classes: readonly ClassAbbr[]): string {
  return classes.length > 4 ? `${classes.slice(0, 3).join('/')} +${String(classes.length - 3)}` : classes.join('/')
}

/** "requires RNG", "requires level 45", "requires RNG, level 45": what a held item port lacks. */
export function blockedLabel(b: BlockedItem): string {
  const parts: string[] = []
  if (b.reasons.some((r) => r.kind === 'class')) parts.push(classCodes(b.port.classes ?? []))
  if (b.reasons.some((r) => r.kind === 'level') && b.port.reqLevel !== undefined) parts.push(`level ${String(b.port.reqLevel)}`)
  return `requires ${parts.join(', ')}`
}

/** The hover behind it: "Tolan's Darkwood Breastplate: Only RNG can use it - you are WAR, MNK, SHM. A loadout with
 *  RNG would let you click it." */
export function blockedWhy(b: BlockedItem): string {
  const why = b.reasons.map((r) => (r.kind === 'class' ? `${r.why} A loadout with ${(b.port.classes ?? []).join(' or ')} would let you click it.` : r.why))
  return `${b.port.item ?? b.port.spell}: ${why.join(' ')}`
}

/** "Wizard L19/28/37": one class's casts into a zone, cheapest first; null when it has none. */
export function casterText(cls: 'Wizard' | 'Druid', ports: readonly ZonePort[]): string | null {
  if (ports.length === 0) return null
  return `${cls} L${ports.map((p) => (p.level === undefined ? '?' : String(p.level))).join('/')}`
}

/** One cast in words, for a hover: "Tox Gate (Wizard level 19, group)"; a renamed spell by the game's name,
 *  "Circle of Skyfire Mountains, was Wind of the North (Druid level 39, group)". */
export function castTitle(cls: 'Wizard' | 'Druid', p: ZonePort): string {
  const name = p.gameName === undefined ? p.spell : `${p.gameName}, was ${p.spell}`
  return `${name} (${cls} level ${p.level === undefined ? '?' : String(p.level)}${p.group ? ', group' : ', self'})`
}

/** The words for crossing one seam after landing. */
export function seamWord(kind: ExitKind): string {
  return kind === 'translocator' ? 'translocator to' : kind === 'portal' ? 'portal to' : 'walk to'
}

/** The walk after landing as "walk to Erudin → translocator to Erud's Crossing"; '' when it lands here. A leg the
 *  estimate starts with Pick Difficulty says so before its step: "Pick Difficulty → walk to The Dreadlands". */
export function walkChain(path: readonly RouteStep[], legs?: readonly { hop?: SuccorHop }[]): string {
  return path.map((s, i) => {
    const hop = legs?.[i]?.hop
    return `${hop === undefined ? '' : `${succorHopWord(hop.spell)} → `}${seamWord(s.kind)} ${s.name}`
  }).join(' → ')
}

/** The ways onto the port, in words: "Wizard L19/28/37, Druid L17/25/32, item: 10 Dose Potion of the Bone Field". */
export function portMeans(landing: Landing): string {
  const parts = [casterText('Wizard', landing.wizard), casterText('Druid', landing.druid)].filter((s): s is string => s !== null)
  const items = landing.items.map((p) => p.item ?? p.spell)
  if (items.length > 0) parts.push(`${items.length === 1 ? 'item' : 'items'}: ${items.join(', ')}`)
  return parts.join(', ')
}

/** The whole row as one line: "Port to Toxxulia Forest (Wizard L19/28/37) → walk to Erudin → ...". */
export function routeLine(landing: Landing): string {
  const means = portMeans(landing)
  const head = `Port to ${landing.zoneName}${means === '' ? '' : ` (${means})`}`
  const walk = walkChain(landing.path, landing.estimate?.legs)
  return walk === '' ? head : `${head} → ${walk}`
}

/** The landing's item ports the player holds, split into those he can click and those he cannot. */
function heldSplit(landing: Landing, reach: RouteReach): { heldItems: ZonePort[]; blocked: BlockedItem[] } {
  const heldItems: ZonePort[] = []
  const blocked: BlockedItem[] = []
  if (reach.owned === undefined) return { heldItems, blocked }
  for (const port of landing.items) {
    if (!reach.owned(port.item ?? port.spell)) continue
    const reasons = itemPortReasons(port, reach)
    if (reasons.length === 0) heldItems.push(port)
    else blocked.push({ port, reasons })
  }
  return { heldItems, blocked }
}

/** How the player gets onto this landing's port, by what the app knows of him. */
export function routeNeed(landing: Landing, reach: RouteReach): { need: RouteNeed; heldItems: ZonePort[]; blocked: BlockedItem[] } {
  const out = heldSplit(landing, reach)
  const { heldItems, blocked } = out
  const casts = landing.wizard.length > 0 || landing.druid.length > 0
  if (reach.classes.length === 0 && reach.owned === undefined && reach.casts === undefined) return { need: 'unknown', ...out }
  const { casts: has } = reach
  const self =
    has === undefined
      ? (landing.wizard.length > 0 && reach.classes.includes('WIZ')) || (landing.druid.length > 0 && reach.classes.includes('DRU'))
      : [...landing.wizard, ...landing.druid].some(has)
  if (self) return { need: 'self', ...out }
  if (heldItems.length > 0) return { need: 'held', ...out }
  if (casts) return { need: 'caster', ...out }
  return { need: blocked.length > 0 ? 'blocked' : 'item', ...out }
}

/** The order of the needs: what the player takes alone first; a held item he cannot click ranks as a cast he needs someone for. */
const NEED_RANK: Record<RouteNeed, number> = { self: 0, held: 0, unknown: 1, caster: 1, blocked: 1, item: 2 }

/**
 * Faster first within a need (owner, 2026-12-16, of Chardok's two two-walk routes: "much faster [via Skyfire], The
 * Dreadlands is a HUGE zone and the port is at the OPPOSITE side of the zone"). The routes with a map estimate
 * (`shared/routeTime.ts`) trade places among themselves by it; a route without one keeps the place the search gave it
 * (nearest by zone count), so the order never mixes the two measures in one comparison.
 */
function quickestFirst(group: RankedLanding[]): RankedLanding[] {
  const slots = group.flatMap((r, i) => (r.landing.estimate == null ? [] : [i]))
  const timed = slots.map((i) => group[i]).sort((a, b) => (a.landing.estimate?.units ?? 0) - (b.landing.estimate?.units ?? 0))
  const out = [...group]
  slots.forEach((slot, k) => {
    out[slot] = timed[k]
  })
  return out
}

/** The landings best first for this character: what he takes alone first, then the quickest trip; the search's
 *  nearest-first order otherwise (stable sort). */
export function rankLandings(landings: readonly Landing[], reach: RouteReach): RankedLanding[] {
  const byNeed = landings.map((landing) => ({ landing, ...routeNeed(landing, reach) })).sort((a, b) => NEED_RANK[a.need] - NEED_RANK[b.need])
  const out: RankedLanding[] = []
  for (let i = 0; i < byNeed.length; ) {
    let j = i
    while (j < byNeed.length && NEED_RANK[byNeed[j].need] === NEED_RANK[byNeed[i].need]) j++
    out.push(...quickestFirst(byNeed.slice(i, j)))
    i = j
  }
  return out
}

/**
 * THE ROUTES WORTH LISTING (owner, 2026-12-16: Chardok showed the Dreadlands route only, and Skyfire is as few zones
 * and much faster). `near`: every route as few zones from here as the closest, or one zone more, plus any the
 * character takes alone, in rank order; `rest`: the others, in rank order.
 */
export function routeChoices(ranked: readonly RankedLanding[]): { near: RankedLanding[]; rest: RankedLanding[] } {
  const fewest = Math.min(...ranked.map((r) => r.landing.path.length))
  const near: RankedLanding[] = []
  const rest: RankedLanding[] = []
  for (const r of ranked) (r.landing.path.length <= fewest + 1 || r.need === 'self' || r.need === 'held' ? near : rest).push(r)
  return { near, rest }
}

/** Can the character take this route now, alone (the Closest port row's "Can use" chip, owner 2026-12-16): a ritual
 *  he has (`RouteReach.casts`) or an item he holds and can click. Nothing known of him judges nothing: it stays. */
export function canTakeNow(r: RankedLanding): boolean {
  return r.need === 'self' || r.need === 'held' || r.need === 'unknown'
}

/** What the Closest port row lists: the routes, how many more a "+N more routes" opens, how many "Can use" hid. */
export interface RouteFold {
  routes: RankedLanding[]
  /** every route "Can use" keeps, in the body's order (the folded head names the first and counts the rest) */
  listed: RankedLanding[]
  /** routes past the folded row's room (0: everything fits); still counted while open, for "show fewer" */
  more: number
  hidden: number
}

/**
 * THE ROW HOLDS WHOLE LINES (owner, 2026-12-16: "why do we have so much space still?", then a fifth route drawn
 * half under the box's edge). Folded, the row has `room` lines for the routes; a "Can use" count takes one of
 * them so a hide is never silent. Open, every route: the near ones first (`routeChoices`), the rest after.
 */
export function foldRoutes(ranked: readonly RankedLanding[], o: { canUse: boolean; room: number; open: boolean }): RouteFold {
  const kept = o.canUse ? ranked.filter(canTakeNow) : ranked
  const hidden = ranked.length - kept.length
  const { near, rest } = routeChoices(kept)
  const all = [...near, ...rest]
  const room = Math.max(0, o.room - (hidden > 0 ? 1 : 0))
  const more = Math.max(0, all.length - room)
  return { routes: o.open ? all : all.slice(0, room), listed: all, more, hidden }
}

/** The route's estimated time as the row shows it: "~3:44 run", "~2:16 at 64/s"; null without an estimate. */
export function tripText(landing: Landing, speed: { ups: number; measured: boolean }): string | null {
  const e = landing.estimate
  if (e == null) return null
  // A port straight into the zone walks nothing (review 2026-12-16: it read "~0:00 run").
  if (e.legs.length === 0) return 'lands here'
  const clock = clockOf(e.units, speed.ups)
  return `~${clock} ${speed.measured ? `at ${String(Math.round(speed.ups))}/s` : 'run'}${e.landingGuessed ? ', landing spot unknown' : ''}`
}

/** The hover behind the estimate: each zone's leg, and what the number is. */
export function tripWhy(landing: Landing, speed: { ups: number; measured: boolean }): string {
  const e = landing.estimate
  const pace = speed.measured ? `your measured ${String(Math.round(speed.ups))} units a second` : `run speed (${String(speed.ups)} units a second; no measured speed yet)`
  if (e == null) return 'No time estimate: a zone line on this route is not placed on its map, so it is ranked by the zones walked.'
  if (e.legs.length === 0) return 'The port lands in this zone: no walk.'
  const legs = e.legs.map((l) => `${resolveZone(l.zone)?.name ?? l.zone} ${clockOf(l.units, speed.ups)}${hopWhy(l.hop, speed.ups)}`).join(' + ')
  const from = e.landingGuessed ? 'from the middle of the landing zone (the port states no landing spot)' : 'from where the port lands'
  return `Estimate at ${pace}, in straight lines on the zone maps ${from} to each zone line on the way: ${legs}. Walls, hills and water make the real trip longer.`
}

/** A leg's succor trick in the estimate's hover: " (Pick Difficulty first: you land at the succor point (by the zone
 *  line to Dreadlands), the load counted as 20 s)", " (Cast Lesser Succor first: ..., its 10.5 s cast counted)"; '' for
 *  a plain walk. */
function hopWhy(hop: SuccorHop | undefined, ups: number): string {
  if (hop === undefined) return ''
  const word = succorHopWord(hop.spell)
  return ` (${succorStepText(hop.point, hop.spell).replace(`${word}:`, `${word} first:`)}. ${hopSavingText(hop, ups)})`
}

/** The short mark a row wears for its need; null when nothing is known or nothing needs saying. */
export function needLabel(r: RankedLanding): string | null {
  if (r.need === 'self') return 'you cast it'
  if (r.need === 'held') return 'you hold it'
  if (r.need === 'caster') {
    const who = [r.landing.wizard.length > 0 ? 'Wizard' : null, r.landing.druid.length > 0 ? 'Druid' : null].filter((s) => s !== null)
    return `needs a ${who.join(' or ')}`
  }
  if (r.need === 'blocked') return blockedLabel(r.blocked[0])
  if (r.need === 'item') return 'needs the item'
  return null
}
