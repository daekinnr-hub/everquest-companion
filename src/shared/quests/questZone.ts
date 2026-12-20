// shared/quests/questZone.ts — where a graph node physically happens (pure).
//
// The step's own zone; else the NPC's main zone; else, for an item, a drop (or ground spawn) that sits in
// one zone only, or a vendor in a zone the graph already visits (or the only vendor zone).
//
// ONE NAME PER ZONE: every zone goes through the app's zone table (`zoneEntryFor`, shared/zones.ts) to
// its display name, so "Plane of Air" and "Plane of Sky", or "East Karana" and "The Eastern Plains of
// Karana", are one bubble. A step zone the table does not know gives way to the NPC's zone when that
// one resolves.
//
// SEVERAL ZONES (owner, 2026-12-16: in Blackburrow, the overlay's This zone hid "Loot Gnoll Pup Scalp", the wiki's zone
// for the pup being "Various"). `zone` stays the ONE zone a bubble or a group header names; beside it:
//   `zones`       every zone the step can be done in as it is worded: its mob's, its vendor's, or (no source named)
//                 every zone the item's data gives
//   `otherZones`  a named source's item also comes from others, in these zones
// A step is "here" in any of them (`questStepZones`). They are the zones the data names (a mob page's `|zone` and the
// zones it is filed under: `QuestItemSourceRow.zones`, `QuestNpcInfo.zones`); a spelling that is no place ("Various",
// "Commonlands") gives way to them, and stays as written where there are none. Never a guess. Zones of a later
// expansion are left out while an open one is known.

import { eraVerdict } from '../planner/era'
import { ZONES, zoneEntryFromCatalog, zoneIsPlace, zoneKey } from '../zones'
import { questConfirmedDrops } from './questDropWitness'
import type { QuestGraphNode, QuestNodeHow } from './questGraphTypes'
import { questZoneList, type QuestZoneNames } from './questZoneWords'
import type { QuestItemInfo, QuestItemSourceKind, QuestItemSourceRow, QuestNpcIndex } from './types'
import { questRankRows, questRowOutOfEra } from './questSourceEra'

/** Where an item is got. `zone` with its source (`from`) when the step can name one; else only `zones`. */
export interface ZonePick extends QuestZoneNames {
  how?: QuestNodeHow
  from?: string
  /** zones of the item's other sources */
  otherZones?: string[]
}

const NPC_KINDS = new Set(['hand', 'kill', 'talk', 'combine', 'other'])

/** A zone's one display name (the app's zone table), or the name as written when the table lacks it. */
export function zoneDisplay(zone: string): string
export function zoneDisplay(zone: string | undefined): string | undefined
export function zoneDisplay(zone: string | undefined): string | undefined {
  return zone === undefined ? undefined : (zoneEntryFromCatalog(zone)?.name ?? zone)
}

/** Every place these spellings name, each once by its display name; a later expansion's left out while an open one is known. */
export function questKnownZones(stated: readonly string[] | undefined): string[] {
  const named = [...new Set((stated ?? []).filter(zoneIsPlace).map((z) => zoneDisplay(z)))]
  if (named.length < 2) return named
  const open = named.filter((z) => eraVerdict([z]) !== 'out-of-era')
  return open.length > 0 ? open : named
}

/** Does a spelling that is no place say more than the zones known for it: "Various" with one known, or a cell naming
 *  another zone beside it ("Greater Faydark. Lesser Faydark")? Then the words say "and more". */
function saysMore(stated: string, known: readonly string[]): boolean {
  if (/^various\b/i.test(stated)) return known.length === 1
  const rest = known.reduce((s, z) => s.replace(zoneKey(z), ' '), zoneKey(stated))
  return rest !== zoneKey(stated) && ZONES.some((z) => rest.includes(zoneKey(z.name)))
}

/** `main` (the first when absent) with the rest beside it, as a node or a row carries them. */
function zoneNames(zones: readonly string[], more = false, main: string | undefined = zones[0]): QuestZoneNames {
  if (zones.length === 0) return {}
  const list = [...new Set([...(main === undefined ? [] : [main]), ...zones])]
  return { ...(main === undefined ? {} : { zone: main }), ...(list.length > 1 || more || main === undefined ? { zones: list } : {}), ...(more ? { zonesMore: true as const } : {}) }
}

/** Where a source row's mob, vendor or spot is: every zone known, else the row's own words. */
export function questSourceZones(r: Pick<QuestItemSourceRow, 'zone' | 'zones'>): QuestZoneNames {
  const known = questKnownZones([...(r.zone === undefined ? [] : [r.zone]), ...(r.zones ?? [])])
  if (known.length === 0) return r.zone === undefined ? {} : { zone: zoneDisplay(r.zone) }
  return zoneNames(known, r.zone !== undefined && !zoneIsPlace(r.zone) && saysMore(r.zone, known))
}

