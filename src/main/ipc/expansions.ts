// ipc/expansions.ts — Preferences > Expansions (shared/expansions.ts): read, write, and push the
// choice to every window so each window's era scope (shared/eraScope.ts) follows it.

import { ipcMain, powerMonitor } from 'electron'
import { IPC } from '../../shared/ipc'
import { applyStoredExpansionPrefs, getExpansionPrefs, recordAutoTicks, setExpansionPrefs } from '../storeExpansions'
import { nextReleaseAfter } from '../../shared/expansions'
import { eraNow } from '../../shared/eraScope'
import { sendToEveryWindow } from '../windows'

/** The longest single wait: an hour. A timer counts elapsed run time, not the wall clock, so a PC that
 *  sleeps through a release would fire a long timer hours late; an hourly re-check (plus `resume`)
 *  bounds that. Owner, 2026-11-29: "sure for kunark at midnight for the checkbox"; since 2026-12-07 Kunark's
 *  date is the launch downtime's start, 14:00 UTC (`statCaps.KUNARK_LAUNCH`). */
const MAX_WAIT_MS = 60 * 60 * 1000

let pending: ReturnType<typeof setTimeout> | null = null

/** Record any release that has opened (its one automatic tick) and push it to every window, whose
 *  overlays and views redraw on the push (`lib/useMetInLog.ts useExpansionPrefsFeed`). */
function tickNow(): void {
  const { prefs, changed } = recordAutoTicks()
  if (changed) sendToEveryWindow(IPC.onExpansions, prefs)
}

/**
 * Wake at the next release time (Kunark: 2026-12-08 14:00 UTC), or within the hour, and record its one automatic
 * tick, so a running app ticks Kunark at that instant the way a restart would. Unref'd: it never keeps
 * the app alive. One timer at a time.
 */
function scheduleNextAutoTick(): void {
  if (pending !== null) clearTimeout(pending)
  pending = null
  const at = nextReleaseAfter(eraNow())
  if (!Number.isFinite(at)) return
  const wait = Math.min(MAX_WAIT_MS, Math.max(1000, at - eraNow().getTime() + 1000))
  pending = setTimeout(() => {
    pending = null
    tickNow()
    scheduleNextAutoTick()
  }, wait)
  pending.unref()
}

export function registerExpansionsIpc(): void {
  applyStoredExpansionPrefs()
  scheduleNextAutoTick()
  // Waking from sleep past a release date: tick at once rather than at the next hourly check.
  powerMonitor.on('resume', () => {
    tickNow()
    scheduleNextAutoTick()
  })
  ipcMain.handle(IPC.expansionsGet, () => getExpansionPrefs())
  ipcMain.handle(IPC.expansionsSet, (_e, next: unknown) => {
    if (typeof next !== 'object' || next === null || Array.isArray(next)) return getExpansionPrefs()
    const stored = setExpansionPrefs(next)
    sendToEveryWindow(IPC.onExpansions, stored)
    return stored
  })
}
