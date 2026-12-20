// seamFixes.ts — THE ZONE GRAPH'S CORRECTIONS: seams the map packs label that are no zone line in EQ
// Legends, and the dock translocators a pack does not label (or labels in a form the parser cannot split).
//
// Owner, 2026-12-08 (Rulers of Kunark launch day): players kept asking how to reach Kunark zones; check
// that the travel graph covers Kunark (boats, translocators, port spells, the zone lines within Kunark)
// and fix the missing links from the wiki cache, the app's own data and the owner's own log.
//
// WHAT WAS WRONG (measured on the owner's two packs, `default` and `brewall-20240109`, 2026-12-08):
//   - Timorous Deep's maps write a `to_` for every firepot of its portal room (below) and old boat stop (Halas, Rivervale, Erudin, Oggok, Grobb,
//     Cabilis, East Freeport, South Ro ...), read as WALKS. "How to get to Timorous Deep" offered
//     "Port to The Greater Faydark → walk to Timorous Deep", and "How to get to Cabilis" offered
//     "Port to Butcherblock Mountains → translocator to Timorous Deep → walk to Cabilis".
//   - Timorous Deep's own dock translocators are labelled `to_Butcherblock/Field_of_Bone_(translocator)`
//     and `to_Oasis_of_Marr/Field_of_Bone_(translocator)` (default pack): the slash form names two
//     destinations and the parser folds only a whole name, so the Field of Bone half never became a seam.
//   - East Freeport's dock is `to_Butcherblock/Ocean_of_Tears/Qeynos` (default pack): the same slash
//     form, so East Freeport had no translocator to the Ocean of Tears, the first leg from Freeport
//     toward the Kunark docks.
//   - Veeshan's Peak's `to_East_Freeport` is a click-out (the World map dropped it already).
//
// ONE TABLE FOR EVERY READER. `main/zoneGraph.ts` applies `withSeamFixes` to the graph it builds, so the
// Closest port card, the Quests tab's "How to get to" card, the quest overlay's zone hops and the World
// map all walk the same corrected graph; `worldMap/net.ts` reads `seamRule` for the drawing too.
// Every row names its source. Chat is never a source (owner rule); the chat claims of 2026-12-08 were
// read for context only and every row below stands on a map label, a wiki page or the owner's log.

import type { ExitKind, ZoneExit, ZoneGraph } from './zoneTravel'
import { ZONES } from './zones'
import type { ZoneShort } from './maps'

/**
 * The zones Timorous Deep really joins in EQ Legends; every other `to_` its maps write is an old boat
 * stop and dropped. Sources:
 *   butcher, oasis, fieldofbone — the default pack's own dock labels, on both sides: timorous
 *     `to_Butcherblock/Field_of_Bone_(translocator)` and `to_Oasis_of_Marr/Field_of_Bone_(translocator)`;
 *     butcher, oasis and fieldofbone each `to_Timorous_Deep_(translocator)`. Butcherblock is also the
 *     owner's log, 2026-12-08 18:36: "Translocator Gethia says, '... If you need to [travel to Timorous
 *     Deep] ...'", then "You have entered Timorous Deep." The wiki's Travel page (page 97, rev 173989)
 *     says the Kunark boats leave from Oasis of Marr and Butcherblock Mountains.
 * NOT The Overthere, NOT Firiona Vie (owner, 2026-12-17, on "translocator to Timorous Deep → translocator to The Overthere":
 *     "are we certain there is a Translocator in TD to OT?"). Only brewall, a pack made for live EverQuest, states them
 *     (`to_The_Overthere_&_South_Desert_of_Ro_(Translocator_Jorbin)`, `to_Butcherblock_&_Firiona_Vie_(Translocator_Deela)`,
 *     and the old boats' water lines). The client's own maps of all three zones label neither way, and Deela on that dock
 *     offers "[travel to Butcherblock] or the [Field of Bone]" (owner's log, 2026-12-16 23:58). The wiki's Travel page has
 *     the boats going there; every dock translocator says the boats are not running.
 * East Freeport is no dock of Timorous Deep's (a firepot leads there, one way: `TIMOROUS_FIREPOTS`). Its dock goes to the Ocean of Tears and Qeynos (wiki Translocators page, page 58041,
 * rev 169445: Translocator Setikan, East Freeport → South Qeynos, Ocean of Tears).
 */
export const TIMOROUS_KEEP: ReadonlySet<string> = new Set(['butcher', 'oasis', 'fieldofbone'])

/**
 * THE FIREPOTS: Timorous Deep's underwater portal room, ONE WAY to the home cities (owner, 2026-12-12, with the room's
 * map: "does our guide know that there is a portal room to port to other places in the TD?"). Until then these
 * labels were dropped as old boat stops. Sources: the default pack's `timorous_1.txt` sets one `to_<City>` for each,
 * all twelve within 140 units of each other (x -4301..-4439, y 12189..12322); wiki Timorous Deep (page 34076): "There
 * are fire pots in this room that will teleport you one way to many of the cities of Norrath", and the Travel Guide's
 * "Timorous Deep Teleportation Room (AKA Firepots) Guide" (page 97). brewall's `to_Gukta` and `to_Cablis_West` are not
 * the client's own labels and stay dropped.
 */
