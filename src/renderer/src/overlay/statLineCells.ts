// statLineCells.ts — what each stat on the one-line overlay prints (owner, 2026-11-27).
//
// IT COMPUTES NOTHING NEW. Every value is read from the code its home surface already runs:
//   dps            the meters' You scope over the live fight (`scopeSources`/`scopeTotals`/`scopeRate`)
//   xp, aa, eta,   the XP overlay's own rows (`xpOverlayView`), so the two windows cannot disagree
//   coin
//   motes, frags   `potentialRates` over the same slice, per hour of the same basis the XP rows use
//   kills          the slice's credited kills per hour (`rangeStats`, the Leveling tab's kills/hr)
//   zone           the character module's zone (the Overview zone strip's source)
//   buff, respawn  the Overview cards' selectors (`buffsRunningOut`, `respawnsHere`), first row
// Pure and React-free; tests/statLineCells.test.mts reads it. VALUE imports are relative.

import type { SegmentView } from '@shared/combat'
import type { RosterSnap } from '@shared/roster'
import type { DpsMode } from '@shared/meterDpsMode'
import type { LootEvent, ProgressionSnap } from '@shared/types'
import type { Timeslice } from '@shared/timeslice'
import type { RateBasis } from '@shared/rateBasis'
import type { BuffEndingRow, RespawnHereRow } from '@shared/overviewCards'
import { STAT_LINE_SHORT, type StatLineId } from '../../../shared/statLine'
import { rangeStats } from '../../../shared/progressionStats'
import { basisRead, pickRate, type BasisRead } from '../../../shared/rateBasis'
import { potentialRates } from '../../../shared/xpOverlay'
import { scopeModeRate, scopeSources, scopeTotals } from '../features/combat/meterScope'
import { NONE } from '../features/leveling/rangeStatsRows'
import { fmtDuration } from '../features/buffs/format'
import { formatDropRate, formatKillRate, formatNum } from '../lib/formatRate'
import type { XpOverlayView } from './xpRows'

/** One stat's reading: the value, a unit on its baseline, and dim context after it. */
export interface StatValue {
  value: string
  unit: string
  detail: string
}

/** One stat as the line draws it. */
export interface StatCell extends StatValue {
  id: StatLineId
  label: string
}

/** A stat with nothing to say: the em-dash, never a guessed 0. */
export const STAT_NONE: StatValue = { value: NONE, unit: '', detail: '' }

/** Your DPS (you and your pets, the meters' You scope) in the fight the meters show, under the
 *  meters' DPS mode (Fight: your share of the fight's rate; Active: over your own clock). Both shows
 *  the fight figure, the one its rows rank on. */
export function dpsValue(seg: SegmentView | null | undefined, roster: RosterSnap, mode: DpsMode = 'active'): StatValue {
  if (!seg) return STAT_NONE
  const rows = scopeSources(seg.entities, 'you', roster)
  const share = scopeTotals(seg.entities, rows, seg.outTotal, seg.outDps)
  if (share.total <= 0) return STAT_NONE
  return { value: formatNum(scopeModeRate(mode, seg, { scope: 'you', roster }, share)), unit: '', detail: '' }
}

/**
 * One XP-overlay row by its id, as a stat value; the em-dash when the XP view drew no such row. The
 * row's dim detail ('to 44', the AA total) is left to the XP window: the line keeps to the number.
 */
function xpRowValue(view: XpOverlayView, rowId: string): StatValue {
  const row = view.rows.find((r) => r.id === rowId)
  if (!row) return STAT_NONE
  return { value: row.value, unit: row.unit, detail: '' }
}

/** The four XP-window stats, read off its rows (`xpOverlayView`, rows xp, eta and coin on). */
export function xpValues(view: XpOverlayView): Pick<Record<StatLineId, StatValue>, 'xp' | 'aa' | 'eta' | 'coin'> {
  return {
    xp: xpRowValue(view, 'xp'),
    aa: xpRowValue(view, 'aa'),
    // At the level cap the XP view's 'eta' row is the wait for the next AA.
    eta: xpRowValue(view, 'eta'),
    coin: xpRowValue(view, 'coin')
  }
}

/** A small-rate text's number, without its unit word ('3.00 drops/hr' to '3.00'). */
function rateNumber(text: string): StatValue {
  return { value: text.slice(0, text.indexOf(' ')), unit: '/hr', detail: '' }
}

/** A count per hour of the basis read; the em-dash when the slice has no measurable time. */
export function perHourValue(count: number, read: BasisRead): StatValue {
  const hours = read.ms / 3_600_000
  if (!read.measurable || hours <= 0) return STAT_NONE
  return rateNumber(formatDropRate(count / hours))
}

/**
 * Kills, motes and fragments per hour in the slice, on the basis the XP rows divide by. Kills are
 * the credited ones (yours and a bound pet's), the Leveling tab's own kills/hr (`rangeStats`).
 * Motes and fragments are every tier of each, Fragments of Potential never added to the motes
 * (`potentialRates`, the XP overlay's mote rows).
 */
export function paceValues(args: {
  snap: ProgressionSnap
  loot: readonly LootEvent[]
  slice: Timeslice
  basis: RateBasis
}): Pick<Record<StatLineId, StatValue>, 'kills' | 'motes' | 'frags'> {
  const { snap, loot, slice, basis } = args
  const stats = rangeStats({ snap, range: slice.range, zoneKey: slice.zoneKey, zoneExactKey: slice.zoneExactKey })
  const { motes, fragments } = potentialRates({
    events: loot,
    t0: slice.range.t0,
    t1: slice.range.t1,
    spans: stats,
    zoneKey: slice.zoneKey,
    zoneExactKey: slice.zoneExactKey
  })
  const drops = (rows: readonly { drops: number }[]): number => rows.reduce((n, m) => n + m.drops, 0)
  const read = basisRead(basis, stats)
  const killRate = pickRate(read, stats.killsPerHourActive, stats.killsPerHourWall)
  return {
    kills: killRate === null ? STAT_NONE : rateNumber(formatKillRate(killRate)),
    motes: perHourValue(drops(motes), read),
    frags: perHourValue(drops(fragments), read)
  }
}

/** The zone the log last named. */
export function zoneValue(zone: string | null | undefined): StatValue {
  return zone ? { value: zone, unit: '', detail: '' } : STAT_NONE
}

/** The buff ending soonest: its time left, then its name. */
export function buffValue(row: BuffEndingRow | undefined): StatValue {
  if (!row) return STAT_NONE
  return { value: row.overdue ? 'ending' : fmtDuration(row.remainingMs), unit: '', detail: row.name }
}

/** The first watched mob in this zone, in the Timers tab's order: its clock, then its name. */
export function respawnValue(row: RespawnHereRow | undefined): StatValue {
  if (!row) return STAT_NONE
  return { value: row.label, unit: '', detail: row.display }
}

/** The cells the line draws, in the player's order. A stat with no reading yet shows the em-dash. */
export function statLineCells(ids: readonly StatLineId[], values: Partial<Record<StatLineId, StatValue>>): StatCell[] {
  return ids.map((id) => ({ id, label: STAT_LINE_SHORT[id], ...(values[id] ?? STAT_NONE) }))
}
