// shared/quests/questWay.ts — where a quest step happens, as a spot a `/waypoint` can be copied to
// (owner, 2026-12-03: "i need a little map icon to click and copy the /way x,y,z for npc/turnin/steps
// etc in the overlay"; then "if it lists an NPC to turn in, we know that, i hope it uses that right?").
// Pure.
//
// NOTHING HERE IS INVENTED. A step's spot is one the quest data states, or the player's own log, in
// this order:
//   1. step     the page's own position for that step (`QuestStep.loc`; 13 steps state one, 2026-12-03);
//               a step to one of two NPCs of one name takes the spot its own words state ("Loc -1609, -2679");
//   2. giver    the quest's giver, at the position the quest page states for it (`giverLoc`), the one
//               the tab's "Start here" card shows first (questPageView.ts `questStart`);
//   3. npc      the NPC (or the mob to kill, or the mob or vendor an item comes from) at its mob page's
//               first spawn spot (questNpcs.json `loc`: mobs.json's `loc[0]`, the spot the Zone & loot
//               overlay copies too);
//   4. spawner  a mob with no spot of its own that a step of the same quest SAYS another NPC spawns
//               ("Hand Miragul's Phylactery to the Lich of Miragul to spawn Miragul"): that NPC's spot,
//               named as such (`via`). 42 steps of the data say "spawn(s) <name>" (2026-12-03); the
//               parser is questSpawn.ts's, the one the graph's spawn edges read;
//   5. source   an item's own source row (questItems.json): the mob or vendor the graph took the item
//               from, else the one source in the node's zone that states a spot (a ground spawn);
//   6. log      the player's own `/loc` beside that NPC in that zone, from a con or a hail (the gaps
//               module's `mobLocs`, gaps_locs.rs): the Plane of Sky NPCs the wiki gives no spot. Only
//               the same zone, and the first spot the log kept. The points carry no time.
// A faction gate, a coin, a sub-quest and a step whose target has no spot anywhere get none, and the
// overlay then draws no icon. A mob-page spot is offered only in the NPC's MAIN zone (its first): a
// page listing several zones gives one spot list, and a spot from another zone would lead nowhere.
//
// THE ORDER IS /loc's: `y` is /loc's first number (north/south), `x` its second (types.ts `QuestLoc`),
// the order features/maps/waypoint.ts writes. The overlay turns it into the line through that file.

import { mobKey } from '../mobKey'
import type { QuestEntry } from '../types'
import { zoneShortName } from '../zones'
import type { QuestGraph, QuestGraphNode } from './questGraphTypes'
import type { QuestOverlayRow } from './questOverlay'
import { questGivers } from './questPageView'
import { questNpcQualifier } from './questNpcQualifier'
import { questSameNpc, questSpawnSays } from './questSpawn'
import { questStepPlace, zoneDisplay } from './questZone'
import type { QuestDetailIndex, QuestItemIndex, QuestLoc, QuestNpcIndex } from './types'
import { questRowOutOfEra } from './questSourceEra'

/** Which of the six sources gave the spot (see the header). */
export type QuestWayFrom = 'step' | 'giver' | 'npc' | 'spawner' | 'source' | 'log'

/** A step's spot: whom it is at, its /loc numbers (z only when known), and where it came from. */
export interface QuestWay {
  /** the NPC, mob or vendor the spot is for (the item for a ground spawn) */
  who: string
  /** /loc's first number (north/south) */
  y: number
  /** /loc's second number (west/east) */
  x: number
  z?: number
  from: QuestWayFrom
  /** `spawner`: the NPC whose spot it is, the one a step says spawns `who` */
  via?: string
}

export interface QuestWayData {
  details: QuestDetailIndex
  items: QuestItemIndex
  npcs: QuestNpcIndex
  byPage: ReadonlyMap<string, QuestEntry>
}

/** The gaps module's `mobLocs` (shared/gaps.ts): where a con or a hail beside a /loc placed each mob. */
export type QuestMobLocs = readonly { mob: string; zone: string; points: readonly (readonly number[])[] }[]

/** Node kinds whose target is an NPC (questZone.ts's NPC kinds). */
const NPC_KINDS = new Set(['hand', 'kill', 'talk', 'combine', 'other'])

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

