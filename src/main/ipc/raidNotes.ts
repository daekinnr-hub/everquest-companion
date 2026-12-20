// IPC: the Raid Targets notepad (shared/raidNotes.ts) - the player's own note per raid boss.
//
// One set per install, in the settings store, shared by every character (owner's default, 2026-12-11)
// and the same in a dev and a built app (localStorage is keyed by page origin and is not). Read and
// written through ONE normalizer here at the handler, because the renderer supplies the value.

import { ipcMain } from 'electron'
import { IPC } from '../../shared/ipc'
import { normalizeRaidNotes, withRaidNote, type RaidNotes } from '../../shared/raidNotes'
import { settingsStore } from '../store'

export function getRaidNotes(): RaidNotes {
  return normalizeRaidNotes(settingsStore.get('raidNotes'))
}

/** Set one boss's note (blank removes it); returns every note as stored. */
export function setRaidNote(name: unknown, text: unknown): RaidNotes {
  const notes = getRaidNotes()
  if (typeof name !== 'string' || typeof text !== 'string') return notes
  const next = withRaidNote(notes, name, text)
  if (next !== notes) settingsStore.set('raidNotes', next)
  return next
}

export function registerRaidNotesIpc(): void {
  ipcMain.handle(IPC.raidNotesGet, () => getRaidNotes())
  ipcMain.handle(IPC.raidNoteSet, (_e, name: unknown, text: unknown) => setRaidNote(name, text))
}
