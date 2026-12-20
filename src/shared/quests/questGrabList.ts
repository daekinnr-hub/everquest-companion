// shared/quests/questGrabList.ts - the Grab from bank list as a screen draws it (questGrab.ts builds it): its rows, what
// is ticked off, its copied text, and how the Quest overlay reads it back. Pure, and light: the overlay window loads it.
//
// TICKED OFF. The log prints a take from the Tradeskill Depot (shared/ownedLog.ts moves it, so such a row leaves by
// itself) and nothing for a bank or the Hoard. The player ticks those; the ticks are kept with the export's time and
// end with the next export, and one holds only while the row asks for no more than it was ticked at.

import { HELD_STORAGE_LABEL } from '../outputs/storageSnapshots'
import { IN_COLLECTION } from '../owned'
import type { QuestAwayPlace } from './questAway'

/** One row: an item, the place to take it from, how many. */
export interface QuestGrabRow {
  /** `<place>|<item key>` */
  key: string
  /** the item as the quest spells it (the item link's key) */
  item: string
  /** its real name */
  name: string
  place: QuestAwayPlace
  take: number
  /** "Bank 4, slot 44": the slots that hold them, in slot order; empty where none is known or worth naming */
  slots: string[]
  /** the steps that take it: "Give to Phin Esrinap" */
  for: string[]
  /** the quests those steps are in */
  quests: string[]
  /** a step that takes it is ready once it is on you */
  ready: boolean
}

export interface QuestGrabPlace {
  place: QuestAwayPlace
  /** "Bank", "Dragon's Hoard" */
  label: string
  /** the older export its rows are from, when the newest one does not have the place */
  from?: number
  rows: QuestGrabRow[]
}

export interface QuestGrab {
  places: QuestGrabPlace[]
  /** the export the list is from; its ticks end with the next one */
  at?: number
}

export const NO_GRAB: QuestGrab = { places: [] }

/** The places in the order the list and the choice of copies go. */
export const QUEST_GRAB_PLACES: readonly QuestAwayPlace[] = ['bank', 'sharedBank', 'personalDepot', 'hoard', 'moved', 'keyring', 'collection']

export const questGrabPlaceLabel = (p: QuestAwayPlace): string => (p === 'moved' ? "Probably in the Dragon's Hoard or Tradeskill Depot" : p === 'collection' ? IN_COLLECTION : HELD_STORAGE_LABEL[p])

// ---- ticked off ------------------------------------------------------------------------------

export const QUEST_GRAB_TICKS_KEY = 'eq.quests.grabbed'

/** What was ticked off as fetched: each row's count then, for the export they were ticked against. */
export interface QuestGrabTicks {
  at: number
  took: Record<string, number>
}

export const NO_GRAB_TICKS: QuestGrabTicks = { at: 0, took: {} }

export function parseQuestGrabTicks(raw: string | null): QuestGrabTicks {
  try {
    const o = JSON.parse(raw ?? 'null') as { at?: unknown; took?: unknown } | null
    if (o === null || typeof o !== 'object' || typeof o.at !== 'number' || typeof o.took !== 'object' || o.took === null) return NO_GRAB_TICKS
    return { at: o.at, took: Object.fromEntries(Object.entries(o.took).filter((e): e is [string, number] => typeof e[1] === 'number')) }
  } catch {
    return NO_GRAB_TICKS
  }
}

export const questGrabTicked = (t: QuestGrabTicks, g: Pick<QuestGrab, 'at'>, row: Pick<QuestGrabRow, 'key' | 'take'>): boolean => t.at === (g.at ?? 0) && (t.took[row.key] ?? 0) >= row.take

/** The ticks with one row ticked or cleared; those of an older export go. */
export function questGrabTick(t: QuestGrabTicks, g: Pick<QuestGrab, 'at'>, row: Pick<QuestGrabRow, 'key' | 'take'>, on: boolean): QuestGrabTicks {
  const at = g.at ?? 0
  const took = Object.fromEntries(Object.entries(t.at === at ? t.took : {}).filter(([k]) => k !== row.key))
  return { at, took: on ? { ...took, [row.key]: row.take } : took }
}

