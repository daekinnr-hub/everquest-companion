// quests/questGrabTicks.ts - what was ticked off the Grab from bank list (shared/quests/questGrab.ts): one value in the
// storage the app's windows share, so a row ticked in the Quest overlay at the bank is ticked in the tab too. Read by
// both, so no MUI here.

import { useSyncExternalStore } from 'react'
import { NO_GRAB_TICKS, parseQuestGrabTicks, QUEST_GRAB_TICKS_KEY, questGrabTick, type QuestGrab, type QuestGrabRow, type QuestGrabTicks } from '../../../../shared/quests/questGrabList'

function stored(): string | null {
  try {
    return localStorage.getItem(QUEST_GRAB_TICKS_KEY)
  } catch {
    return null
  }
}

let held: { raw: string | null; ticks: QuestGrabTicks } = { raw: null, ticks: NO_GRAB_TICKS }
const listeners = new Set<() => void>()

function now(): QuestGrabTicks {
  const raw = stored()
  if (raw !== held.raw) held = { raw, ticks: parseQuestGrabTicks(raw) }
  return held.ticks
}

function subscribe(l: () => void): () => void {
  // the other window's write; a window never hears its own
  const onStorage = (e: StorageEvent): void => {
    if (e.key === QUEST_GRAB_TICKS_KEY || e.key === null) l()
  }
  listeners.add(l)
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(l)
    window.removeEventListener('storage', onStorage)
  }
}

export const useQuestGrabTicks = (): QuestGrabTicks => useSyncExternalStore(subscribe, now)

/** Tick one row of the list as fetched, or clear it. */
export function setQuestGrabTick(g: Pick<QuestGrab, 'at'>, row: Pick<QuestGrabRow, 'key' | 'take'>, on: boolean): void {
  try {
    localStorage.setItem(QUEST_GRAB_TICKS_KEY, JSON.stringify(questGrabTick(now(), g, row, on)))
  } catch {
    // storage refused the write: the row stays as it was
  }
  for (const l of listeners) l()
}
