// shared/instanceSlice.ts — THE XP OVERLAY'S `Instance` FILTER: which instance, and whether you are
// in it (a tester, relayed by the owner 2026-12-14; requirements/xp-overlay.md).
//
// The engine's `crawlKills` module already folds every instance the log shows (`crawl_kills.rs`):
// `Player <You> creating instance <Zone> <Id>.` or `<Name> has asked you to join the instance:
// <zone line>.` before the zone line, or a `- Group` / `- Solo` zone line. Its live run is the
// newest instance, started at its zone line, and since 2026-12-14 it carries `removedTs` from
// `<You> has been removed from <Zone>.`. This file only reads that run against the zone timeline:
//
//   active  — the last zone line is the instance's own (`zoneIdKey`, the exact tier);
//   paused  — not removed, and you stand somewhere else (a LOADING took you out; back in, it goes
//             on). The log cannot say "ended" until the removal line, and ~23% of the owner's
//             instances never print one (MEASURED.md): those stay paused until the next instance;
//   ended   — removed; the finished instance stays on screen until the next one starts.
//
// The numbers are the slice's (`timeslice.ts` 'instance'): the range from the zone line to the
// removal, restricted to the instance's exact zone line, so XP and time outside it never count.
//
// Pure, relative imports; tests/instanceSlice.test.mts.

import type { CrawlKillsSnap } from './crawlKills'
import type { ProgressionSnap } from './progressionTypes'
import { zoneIdKey } from './zoneScope'

export type InstanceStatus = 'active' | 'paused' | 'ended'

/** The instance the Instance filter measures. */
export interface InstanceRead {
  /** The zone line as printed: zone and tier (`The Plane of Fear - Group 4 (Refined)`). */
  zone: string
  /** The `creating instance` notice's number, when the log printed one. */
  instance?: number
  /** Its zone line. */
  startTs: number
  /** The removal line, or null while it runs. */
  endTs: number | null
  status: InstanceStatus
}

/** The newest instance the log shows, or null when it shows none. */
export function instanceRead(crawl: CrawlKillsSnap, snap: ProgressionSnap): InstanceRead | null {
  const live = crawl.live
  if (!live || live.zone.trim() === '') return null
  const endTs = typeof live.removedTs === 'number' ? live.removedTs : null
  const n = snap.zoneName.length
  const here = n > 0 ? zoneIdKey(snap.zoneName[n - 1]) : ''
  const status: InstanceStatus = endTs !== null ? 'ended' : here === zoneIdKey(live.zone) ? 'active' : 'paused'
  return {
    zone: live.zone,
    ...(live.instance === undefined ? {} : { instance: live.instance }),
    startTs: live.startTs,
    endTs,
    status
  }
}

/** The header's title on the Instance filter: `Instance`, `Instance · paused`, `Instance · ended`. */
export function instanceTitle(read: InstanceRead | null): string {
  if (read === null) return 'Instance · none'
  return read.status === 'active' ? 'Instance' : `Instance · ${read.status}`
}

/** How the Instance filter is worded inside a sentence (the span line, the picker). */
export function instanceCaption(read: InstanceRead | null): string {
  if (read === null) return 'no instance'
  const id = read.instance === undefined ? '' : ` #${String(read.instance)}`
  const state = read.status === 'active' ? '' : `, ${read.status}`
  return `${read.zone} instance${id}${state}`
}
