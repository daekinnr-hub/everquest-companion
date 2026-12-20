// shared/outputs/exportsSummary.ts — what the title bar's Exports button says about the inventory export. Pure
// (tests/exportsSummary.test.mts).
//
// Owner, 2026-12-06, on where the "export again" reminder belongs: "Not on EVERY tab, but i mean, maybe a button to
// some sort of 'extraction commands' up top?" So the title bar carries one Exports button beside Overlay, with a dot
// when the inventory export is stale: items arrived after it (the log counts them until the next export, owner the same
// day: "it should attempt to track from inventory export to next one, what if someone forgets to run it"), or it is
// old. Its menu says which storages a field export left out ("Bank last seen 2 days ago").

import { namesLine } from './heldExport'
import { HELD_STORAGE_LABEL, MOVED_UNSEEN_NOTE, carriedStorages, type HeldStorage, type StorageSnapshots } from './storageSnapshots'

/** The kinds the Exports menu lists: the ones the app reads (guild and raid are registered but not read yet). */
export function readExportKinds<T extends { supported: boolean }>(statuses: readonly T[]): T[] {
  return statuses.filter((s) => s.supported)
}

/**
 * localStorage key of one character's switch for the button's dot: '1' on, '0' off, absent on (`useBoolPref`).
 *
 * ON OR OFF, PER CHARACTER (owner, 2026-12-06: "Sure for now with an ignore option somehow like that one guy that doesn't
 * like the exclamation mark"): the same kind of switch as the Alt. Adv. "Warn at 45+" (aaPointsWarn.ts), one per
 * character, on by default. Off, the button shows no dot and no amber until the player turns it back on; the menu still
 * says what arrived since the export. Nothing turns it on again by itself.
 */
export function exportsDotKey(character: string): string {
  return `eq.exports.staleDot.${character}`
}

/** The dot the button draws: stale and the player's switch on. */
export function exportsDotShown(stale: boolean, on: boolean): boolean {
  return stale && on
}

/** An inventory export older than this is stale even with nothing new since (the game defines no age; this only nudges). */
export const INVENTORY_EXPORT_OLD_MS = 12 * 60 * 60_000

/** The storages a field export can leave out, in the order the menu names them. */
const WATCHED: readonly HeldStorage[] = ['bank', 'personalDepot', 'hoard']

export interface ExportsSummary {
  /** the button's dot */
  stale: boolean
  /** the button's hover when stale, else '' ("2 items since your inventory export: Heart of Frost and Block of Permafrost") */
  hover: string
  /** one line per storage a field export left out or no export has shown ("Bank last seen 2 days ago") */
  storages: string[]
}

/**
 * The inventory export's summary. `at` is the export's time (none: never run), `since` the items the log shows arriving
 * after it, `storages` the per-storage snapshots, `age` an epoch-ms formatter ("2 days ago").
 */
export function exportsSummary(x: {
  at: number | undefined
  since: readonly string[]
  storages: StorageSnapshots | undefined
  now: number
  age: (ms: number) => string
}): ExportsSummary {
  const storages = storageLines(x.storages, x.at, x.age)
  if (x.at === undefined) return { stale: true, hover: 'No inventory export yet: type /outputfile inventory in game', storages }
  if (x.since.length > 0) {
    const n = x.since.length
    return { stale: true, hover: `${String(n)} ${n === 1 ? 'item' : 'items'} since your inventory export: ${namesLine(x.since)}`, storages }
  }
  if (x.now - x.at > INVENTORY_EXPORT_OLD_MS) return { stale: true, hover: `Your inventory export is from ${x.age(x.at)}`, storages }
  return { stale: false, hover: '', storages }
}

/** "Bank last seen 2 days ago" for each watched storage carried from an older export; "not in an export yet" for one never seen. */
function storageLines(s: StorageSnapshots | undefined, at: number | undefined, age: (ms: number) => string): string[] {
  if (s === undefined) return []
  const carried = new Map(carriedStorages(s, at).map((c) => [c.storage, c.at]))
  const out: string[] = []
  for (const st of WATCHED) {
    const was = carried.get(st)
    if (was !== undefined) out.push(`${HELD_STORAGE_LABEL[st]} last seen ${age(was)}`)
    else if (s[st] === undefined) out.push(`${HELD_STORAGE_LABEL[st]}: not in an export yet (open it first)`)
  }
  // quest items gone from the bags with no log line saying where (AO1): still counted, and named here
  const moved = Object.keys(s.movedUnseen?.counts ?? {})
  if (moved.length > 0) out.push(`Still counted, ${MOVED_UNSEEN_NOTE}: ${moved.slice(0, 3).join(', ')}${moved.length > 3 ? ` and ${String(moved.length - 3)} more` : ''}`)
  return out
}
