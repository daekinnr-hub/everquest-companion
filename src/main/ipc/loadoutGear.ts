// IPC: what each class loadout has equipped (fork #43; shared/loadoutGear.ts, main/loadoutGear.ts). Read the active
// character's memory; file a pending export (the player's click, never a guess); add, rename or forget a loadout; set
// the character's stale days;
// dismiss a pending export. Every payload is the renderer's, so it is checked here; a refused one changes nothing
// and answers the state as it is. Nothing here touches the game's files.

import { ipcMain } from 'electron'
import { IPC } from '../../shared/ipc'
import { addLoadout, fileExport, forgetGear, renameLoadout, setStaleDays, type FileTarget } from '../../shared/loadoutGear'
import { getLoadoutGear, updateLoadoutGear } from '../loadoutGear'
import { activeCharId } from '../session'

/** `{ id }` or `{ name }` from the renderer, or null. */
function target(raw: unknown): FileTarget | null {
  if (raw === null || typeof raw !== 'object') return null
  const { id, name } = raw as { id?: unknown; name?: unknown }
  if (typeof id === 'string' && id !== '') return { id }
  return typeof name === 'string' ? { name } : null
}

export function registerLoadoutGearIpc(): void {
  ipcMain.handle(IPC.loadoutGearGet, () => getLoadoutGear(activeCharId()))
  ipcMain.handle(IPC.loadoutGearFile, (_e, payload: unknown) => {
    const { at, to } = (payload ?? {}) as { at?: unknown; to?: unknown }
    const where = target(to)
    if (typeof at !== 'number' || where === null) return getLoadoutGear(activeCharId())
    return updateLoadoutGear(activeCharId(), (s) => fileExport(s, at, where))
  })
  ipcMain.handle(IPC.loadoutGearEdit, (_e, payload: unknown) => {
    const { add, rename, name, staleDays } = (payload ?? {}) as { add?: unknown; rename?: unknown; name?: unknown; staleDays?: unknown }
    if (staleDays !== undefined) return updateLoadoutGear(activeCharId(), (s) => setStaleDays(s, staleDays))
    if (add === true) return updateLoadoutGear(activeCharId(), (s) => addLoadout(s, name, Date.now()))
    if (typeof rename === 'string') return updateLoadoutGear(activeCharId(), (s) => renameLoadout(s, rename, name))
    return getLoadoutGear(activeCharId())
  })
  ipcMain.handle(IPC.loadoutGearForget, (_e, payload: unknown) => {
    const { loadout, pending } = (payload ?? {}) as { loadout?: unknown; pending?: unknown }
    const what = { ...(typeof loadout === 'string' ? { loadout } : {}), ...(typeof pending === 'number' ? { pending } : {}) }
    return updateLoadoutGear(activeCharId(), (s) => forgetGear(s, what))
  })
}
