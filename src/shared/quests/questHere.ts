// shared/quests/questHere.ts — "Zone I'm in" on the Quests tab's list (owner, relayed 2026-12-02: "you
// can add a 'zone I'm in' to the app's Quests tab"; then: a quest matches if SOMETHING it requires is in
// the current zone). Pure. A quest has something in a zone when:
//   starts  its start zone is there, or its giver's home zone is
//   steps   a step's zone is there, or a step names no zone (or no place: "Qeynos") and its NPC (handed to,
//           spoken to, killed) lives there
//   npcs    an NPC the page relates to the quest lives there (beyond those its steps already counted)
//   items   an item it needs (a step's needs and hand-ins, the quest's required items) drops, is sold,
//           spawns or is foraged there (an in-era source row, in every zone its mob has: questZone.ts)
// Zone identity is the zone table's (`zoneEntryFor`), so an alias and the full name are one zone; a name
// the table does not know is compared as written, past case and spaces. The index is built once per data
// load (`questZoneIndex`), so a keystroke or a zone change is a map lookup.

import { zoneEntryFromCatalog, zoneIsPlace } from '../zones'
import type { QuestEntry } from '../types'
import type { QuestDetailIndex, QuestItemIndex, QuestNpcIndex, QuestStep } from './types'
import { questRowOutOfEra } from './questSourceEra'
import { questSourceZones } from './questZone'
import { questZoneList } from './questZoneWords'

const identities = new Map<string, string>()

/** One zone, however it is spelled: the zone table's name, else the name folded. */
export function zoneIdentity(zone: string | undefined): string {
  const z = (zone ?? '').trim()
  if (z === '') return ''
  let id = identities.get(z)
  if (id === undefined) identities.set(z, (id = (zoneEntryFromCatalog(z)?.name ?? z).toLowerCase().replace(/\s+/g, ' ')))
  return id
}

export interface QuestHereMatch {
  /** the quest starts there: its start zone, or its giver's home zone */
  starts: boolean
  /** steps there: by the step's zone, or by its NPC's home zone when the step names none */
  steps: number
  /** NPCs the quest relates to that live there, beyond its steps' */
  npcs: number
  /** items it needs that drop, are sold, spawn or are foraged there */
  items: number
}

export interface QuestZoneData {
  quests: readonly QuestEntry[]
  details: QuestDetailIndex
  items: QuestItemIndex
  npcs: QuestNpcIndex
}

/** zone identity -> quest page -> what the quest has in that zone. */
export type QuestZoneIndex = ReadonlyMap<string, ReadonlyMap<string, QuestHereMatch>>

const EMPTY: QuestHereMatch = { starts: false, steps: 0, npcs: 0, items: 0 }

function npcZones(name: string | undefined, npcs: QuestNpcIndex): string[] {
  if (name === undefined) return []
  return (npcs[name]?.zones ?? []).map(zoneIdentity).filter((z) => z !== '')
}

function itemZones(name: string, items: QuestItemIndex): Set<string> {
  const out = new Set<string>()
  for (const s of items[name]?.sources ?? []) if (!questRowOutOfEra(s)) for (const z of questZoneList(questSourceZones(s))) out.add(zoneIdentity(z))
  out.delete('')
  return out
}

const neededItems = (q: QuestEntry, steps: readonly QuestStep[]): Set<string> =>
  new Set([...(q.requiredItems ?? []), ...steps.flatMap((s) => [...(s.needs ?? []), ...(s.gives ?? [])].map((n) => n.item))])

type Bump = (zone: string, patch: (m: QuestHereMatch) => QuestHereMatch) => void

/** A step counts where its zone is, or (none named, or one that is no place) where its NPC lives. */
function stepZones(s: QuestStep, npcs: QuestNpcIndex): Set<string> {
  const home = zoneIsPlace(s.zone) ? [] : npcZones(s.npc, npcs)
  return new Set(home.length > 0 ? home : [zoneIdentity(s.zone)])
}

function addSteps(steps: readonly QuestStep[], d: QuestZoneData, bump: Bump): Set<string> {
  const named = new Set<string>()
  for (const s of steps) {
    if (s.npc !== undefined) named.add(s.npc)
    for (const z of stepZones(s, d.npcs)) bump(z, (m) => ({ ...m, steps: m.steps + 1 }))
  }
  return named
}

function addRelatedNpcs(q: QuestEntry, skip: ReadonlySet<string>, d: QuestZoneData, bump: Bump): void {
  for (const name of q.relatedNpcs ?? []) {
    if (skip.has(name) || name === q.giver) continue
    for (const z of new Set(npcZones(name, d.npcs))) bump(z, (m) => ({ ...m, npcs: m.npcs + 1 }))
  }
}

/** One quest's zones and what it has in each. */
export function questZones(q: QuestEntry, d: QuestZoneData): Map<string, QuestHereMatch> {
  const out = new Map<string, QuestHereMatch>()
  const bump: Bump = (zone, patch) => {
    if (zone !== '') out.set(zone, patch(out.get(zone) ?? EMPTY))
  }
  for (const z of new Set([zoneIdentity(q.startZone), ...npcZones(q.giver, d.npcs)])) bump(z, (m) => ({ ...m, starts: true }))
  const steps = d.details[q.page]?.steps ?? []
  addRelatedNpcs(q, addSteps(steps, d, bump), d, bump)
  for (const item of neededItems(q, steps)) for (const z of itemZones(item, d.items)) bump(z, (m) => ({ ...m, items: m.items + 1 }))
  return out
}

/** The whole catalog by zone: built once per data load. */
export function questZoneIndex(d: QuestZoneData): QuestZoneIndex {
  const out = new Map<string, Map<string, QuestHereMatch>>()
  for (const q of d.quests) {
    for (const [zone, m] of questZones(q, d)) {
      let byPage = out.get(zone)
      if (byPage === undefined) {
        byPage = new Map<string, QuestHereMatch>()
        out.set(zone, byPage)
      }
      byPage.set(q.page, m)
    }
  }
  return out
}

/** The quests with something in `here` (page -> what), or an empty map. */
export function questsHere(index: QuestZoneIndex, here: string): ReadonlyMap<string, QuestHereMatch> {
  return index.get(zoneIdentity(here)) ?? new Map()
}

const n = (k: number, one: string, many: string): string => (k === 0 ? '' : `${String(k)} ${k === 1 ? one : many}`)

/** The row's honest "why": "starts here · 2 steps here · 3 items drop here · 1 NPC here". */
export function questHereWhy(m: QuestHereMatch): string {
  return [m.starts ? 'starts here' : '', n(m.steps, 'step here', 'steps here'), n(m.items, 'item drops or sells here', 'items drop or sell here'), n(m.npcs, 'NPC here', 'NPCs here')].filter((s) => s !== '').join(' · ')
}
