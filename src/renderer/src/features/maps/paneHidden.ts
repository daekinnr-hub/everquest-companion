// paneHidden.ts — WHAT THE MAPS MOB LIST KEEPS OFF, and how many (owner, 2026-12-15: "we need to make sure nothing is
// ever hidden if we don't have a filter to bring it back"). The list leaves out the "a"/"an" commons (mobPins.ts, the
// fork's map rule since 2026-08-16), what is not out yet (the Era chip's "Also show what is not out yet" row) and the
// releases the Era chip unticks. Each now has its switch and its "N hidden: <reason> · Show" line under the list's
// heading (MapPaneHidden.tsx). The commons' switch is "Hide unnamed", on by default, stored in `eq.maps.hideUnnamed`
// (only the off state). A count is the rows every other filter of the list would show: the Raid / Normal view, Named
// only and the search box narrow them first.

import { useSyncExternalStore } from 'react'
import { filterPaneRows, type MobPaneRow, type PaneHiddenRows } from './mobPins'

export const HIDE_UNNAMED_KEY = 'eq.maps.hideUnnamed'

/** This session's choice, which outlives a refused storage write; null until the first save. */
let chosen: boolean | null = null
const listeners = new Set<() => void>()

export function loadHideUnnamed(): boolean {
  if (chosen !== null) return chosen
  try {
    return localStorage.getItem(HIDE_UNNAMED_KEY) !== '0'
  } catch {
    return true
  }
}

export function saveHideUnnamed(on: boolean): void {
  chosen = on
  try {
    if (on) localStorage.removeItem(HIDE_UNNAMED_KEY)
    else localStorage.setItem(HIDE_UNNAMED_KEY, '0')
  } catch {
    // Storage refused: the choice still holds for this session.
  }
  for (const l of listeners) l()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** "Hide unnamed", live: true leaves the commons off the list and the map. */
export function useHideUnnamed(): boolean {
  return useSyncExternalStore(subscribe, loadHideUnnamed)
}

/** The list's own counts, one per rule. */
export interface PaneHiddenCounts {
  unnamed: number
  notOut: number
  releases: number
}

export const NO_PANE_HIDDEN: PaneHiddenCounts = { unnamed: 0, notOut: 0, releases: 0 }

/**
 * The counts of `hidden` after the list's other filters: `narrow` is the Raid / Normal view and Named only, the
 * search box is `query`. A row those would not show either is not counted.
 */
export function paneHiddenCounts(hidden: PaneHiddenRows, narrow: (rows: MobPaneRow[]) => MobPaneRow[], query: string): PaneHiddenCounts {
  const n = (rows: MobPaneRow[]): number => (rows.length === 0 ? 0 : filterPaneRows(narrow(rows), query).length)
  return { unnamed: n(hidden.commons), notOut: n(hidden.notOut), releases: n(hidden.releases) }
}
