// overviewCards.ts — the four Overview widgets of Phase 1's first batch, as pure selectors.
//
// Plan: docs/community/plans/2026-11-27-overview-widgets.md, quick wins 1, 2, 5 and 9. Each one
// reads data that already runs and calls the arithmetic its home surface calls, so a number on the
// Overview cannot disagree with the same number on its tab:
//   Buffs running out  `buildTimerRows` → the buffs surface → the allow-list (the Buffs overlay's)
//   Respawns here      the `respawn` module, `orderRespawnRows`, `respawnClockLabel` (Timers' words)
//   Motes              `potentialRates` over the session slice (the XP overlay's mote and fragment rows)
//   Coin               `rangeStats` coin over the session slice, sales credited (the XP overlay's)
//
// No React, no clock read: the caller hands in `nowMs`. VALUE imports are relative, so the node
// test runner reads this file as it is (tests/overviewCards.test.mts).

import type { BuffsSnap } from './buffTypes'
import { buildTimerRows, filterAllowedRows, rowsForSurface, timerReading, type BuffTimersSnap } from './buffTimers'
import type { BuffAllowPrefs } from './buffAllow'
import { orderRespawnRows, respawnClockLabel, respawnReading, type RespawnSnap } from './respawn'
import { respawnInZoneAllTiers, respawnRowTier, respawnSnapTieredZones } from './respawnTiers'
import type { ProgressionSnap } from './progressionTypes'
import type { LootEvent } from './types'
import { resolveSlice, type RecordBounds, type Timeslice } from './timeslice'
import { rangeStats } from './progressionStats'
import { basisRead, pickRate, type RateBasis } from './rateBasis'
import { potentialRates, type MoteRateRow } from './xpOverlay'
import { attributeSales } from './coinAttribution'

/** How many rows a glance card lists. Its tab holds the rest. */
export const OVERVIEW_CARD_ROWS = 5

// ─── Buffs running out ─────────────────────────────────────────────────────────────────────

export interface BuffEndingRow {
  id: string
  name: string
  /** Who it is on, for a buff on your pet or a group-mate; absent for your own. */
  target?: string
  remainingMs: number
  /** Past its stated end, and the log has not cleared it yet. */
  overdue: boolean
}

/**
 * The buffs ending soonest, soonest first: the rows the Buffs overlay would draw (its surface,
 * its allow-list), keeping only those with a stated duration, since only a countdown runs out.
 */
export function buffsRunningOut(
  model: { buffs: BuffsSnap; timers: BuffTimersSnap; allow: BuffAllowPrefs },
  nowMs: number,
  limit = OVERVIEW_CARD_ROWS
): BuffEndingRow[] {
  const rows = filterAllowedRows(rowsForSurface(buildTimerRows(model.buffs, model.timers), 'buffs'), model.allow)
  const out: BuffEndingRow[] = []
  for (const row of rows) {
    if (row.mode !== 'countdown') continue
    const r = timerReading(row, nowMs)
    if (r.remainingMs === undefined) continue
    out.push({
      id: row.id,
      name: row.name,
      ...(row.group === 'target' && row.target !== undefined ? { target: row.target } : {}),
      remainingMs: r.remainingMs,
      overdue: r.overdue
    })
  }
  return out.sort((a, b) => a.remainingMs - b.remainingMs || a.name.localeCompare(b.name)).slice(0, limit)
}

// ─── Respawns here ─────────────────────────────────────────────────────────────────────────

export interface RespawnHereRow {
  id: string
  display: string
  /** The Timers tab's own clock words: `UP`, `due 2m 05s ago`, `4m 10s`, `+3m 00s`. */
  label: string
  /** The log named the mob since its clock started. */
  seen: boolean
  /** The estimate has run out. */
  due: boolean
  /** Its D0-D4 chip, the Timers tab's (`respawnRowTier`): null in a zone with no tiers. */
  tier: number | null
}

export interface RespawnsHere {
  zone: string
  rows: RespawnHereRow[]
  /** How many mobs the watch list holds, for the empty state. */
  tracked: number
}

/**
 * The watched mobs with a live clock where you stand, in the Timers tab's order (seen first, then
 * soonest due). A clock that went stale long ago is left to the tab: a glance is about now.
 *
 * "Where you stand" is every tier of the zone, as on the Timers tab (owner, 2026-12-14: "don't
 * restrict by difficulty, show all +0 through +4"): the tab's own filter and chip rule
 * (shared/respawnTiers.ts), so the card and the tab cannot disagree.
 */
export function respawnsHere(
  snap: RespawnSnap,
  nowMs: number,
  fmt: (ms: number | null | undefined) => string,
  limit = OVERVIEW_CARD_ROWS
): RespawnsHere {
  const live = respawnInZoneAllTiers(snap.rows, snap.zone).filter((r) => !respawnReading(r, nowMs).stale)
  const tiered = respawnSnapTieredZones(snap)
  const rows = orderRespawnRows(live, nowMs)
    .slice(0, limit)
    .map((row) => {
      const r = respawnReading(row, nowMs)
      const label = respawnClockLabel(row, nowMs, fmt)
      return { id: row.id, display: row.display, label, seen: r.seen, due: r.due, tier: respawnRowTier(row.zone, tiered) }
    })
  return { zone: snap.zone, rows, tracked: snap.prefs.watches.length }
}