// ---- what a screen draws ---------------------------------------------------------------------

/** How many different items are still to fetch (an item split over two places is one). */
export function questGrabLeft(g: QuestGrab, t: QuestGrabTicks): number {
  return new Set(g.places.flatMap((p) => p.rows.filter((r) => !questGrabTicked(t, g, r)).map((r) => r.item))).size
}

/** Is there something to choose between: rows a step is ready after, and others? */
export function questGrabMixed(g: QuestGrab): boolean {
  const rows = g.places.flatMap((p) => p.rows)
  return rows.some((r) => r.ready) && rows.some((r) => !r.ready)
}

/** Only the rows a step is ready after; a place left with none goes. */
export function questGrabReady(g: QuestGrab): QuestGrab {
  return { ...g, places: g.places.map((p) => ({ ...p, rows: p.rows.filter((r) => r.ready) })).filter((p) => p.rows.length > 0) }
}

/** "Give to Phin Esrinap", or the first of several and how many more. */
export const questGrabFor = (r: Pick<QuestGrabRow, 'for'>): string => (r.for.length > 1 ? `${r.for[0]} +${String(r.for.length - 1)} more` : (r.for[0] ?? ''))

/** "2 x Gnoll Pup Scalp: Bank 4, slot 44": the list as short text, what is ticked off left out. */
export function questGrabText(g: QuestGrab, t: QuestGrabTicks, title: string): string {
  const lines = g.places.flatMap((p) => {
    const rows = p.rows.filter((r) => !questGrabTicked(t, g, r))
    return rows.length === 0 ? [] : [`${p.label}:`, ...rows.map((r) => `  ${String(r.take)} x ${r.name}${r.slots.length === 0 ? '' : ` (${r.slots.join('; ')})`}`)]
  })
  return lines.length === 0 ? '' : [`Grab from bank, ${title}`, ...lines].join('\n')
}

/** Said under the list: what the app sees by itself and what it does not. */
export const QUEST_GRAB_NOTE = 'Your log shows what you take from the Tradeskill Depot, so that leaves the list by itself. Tick off the rest as you take it: your ticks last until your next export.'

// ---- the overlay's copy ----------------------------------------------------------------------

/** The list as another window reads it back: each field only as a value it can hold, anything else dropped. */
export function readQuestGrab(v: unknown): QuestGrab | undefined {
  const o = v as { at?: unknown; places?: unknown } | null | undefined
  if (typeof o !== 'object' || o === null || !Array.isArray(o.places)) return undefined
  const places = (o.places as unknown[]).filter((p): p is Partial<QuestGrabPlace> => typeof p === 'object' && p !== null).flatMap((p) => {
    const place = QUEST_GRAB_PLACES.find((x) => x === p.place)
    if (place === undefined || !Array.isArray(p.rows)) return []
    const rows = p.rows.flatMap((r) => readGrabRow(r, place))
    return rows.length === 0 ? [] : [{ place, label: questGrabPlaceLabel(place), ...(typeof p.from === 'number' ? { from: p.from } : {}), rows }]
  })
  return { places, ...(typeof o.at === 'number' ? { at: o.at } : {}) }
}

const words = (v: unknown): string[] => (Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string') : [])

function readGrabRow(v: unknown, place: QuestAwayPlace): QuestGrabRow[] {
  const r = v as Partial<QuestGrabRow> | null
  if (typeof r !== 'object' || r === null || typeof r.key !== 'string' || typeof r.item !== 'string' || typeof r.name !== 'string' || typeof r.take !== 'number') return []
  return [{ key: r.key, item: r.item, name: r.name, place, take: r.take, slots: words(r.slots), for: words(r.for), quests: words(r.quests), ready: r.ready === true }]
}
