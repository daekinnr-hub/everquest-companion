// shared/quests/questKillSources.ts — WHO DROPS A KILL'S ITEM (owner 2026-12-06, via the coordinator: "the wiki guide
// sometimes only lists a few mobs that you can get an item from, it could be you can get that item from MANY", the
// Torn Page of Mastery Earth; then "we don't want to see 500 ways to get an item in that little node or the side panel
// though right?"). Pure.
//
// A kill node yielding one item (a split item node, or any one-item kill) names the mobs that drop it: the step's own
// NPC first, then the item's other droppers the page's line names, then the rest of the item's drop rows (the pack's
// item record: a handful of rows, `counts` the real total), those in the step's zone first, then the closest level.
// THE NODE says the step's NPC and "+N more" (`more` over `total`); THE SIDE PANEL and THE HOVER list at most
// `QUEST_SOURCES_MAX`, then "+N more sources" on the item's card, which lists them all (no second list).

import type { QuestGraphNode } from './questGraphTypes'
import { questListedDrops, questOneSided, questWitnessNote } from './questDropWitness'
import { npcZones, questSourceZones, zoneDisplay } from './questZone'
import { questZoneList, questZonesShort, type QuestZoneNames } from './questZoneWords'
import type { QuestItemIndex, QuestItemInfo, QuestItemSourceRow, QuestLoc, QuestNpcIndex } from './types'
import { questRowOutOfEra } from './questSourceEra'

/** Most droppers a side panel or a hover lists. */
export const QUEST_SOURCES_MAX = 5

export interface QuestDropSource extends QuestZoneNames {
  name: string
  level?: string
  /** where the source stands, as the item's data states it (a merchant's `|soldby` row) */
  loc?: QuestLoc
  /** the step's NPC, or a mob its line names */
  named: boolean
  /** a dropper only one wiki page names (questDropWitness.ts): listed, marked, after the confirmed ones */
  witness?: QuestItemSourceRow['witness']
}

export interface QuestKillSources {
  /** at most `QUEST_SOURCES_MAX`, the page's own first */
  shown: QuestDropSource[]
  /** every dropper the data counts (the step's NPC included) */
  total: number
}

const lower = (s: string): string => s.toLowerCase()

/** The mobs a kill can be done on, when they are few enough to name: every one of them, else the step's own. */
export function questKillWhom(n: Pick<QuestGraphNode, 'npc' | 'sources'>): string[] {
  const s = n.sources
  if (s !== undefined && s.total <= 3 && s.shown.length === s.total) return s.shown.map((x) => x.name)
  return n.npc === undefined ? [] : [n.npc]
}

/** A level text's middle ("17-19" 18, "26" 26, "17 (Entrance), 24 (Interior)" 17); NaN when it has no number. */
export function levelMid(text: string | undefined): number {
  const m = /(\d+)\s*(?:-\s*(\d+))?/.exec(text ?? '')
  if (m === null) return NaN
  return m[2] === undefined ? Number(m[1]) : (Number(m[1]) + Number(m[2])) / 2
}

/** The order the other droppers fill the list in: one-sided droppers last (questDropWitness.ts), the step's zone first,
 *  then the closest level, then by name. */
function nearest(zone: string | undefined, level: number): (a: QuestDropSource, b: QuestDropSource) => number {
  const away = (s: QuestDropSource): number => {
    const d = Math.abs(levelMid(s.level) - level)
    return Number.isNaN(d) ? Infinity : d
  }
  const here = (s: QuestDropSource): number => (zone !== undefined && questZoneList(s).includes(zone) ? 0 : 1)
  const doubt = (s: QuestDropSource): number => (questOneSided(s) ? 1 : 0)
  return (a, b) => doubt(a) - doubt(b) || here(a) - here(b) || away(a) - away(b) || a.name.localeCompare(b.name)
}

type KillNode = Pick<QuestGraphNode, 'kind' | 'item' | 'yields' | 'npc' | 'zone' | 'text'>

/** The item's drop rows as droppers, each marked when it is the step's NPC or a mob the step's line names. */
function rowSources(n: KillNode, rows: readonly QuestItemSourceRow[]): QuestDropSource[] {
  const said = lower(n.text ?? '')
  const npc = lower(n.npc ?? '')
  return rows.map((r) => {
    const name = r.from ?? ''
    return {
      name,
      ...questSourceZones(r),
      ...(r.level === undefined ? {} : { level: r.level }),
      ...(r.loc === undefined ? {} : { loc: r.loc }),
      ...(questOneSided(r) ? { witness: r.witness } : {}),
      named: lower(name) === npc || said.includes(lower(name))
    }
  })
}

/** The page's own first (the step's NPC, then the mobs its line names, in its order), then the nearest of the rest. */
function ordered(n: KillNode, all: readonly QuestDropSource[], own: readonly QuestDropSource[], npcs: QuestNpcIndex): QuestDropSource[] {
  const said = lower(n.text ?? '')
  const first = all.find((s) => lower(s.name) === lower(n.npc ?? ''))
  const level = levelMid(first?.level ?? (n.npc === undefined ? undefined : npcs[n.npc]?.level))
  const named = all.filter((s) => s.named && s !== first).sort((a, b) => said.indexOf(lower(a.name)) - said.indexOf(lower(b.name)))
  const rest = all.filter((s) => !s.named).sort(nearest(zoneDisplay(n.zone) ?? first?.zone, level))
  return [...own, ...(first === undefined ? [] : [first]), ...named, ...rest]
}

