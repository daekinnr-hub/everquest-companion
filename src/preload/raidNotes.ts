// preload/raidNotes.ts — the Raid Targets notepad on the app bridge. Its own module, spread into `api`
// in index.ts, for the same file-size reason as ./overviewLayout.ts.

import { ipcRenderer } from 'electron'
import { IPC } from '../shared/ipc'
import type { RaidNotes } from '../shared/raidNotes'

export const raidNotesBridge = {
  /** Every boss note, normalized (one set per install, every character's). */
  getRaidNotes: (): Promise<RaidNotes> => ipcRenderer.invoke(IPC.raidNotesGet),
  /** Set one boss's note; a blank text removes it. Resolves to every note as stored. */
  setRaidNote: (name: string, text: string): Promise<RaidNotes> => ipcRenderer.invoke(IPC.raidNoteSet, name, text)
}