/** Where an NPC lives: every zone known, else its page's first words for it. */
export function npcZones(npc: string | undefined, npcs: QuestNpcIndex): QuestZoneNames {
  const stated = npc === undefined ? undefined : npcs[npc]?.zones
  const known = questKnownZones(stated)
  return known.length === 0 ? zoneNames((stated ?? []).slice(0, 1)) : zoneNames(known, (stated ?? []).some((z) => !zoneIsPlace(z) && saysMore(z, known)))
}

export function npcZone(npc: string | undefined, npcs: QuestNpcIndex): string | undefined {
  return npcZones(npc, npcs).zone
}

/** A step's zones, NPC's included when it names none: what "here", the hops and a place line read. */
export function questStepPlace(n: Pick<QuestGraphNode, 'zone' | 'zones' | 'zonesMore' | 'npc'>, npcs: QuestNpcIndex): QuestZoneNames {
  return n.zone === undefined && n.zones === undefined ? npcZones(n.npc, npcs) : n
}

/** Every zone a step can be done in, its own source's first. */
export function questStepZones(n: Pick<QuestGraphNode, 'zone' | 'zones' | 'otherZones' | 'npc'>, npcs: QuestNpcIndex): string[] {
  return [...new Set([...questZoneList(questStepPlace(n, npcs)), ...(n.otherZones ?? [])])]
}

/** The places a step's named source gives: its NPC's, or for an item step the mob or vendor the page names (its row in
 *  the item's data, else its mob page). Only places the zone table knows. */
function sourcePlace(n: QuestGraphNode, items: Record<string, QuestItemInfo>, npcs: QuestNpcIndex): QuestZoneNames {
  const known = (z: QuestZoneNames): QuestZoneNames | undefined => (questZoneList(z).some(zoneIsPlace) ? z : undefined)
  if (NPC_KINDS.has(n.kind)) return known(npcZones(n.npc, npcs)) ?? {}
  if (n.kind !== 'item' || n.from === undefined) return {}
  const row = n.item === undefined ? undefined : items[n.item]?.sources.find((r) => r.from === n.from && !questRowOutOfEra(r))
  return known(row === undefined ? {} : questSourceZones(row)) ?? known(npcZones(n.from, npcs)) ?? {}
}

/** A node's own zones: the step's, unified; its source's instead when the step's is no place ("Qeynos") and the source's is. */
function ownPlace(n: QuestGraphNode, items: Record<string, QuestItemInfo>, npcs: QuestNpcIndex): QuestZoneNames {
  if (n.zone && zoneIsPlace(n.zone)) return { zone: zoneDisplay(n.zone) }
  const source = sourcePlace(n, items, npcs)
  if (source.zone !== undefined) return source
  if (n.zone) return { zone: n.zone }
  return NPC_KINDS.has(n.kind) ? npcZones(n.npc, npcs) : {}
}

function rowsOf(info: QuestItemInfo, kind: QuestItemSourceKind): QuestItemSourceRow[] {
  return questRankRows(info.sources.filter((s) => s.kind === kind && !questRowOutOfEra(s)))
}

/** Every row of the kind is listed (the capped rows are the whole story). */
const complete = (info: QuestItemInfo, kind: QuestItemSourceKind, rows: QuestItemSourceRow[]): boolean =>
  (info.counts?.[kind] ?? rows.length) <= rows.length

/** The rows of a kind a step may be sent to: for a drop, the confirmed droppers while there is one (both witnesses name
 *  them; a one-sided one never is the step's then, questDropWitness.ts). */
const stepRows = (info: QuestItemInfo, kind: QuestItemSourceKind): QuestItemSourceRow[] => (kind === 'dropped' ? questConfirmedDrops(info) : undefined) ?? rowsOf(info, kind)

/** The source every row of a kind agrees with on the zone: the first, with every zone it is in (one the quest already
 *  visits first). */
function singleZone(info: QuestItemInfo, kind: QuestItemSourceKind, visited: ReadonlySet<string>): ZonePick | undefined {
  const rows = stepRows(info, kind)
  const zones = new Set(rows.map((r) => questSourceZones(r).zone))
  const whole = complete(info, kind, kind === 'dropped' && questConfirmedDrops(info) !== undefined ? info.sources.filter((r) => r.kind === kind) : rows)
  if (rows.length === 0 || zones.size !== 1 || !whole) return undefined
  return placedAt(rows[0], visited, 'Loot')
}

/** A row as the step's own source; undefined when it says no zone. */
function placedAt(r: QuestItemSourceRow, visited: ReadonlySet<string>, how: QuestNodeHow): ZonePick | undefined {
  const at = questSourceZones(r)
  if (at.zone === undefined) return undefined
  const zones = questZoneList(at)
  return { ...zoneNames(zones, at.zonesMore === true, zones.find((z) => visited.has(z)) ?? at.zone), how, from: r.from }
}