/**
 * The droppers of a one-item kill node's item, or undefined when the data knows no one but the step's NPC (nothing to
 * add). The step's line (`text`) names the page's own droppers: they come first.
 */
export function questKillSources(n: KillNode, items: QuestItemIndex, npcs: QuestNpcIndex): QuestKillSources | undefined {
  const info = n.kind === 'kill' && n.item !== undefined && (n.yields?.length ?? 0) <= 1 ? items[n.item] : undefined
  if (info === undefined) return undefined
  const rows = questListedDrops(info).filter((s) => s.from !== undefined)
  const all = rowSources(n, rows)
  const own = n.npc !== undefined && !all.some((s) => lower(s.name) === lower(n.npc ?? '')) ? [stepNpc(n.npc, n.zone, npcs)] : []
  const total = Math.max(info.counts?.dropped ?? 0, rows.length) + own.length
  if (total <= 1) return undefined
  return { shown: ordered(n, all, own, npcs).slice(0, QUEST_SOURCES_MAX), total }
}

/** A quest's box whose reward a mob drops too: the other way to the item the step takes (owner 2026-12-16: the Red Sash of
 *  Order is the Monk Sash Quests', and Ran`Un drops it). Undefined when only quests give it. */
export function questDropsToo(n: Pick<QuestGraphNode, 'item'>, items: QuestItemIndex): QuestKillSources | undefined {
  return questGetSources({ kind: 'item', item: n.item, how: 'Loot' }, items)?.sources
}

function stepNpc(npc: string, zone: string | undefined, npcs: QuestNpcIndex): QuestDropSource {
  const info = npcs[npc]
  return { name: npc, ...(info?.zones === undefined ? questSourceZones({ zone }) : npcZones(npc, npcs)), ...(info?.level === undefined ? {} : { level: info.level }), named: true }
}

/** "+7 more": the droppers past the step's NPC, for the node's kind line. */
export function questSourcesMore(s: QuestKillSources | undefined): string {
  return s === undefined || s.total <= 1 ? '' : ` · ${String(s.total - 1)} more`
}

/** "+3 more sources": past the panel's and the hover's list (the item's card lists them all). */
export function questSourcesRest(s: QuestKillSources): number {
  return Math.max(0, s.total - s.shown.length)
}

/** One dropper as the hover and the panel say it: "A Magician (Najena, L17-19)", "a thorny succulent (The Overthere,
 *  listed only on the item page)". */
export function questSourceWords(s: QuestDropSource): string {
  const where = [questZonesShort(s), s.level === undefined ? undefined : 'L' + s.level, questWitnessNote(s)].filter((x) => x !== undefined && x !== '')
  return where.length === 0 ? s.name : `${s.name} (${where.join(', ')})`
}

/** The hover's line: "Drops from: A Magician (Najena, L17), ... and 3 more". */
export function questSourcesLine(s: QuestKillSources | undefined): string | undefined {
  if (s === undefined) return undefined
  const rest = questSourcesRest(s)
  return 'Drops from: ' + s.shown.map(questSourceWords).join('; ') + (rest > 0 ? ` and ${String(rest)} more` : '')
}

type GetNode = Pick<QuestGraphNode, 'kind' | 'item' | 'how' | 'from' | 'zone' | 'text' | 'npc'>

/** A get step's kind of source: the step's own `how`, else the item's first row's; only a buy or a drop has a list. */
function getKind(n: GetNode, info: QuestItemInfo): 'purchased' | 'dropped' | undefined {
  const kind = n.how === 'Buy' ? 'purchased' : n.how === 'Loot' ? 'dropped' : info.sources[0]?.kind
  return kind === 'purchased' || kind === 'dropped' ? kind : undefined
}

/**
 * A get step's sources for the side panel (owner, 2026-12-06, on "BUY / Keg of Vox Tail Ale": "why do we not list
 * anywhere to get it, not even one place?"): who sells it ("Sold by") or drops it ("Dropped by"), the step's own source
 * first, then the nearest of the item's rows, each with its zone and loc, capped as the Kill section is. From the quest
 * page's own source and else the item's data (questItems.json). Undefined for a step that is not a buy or a drop, or
 * when the data names no one.
 */
export function questGetSources(n: GetNode, items: QuestItemIndex): { title: 'Sold by' | 'Dropped by'; sources: QuestKillSources } | undefined {
  const info = n.kind === 'item' && n.item !== undefined ? items[n.item] : undefined
  const kind = info === undefined ? undefined : getKind(n, info)
  if (info === undefined || kind === undefined) return undefined
  const rows = (kind === 'dropped' ? questListedDrops(info) : info.sources.filter((s) => s.kind === kind && !questRowOutOfEra(s))).filter((s) => s.from !== undefined)
  if (rows.length === 0) return undefined
  const shown = ownFirst(n, rowSources({ kind: 'kill', ...(n.from === undefined ? {} : { npc: n.from }) }, rows)).slice(0, QUEST_SOURCES_MAX)
  return { title: kind === 'purchased' ? 'Sold by' : 'Dropped by', sources: { shown, total: Math.max(info.counts?.[kind] ?? 0, rows.length) } }
}

/** The step's own source first, then the nearest of the rest (its zone, then the closest level). */
function ownFirst(n: GetNode, all: readonly QuestDropSource[]): QuestDropSource[] {
  const from = lower(n.from ?? '')
  const first = all.find((s) => lower(s.name) === from)
  const rest = all.filter((s) => s !== first).sort(nearest(zoneDisplay(n.zone) ?? first?.zone, levelMid(first?.level)))
  return first === undefined ? rest : [first, ...rest]
}
