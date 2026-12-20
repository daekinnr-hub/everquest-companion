// preload/loadoutGear.ts — what each class loadout has equipped (fork #43; shared/loadoutGear.ts), spread into `api`
// in index.ts.

import { ipcRenderer } from 'electron'
import { IPC } from '../shared/ipc'
import type { FileTarget, LoadoutGearState } from '../shared/loadoutGear'

export const loadoutGearBridge = {
  /** The active character's loadouts and pending exports. */
  getLoadoutGear: (): Promise<LoadoutGearState> => ipcRenderer.invoke(IPC.loadoutGearGet),
  /** File a pending export under a loadout (`{ id }`) or a new one (`{ name }`); resolves to the state after. */
  fileLoadoutGear: (at: number, to: FileTarget): Promise<LoadoutGearState> => ipcRenderer.invoke(IPC.loadoutGearFile, { at, to }),
  /** Add a loadout by name, rename one, or set the character's stale days; resolves to the state after. */
  editLoadoutGear: (edit: { add: true; name: string } | { rename: string; name: string } | { staleDays: number }): Promise<LoadoutGearState> => ipcRenderer.invoke(IPC.loadoutGearEdit, edit),
  /** Forget a loadout (its id) or dismiss a pending export (its time); resolves to the state after. */
  forgetLoadoutGear: (what: { loadout?: string; pending?: number }): Promise<LoadoutGearState> => ipcRenderer.invoke(IPC.loadoutGearForget, what),
  /** The state after an export was kept or a change. Returns the unsubscribe. */
  onLoadoutGear: (cb: (s: LoadoutGearState) => void): (() => void) => {
    const listener = (_e: unknown, s: LoadoutGearState): void => cb(s)
    ipcRenderer.on(IPC.onLoadoutGear, listener)
    return () => ipcRenderer.removeListener(IPC.onLoadoutGear, listener)
  }
}