export const TIMOROUS_FIREPOTS: ReadonlySet<string> = new Set(['grobb', 'oggok', 'erudnext', 'neriakb', 'rivervale', 'gfaydark', 'akanon', 'felwithea', 'kaladima', 'freporte', 'halas', 'cabeast'])

/** Is this pair a firepot's? It leads out of Timorous Deep only. */
export function isFirepot(from: string, to: string): boolean {
  return from === 'timorous' && TIMOROUS_FIREPOTS.has(to)
}

/** The Timorous Deep seams that are a dock translocator rather than a zone line (sources above). */
export const TIMOROUS_DOCKS: ReadonlySet<string> = new Set(['butcher', 'oasis', 'fieldofbone'])

/** Seams the packs label that are no zone line: Veeshan's Peak's "to East Freeport" is a click-out. */
export const DROPPED_SEAMS: readonly (readonly [string, string])[] = [['veeshan', 'freporte']]

/** What the corrections say of going from `a` to `b`: drop it, force its kind, or (null) keep it as stated. */
export function seamRule(a: string, b: string): 'drop' | ExitKind | null {
  if (DROPPED_SEAMS.some(([x, y]) => (x === a && y === b) || (x === b && y === a))) return 'drop'
  if (isFirepot(a, b)) return 'portal'
  const other = a === 'timorous' ? b : b === 'timorous' ? a : null
  if (other === null) return null
  if (!TIMOROUS_KEEP.has(other)) return 'drop'
  return TIMOROUS_DOCKS.has(other) ? 'translocator' : null
}

/** A seam no pack states in a form the parser reads, with its source. Two-way unless a reader says not. */
export interface AddedSeam {
  from: ZoneShort
  to: ZoneShort
  kind: ExitKind
  source: string
}

export const ADDED_SEAMS: readonly AddedSeam[] = [
  {
    from: 'timorous',
    to: 'butcher',
    kind: 'translocator',
    source:
      "owner's log 2026-12-08 18:22-18:36 (Translocator Gethia in Butcherblock: '[travel to Timorous Deep]', then You have entered Timorous Deep); default pack butcher `to_Timorous_Deep_(translocator)`"
  },
  {
    from: 'timorous',
    to: 'oasis',
    kind: 'translocator',
    source: 'default pack: oasis `to_Timorous_Deep_(translocator)`, timorous `to_Oasis_of_Marr/Field_of_Bone_(translocator)`; wiki Travel page (rev 173989): Kunark boats leave from Oasis of Marr'
  },
  {
    from: 'timorous',
    to: 'fieldofbone',
    kind: 'translocator',
    source: 'default pack: fieldofbone `to_Timorous_Deep_(translocator)`, timorous `to_Butcherblock/Field_of_Bone_(translocator)` and `to_Oasis_of_Marr/Field_of_Bone_(translocator)`'
  },
  {
    from: 'freporte',
    to: 'oot',
    kind: 'translocator',
    source:
      "wiki Translocators page (rev 169445): Setikan, East Freeport → South Qeynos, Ocean of Tears; Narrik, Ocean of Tears → East Freeport, Butcherblock; owner's log 2026-12-08 16:05 (Translocator Narrik: '[travel to Freeport] or [Butcherblock]'); default pack freporte `to_Butcherblock/Ocean_of_Tears/Qeynos`"
  },
  {
    from: 'freporte',
    to: 'qeynos',
    kind: 'translocator',
    source: 'wiki Translocators page (rev 169445): Setikan, East Freeport → South Qeynos; Sedina, South Qeynos → East Freeport'
  }
]

const NAME = new Map(ZONES.map((z) => [z.short, z.name]))

/** The label an added seam carries: the client's own `to_<Zone>` shape, with the dock's parenthetical. */
function labelOf(seam: AddedSeam): string {
  const words = `to_${(NAME.get(seam.to) ?? seam.to).replace(/ /g, '_')}`
  return seam.kind === 'translocator' ? `${words}_(translocator)` : words
}

/**
 * The graph with the corrections applied: the dropped seams gone, Timorous Deep's docks read as
 * translocators, and every `ADDED_SEAMS` row present (once per zone, kind and destination). Pure; the
 * input is not touched.
 */
export function withSeamFixes(graph: ZoneGraph): ZoneGraph {
  const out = new Map<ZoneShort, ZoneExit[]>()
  for (const [from, exits] of graph) {
    const kept: ZoneExit[] = []
    for (const e of exits) {
      const rule = seamRule(from, e.zone)
      if (rule === 'drop') continue
      // A firepot's label says nothing of the way back; the parenthetical is how every reader knows there is none (`oneWayExit`).
      const exit = rule === null ? e : { ...e, kind: rule, ...(isFirepot(from, e.zone) ? { label: `${e.label}_(portal)` } : {}) }
      if (!kept.some((k) => k.zone === exit.zone && k.kind === exit.kind)) kept.push(exit)
    }
    out.set(from, kept)
  }
  for (const seam of ADDED_SEAMS) {
    const held = out.get(seam.from) ?? []
    if (held.some((e) => e.zone === seam.to && e.kind === seam.kind)) continue
    const name = NAME.get(seam.to)
    if (name === undefined) continue
    out.set(seam.from, [...held, { kind: seam.kind, zone: seam.to, name, label: labelOf(seam) }])
  }
  for (const [from, exits] of out) if (exits.length === 0) out.delete(from)
  return out
}
