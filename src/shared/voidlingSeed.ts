// shared/voidlingSeed.ts — the voidling spots one player's own log found, as app data (owner 2026-12-11: "build
// my locations into the app until the wiki has it"). `voidlingSeed.json` is written by
// `scripts/community/voidling-seed.mts` from the real engine fold of that log history; this file is its shape and
// the grouping, so the script and the tests share one definition. It holds a zone, a raid boss, an instance, a
// `/loc` and two dates: no character name, no chat, no other player's name, no log line.

import { zoneBaseName } from './zones'
import type { VoidlingVisit } from './voidlings'

export type { VoidlingVisit }

/** One spot the seed knows: a zone, and per raid where the log named one. */
export interface VoidlingSeedEntry {
  /** the zone, with no instance or tier mark */
  zone: string
  /** the raid boss the voidling's task named */
  raid?: string
  /** the instance it opened, with no group or tier mark */
  instance?: string
  /** the voidling inside a raid instance: the way out, kept apart from the one that opens the raid */
  inside?: true
  /** the newest `/loc` beside it, `/loc`'s own order: y, x, z */
  loc?: [number, number, number]
  /** `2026-12-09`: the first and the last visit's day */
  first: string
  last: string
  visits: number
}

export interface VoidlingSeed {
  /** the last day the log history reached */
  through: string
  /** how many visits were read (deduped) */
  visits: number
  entries: VoidlingSeedEntry[]
}

/** `2026-12-08` for `ts` in the IANA zone `tz` (the log's own clock). */
export function seedDay(ts: number, tz: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ts))
}

type Group = VoidlingSeedEntry & { locTs: number }

/** One visit folded into its group: the count, the last day, the newest instance and `/loc`. */
function addToEntry(e: Group, v: VoidlingVisit, tz: string): void {
  e.visits += 1
  e.last = seedDay(v.last, tz)
  if (v.instance !== undefined) e.instance = zoneBaseName(v.instance)
  if (v.loc !== undefined && (v.locTs ?? v.ts) >= e.locTs) {
    e.loc = [v.loc[0], v.loc[1], v.loc[2]]
    e.locTs = v.locTs ?? v.ts
  }
}

/**
 * The visits (from any number of log files, overlaps allowed) grouped per zone, inside flag and raid. The newest
 * visit that carries a `/loc` gives the loc; the newest instance gives the instance.
 */
export function buildSeed(all: readonly VoidlingVisit[], tz: string): VoidlingSeed {
  const dedup = new Map<string, VoidlingVisit>()
  for (const v of all) if (v.zone !== '') dedup.set(`${v.zone}\u0000${String(v.ts)}`, v)
  const visits = [...dedup.values()].sort((a, b) => a.ts - b.ts)
  const groups = new Map<string, Group>()
  for (const v of visits) {
    const zone = zoneBaseName(v.zone)
    const inside = v.inside === true
    const key = `${zone}\u0000${inside ? 'in' : 'out'}\u0000${v.raid ?? ''}`
    const e = groups.get(key) ?? { zone, ...(v.raid === undefined ? {} : { raid: v.raid }), ...(inside ? { inside: true as const } : {}), first: seedDay(v.ts, tz), last: '', visits: 0, locTs: -1 }
    addToEntry(e, v, tz)
    groups.set(key, e)
  }
  const entries = [...groups.values()]
    .map(({ locTs: _locTs, ...e }) => e)
    .sort((a, b) => a.zone.localeCompare(b.zone) || (a.raid ?? '').localeCompare(b.raid ?? '') || Number(a.inside === true) - Number(b.inside === true))
  return { through: visits.length === 0 ? '' : seedDay(visits[visits.length - 1].last, tz), visits: visits.length, entries }
}