function wayOf(who: string | undefined, loc: QuestLoc | undefined, from: QuestWayFrom): QuestWay | undefined {
  if (who === undefined || who === '' || loc === undefined || !isNum(loc.y) || !isNum(loc.x)) return undefined
  return { who, y: loc.y, x: loc.x, ...(isNum(loc.z) ? { z: loc.z } : {}), from }
}

/** "Loc -1609, -2679" in a step's own words: the one spot they state, else none. */
const TEXT_LOC = /\bloc\.?\s*:?\s*\(?\s*([+-]?\d+(?:\.\d+)?)\s*,\s*([+-]?\d+(?:\.\d+)?)/gi
function textLoc(text: string): QuestLoc | undefined {
  const spots = new Set([...text.matchAll(TEXT_LOC)].map((m) => `${String(Number(m[1]))},${String(Number(m[2]))}`))
  if (spots.size !== 1) return undefined
  const [y, x] = [...spots][0].split(',').map(Number)
  return { y, x }
}

/** The step's own stated position. A step to one of two NPCs of one name (Monk Epic's mad and sane Kaiaren,
 *  questNpcQualifier.ts) with no `loc` takes the one its own words state: the one NPC record's spot is the other's at
 *  best (2026-12-18: the AI review states no `loc`, and the hut's spot came back on the mad hand-in at the ruins). */
function stepLoc(n: QuestGraphNode, d: QuestWayData): QuestLoc | undefined {
  if (n.step === undefined) return undefined
  const s = d.details[n.step.page]?.steps?.find((x) => x.id === n.step?.id)
  if (s === undefined || s.loc !== undefined) return s?.loc
  return questNpcQualifier(d.details, n.step.page, s.id) === undefined ? undefined : textLoc(s.text)
}

/** The giver's stated position, when the node's NPC is the first giver of a quest the node is its own step of. */
function giverLoc(npc: string, n: QuestGraphNode, d: QuestWayData): QuestLoc | undefined {
  for (const page of n.own) {
    const loc = d.details[page]?.giverLoc
    const q = d.byPage.get(page)
    if (loc !== undefined && q !== undefined && questGivers(q)[0] === npc) return loc
  }
  return undefined
}

/** The NPC's mob-page spot, only when `zone` is unknown or is the NPC's main zone. */
function npcLoc(npc: string, zone: string | undefined, d: QuestWayData): QuestLoc | undefined {
  const info = d.npcs[npc]
  if (info?.loc === undefined) return undefined
  const main = info.zones?.[0]
  if (zone !== undefined && main !== undefined && zoneDisplay(main) !== zoneDisplay(zone)) return undefined
  return info.loc
}

/** The NPC a step of the node's quests says spawns `name` ("... to spawn Miragul"), when that NPC has a spot
 *  (the parser is questSpawn.ts's, the one the graph's spawn rule reads). */
function spawnerWay(name: string, zone: string | undefined, n: QuestGraphNode, d: QuestWayData): QuestWay | undefined {
  for (const page of new Set([...n.own, ...n.qs])) {
    for (const s of d.details[page]?.steps ?? []) {
      if (s.npc === undefined || questSameNpc(s.npc, name) || !questSpawnSays(s.text, name)) continue
      const way = wayOf(name, npcLoc(s.npc, zone, d), 'spawner')
      if (way !== undefined) return { ...way, via: s.npc }
    }
  }
  return undefined
}

/** An NPC's spot from the data: its mob page, else the NPC a step says spawns it. */
function npcWay(name: string, zone: string | undefined, n: QuestGraphNode, d: QuestWayData): QuestWay | undefined {
  return wayOf(name, npcLoc(name, zone, d), 'npc') ?? spawnerWay(name, zone, n, d)
}

/** An item node's spot: its mob or vendor, else that source's own row, else the one stated source in its zone. */
function itemWay(n: QuestGraphNode, zone: string | undefined, d: QuestWayData): QuestWay | undefined {
  const from = n.from
  const byNpc = from === undefined ? undefined : npcWay(from, zone, n, d)
  if (byNpc !== undefined) return byNpc
  const rows = (n.item === undefined ? undefined : d.items[n.item])?.sources ?? []
  const stated = rows.filter((r) => !questRowOutOfEra(r) && r.loc !== undefined && (zone === undefined || r.zone === undefined || zoneDisplay(r.zone) === zoneDisplay(zone)))
  const row = from !== undefined ? stated.find((r) => r.from === from) : stated.length === 1 ? stated[0] : undefined
  return row === undefined ? undefined : wayOf(row.from ?? n.item, row.loc, 'source')
}

/** Whom the step is at, for a spot from the log: the NPC of an NPC step, the mob or vendor of an item. */
export function questNodeTarget(n: QuestGraphNode): string | undefined {
  if (n.kind === 'item') return n.from
  return NPC_KINDS.has(n.kind) ? n.npc : undefined
}

/**
 * Where a graph node happens by the quest data, or undefined when it states no spot (see the header;
 * the log is `questLogWay`'s). `zone` is the node's zone as the overlay shows it (the step's, else its
 * NPC's main zone).
 */
export function questNodeWay(n: QuestGraphNode, d: QuestWayData, zone: string | undefined = n.zone): QuestWay | undefined {
  if (n.kind === 'gate' || n.kind === 'coin' || n.kind === 'quest') return undefined
  const own = wayOf(n.npc ?? n.from ?? n.item, stepLoc(n, d), 'step')
  if (own !== undefined) return own
  if (n.kind === 'item') return itemWay(n, zone, d)
  if (!NPC_KINDS.has(n.kind) || n.npc === undefined) return undefined
  return wayOf(n.npc, giverLoc(n.npc, n, d), 'giver') ?? npcWay(n.npc, zone, n, d)
}

/** The player's own /loc beside `who` in `zone` (the first spot the log kept), or undefined. Same zone only. */
export function questLogWay(who: string, zone: string | undefined, mobLocs: QuestMobLocs | undefined): QuestWay | undefined {
  const stem = zoneShortName(zone)
  if (mobLocs === undefined || stem === null) return undefined
  const key = mobKey(who)
  const point = mobLocs.find((m) => mobKey(m.mob) === key && zoneShortName(m.zone) === stem)?.points.find((p) => p.length >= 2 && isNum(p[0]) && isNum(p[1]))
  if (point === undefined) return undefined
  return { who, y: point[0], x: point[1], ...(isNum(point[2]) ? { z: point[2] } : {}), from: 'log' }
}

/** A step of several zones: a spot the quest page states is in the step's main zone, and the row says the nearest. */
function inAnotherZone(n: QuestGraphNode, way: QuestWay, r: QuestOverlayRow, d: QuestWayData): boolean {
  return r.zones !== undefined && (way.from === 'step' || way.from === 'giver') && r.zone !== questStepPlace(n, d.npcs).zone
}

/** The overlay rows with `way` set from the quest data (the publisher's pass after the hops). */
export function withQuestOverlayWays(rows: readonly QuestOverlayRow[], graph: QuestGraph, d: QuestWayData): QuestOverlayRow[] {
  return rows.map(({ way: _drop, ...r }) => {
    const n = graph.byKey.get(r.key)
    const way = n === undefined ? undefined : questNodeWay(n, d, r.zone)
    return way === undefined || (n !== undefined && inAnotherZone(n, way, r, d)) ? r : { ...r, way }
  })
}

/** A row the data gives no spot whose NPC the log might have placed: a target and a zone, no `way`. */
export function questRowWantsLog(r: QuestOverlayRow, graph: QuestGraph): boolean {
  const n = graph.byKey.get(r.key)
  return r.way === undefined && r.zone !== undefined && n !== undefined && questNodeTarget(n) !== undefined
}

/** The rows the data gave no spot, with the player's own /loc beside their NPC where the log has one. */
export function withQuestOverlayLogWays(rows: QuestOverlayRow[], graph: QuestGraph, mobLocs: QuestMobLocs | undefined): QuestOverlayRow[] {
  if (mobLocs === undefined || mobLocs.length === 0) return rows
  let changed = false
  const out = rows.map((r) => {
    const n = graph.byKey.get(r.key)
    const who = n === undefined || !questRowWantsLog(r, graph) ? undefined : questNodeTarget(n)
    const way = who === undefined ? undefined : questLogWay(who, r.zone, mobLocs)
    if (way === undefined) return r
    changed = true
    return { ...r, way }
  })
  return changed ? out : rows
}