function vendorZone(info: QuestItemInfo, visited: ReadonlySet<string>): ZonePick | undefined {
  const rows = rowsOf(info, 'purchased')
  const zones = [...new Set(rows.flatMap((r) => questZoneList(questSourceZones(r))))]
  const met = zones.find((z) => visited.has(z))
  const row = met === undefined ? rows.find((r) => questSourceZones(r).zone !== undefined) : rows.find((r) => questZoneList(questSourceZones(r)).includes(met))
  // no vendor in a zone the quest visits: the one there is, or the first of those that share one zone
  const alone = zones.length === 1 || rows.length === 1
  return row === undefined || (met === undefined && !(alone && complete(info, 'purchased', rows))) ? undefined : placedAt(row, visited, 'Buy')
}

const PLACED_KINDS: readonly QuestItemSourceKind[] = ['dropped', 'purchased', 'foraged', 'groundSpawn']

/** The sources a step for the item may use today, every kind that has a place. */
const placedRows = (info: QuestItemInfo): QuestItemSourceRow[] => PLACED_KINDS.flatMap((kind) => stepRows(info, kind))

/** An item's zone by its sources (the mockup's rule): its one source's, with the zones of any others beside it; with no
 *  one source to name, every zone its sources are in. */
export function itemZone(info: QuestItemInfo | undefined, visited: ReadonlySet<string>): ZonePick | undefined {
  if (!info) return undefined
  const rows = placedRows(info)
  const all = questKnownZones(rows.flatMap((r) => questZoneList(questSourceZones(r))))
  const pick = singleZone(info, 'dropped', visited) ?? singleZone(info, 'groundSpawn', visited) ?? vendorZone(info, visited)
  if (pick !== undefined) {
    const others = all.filter((z) => !questZoneList(pick).includes(z))
    return others.length === 0 ? pick : { ...pick, otherZones: others }
  }
  if (all.length === 0) return undefined
  const more = PLACED_KINDS.some((kind) => !complete(info, kind, info.sources.filter((r) => r.kind === kind))) || rows.some((r) => !questZoneList(questSourceZones(r)).some(zoneIsPlace) || questSourceZones(r).zonesMore === true)
  return all.length === 1 && !more ? { zone: all[0] } : { zones: all, ...(more ? { zonesMore: true as const } : {}) }
}

/** "drops from A gnoll pup", "sold by Klan Smith and 2 more" ("and others" when the data leaves some out), "foraged": how the item is got in `zone`, when the step
 *  names no source that is there; undefined when it does, or the data knows none. */
export function itemZoneSource(n: Pick<QuestGraphNode, 'kind' | 'item' | 'from'>, zone: string, items: Record<string, QuestItemInfo>): string | undefined {
  const info = n.kind === 'item' && n.item !== undefined ? items[n.item] : undefined
  if (info === undefined) return undefined
  const there = placedRows(info).filter((r) => questZoneList(questSourceZones(r)).includes(zone))
  if (there.length === 0 || (n.from !== undefined && there.some((r) => r.from === n.from))) return undefined
  const [first] = there
  if (first.kind === 'foraged') return 'foraged'
  if (first.kind === 'groundSpawn') return 'found on the ground'
  const rows = there.filter((r) => r.kind === first.kind)
  const whole = complete(info, first.kind, info.sources.filter((r) => r.kind === first.kind))
  return `${first.kind === 'purchased' ? 'sold by' : 'drops from'} ${whoWords(rows, whole)}`
}

/** "A gnoll pup", "Klan Smith and 2 more", "A bat and others". */
function whoWords(rows: readonly QuestItemSourceRow[], whole: boolean): string {
  const names = [...new Set(rows.map((r) => r.from ?? 'a source with no name'))]
  if (!whole) return `${names[0]} and others`
  return names.length > 1 ? `${names[0]} and ${String(names.length - 1)} more` : names[0]
}

/** Writes a place on a node. */
function place(n: QuestGraphNode, at: QuestZoneNames & { otherZones?: string[] }): void {
  n.zone = at.zone
  if (at.zones !== undefined) n.zones = at.zones
  if (at.zonesMore === true) n.zonesMore = true
  if (at.otherZones !== undefined) n.otherZones = at.otherZones
}

/** Fills `zone` (and `zones`, `otherZones`) / `how` / `from` on every node that has none from its step. */
export function assignZones(
  nodes: readonly QuestGraphNode[],
  items: Record<string, QuestItemInfo>,
  npcs: QuestNpcIndex
): void {
  const bare = new Set(nodes.filter((n) => !n.zone))
  for (const n of nodes) place(n, ownPlace(n, items, npcs))
  const visited = new Set(nodes.flatMap((n) => (NPC_KINDS.has(n.kind) && n.zone ? [n.zone] : [])))
  for (const n of nodes) {
    if (n.kind !== 'item' || !n.item || !bare.has(n)) continue
    const pick = itemZone(items[n.item], visited)
    if (!pick) continue
    // a step that names its source is there, whoever else has the item
    if (!n.zone) place(n, pick)
    n.how ??= pick.how
    n.from ??= pick.from
  }
}
