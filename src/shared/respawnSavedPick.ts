// respawnSavedPick.ts — a chosen list of watched mobs and their respawn clocks, in any zone: the
// settings an Overview "Respawn timers" widget stores, and the rows it draws. Pure.
//
// Plan Phase 2 (plans/2026-11-27-overview-widgets.md): "Timers for a chosen list of mobs". The
// fixed "Respawns here" card shows the zone you stand in; this widget follows the mobs the player
// picked wherever they are, so a camp across two zones is one glance. The rows are the Timers tab's
// own (`orderRespawnRows`, `respawnClockLabel`), so a clock cannot read differently here.

import { mobKey } from './mobKey'
import { orderRespawnRows, respawnClockLabel, respawnReading, type RespawnSnap } from './respawn'

export interface RespawnSavedPick {
  /** The name the player gave the widget; '' names it from the pick. */
  title: string
  /** Canonical mob keys (the watch list's `key`). Empty means every watched mob. */
  mobs: string[]
  /** How many clocks the widget lists. */
  rows: number
}

export const RESPAWN_PICK_ROW_CHOICES = [3, 5, 8, 12] as const
const DEFAULT_ROWS = 5
const MAX_MOBS = 60
const MAX_TITLE = 40

export function defaultRespawnSavedPick(): RespawnSavedPick {
  return { title: '', mobs: [], rows: DEFAULT_ROWS }
}

/** Any stored value to a pick. Never throws. Keys are mob keys (`*deep` reads as `deep`, the row's key) kept once each. */
export function normalizeRespawnSavedPick(raw: unknown): RespawnSavedPick {
  const r = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {}
  const mobs: string[] = []
  if (Array.isArray(r.mobs)) {
    for (const m of r.mobs as unknown[]) {
      if (typeof m !== 'string') continue
      const key = mobKey(m).slice(0, 80)
      if (key !== '' && !mobs.includes(key) && mobs.length < MAX_MOBS) mobs.push(key)
    }
  }
  const rows = typeof r.rows === 'number' && Number.isFinite(r.rows) ? Math.min(12, Math.max(1, Math.round(r.rows))) : DEFAULT_ROWS
  return { title: typeof r.title === 'string' ? r.title.slice(0, MAX_TITLE) : '', mobs, rows }
}

/**
 * The Timers tab's current view as a new widget's settings ("Pin to Overview", owner 2026-11-28).
 * All zones pins every watched mob. This zone pins the mobs whose clocks run here, titled
 * "Respawns: <zone>"; with none running here there is nothing to pin (null), since an empty pick would follow
 * every watched mob instead.
 */
export function respawnPickFromTab(tab: { scope: 'zone' | 'all'; rows: readonly { key: string }[]; zoneTitle: string }): RespawnSavedPick | null {
  if (tab.scope === 'all') return defaultRespawnSavedPick()
  const mobs = [...new Set(tab.rows.map((r) => r.key))]
  if (mobs.length === 0) return null
  return normalizeRespawnSavedPick({ ...defaultRespawnSavedPick(), title: `Respawns: ${tab.zoneTitle}`, mobs })
}

/** The widget's name: the player's own, else "Respawn timers" with how many mobs it follows. */
export function respawnPickLabel(s: RespawnSavedPick): string {
  if (s.title.trim() !== '') return s.title.trim()
  if (s.mobs.length === 0) return 'Respawn timers'
  return `Respawn timers: ${String(s.mobs.length)} mob${s.mobs.length === 1 ? '' : 's'}`
}

export interface RespawnPickRow {
  id: string
  display: string
  zone: string
  /** The Timers tab's own clock words: `UP`, `due 2m 05s ago`, `4m 10s`, `+3m 00s`. */
  label: string
  seen: boolean
  due: boolean
}

export interface RespawnPickView {
  rows: RespawnPickRow[]
  /** Live clocks the pick has in all, for "and N more". */
  total: number
  /** Mobs the watch list holds, for the empty state. */
  watched: number
}

/**
 * The picked mobs' live clocks, in every zone, in the Timers tab's order (seen first, then soonest
 * due). A clock gone stale is left to the tab, as on "Respawns here". A picked mob the watch list
 * no longer holds simply has no clock.
 */
export function respawnPickView(snap: RespawnSnap, s: RespawnSavedPick, nowMs: number, fmt: (ms: number | null | undefined) => string): RespawnPickView {
  const picked = new Set(s.mobs)
  const live = snap.rows.filter((r) => (picked.size === 0 || picked.has(r.key)) && !respawnReading(r, nowMs).stale)
  const rows = orderRespawnRows(live, nowMs)
    .slice(0, s.rows)
    .map((row) => {
      const r = respawnReading(row, nowMs)
      return { id: row.id, display: row.display, zone: row.zone, label: respawnClockLabel(row, nowMs, fmt), seen: r.seen, due: r.due }
    })
  return { rows, total: live.length, watched: snap.prefs.watches.length }
}

/** The watched mobs to pick from, by name. */
export function respawnPickChoices(snap: RespawnSnap): { key: string; display: string }[] {
  return snap.prefs.watches.map((w) => ({ key: w.key, display: w.display })).sort((a, b) => a.display.localeCompare(b.display))
}