// ─── Motes and coin: this session, and this zone this session ──────────────────────────────

export interface SessionArgs {
  prog: ProgressionSnap
  /** Every loot event of this character, oldest first (the `loot` module). */
  loot: readonly LootEvent[]
  /** Where the record starts and ends (`dataBounds`); null when nothing has a timestamp. */
  bounds: RecordBounds | null
  /** Which hour the rates divide by: the one the Leveling tab and the XP overlay use. */
  basis: RateBasis
  /** The newest New session press (`newestSessionMark`); the session starts at it when later than the login. */
  sessionMark?: number | null
}

/** The two slices both cards read: the session, and the session in the zone you are in. */
function sessionSlices(args: SessionArgs): { session: Timeslice; zone: Timeslice | null } {
  const at = { snap: args.prog, bounds: args.bounds, sessionMark: args.sessionMark }
  const session = resolveSlice({ ...at, id: 'session' })
  const zone = resolveSlice({ ...at, id: 'zoneSession' })
  return { session, zone: zone.zoneKey === null ? null : zone }
}

function statsOf(prog: ProgressionSnap, slice: Timeslice): ReturnType<typeof rangeStats> {
  return rangeStats({ snap: prog, range: slice.range, zoneKey: slice.zoneKey, zoneExactKey: slice.zoneExactKey })
}

export interface MoteTierRow {
  tier: string
  /** The full item name, for the hover. */
  item: string
  drops: number
}

/** A count and its rate. `perHour` is null when the stretch is too short to rate. */
export interface CountRate {
  count: number
  perHour: number | null
}

/** One item family's half of the card: motes, or fragments. */
export interface PotentialHalf {
  session: CountRate
  /** By tier, most looted first (the loot ledger's own order; nothing here ranks tiers). */
  tiers: MoteTierRow[]
  /** This zone this session; null before the log names a zone. */
  zone: (CountRate & { name: string }) | null
}

/**
 * The motes half at the top level, as the card always had it, and FRAGMENTS OF POTENTIAL beside it
 * (Kunark readiness P0 #1, 2026-11-29): the same ranks, a separate item, never added to the mote
 * counts (the XP overlay's rule, `xpRows.ts`).
 */
export interface MotesCard extends PotentialHalf {
  fragments: PotentialHalf
}

interface Counted {
  rate: CountRate
  tiers: MoteTierRow[]
}

const toTier = (m: MoteRateRow): MoteTierRow => ({ tier: m.tier, item: m.item, drops: m.drops })

function potentialCount(args: SessionArgs, slice: Timeslice): { motes: Counted; fragments: Counted } {
  const stats = statsOf(args.prog, slice)
  const { motes, fragments } = potentialRates({
    events: args.loot,
    t0: slice.range.t0,
    t1: slice.range.t1,
    spans: stats,
    zoneKey: slice.zoneKey,
    zoneExactKey: slice.zoneExactKey
  })
  const read = basisRead(args.basis, stats)
  const hours = read.ms / 3_600_000
  const counted = (rows: readonly MoteRateRow[]): Counted => {
    const count = rows.reduce((n, m) => n + m.drops, 0)
    const perHour = read.measurable && hours > 0 ? count / hours : null
    return { rate: { count, perHour }, tiers: rows.map(toTier) }
  }
  return { motes: counted(motes), fragments: counted(fragments) }
}

function halfOf(all: Counted, here: Counted | null, zoneName: string | null): PotentialHalf {
  return {
    session: all.rate,
    tiers: all.tiers,
    zone: here === null || zoneName === null ? null : { ...here.rate, name: zoneName }
  }
}

/** Motes and fragments looted this session, by tier and per hour, and how many of them in this zone. */
export function motesCard(args: SessionArgs): MotesCard {
  const { session, zone } = sessionSlices(args)
  const all = potentialCount(args, session)
  const here = zone === null ? null : potentialCount(args, zone)
  const name = zone === null ? null : (zone.zoneName ?? '')
  return {
    ...halfOf(all.motes, here?.motes ?? null, name),
    fragments: halfOf(all.fragments, here?.fragments ?? null, name)
  }
}

export interface CoinCard {
  /** Copper received this session, merchant sales credited to where their items dropped. */
  session: CountRate
  zone: (CountRate & { name: string }) | null
}

function coinOf(prog: ProgressionSnap, slice: Timeslice, basis: RateBasis): CountRate {
  const stats = statsOf(prog, slice)
  const read = basisRead(basis, stats)
  return { count: stats.coinCopper, perHour: pickRate(read, stats.coinPerHourActive, stats.coinPerHourWall) }
}

/** Coin this session (copper) and per hour, and the same for this zone this session. */
export function coinCard(args: SessionArgs): CoinCard {
  const credited = attributeSales(args.prog, args.loot)
  const { session, zone } = sessionSlices({ ...args, prog: credited })
  return {
    session: coinOf(credited, session, args.basis),
    zone: zone === null ? null : { ...coinOf(credited, zone, args.basis), name: zone.zoneName ?? '' }
  }
}
