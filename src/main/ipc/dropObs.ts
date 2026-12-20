// ipc/dropObs.ts — the drop-database card's channels (docs/community/requirements/drop-db-submit.md).
//
// Thin: every decision is in main/dropObs/service.ts. Arguments come from a renderer, so they are
// checked here before anything runs. Registering also starts the background drain, which sends
// nothing while the player's switch is off.

import { ipcMain } from 'electron'
import { IPC } from '../../shared/ipc'
import { DROP_OBS_MODES, type DropObsMode } from '../../shared/dropObs'
import { dropObsStatus, forgetDropObsAccount, saveDropObsAccount, sendDropObsNow, setDropObsCreditName, setDropObsMode, signOutDropObs, startDropObsDrain, testDropObs } from '../dropObs/service'
import { wikiPublishSignOut } from '../wikiEdit/service'

export function registerDropObsIpc(): void {
  ipcMain.handle(IPC.dropObsStatus, () => dropObsStatus())
  ipcMain.handle(IPC.dropObsSaveAccount, (_e, username: unknown, password: unknown) =>
    saveDropObsAccount(typeof username === 'string' ? username.slice(0, 300) : '', typeof password === 'string' ? password.slice(0, 300) : '')
  )
  // Anything but a known mode is Off: a garbled argument never starts sending.
  ipcMain.handle(IPC.dropObsSetMode, (_e, mode: unknown) => setDropObsMode(DROP_OBS_MODES.includes(mode as DropObsMode) ? (mode as DropObsMode) : 'off'))
  ipcMain.handle(IPC.dropObsSendNow, () => sendDropObsNow())
  // Only a literal true turns the name on: a garbled argument never sends it.
  ipcMain.handle(IPC.dropObsSetCreditName, (_e, on: unknown) => setDropObsCreditName(on === true))
  ipcMain.handle(IPC.dropObsTest, () => testDropObs())
  // One saved sign-in serves Loot to the wiki and Publish to wiki (wikiEdit/service.ts reads it), so
  // Sign out and Delete stored credentials end both sessions (owner, 2026-12-07).
  ipcMain.handle(IPC.dropObsForget, () => {
    wikiPublishSignOut()
    return forgetDropObsAccount()
  })
  ipcMain.handle(IPC.dropObsSignOut, () => {
    wikiPublishSignOut()
    return signOutDropObs()
  })
  startDropObsDrain()
}
